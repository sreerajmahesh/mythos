// Game rules engine: archetypes, server-side dice, and — critically —
// validation of every state change the LLM proposes. The narrator can
// *suggest* outcomes; only sanitized deltas ever touch game state.
import crypto from "node:crypto";
import { z } from "zod";

export const ARCHETYPES = {
  wanderer: { label: "Wanderer", icon: "🧭", vigor: 2, wits: 2, charm: 1, gold: 20, starterKind: "tool", blurb: "A seasoned traveller. Balanced, hardy, impossible to lose in any terrain." },
  acolyte: { label: "Acolyte", icon: "🧿", vigor: 1, wits: 3, charm: 2, gold: 10, starterKind: "artifact", blurb: "Touched by something older. Sees patterns others miss — and is seen back." },
  rogue: { label: "Rogue", icon: "🗡️", vigor: 1, wits: 2, charm: 3, gold: 45, starterKind: "tool", blurb: "Quick hands, quicker tongue, pockets full of other people's gold." },
  knight: { label: "Knight", icon: "⚔️", vigor: 3, wits: 1, charm: 1, gold: 30, starterKind: "weapon", blurb: "An oath, a sword, and a habit of walking toward danger." },
};

export const ITEM_KINDS = ["weapon", "armor", "potion", "tool", "artifact", "food", "key", "curio"];
export const ITEM_ICONS = { weapon: "⚔️", armor: "🛡️", potion: "🧪", tool: "🔧", artifact: "🔮", food: "🍞", key: "🗝️", curio: "🎒" };

/* ── API input schemas ────────────────────────────────────────────────── */
export const S = {
  register: z.object({
    email: z.string().trim().email().max(254),
    password: z.string().min(8).max(128),
    displayName: z.string().trim().min(1).max(40),
  }),
  login: z.object({ email: z.string().trim().email().max(254), password: z.string().min(1).max(128) }),
  patchMe: z.object({
    displayName: z.string().trim().min(1).max(40).optional(),
    currentPassword: z.string().min(1).max(128).optional(),
    newPassword: z.string().min(8).max(128).optional(),
  }).refine((v) => !v.newPassword || v.currentPassword, { message: "currentPassword required to change password" }),
  createWorld: z.object({
    title: z.string().trim().max(60).optional(),
    genre: z.string().trim().min(1).max(40),
    tone: z.string().trim().max(60).default(""),
    seed: z.string().trim().max(500).default(""),
    archetype: z.enum(["wanderer", "acolyte", "rogue", "knight"]).default("wanderer"),
    heroName: z.string().trim().min(1).max(40),
  }),
  forkWorld: z.object({
    title: z.string().trim().max(60).optional(),
    archetype: z.enum(["wanderer", "acolyte", "rogue", "knight"]).default("wanderer"),
    heroName: z.string().trim().min(1).max(40),
  }),
  turn: z.object({
    action: z.string().trim().min(1).max(600).optional(),
    choiceIndex: z.number().int().min(0).max(9).optional(),
  }).refine((v) => (v.action && !v.choiceIndex !== undefined) || v.choiceIndex !== undefined || v.action, { message: "Provide action or choiceIndex" }),
  patchWorld: z.object({
    title: z.string().trim().min(1).max(60).optional(),
    published: z.boolean().optional(),
  }),
};

/* ── Helpers ──────────────────────────────────────────────────────────── */
const clampInt = (v, lo, hi, dflt = 0) => {
  const n = Math.round(Number(v));
  return Number.isFinite(n) ? Math.min(hi, Math.max(lo, n)) : dflt;
};
const slug = (s, fallback) => {
  const base = String(s || "").toLowerCase().replace(/[^a-z0-9]+/g, "-").replace(/^-|-$/g, "").slice(0, 32);
  return base || fallback;
};
function uniqueIds(items, key = "name", prefix = "id") {
  const seen = new Set();
  return items.map((it, i) => {
    let id = slug(it.id || it[key], `${prefix}-${i + 1}`);
    let n = 2;
    while (seen.has(id)) id = `${slug(it.id || it[key], prefix)}-${n++}`;
    seen.add(id);
    return { ...it, id };
  });
}
export const placeById = (bible, id) => bible.places.find((p) => p.id === id) || null;
export const charById = (bible, id) => bible.characters.find((c) => c.id === id) || null;

