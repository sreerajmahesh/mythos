# ✦ Mythos — AI Living-Story Engine

**Describe a place in one sentence. Step inside it.**

Mythos forges a world from your seed idea (AI invents its places, factions,
people, rules and opening scene), then lets you *live* in it: a game server
rolls your dice, a language-model storyteller narrates the outcome, and your
health, gold, inventory, level and relationships genuinely change — validated
server-side on every turn.

## Demo account

| Email | Password |
|---|---|
| `demo@mythos.app` | `demo1234` |

Or click **“One-click demo”** on the landing page. The demo account ships with
two published worlds (The Shattered Coast, Neon Requiem) plus worlds forged
live by the LLM and the offline engine.

## How a turn works (the interesting part)

```
player picks a choice / types an action
        │
        ▼
SERVER rolls d20 + stat vs DC ──► tier: critical / success / mixed / failure
        │                            (the narrator never decides the outcome)
        ▼
LLM narrates that exact outcome   (world bible + rolling chronicle + last turns)
        │
        ▼
LLM suggests a state delta ──► sanitizeDelta(): clamps HP/XP/gold,
        │                        allowlists items/places/characters,
        │                        drops everything else
        ▼
applied, persisted (SQLite) ──► choices for the next turn are stored
                                 server-side; clients only send an index
```

Every 6 turns a **chronicler** summarises the tale into a rolling summary that
feeds future narration — so a 60-turn adventure still remembers its beginning.

## Features

- **Real auth** — scrypt password hashing, HS256 session tokens in httpOnly
  cookies, rate-limited login/register, profile + password change
- **Worldforge** — genre/tone/seed → structured world bible (SSE progress),
  with an interactive SVG map (places, danger ratings, routes)
- **Story engine** — server-side dice with stat bonuses (Vigor/Wits/Charm),
  archetypes (Wanderer/Acolyte/Rogue/Knight), levels, inventory with rarity,
  relationships, death & restart, free-text actions *or* choices
- **Gallery** — publish worlds; other accounts fork a copy and play their own
  telling of the same map
- **Storyteller energy** — 30 AI turns/day per account (refills daily);
  offline-engine turns are free and unlimited
- **AI provider layer** — Pollinations (free, no key) by default, OpenAI when
  `OPENAI_API_KEY` is set, and a seeded offline fallback engine underneath
  everything. LLM JSON is brace-balance extracted, self-repair retried, and
  every field sanitised before use. Pollinations' free tier allows ~1 reply
  per 45s per IP; the server waits out its retry-after window and otherwise
  degrades gracefully to the offline storyteller.

## Stack

- **Client:** React 18 + Vite + react-router (custom CSS design system)
- **Server:** Node 24 + Express, SSE streaming for generation/story turns
- **DB:** SQLite via built-in `node:sqlite` (users, worlds, games, turns)
- **Auth:** scrypt + hand-rolled HS256 JWT (no auth dependency)
- **Validation:** zod on every API boundary; hand-rolled delta sanitiser

## Run it

```bash
npm install
npm run build        # build the client into dist/
npm start            # API + client on http://localhost:3001
```

Dev mode (hot client + watched server):

```bash
npm run dev:server   # terminal 1 — API on :3001
npm run dev:client   # terminal 2 — Vite on :5173 (proxies /api)
```

Tests (auth, world creation, story turns, tamper resistance, delta
sanitisation, forking — against a throwaway DB):

```bash
npm test             # 12 tests, node:test
```

## Deploy

```bash
docker build -t mythos .
docker run -p 8080:8080 -e JWT_SECRET=$(openssl rand -hex 32) \
  -e AI_PROVIDER=pollinations -v mythos-data:/app/data mythos
# → http://localhost:8080  (put any Node host / Fly / Render behind it)
```

## Configuration (`.env`, see `.env.example`)

| Variable | Default | Purpose |
|---|---|---|
| `PORT` | `3001` | listen port |
| `JWT_SECRET` | dev-generated in `.secrets/` | session signing secret — **set this in production** |
| `COOKIE_SECURE` | `0` | set `1` behind HTTPS |
| `AI_PROVIDER` | `pollinations` | `pollinations` \| `openai` \| `fallback` |
| `POLLINATIONS_MODEL` | `openai-fast` | free-tier model |
| `OPENAI_API_KEY` / `OPENAI_MODEL` | — / `gpt-4o-mini` | use OpenAI instead |
| `DB_PATH` | `./data/mythos.db` | SQLite file |

## Project structure

```
src/                  React client (pages: Landing, Dashboard, CreateWorld,
                      WorldPage [story/map/journal], Gallery, Profile)
server/src/
  index.js            Express app, static client, security headers
  routes.js           REST + SSE API (auth, worlds, gallery, story turns)
  rules.js            archetypes, server dice, delta sanitiser, bible normaliser
  ai.js               provider layer (pollinations/openai) + JSON repair
  fallback.js         offline seeded world/story generator
  auth.js             scrypt + HS256 tokens + cookies
  db.js               SQLite schema
  seed.js             demo account + two published worlds
server/test/          node:test end-to-end + unit tests
```
