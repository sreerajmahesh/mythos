// End-to-end API tests against a throwaway DB with the offline AI engine
// (deterministic, fast). Run: npm test
import { test, before, after } from "node:test";
import assert from "node:assert/strict";
import fs from "node:fs";
import os from "node:os";
import path from "node:path";

const tmpDir = fs.mkdtempSync(path.join(os.tmpdir(), "mythos-test-"));
process.env.DB_PATH = path.join(tmpDir, "test.db");
process.env.AI_PROVIDER = "fallback";
process.env.JWT_SECRET = "test-secret-for-unit-tests";
process.env.COOKIE_SECURE = "0";

const app = (await import("../src/index.js")).default;
const rules = await import("../src/rules.js");

let server;
let base;
let cookie = "";
let worldId;
let forkUserCookie = "";

before(async () => {
  server = app.listen(0, "127.0.0.1");
  await new Promise((r) => server.once("listening", r));
  base = `http://127.0.0.1:${server.address().port}`;
});
after(async () => {
  await new Promise((r) => server.close(r));
  fs.rmSync(tmpDir, { recursive: true, force: true });
});

async function req(method, pathName, { body, cookie: c } = {}) {
  const res = await fetch(base + pathName, {
    method,
    headers: { "Content-Type": "application/json", ...(c ? { Cookie: c } : {}) },
    body: body !== undefined ? JSON.stringify(body) : undefined,
  });
  const text = await res.text();
  let json = null;
  try { json = JSON.parse(text); } catch { /* SSE */ }
  return { status: res.status, json, text, setCookie: res.headers.get("set-cookie") || "" };
}
function parseSSE(text) {
  const events = [];
  for (const chunk of text.split("\n\n")) {
    let ev = "message", data = "";
    for (const line of chunk.split("\n")) {
      if (line.startsWith("event:")) ev = line.slice(6).trim();
      if (line.startsWith("data:")) data += line.slice(5).trim();
    }
    if (data) { try { events.push({ event: ev, data: JSON.parse(data) }); } catch { /* ignore */ } }
  }
  return events;
}

test("health reports fallback provider", async () => {
  const r = await req("GET", "/api/health");
  assert.equal(r.status, 200);
  assert.equal(r.json.ok, true);
  assert.equal(r.json.ai.provider, "fallback");
});

test("register validates input, then succeeds and sets a session cookie", async () => {
  const bad = await req("POST", "/api/auth/register", { body: { email: "nope", password: "short", displayName: "X" } });
  assert.equal(bad.status, 400);

  const ok = await req("POST", "/api/auth/register", {
    body: { email: "tester@mythos.test", password: "password123", displayName: "Tester" },
  });
  assert.equal(ok.status, 201);
  assert.match(ok.setCookie, /mythos_token=/);
  assert.match(ok.setCookie, /HttpOnly/);
  cookie = ok.setCookie.split(";")[0];

  const dup = await req("POST", "/api/auth/register", {
    body: { email: "tester@mythos.test", password: "password123", displayName: "Tester" },
  });
  assert.equal(dup.status, 409);
});

test("me works with cookie; a tampered token is rejected", async () => {
  const me = await req("GET", "/api/auth/me", { cookie });
  assert.equal(me.status, 200);
  assert.equal(me.json.user.email, "tester@mythos.test");

  const tampered = cookie.slice(0, -3) + "xxx";
  const bad = await req("GET", "/api/auth/me", { cookie: tampered });
  assert.equal(bad.status, 401);
});

test("wrong password is rejected; protected routes require auth", async () => {
  const bad = await req("POST", "/api/auth/login", { body: { email: "tester@mythos.test", password: "wrongwrong" } });
  assert.equal(bad.status, 401);
  const unauth = await req("GET", "/api/worlds");
  assert.equal(unauth.status, 401);
});

test("create world via SSE produces a valid bible + opening turn", async () => {
  const r = await req("POST", "/api/worlds", {
    cookie,
    body: { genre: "Fantasy", tone: "Cinematic & grim", seed: "A flooded kingdom where the tide brings back what it takes", heroName: "Tester", archetype: "knight" },
  });
  assert.equal(r.status, 200);
  const events = parseSSE(r.text);
  const done = events.find((e) => e.event === "done");
  assert.ok(done, "expected a done event");
  assert.equal(done.data.engine, "fallback");
  worldId = done.data.world.id;
  assert.ok(done.data.world.bible.places.length >= 3);
  assert.ok(done.data.world.bible.characters.length >= 1);
  assert.equal(done.data.game.state.heroName, "Tester");
  assert.equal(done.data.game.state.archetype, "knight");

  const turns = await req("GET", `/api/games/${worldId}/turns`, { cookie });
  assert.equal(turns.status, 200);
  assert.equal(turns.json.length, 1);
  assert.ok(turns.json[0].narrative.length > 20);
  assert.equal((turns.json[0].choices || []).length, 3);
});