/* ── Bible normalization (LLM output is untrusted — sanitize everything) ── */
export function normalizeBible(raw, meta = {}) {
  if (!raw || typeof raw !== "object") throw new Error("World bible is not an object");
  const placesRaw = Array.isArray(raw.places) ? raw.places.filter((p) => p && p.name) : [];
  if (placesRaw.length < 3) throw new Error(`World needs at least 3 places (got ${placesRaw.length})`);

  let places = uniqueIds(placesRaw.map((p, i) => ({
    name: String(p.name).slice(0, 60),
    type: String(p.type || "location").slice(0, 30),
    desc: String(p.desc || "").slice(0, 280),
    danger: clampInt(p.danger, 0, 3, 1),
    x: clampInt(p.x, 4, 96, 12 + i * 16),
    y: clampInt(p.y, 8, 92, 30 + ((i * 37) % 45)),
  })), "name", "place");

  const placeIds = new Set(places.map((p) => p.id));
  const factions = uniqueIds((Array.isArray(raw.factions) ? raw.factions : []).filter((f) => f && f.name).slice(0, 5).map((f) => ({
    name: String(f.name).slice(0, 60), goal: String(f.goal || "").slice(0, 200), stance: String(f.stance || "").slice(0, 120),
  })), "name", "faction");
  const characters = uniqueIds((Array.isArray(raw.characters) ? raw.characters : []).filter((c) => c && c.name).slice(0, 6).map((c) => ({
    name: String(c.name).slice(0, 60),
    role: String(c.role || "wanderer").slice(0, 60),
    personality: String(c.personality || "").slice(0, 160),
    goal: String(c.goal || "").slice(0, 200),
    locationId: placeIds.has(c.locationId) ? c.locationId : null,
    disposition: ["friendly", "neutral", "hostile", "mysterious"].includes(c.disposition) ? c.disposition : "neutral",
  })), "name", "char");
  const items = uniqueIds((Array.isArray(raw.items) ? raw.items : []).filter((i) => i && i.name).slice(0, 10).map((i) => ({
    name: String(i.name).slice(0, 60),
    kind: ITEM_KINDS.includes(i.kind) ? i.kind : "curio",
    rarity: ["common", "uncommon", "rare"].includes(i.rarity) ? i.rarity : "common",
    desc: String(i.desc || "").slice(0, 200),
  })), "name", "item");

  const openingLoc = placeIds.has(raw.opening?.locationId) ? raw.opening.locationId : places[0].id;
  return {
    title: String(raw.title || meta.title || "Untitled World").slice(0, 60),
    tagline: String(raw.tagline || "").slice(0, 140),
    era: String(raw.era || "").slice(0, 80),
    overview: String(raw.overview || "").slice(0, 1600),
    rules: (Array.isArray(raw.rules) ? raw.rules : []).map((r) => String(r).slice(0, 200)).slice(0, 6),
    places, factions, characters, items,
    opening: {
      locationId: openingLoc,
      narrative: String(raw.opening?.narrative || "").slice(0, 2400),
    },
    hue: clampInt(raw.hue, 0, 360, 280),
  };
}

/* ── New game state ───────────────────────────────────────────────────── */
export function newGameState(bible, archetypeKey, heroName) {
  const arch = ARCHETYPES[archetypeKey] || ARCHETYPES.wanderer;
  const starter =
    bible.items.find((i) => i.kind === arch.starterKind) ||
    bible.items[0] ||
    { id: "pack", name: "Traveler's Pack", kind: "curio", rarity: "common", desc: "Everything a traveller needs, nothing they don't." };
  const relationships = {};
  for (const c of bible.characters) relationships[c.id] = 0;
  return {
    heroName,
    archetype: archetypeKey,
    stats: { vigor: arch.vigor, wits: arch.wits, charm: arch.charm },
    hp: 100, maxHp: 100, xp: 0, level: 1, gold: arch.gold,
    locationId: bible.opening.locationId,
    day: 1, phase: "Dusk", dead: false,
    inventory: [{ ...starter, qty: 1 }],
    flags: {},
    relationships,
  };
}

/* ── Action classification + dice ─────────────────────────────────────── */
const STAT_KEYWORDS = [
  ["vigor", /\b(attack|fight|strike|charge|force|break|climb|jump|run|flee|swim|carry|lift|battle|smash)\b/i, "high"],
  ["charm", /\b(talk|ask|persuade|trade|bargain|convince|lie|flatter|negotiate|befriend|apolog\w+|greet)\b/i, "low"],
  ["wits", /\b(search|investigate|examine|study|look|read|decode|track|follow|hide|sneak|steal|pick|unlock|solve)\b/i, "medium"],
];
export function classifyAction(text) {
  for (const [stat, re, risk] of STAT_KEYWORDS) if (re.test(text)) return { stat, risk };
  return { stat: "wits", risk: /\b(travel|go to|head to|enter|approach)\b/i.test(text) ? "low" : "medium" };
}
export function resolveRoll({ actionText, choice, state, bible }) {
  const place = placeById(bible, state.locationId);
  const danger = place?.danger ?? 1;
  const isRest = /^\s*(rest|make camp|sleep|camp)\b/i.test(actionText) && danger <= 1;
  const cls = classifyAction(actionText);
  const stat = choice?.stat && state.stats[choice.stat] !== undefined ? choice.stat : cls.stat;
  const risk = ["low", "medium", "high"].includes(choice?.risk) ? choice.risk : cls.risk;
  const dc = clampInt(9 + danger * 3 + (risk === "high" ? 4 : risk === "medium" ? 2 : 0), 8, 24);
  const d20 = crypto.randomInt(1, 21);
  const bonus = state.stats[stat] ?? 0;
  const total = d20 + bonus;
  let tier = "failure";
  if (!isRest) {
    if (d20 === 20) tier = "critical success";
    else if (d20 !== 1 && total >= dc) tier = "success";
    else if (d20 !== 1 && total >= dc - 4) tier = "mixed";
  }
  return {
    d20, bonus, total, dc, stat, risk, tier,
    label: isRest ? "Resting" : `${tier} · rolled ${total} vs DC ${dc}`,
    isRest,
  };
}

