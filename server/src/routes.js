// REST + SSE API. Story turns are the heart: the server rolls the dice,
// the LLM narrates the already-decided outcome, and every proposed state
// change passes through sanitizeDelta() before it is applied or persisted.
import { Router } from "express";
import { z } from "zod";
import { q, nowISO, todayKey } from "./db.js";
import {
  hashPassword, verifyPassword, signToken, setAuthCookie, clearAuthCookie,
  requireAuth, optionalAuth, publicUser,
} from "./auth.js";
import {
  S, newGameState, resolveRoll, sanitizeDelta, applyDelta, placeById,
} from "./rules.js";
import { generateWorldBible, narrateTurn, summarizeChapter, aiStatus } from "./ai.js";
import { fallbackTurn } from "./fallback.js";

export const router = Router();
const h = (fn) => (req, res, next) => Promise.resolve(fn(req, res, next)).catch(next);
const j = (text) => { try { return JSON.parse(text); } catch { return null; } };

/* ── helpers ──────────────────────────────────────────────────────────── */
function refreshEnergy(user) {
  const today = todayKey();
  if (user.energy_day !== today) {
    q.run("UPDATE users SET energy = 30, energy_day = ? WHERE id = ?", today, user.id);
    user.energy = 30; user.energy_day = today;
  }
  return user;
}
function spendEnergy(user) {
  refreshEnergy(user);
  if (user.energy <= 0) return 0;
  q.run("UPDATE users SET energy = energy - 1 WHERE id = ? AND energy > 0", user.id);
  user.energy -= 1;
  return user.energy;
}
function rateLimit({ windowMs = 60_000, max = 30, key = (req) => req.ip }) {
  const hits = new Map();
  return (req, res, next) => {
    const k = key(req);
    const now = Date.now();
    const rec = hits.get(k);
    if (!rec || now - rec.start > windowMs) { hits.set(k, { start: now, count: 1 }); return next(); }
    rec.count += 1;
    if (rec.count > max) return res.status(429).json({ error: "Too many requests — give the storyteller a breath." });
    next();
  };
}
const authLimiter = rateLimit({ windowMs: 10 * 60_000, max: 25, key: (req) => req.ip + ":" + (req.body?.email || "") });
const turnLimiter = rateLimit({ windowMs: 60_000, max: 20, key: (req) => "user:" + req.user?.id });

function sse(res) {
  res.status(200).set({
    "Content-Type": "text/event-stream",
    "Cache-Control": "no-cache",
    Connection: "keep-alive",
    "X-Accel-Buffering": "no",
  });
  if (res.flushHeaders) res.flushHeaders();
  return (event, data) => res.write(`event: ${event}\ndata: ${JSON.stringify(data)}\n\n`);
}
function defaultChoices(bible, locationId) {
  const here = placeById(bible, locationId) || bible.places[0];
  const other = bible.places.find((p) => p.id !== here.id) || here;
  const npc = bible.characters.find((c) => c.locationId === here.id);
  return [
    { text: `Travel to ${other.name}`, hint: other.desc.slice(0, 90), risk: "low", stat: "wits", travelTo: other.id },
    npc
      ? { text: `Talk with ${npc.name}`, hint: `${npc.role} — ${npc.personality}`.slice(0, 110), risk: "medium", stat: "charm" }
      : { text: `Search ${here.name} carefully`, hint: "Places keep secrets in their edges", risk: "medium", stat: "wits" },
    { text: "Make camp and rest", hint: "Recover strength in a calm place", risk: "low", stat: "vigor" },
  ];
}
function createGame(worldRow, userId, archetype, heroName) {
  const bible = j(worldRow.bible);
  const state = newGameState(bible, archetype, heroName);
  const ts = nowISO();
  const game = q.run(
    "INSERT INTO games (world_id, user_id, hero_name, archetype, state, summary, turn_count, created_at, updated_at) VALUES (?, ?, ?, ?, ?, '', 0, ?, ?)",
    worldRow.id, userId, heroName, archetype, JSON.stringify(state), ts, ts
  );
  q.run(
    "INSERT INTO turns (game_id, idx, player_action, roll, narrative, choices, delta, engine, created_at) VALUES (?, 0, ?, NULL, ?, ?, NULL, 'story', ?)",
    game.lastInsertRowid, "Begin the adventure",
    bible.opening.narrative || `You arrive at ${(placeById(bible, state.locationId)?.name) || "a strange place"}. The story begins.`,
    JSON.stringify(defaultChoices(bible, state.locationId)), ts
  );
  return q.get("SELECT * FROM games WHERE id = ?", game.lastInsertRowid);
}
function serializeWorld(row, extra = {}) {
  return {
    id: row.id, title: row.title, genre: row.genre, tone: row.tone,
    seedPrompt: row.seed_prompt, bible: j(row.bible), published: !!row.published,
    hue: row.hue, forkedFrom: row.forked_from, createdAt: row.created_at, ...extra,
  };
}
function ownedOrPublished(req, id) {
  const row = q.get("SELECT w.*, u.display_name AS owner_name FROM worlds w JOIN users u ON u.id = w.owner_id WHERE w.id = ?", id);
  if (!row) return null;
  if (row.owner_id !== req.user?.id && !row.published) return null;
  return row;
}
const invalid = (res, err) => res.status(400).json({ error: err.issues?.[0]?.message || "Invalid input." });

