// AI provider layer.
// Order of responsibility: a real LLM (Pollinations free endpoint by default,
// or OpenAI when OPENAI_API_KEY is set) with the offline fallback engine
// underneath — the app always produces a playable turn.
import { fallbackWorld, fallbackTurn, fallbackSummary } from "./fallback.js";
import { normalizeBible, placeById } from "./rules.js";

const PROVIDER = process.env.AI_PROVIDER || "pollinations";

export function aiStatus() {
  return {
    provider: PROVIDER,
    ready: PROVIDER === "fallback" ? "offline" : "online",
    model: PROVIDER === "openai" ? (process.env.OPENAI_MODEL || "gpt-4o-mini") : (process.env.POLLINATIONS_MODEL || "openai-fast"),
  };
}

const sleep = (ms) => new Promise((r) => setTimeout(r, ms));

async function chat(messages, { temperature = 0.85, timeoutMs = 55_000, maxTokens = 3200 } = {}) {
  let url, headers, body;
  if (PROVIDER === "openai") {
    if (!process.env.OPENAI_API_KEY) throw new Error("OPENAI_API_KEY not set");
    url = "https://api.openai.com/v1/chat/completions";
    headers = { "Content-Type": "application/json", Authorization: `Bearer ${process.env.OPENAI_API_KEY}` };
    body = { model: process.env.OPENAI_MODEL || "gpt-4o-mini", messages, temperature, max_tokens: maxTokens, response_format: { type: "json_object" } };
  } else {
    url = process.env.POLLINATIONS_URL || "https://text.pollinations.ai/openai";
    headers = { "Content-Type": "application/json" };
    if (process.env.POLLINATIONS_TOKEN) headers.Authorization = `Bearer ${process.env.POLLINATIONS_TOKEN}`;
    body = { model: process.env.POLLINATIONS_MODEL || "openai-fast", messages, temperature, max_tokens: maxTokens, response_format: { type: "json_object" } };
  }

  // Pollinations' anonymous tier allows ~1 reply / 45s per IP (HTTP 402).
  // Respect its retry-after window once instead of failing the turn.
  for (let attempt = 0; attempt < 2; attempt++) {
    const controller = new AbortController();
    const timer = setTimeout(() => controller.abort(), timeoutMs);
    try {
      const res = await fetch(url, { method: "POST", headers, body: JSON.stringify(body), signal: controller.signal });
      if ((res.status === 402 || res.status === 429) && attempt === 0) {
        const text = await res.text().catch(() => "");
        const m = text.match(/retry after\s*(\d+)\s*s/i) || text.match(/"(\d+)\s*s"/i);
        const waitSec = m ? Math.min(70, Math.max(5, Number(m[1]) + 2)) : 48;
        console.warn(`[ai] rate limited (HTTP ${res.status}) — waiting ${waitSec}s before retry`);
        await sleep(waitSec * 1000);
        continue;
      }
      if (!res.ok) throw new Error(`AI provider HTTP ${res.status}: ${(await res.text()).slice(0, 180)}`);
      const json = await res.json();
      const content = json?.choices?.[0]?.message?.content;
      if (!content || typeof content !== "string") throw new Error("AI provider returned no content");
      return content;
    } finally {
      clearTimeout(timer);
    }
  }
  throw new Error("AI provider rate-limited after retry");
}