test("playing a choice turn rolls server-side and persists state", async () => {
  const r = await req("POST", `/api/story/${worldId}/turn`, { cookie, body: { choiceIndex: 0 } });
  assert.equal(r.status, 200);
  const events = parseSSE(r.text);
  const done = events.find((e) => e.event === "done");
  assert.ok(done, JSON.stringify(events));
  assert.ok(done.data.turn.narrative.length > 40);
  assert.ok(done.data.turn.roll && done.data.turn.roll.d20 >= 1 && done.data.turn.roll.d20 <= 20);
  assert.ok(done.data.state.hp <= done.data.state.maxHp);
  assert.ok(done.data.state.hp >= 0);

  const turns = await req("GET", `/api/games/${worldId}/turns`, { cookie });
  assert.equal(turns.json.length, 2);
});

test("out-of-range choice index is rejected before any dice roll", async () => {
  const r = await req("POST", `/api/story/${worldId}/turn`, { cookie, body: { choiceIndex: 9 } });
  assert.equal(r.status, 400);
});

test("fallback turns do not spend storyteller energy", async () => {
  const me = await req("GET", "/api/auth/me", { cookie });
  assert.equal(me.json.user.energy, 30);
});

test("gallery lists seeded published worlds; a second user can fork one", async () => {
  const gallery = await req("GET", "/api/gallery");
  assert.equal(gallery.status, 200);
  assert.ok(gallery.json.length >= 2);
  const coast = gallery.json.find((w) => w.bible?.title === "The Shattered Coast");
  assert.ok(coast, "seeded Shattered Coast missing from gallery");

  const reg = await req("POST", "/api/auth/register", {
    body: { email: "forker@mythos.test", password: "password123", displayName: "Forker" },
  });
  assert.equal(reg.status, 201);
  forkUserCookie = reg.setCookie.split(";")[0];

  const forked = await req("POST", `/api/worlds/${coast.id}/fork`, {
    cookie: forkUserCookie,
    body: { heroName: "Fork Hero", archetype: "rogue" },
  });
  assert.equal(forked.status, 201);
  assert.notEqual(forked.json.world.id, coast.id);
  assert.equal(forked.json.game.state.heroName, "Fork Hero");
  assert.equal(forked.json.game.state.locationId, coast.bible.opening.locationId);
});

test("unit: sanitizeDelta clamps and drops bogus LLM suggestions", () => {
  const bible = rules.normalizeBible({
    title: "T", places: [
      { name: "Alpha", danger: 1, x: 10, y: 10 }, { name: "Beta", danger: 2, x: 50, y: 50 }, { name: "Gamma", danger: 0, x: 90, y: 90 },
    ],
    items: [{ name: "Key", kind: "key", rarity: "common" }],
    characters: [{ name: "Npc One" }],
    opening: { locationName: "Alpha", narrative: "go" },
  });
  // normalize assigns ids from names
  const state = { hp: 50, maxHp: 100, xp: 0, level: 1, gold: 10, inventory: [], flags: {}, relationships: {}, locationId: "alpha", dead: false, stats: { vigor: 1, wits: 1, charm: 1 } };
  const delta = rules.sanitizeDelta({
    hpDelta: -999, xpDelta: 9999, goldDelta: 9999,
    addItems: [{ id: "does-not-exist" }, { name: "Mystery Relic", kind: "artifact" }],
    removeItemIds: ["not-owned"],
    locationId: "nowhere-real",
    relationships: { "npc-one": 99, "ghost-char": 1 },
    setFlags: { ok: true, bad: { nested: true } },
  }, state, bible);
  assert.equal(delta.hpDelta, -25);
  assert.equal(delta.xpDelta, 60);
  assert.equal(delta.goldDelta, 150);
  assert.equal(delta.addItems.length, 1); // bogus id w/o name dropped; named item kept
  assert.equal(delta.addItems[0].name, "Mystery Relic");
  assert.equal(delta.removeItemIds.length, 0);
  assert.equal(delta.locationId, null);
  assert.equal(delta.relationships["npc-one"], 2);
  assert.equal(delta.relationships["ghost-char"], undefined);
  assert.equal(delta.setFlags.ok, true);
  assert.equal(delta.setFlags.bad, undefined);
});

test("unit: applyDelta levels up and detects death", () => {
  const base = { hp: 90, maxHp: 100, xp: 90, level: 1, gold: 0, inventory: [], flags: {}, relationships: {}, locationId: "x", dead: false, stats: { vigor: 1, wits: 1, charm: 1 } };
  const leveled = rules.applyDelta(base, { hpDelta: 0, xpDelta: 20, goldDelta: 5, addItems: [], removeItemIds: [], setFlags: {}, relationships: {}, locationId: null });
  assert.equal(leveled.level, 2);
  assert.equal(leveled.maxHp, 115);
  const dead = rules.applyDelta(base, { hpDelta: -25, xpDelta: 0, goldDelta: 0, addItems: [], removeItemIds: [], setFlags: {}, relationships: {}, locationId: null });
  assert.equal(dead.hp, 65);
  const trulyDead = rules.applyDelta({ ...base, hp: 10 }, { hpDelta: -25, xpDelta: 0, goldDelta: 0, addItems: [], removeItemIds: [], setFlags: {}, relationships: {}, locationId: null });
  assert.equal(trulyDead.dead, true);
});

test("unit: normalizeBible rejects worlds with fewer than 3 places", () => {
  assert.throws(() => rules.normalizeBible({ places: [{ name: "Only" }] }), /at least 3 places/);
});