/* ── health / meta ────────────────────────────────────────────────────── */
router.get("/health", (req, res) => {
  res.json({
    ok: true, service: "mythos", ai: aiStatus(),
    users: q.get("SELECT COUNT(*) n FROM users").n,
    worlds: q.get("SELECT COUNT(*) n FROM worlds").n,
  });
});

/* ── auth ─────────────────────────────────────────────────────────────── */
router.post("/auth/register", authLimiter, h(async (req, res) => {
  const parsed = S.register.safeParse(req.body);
  if (!parsed.success) return invalid(res, parsed.error);
  const { email, password, displayName } = parsed.data;
  if (q.get("SELECT id FROM users WHERE email = ?", email.toLowerCase())) {
    return res.status(409).json({ error: "An account with that email already exists." });
  }
  const ts = nowISO();
  const ins = q.run(
    "INSERT INTO users (email, password_hash, display_name, energy, energy_day, created_at) VALUES (?, ?, ?, 30, ?, ?)",
    email.toLowerCase(), hashPassword(password), displayName, todayKey(), ts
  );
  const user = q.get("SELECT * FROM users WHERE id = ?", ins.lastInsertRowid);
  setAuthCookie(res, signToken({ sub: user.id }));
  res.status(201).json({ user: publicUser(user) });
}));

router.post("/auth/login", authLimiter, h(async (req, res) => {
  const parsed = S.login.safeParse(req.body);
  if (!parsed.success) return invalid(res, parsed.error);
  const user = q.get("SELECT * FROM users WHERE email = ?", parsed.data.email.toLowerCase());
  if (!user || !verifyPassword(parsed.data.password, user.password_hash)) {
    return res.status(401).json({ error: "Invalid email or password." });
  }
  refreshEnergy(user);
  setAuthCookie(res, signToken({ sub: user.id }));
  res.json({ user: publicUser(user) });
}));

router.post("/auth/logout", (req, res) => { clearAuthCookie(res); res.json({ ok: true }); });

router.get("/auth/me", requireAuth, (req, res) => {
  refreshEnergy(req.user);
  res.json({ user: publicUser(req.user) });
});

router.patch("/auth/me", requireAuth, h(async (req, res) => {
  const parsed = S.patchMe.safeParse(req.body);
  if (!parsed.success) return invalid(res, parsed.error);
  const { displayName, currentPassword, newPassword } = parsed.data;
  if (newPassword) {
    if (!verifyPassword(currentPassword, req.user.password_hash)) {
      return res.status(401).json({ error: "Current password is wrong." });
    }
    q.run("UPDATE users SET password_hash = ? WHERE id = ?", hashPassword(newPassword), req.user.id);
  }
  if (displayName) q.run("UPDATE users SET display_name = ? WHERE id = ?", displayName, req.user.id);
  const user = q.get("SELECT * FROM users WHERE id = ?", req.user.id);
  res.json({ user: publicUser(refreshEnergy(user)) });
}));

router.get("/stats/me", requireAuth, (req, res) => {
  const uid = req.user.id;
  res.json({
    worlds: q.get("SELECT COUNT(*) n FROM worlds WHERE owner_id = ?", uid).n,
    published: q.get("SELECT COUNT(*) n FROM worlds WHERE owner_id = ? AND published = 1", uid).n,
    games: q.get("SELECT COUNT(*) n FROM games WHERE user_id = ?", uid).n,
    turns: q.get("SELECT COUNT(*) n FROM turns t JOIN games g ON g.id = t.game_id WHERE g.user_id = ?", uid).n,
    energy: refreshEnergy(req.user).energy,
  });
});