function extractJSON(text) {
  const clean = text.replace(/```(?:json)?/gi, "").trim();
  const start = clean.indexOf("{");
  if (start < 0) throw new Error("No JSON object in AI reply");
  // Brace-balance scan (string-aware): find where the outermost object closes,
  // tolerating any prose/fences the model wrapped around it.
  let depth = 0, inStr = false, esc = false;
  for (let i = start; i < clean.length; i++) {
    const ch = clean[i];
    if (inStr) {
      if (esc) esc = false;
      else if (ch === "\\") esc = true;
      else if (ch === '"') inStr = false;
    } else if (ch === '"') inStr = true;
    else if (ch === "{" || ch === "[") depth++;
    else if (ch === "}" || ch === "]") {
      depth--;
      if (depth === 0) return JSON.parse(clean.slice(start, i + 1));
    }
  }
  throw new Error("JSON truncated (unterminated object)");
}
async function chatJSON(system, user, opts) {
  const messages = [{ role: "system", content: system }, { role: "user", content: user }];
  try {
    return extractJSON(await chat(messages, opts));
  } catch (err) {
    // One self-repair retry: show the model its error and ask for compact JSON.
    const retry = [
      ...messages,
      { role: "assistant", content: "(previous reply omitted)" },
      { role: "user", content: `Your previous reply was not valid JSON (${err.message}). Reply AGAIN with ONLY valid, compact JSON matching the requested shape. Keep every description under 20 words and the opening narrative under 150 words. No markdown fences, no commentary.` },
    ];
    return extractJSON(await chat(retry, opts));
  }
}

/* ── World generation ─────────────────────────────────────────────────── */
const BIBLE_SHAPE = `{
 "title": string, "tagline": string, "era": string, "overview": string (ONE short paragraph, max 80 words),
 "rules": [3-5 world rules as strings],
 "places": [{ "name": string, "type": string, "desc": string (max 25 words), "danger": 0-3, "x": 4-96, "y": 8-92 }] (exactly 6, spread across the map),
 "factions": [{ "name": string, "goal": string (max 20 words), "stance": string }] (3),
 "characters": [{ "name": string, "role": string, "personality": string (max 15 words), "goal": string (max 20 words), "locationName": string (name of a place), "disposition": "friendly|neutral|hostile|mysterious" }] (4),
 "items": [{ "name": string, "kind": "weapon|armor|potion|tool|artifact|food|key|curio", "rarity": "common|uncommon|rare", "desc": string (max 20 words) }] (6),
 "opening": { "locationName": string, "narrative": string (second-person arrival scene, max 150 words) },
 "hue": number 0-360
}`;

export async function generateWorldBible({ genre, tone, seed, title }) {
  if (PROVIDER === "fallback") {
    const fb = fallbackWorld({ genre, tone, seed, title });
    return { bible: normalizeBible({ ...fb, title: title || fb.title }, { title }), engine: "fallback" };
  }
  try {
    const data = await chatJSON(
      "You are a master worldbuilder for an interactive fiction engine. You reply with ONLY valid JSON matching the requested shape — no prose, no markdown fences.",
      `Create a world bible as JSON.
Genre: ${genre}
Tone: ${tone || "evocative, cinematic"}
Player's seed idea: ${seed || "(invent something striking)"}
${title ? `Desired title: ${title}` : "Invent a strong title."}

Shape:
${BIBLE_SHAPE}

Rules: names must feel specific to this world, not generic. Places need spread-out x/y map coordinates. The opening narrative is second-person present tense ("You arrive...").`,
      { temperature: 0.75, timeoutMs: 75_000 }
    );
    // LLM gives locationName references — map them to generated ids after normalization.
    const bible = normalizeBible(mapLocationNames(data), { title });
    if (!bible.opening.narrative) {
      const p = placeById(bible, bible.opening.locationId);
      bible.opening.narrative = `${bible.overview.slice(0, 400)}\n\nYou arrive at ${p?.name || "a strange place"}, and the story begins.`;
    }
    return { bible, engine: "llm" };
  } catch (err) {
    console.warn(`[ai] world gen fell back to templates: ${err.message}`);
    const fb = fallbackWorld({ genre, tone, seed, title });
    return { bible: normalizeBible({ ...fb, title: title || fb.title }, { title }), engine: "fallback", note: err.message };
  }
}

function mapLocationNames(data) {
  if (!data || typeof data !== "object") return data;
  const byName = new Map();
  for (const p of Array.isArray(data.places) ? data.places : []) {
    if (p?.name) byName.set(p.name.toLowerCase(), p.name.toLowerCase().replace(/[^a-z0-9]+/g, "-").replace(/^-|-$/g, ""));
  }
  const resolve = (n) => (n && byName.has(String(n).toLowerCase()) ? byName.get(String(n).toLowerCase()) : undefined);
  return {
    ...data,
    characters: (Array.isArray(data.characters) ? data.characters : []).map((c) => ({ ...c, locationId: resolve(c.locationName) })),
    opening: data.opening ? { ...data.opening, locationId: resolve(data.opening.locationName) } : undefined,
  };
}

/* ── Turn narration ───────────────────────────────────────────────────── */
function sanitizeChoices(raw, bible) {
  const placeIds = new Set(bible.places.map((p) => p.id));
  const out = (Array.isArray(raw) ? raw : [])
    .filter((c) => c && typeof c.text === "string" && c.text.trim())
    .slice(0, 4)
    .map((c) => ({
      text: c.text.trim().slice(0, 140),
      hint: String(c.hint || "").slice(0, 120),
      risk: ["low", "medium", "high"].includes(c.risk) ? c.risk : "medium",
      stat: ["vigor", "wits", "charm"].includes(c.stat) ? c.stat : "wits",
      ...(placeIds.has(c.travelTo) ? { travelTo: c.travelTo } : {}),
    }));
  return out;
}

export async function narrateTurn({ bible, state, summary, recentTurns, action, roll, turnIndex }) {
  const place = placeById(bible, state.locationId) || bible.places[0];
  const fallback = () => ({ ...fallbackTurn({ bible, state, action, roll, turnIndex }), engine: "fallback" });
  if (PROVIDER === "fallback") return fallback();
  try {
    const hereChars = bible.characters.filter((c) => c.locationId === place.id);
    const recent = recentTurns.slice(-4).map((t) => `Player: ${t.player_action}\nNarration: ${t.narrative.slice(0, 420)}`).join("\n\n");
    const data = await chatJSON(
      "You are the narrator-engine of an interactive fiction game. Reply with ONLY valid JSON. The game server has already rolled the dice — narrate an outcome consistent with the roll. Never mention dice, DCs, or JSON.",
      `World: "${bible.title}" — ${bible.tagline}
Era: ${bible.era}
World rules: ${bible.rules.join(" / ")}
Current place: ${place.name} (${place.type}, danger ${place.danger}/3) — ${place.desc}
People here: ${hereChars.length ? hereChars.map((c) => `${c.name}, ${c.role} (${c.personality})`).join("; ") : "nobody obvious"}
Player character: ${state.heroName}, a ${state.archetype}. HP ${state.hp}/${state.maxHp}, gold ${state.gold}, level ${state.level}. Inventory: ${state.inventory.map((i) => i.name).join(", ") || "empty"}.
Story so far (summary): ${summary || "(just begun)"}
Recent turns:
${recent || "(none yet)"}

Player action: "${action}"
Server dice result: ${roll.label} (stat ${roll.stat}, natural d20 ${roll.d20}). Tier: "${roll.tier}".

Reply with JSON:
{
 "narrative": string (2-4 paragraphs, second person, vivid, ends on a hook),
 "choices": [{ "text": string, "hint": string, "risk": "low|medium|high", "stat": "vigor|wits|charm", "travelTo": placeId-or-null }] (exactly 3; include one travel option using a valid place id from: ${bible.places.map((p) => p.id).join(", ")}),
 "delta": {
   "hpDelta": number -25..25 (negative on failure in dangerous places, 0 on calm success),
   "xpDelta": number 0..50 (scale with tier),
   "goldDelta": number -100..100,
   "addItems": [{ "id": bible-item-id or null, "name": string }] (max 2, only if genuinely found; prefer existing ids: ${bible.items.map((i) => i.id).join(", ")}),
   "removeItemIds": [ids the player plausibly used up],
   "setFlags": { "key": "value" },
   "relationships": { "characterId": -2..2 },
   "locationId": "placeId only if the action clearly travels there, else null"
 }
}`,
      { temperature: 0.9, timeoutMs: 75_000 }
    );
    if (!data.narrative || typeof data.narrative !== "string" || data.narrative.trim().length < 40) throw new Error("Narrative too short");
    const choices = sanitizeChoices(data.choices, bible);
    if (choices.length === 0) throw new Error("No valid choices");
    while (choices.length < 3) choices.push(fallback().choices[choices.length]);
    return {
      narrative: data.narrative.trim().slice(0, 4000),
      choices,
      delta: data.delta && typeof data.delta === "object" ? data.delta : {},
      engine: "llm",
    };
  } catch (err) {
    console.warn(`[ai] narration fell back: ${err.message}`);
    return fallback();
  }
}

export async function summarizeChapter({ prevSummary, turns }) {
  const text = turns.map((t) => `- [${t.player_action}] → ${t.narrative.slice(0, 300)}`).join("\n");
  if (PROVIDER === "fallback") return fallbackSummary(prevSummary, turns.map((t) => t.narrative.slice(0, 120)));
  try {
    const out = await chat(
      [{ role: "system", content: "You summarize interactive fiction. Reply with a concise paragraph (max 130 words) in third person covering plot beats, relationships and open threads. No markdown." },
       { role: "user", content: `Previous summary: ${prevSummary || "(none)"}\n\nNew turns:\n${text}` }],
      { temperature: 0.4, timeoutMs: 45_000, maxTokens: 500 }
    );
    return out.trim().slice(0, 1500) || fallbackSummary(prevSummary, turns.map((t) => t.narrative.slice(0, 120)));
  } catch {
    return fallbackSummary(prevSummary, turns.map((t) => t.narrative.slice(0, 120)));
  }
}