/* ── Delta sanitization (the anti-cheat boundary) ─────────────────────── */
export function sanitizeDelta(raw, state, bible) {
  const d = raw && typeof raw === "object" ? raw : {};
  const itemIds = new Set(bible.items.map((i) => i.id));
  const charIds = new Set(bible.characters.map((c) => c.id));

  const addItems = [];
  for (const cand of Array.isArray(d.addItems) ? d.addItems.slice(0, 2) : []) {
    if (!cand || typeof cand !== "object") continue;
    if (cand.id && itemIds.has(cand.id)) {
      const base = bible.items.find((i) => i.id === cand.id);
      addItems.push({ ...base, qty: 1 });
    } else if (cand.name) {
      const roll = crypto.randomInt(1, 101);
      const rarity = roll > 90 ? "rare" : roll > 60 ? "uncommon" : "common";
      addItems.push({
        id: slug(cand.name, "found-item"),
        name: String(cand.name).slice(0, 50),
        kind: ITEM_KINDS.includes(cand.kind) ? cand.kind : "curio",
        rarity,
        desc: String(cand.desc || "Something found along the way.").slice(0, 160),
        qty: 1,
      });
    }
  }
  const ownedIds = new Set(state.inventory.map((i) => i.id));
  const removeItemIds = (Array.isArray(d.removeItemIds) ? d.removeItemIds : [])
    .filter((id) => typeof id === "string" && ownedIds.has(id)).slice(0, 3);

  const setFlags = {};
  if (d.setFlags && typeof d.setFlags === "object") {
    for (const [k, v] of Object.entries(d.setFlags).slice(0, 8)) {
      if (k.length > 40) continue;
      if (["string", "number", "boolean"].includes(typeof v)) setFlags[k] = typeof v === "string" ? v.slice(0, 120) : v;
    }
  }
  const relationships = {};
  if (d.relationships && typeof d.relationships === "object") {
    for (const [cid, dv] of Object.entries(d.relationships).slice(0, 4)) {
      if (charIds.has(cid)) relationships[cid] = clampInt(dv, -2, 2);
    }
  }
  return {
    hpDelta: clampInt(d.hpDelta, -25, 25),
    xpDelta: clampInt(d.xpDelta, 0, 60),
    goldDelta: clampInt(d.goldDelta, -150, 150),
    addItems, removeItemIds, setFlags, relationships,
    locationId: bible.places.some((p) => p.id === d.locationId) ? d.locationId : null,
  };
}

export function applyDelta(state, delta) {
  const s = JSON.parse(JSON.stringify(state));
  s.hp = Math.min(s.maxHp, Math.max(0, s.hp + (delta.hpDelta || 0)));
  s.xp += delta.xpDelta || 0;
  const newLevel = 1 + Math.floor(s.xp / 100);
  if (newLevel > s.level) {
    s.level = newLevel;
    s.maxHp = 100 + (newLevel - 1) * 15;
    s.hp = Math.min(s.maxHp, s.hp + 25);
  }
  s.gold = Math.max(0, s.gold + (delta.goldDelta || 0));
  if (delta.locationId) s.locationId = delta.locationId;
  Object.assign(s.flags, delta.setFlags || {});
  for (const [cid, dv] of Object.entries(delta.relationships || {})) {
    s.relationships[cid] = Math.min(5, Math.max(-5, (s.relationships[cid] || 0) + dv));
  }
  for (const item of delta.addItems || []) {
    const existing = s.inventory.find((i) => i.id === item.id);
    if (existing) existing.qty += 1;
    else s.inventory.push({ ...item, qty: 1 });
  }
  for (const id of delta.removeItemIds || []) {
    const ix = s.inventory.findIndex((i) => i.id === id);
    if (ix >= 0) { s.inventory[ix].qty -= 1; if (s.inventory[ix].qty <= 0) s.inventory.splice(ix, 1); }
  }
  s.dead = s.hp <= 0;
  return s;
}

export function energyFor(user, applyReset) {
  const today = new Date().toISOString().slice(0, 10);
  if (user.energy_day !== today) {
    if (applyReset) applyReset(today);
    return 30;
  }
  return user.energy;
}