/* ── worlds ───────────────────────────────────────────────────────────── */
router.get("/worlds", requireAuth, (req, res) => {
  const rows = q.all(
    `SELECT w.*, g.turn_count, g.hero_name, g.archetype, g.updated_at AS last_played, g.state AS game_state
     FROM worlds w LEFT JOIN games g ON g.world_id = w.id AND g.user_id = ?
     WHERE w.owner_id = ? ORDER BY w.created_at DESC`,
    req.user.id, req.user.id
  );
  res.json(rows.map((r) => serializeWorld(r, {
    turnCount: r.turn_count || 0, heroName: r.hero_name, archetype: r.archetype, lastPlayed: r.last_played,
    hasGame: !!r.hero_name,
  })));
});

router.get("/worlds/:id", optionalAuth, (req, res) => {
  const row = ownedOrPublished(req, Number(req.params.id));
  if (!row) return res.status(404).json({ error: "World not found." });
  const game = req.user ? q.get("SELECT * FROM games WHERE world_id = ? AND user_id = ?", row.id, req.user.id) : null;
  res.json(serializeWorld(row, {
    ownerName: row.owner_name, mine: req.user?.id === row.owner_id,
    game: game ? {
      heroName: game.hero_name, archetype: game.archetype, state: j(game.state),
      summary: game.summary, turnCount: game.turn_count, updatedAt: game.updated_at,
    } : null,
  }));
});

router.post("/worlds", requireAuth, turnLimiter, h(async (req, res) => {
  const parsed = S.createWorld.safeParse(req.body);
  if (!parsed.success) return invalid(res, parsed.error);
  const { title, genre, tone, seed, archetype, heroName } = parsed.data;
  const send = sse(res);
  try {
    send("stage", { stage: "forging", message: "Composing your world's bones — places, factions, people…" });
    const { bible, engine } = await generateWorldBible({ genre, tone, seed, title });
    send("stage", { stage: "binding", message: "Binding the world together and writing your opening…" });
    const ts = nowISO();
    const ins = q.run(
      "INSERT INTO worlds (owner_id, title, genre, tone, seed_prompt, bible, published, hue, created_at) VALUES (?, ?, ?, ?, ?, ?, 0, ?, ?)",
      req.user.id, bible.title, genre, tone, seed, JSON.stringify(bible), bible.hue, ts
    );
    const world = q.get("SELECT * FROM worlds WHERE id = ?", ins.lastInsertRowid);
    const game = createGame(world, req.user.id, archetype, heroName);
    send("done", {
      world: serializeWorld(world, { hasGame: true, turnCount: 0 }),
      game: { heroName: game.hero_name, archetype: game.archetype, state: j(game.state), summary: "", turnCount: 0 },
      engine, energy: refreshEnergy(req.user).energy,
    });
  } catch (err) {
    send("error", { error: "The worldforge faltered: " + err.message });
  } finally {
    res.end();
  }
}));

router.patch("/worlds/:id", requireAuth, h(async (req, res) => {
  const parsed = S.patchWorld.safeParse(req.body);
  if (!parsed.success) return invalid(res, parsed.error);
  const row = q.get("SELECT * FROM worlds WHERE id = ?", Number(req.params.id));
  if (!row || row.owner_id !== req.user.id) return res.status(404).json({ error: "World not found." });
  if (parsed.data.title !== undefined) q.run("UPDATE worlds SET title = ? WHERE id = ?", parsed.data.title, row.id);
  if (parsed.data.published !== undefined) q.run("UPDATE worlds SET published = ? WHERE id = ?", parsed.data.published ? 1 : 0, row.id);
  const updated = q.get("SELECT * FROM worlds WHERE id = ?", row.id);
  res.json(serializeWorld(updated));
}));

router.delete("/worlds/:id", requireAuth, (req, res) => {
  const row = q.get("SELECT * FROM worlds WHERE id = ?", Number(req.params.id));
  if (!row || row.owner_id !== req.user.id) return res.status(404).json({ error: "World not found." });
  q.run("DELETE FROM worlds WHERE id = ?", row.id);
  res.json({ ok: true });
});

router.post("/worlds/:id/fork", requireAuth, h(async (req, res) => {
  const parsed = S.forkWorld.safeParse(req.body);
  if (!parsed.success) return invalid(res, parsed.error);
  const src = q.get("SELECT * FROM worlds WHERE id = ? AND published = 1", Number(req.params.id));
  if (!src) return res.status(404).json({ error: "Published world not found." });
  const srcBible = j(src.bible);
  const ts = nowISO();
  const ins = q.run(
    "INSERT INTO worlds (owner_id, title, genre, tone, seed_prompt, bible, published, hue, forked_from, created_at) VALUES (?, ?, ?, ?, ?, ?, 0, ?, ?, ?)",
    req.user.id, (parsed.data.title || `${srcBible.title} — your tale`).slice(0, 60),
    src.genre, src.tone, src.seed_prompt, src.bible, src.hue, src.id, ts
  );
  const world = q.get("SELECT * FROM worlds WHERE id = ?", ins.lastInsertRowid);
  const game = createGame(world, req.user.id, parsed.data.archetype, parsed.data.heroName);
  res.status(201).json({
    world: serializeWorld(world, { hasGame: true, turnCount: 0 }),
    game: { heroName: game.hero_name, archetype: game.archetype, state: j(game.state), summary: "", turnCount: 0 },
  });
}));

/* ── gallery ──────────────────────────────────────────────────────────── */
router.get("/gallery", optionalAuth, (req, res) => {
  const search = String(req.query.search || "").trim();
  const genre = String(req.query.genre || "").trim();
  const rows = q.all(
    `SELECT w.*, u.display_name AS owner_name,
            (SELECT COUNT(*) FROM games g WHERE g.world_id = w.id) AS plays
     FROM worlds w JOIN users u ON u.id = w.owner_id
     WHERE w.published = 1
       AND (? = '' OR w.title LIKE '%' || ? || '%' OR w.genre LIKE '%' || ? || '%')
       AND (? = '' OR w.genre = ?)
     ORDER BY plays DESC, w.created_at DESC LIMIT 60`,
    search, search, search, genre, genre
  );
  res.json(rows.map((r) => serializeWorld(r, { ownerName: r.owner_name, plays: r.plays, mine: req.user?.id === r.owner_id })));
});

/* ── story ────────────────────────────────────────────────────────────── */
router.get("/games/:worldId/turns", requireAuth, (req, res) => {
  const game = q.get("SELECT * FROM games WHERE world_id = ? AND user_id = ?", Number(req.params.worldId), req.user.id);
  if (!game) return res.status(404).json({ error: "No story here yet." });
  const rows = q.all("SELECT * FROM turns WHERE game_id = ? ORDER BY idx ASC", game.id);
  res.json(rows.map((t) => ({
    idx: t.idx, playerAction: t.player_action, roll: j(t.roll), narrative: t.narrative,
    choices: j(t.choices) || [], delta: j(t.delta), engine: t.engine, createdAt: t.created_at,
  })));
});

const resetSchema = z.object({
  archetype: z.enum(["wanderer", "acolyte", "rogue", "knight"]).optional(),
  heroName: z.string().trim().min(1).max(40).optional(),
});
router.post("/games/:worldId/reset", requireAuth, h(async (req, res) => {
  const parsed = resetSchema.safeParse(req.body || {});
  if (!parsed.success) return invalid(res, parsed.error);
  const game = q.get("SELECT * FROM games WHERE world_id = ? AND user_id = ?", Number(req.params.worldId), req.user.id);
  if (!game) return res.status(404).json({ error: "No story to restart." });
  const world = q.get("SELECT * FROM worlds WHERE id = ?", game.world_id);
  const bible = j(world.bible);
  const state = newGameState(bible, parsed.data.archetype || game.archetype, parsed.data.heroName || game.hero_name);
  q.run("DELETE FROM turns WHERE game_id = ?", game.id);
  q.run(
    "INSERT INTO turns (game_id, idx, player_action, roll, narrative, choices, delta, engine, created_at) VALUES (?, 0, ?, NULL, ?, ?, NULL, 'story', ?)",
    game.id, "Begin the adventure", bible.opening.narrative || "The story begins again.",
    JSON.stringify(defaultChoices(bible, state.locationId)), nowISO()
  );
  q.run("UPDATE games SET state = ?, summary = '', turn_count = 0, hero_name = ?, archetype = ?, updated_at = ? WHERE id = ?",
    JSON.stringify(state), state.heroName, state.archetype, nowISO(), game.id);
  res.json({ state, summary: "" });
}));

router.post("/story/:worldId/turn", requireAuth, turnLimiter, h(async (req, res) => {
  const worldRow = ownedOrPublished(req, Number(req.params.worldId));
  if (!worldRow) return res.status(404).json({ error: "World not found." });
  const parsed = S.turn.safeParse(req.body);
  if (!parsed.success) return invalid(res, parsed.error);
  const game = q.get("SELECT * FROM games WHERE world_id = ? AND user_id = ?", worldRow.id, req.user.id);
  if (!game) return res.status(409).json({ error: "No active story in this world — fork a copy from the gallery to play it.", code: "NO_GAME" });
  const bible = j(worldRow.bible);
  const state = j(game.state);
  if (state.dead) return res.status(409).json({ error: "Your hero has fallen. Begin again to roll a new fate.", code: "GAME_OVER" });

  let choice = null;
  let action;
  if (parsed.data.choiceIndex !== undefined) {
    const last = q.get("SELECT * FROM turns WHERE game_id = ? ORDER BY idx DESC LIMIT 1", game.id);
    const choices = j(last?.choices) || [];
    choice = choices[parsed.data.choiceIndex] || null;
    if (!choice) return res.status(400).json({ error: "That choice is no longer available." });
    action = choice.text;
  } else {
    action = parsed.data.action;
  }

  const roll = resolveRoll({ actionText: action, choice, state, bible });
  const send = sse(res);
  try {
    send("stage", { stage: "rolled", roll });

    let narrative, choices, rawDelta, engine;
    if (roll.isRest) {
      const place = placeById(bible, state.locationId);
      narrative = `You make camp within sight of ${place?.name || "the road"}. Fire built low, back against something solid, the ${roll.stat === "vigor" ? "aches" : "noise"} of the day slowly draining out of you. By the time the embers grey over, you are steadier than you were. Rest is its own kind of winning.`;
      choices = defaultChoices(bible, state.locationId);
      rawDelta = { hpDelta: 12, xpDelta: 2 };
      engine = "fallback";
    } else {
      const energy = refreshEnergy(req.user).energy;
      const useLLM = aiStatus().provider !== "fallback" && energy > 0;
      send("stage", { stage: "composing", message: useLLM ? "The storyteller is composing…" : "The offline storyteller is composing…" });
      const recentTurns = q.all("SELECT * FROM turns WHERE game_id = ? ORDER BY idx DESC LIMIT 4", game.id).reverse();
      const result = useLLM
        ? await narrateTurn({ bible, state, summary: game.summary, recentTurns, action, roll, turnIndex: game.turn_count + 1 })
        : { ...fallbackTurn({ bible, state, action, roll, turnIndex: game.turn_count + 1 }), engine: "fallback" };
      narrative = result.narrative;
      choices = result.choices?.length ? result.choices : defaultChoices(bible, state.locationId);
      rawDelta = result.delta || {};
      engine = result.engine;
    }

    const delta = sanitizeDelta(rawDelta, state, bible);
    if (choice?.travelTo && bible.places.some((p) => p.id === choice.travelTo)) delta.locationId = choice.travelTo;
    const nextState = applyDelta(state, delta);
    if (nextState.dead) narrative += "\n\nThe dark, patient as ever, closes over the story — for now. Every tale worth telling can be begun again.";

    const nextIdx = (q.get("SELECT COUNT(*) n FROM turns WHERE game_id = ?", game.id).n);
    q.run(
      "INSERT INTO turns (game_id, idx, player_action, roll, narrative, choices, delta, engine, created_at) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?)",
      game.id, nextIdx, action, roll.isRest ? null : JSON.stringify(roll), narrative,
      JSON.stringify(choices), JSON.stringify(delta), engine, nowISO()
    );

    let summary = game.summary || "";
    if (nextIdx > 0 && nextIdx % 6 === 0) {
      send("stage", { stage: "chronicling", message: "The chronicler notes this chapter…" });
      const lastSix = q.all("SELECT * FROM turns WHERE game_id = ? ORDER BY idx DESC LIMIT 6", game.id).reverse();
      summary = await summarizeChapter({ prevSummary: summary, turns: lastSix });
    }

    const energy = engine === "llm" ? spendEnergy(req.user) : refreshEnergy(req.user).energy;
    q.run("UPDATE games SET state = ?, summary = ?, turn_count = ?, updated_at = ? WHERE id = ?",
      JSON.stringify(nextState), summary, nextIdx, nowISO(), game.id);

    send("done", {
      turn: { idx: nextIdx, playerAction: action, narrative, choices, roll: roll.isRest ? null : roll, engine },
      state: nextState, summary, energy, engine,
    });
  } catch (err) {
    console.error("[story] turn failed:", err);
    send("error", { error: "The storyteller stumbled. Try that action again." });
  } finally {
    res.end();
  }
}));
