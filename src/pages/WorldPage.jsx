import React, { useCallback, useEffect, useRef, useState } from "react";
import { Link, useNavigate, useParams, useLocation } from "react-router-dom";
import { api, apiSSE } from "../api.js";
import { useAuth } from "../auth.jsx";
import { ARCHETYPE_META, ITEM_ICONS, RARITY_COLORS } from "../components/meta.js";

const RISK_LABEL = { low: "Safer path", medium: "Fair risk", high: "Dangerous" };

function Typewriter({ text }) {
  const [n, setN] = useState(0);
  useEffect(() => {
    setN(0);
    const id = setInterval(() => {
      setN((v) => {
        if (v >= text.length) { clearInterval(id); return v; }
        return Math.min(text.length, v + 4);
      });
    }, 11);
    return () => clearInterval(id);
  }, [text]);
  const shown = text.slice(0, n);
  return (
    <>
      {shown.split("\n\n").map((para, i) => <p key={i} className="narr-para">{para}</p>)}
      {n < text.length && <span className="caret">▍</span>}
    </>
  );
}

function RollChip({ roll, big }) {
  if (!roll) return null;
  const tierClass = roll.tier.includes("critical") ? "crit" : roll.tier === "success" ? "good" : roll.tier === "mixed" ? "mixed" : "bad";
  return (
    <span className={`roll-chip ${tierClass} ${big ? "big" : ""}`}>
      🎲 d20 <strong>{roll.d20}</strong> + {roll.bonus} ({roll.stat}) = <strong>{roll.total}</strong> vs DC {roll.dc} · {roll.tier}
    </span>
  );
}

function deltaChips(delta) {
  if (!delta) return [];
  const chips = [];
  if (delta.hpDelta) chips.push({ cls: delta.hpDelta > 0 ? "pos" : "neg", text: `${delta.hpDelta > 0 ? "+" : ""}${delta.hpDelta} HP` });
  if (delta.xpDelta) chips.push({ cls: "pos", text: `+${delta.xpDelta} XP` });
  if (delta.goldDelta) chips.push({ cls: delta.goldDelta > 0 ? "pos" : "neg", text: `${delta.goldDelta > 0 ? "+" : ""}${delta.goldDelta} gold` });
  for (const it of delta.addItems || []) chips.push({ cls: "item", text: `✦ found ${it.name}` });
  for (const id of delta.removeItemIds || []) chips.push({ cls: "neg", text: `− used ${id.replace(/-/g, " ")}` });
  if (delta.locationId) chips.push({ cls: "item", text: `→ ${delta.locationId.replace(/-/g, " ")}` });
  return chips;
}

function WorldMap({ bible, currentId, onPlaceClick, interactive = true }) {
  const places = bible.places || [];
  const routes = [];
  const seen = new Set();
  for (const p of places) {
    let best = null, bestD = Infinity;
    for (const o of places) {
      if (o.id === p.id) continue;
      const d = (o.x - p.x) ** 2 + (o.y - p.y) ** 2;
      if (d < bestD) { bestD = d; best = o; }
    }
    if (best) {
      const key = [p.id, best.id].sort().join("|");
      if (!seen.has(key)) { seen.add(key); routes.push([p, best]); }
    }
  }
  return (
    <svg className="world-map" viewBox="0 0 800 500" role="img" aria-label="World map">
      <defs>
        <radialGradient id="mapGlow" cx="50%" cy="45%" r="75%">
          <stop offset="0%" stopColor={`hsl(${bible.hue} 60% 22%)`} />
          <stop offset="70%" stopColor="hsl(260 30% 13%)" />
          <stop offset="100%" stopColor="hsl(260 35% 9%)" />
        </radialGradient>
      </defs>
      <rect width="800" height="500" fill="url(#mapGlow)" rx="16" />
      {Array.from({ length: 5 }, (_, i) => (
        <circle key={i} cx="400" cy="250" r={70 + i * 85} fill="none" stroke="rgba(232,220,195,0.05)" strokeWidth="1.5" />
      ))}
      {routes.map(([a, b], i) => (
        <line key={i} x1={a.x * 8} y1={a.y * 5} x2={b.x * 8} y2={b.y * 5}
          stroke="rgba(217,164,65,0.35)" strokeWidth="1.6" strokeDasharray="7 7" />
      ))}
      {places.map((p) => {
        const current = p.id === currentId;
        return (
          <g key={p.id} className={`map-node ${current ? "current" : ""} ${interactive ? "clickable" : ""}`}
            onClick={() => interactive && onPlaceClick?.(p)}>
            {current && <circle className="map-pulse" cx={p.x * 8} cy={p.y * 5} r="17" fill="none" stroke="#d9a441" strokeWidth="2" />}
            <circle cx={p.x * 8} cy={p.y * 5} r={current ? 11 : 8}
              fill={current ? "#d9a441" : `hsl(${bible.hue} 65% 55%)`}
              stroke="rgba(4,6,16,.85)" strokeWidth="2" />
            <text x={p.x * 8} y={p.y * 5 - 17} textAnchor="middle" className="map-label">{p.name}</text>
          </g>
        );
      })}
    </svg>
  );
}

function Bar({ value, max, cls }) {
  const pct = Math.min(100, Math.max(0, (value / Math.max(1, max)) * 100));
  return <div className={`bar ${cls || ""}`}><i style={{ width: pct + "%" }} /></div>;
}

export default function WorldPage() {
  const { id } = useParams();
  const navigate = useNavigate();
  const location = useLocation();
  const { user, refresh } = useAuth();
  const [world, setWorld] = useState(null);
  const [state, setState] = useState(null);
  const [summary, setSummary] = useState("");
  const [turns, setTurns] = useState([]);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState("");
  const [tab, setTab] = useState("story");
  const [busy, setBusy] = useState(false);
  const [stageMsg, setStageMsg] = useState("");
  const [liveRoll, setLiveRoll] = useState(null);
  const [actionText, setActionText] = useState("");
  const [diceRolling, setDiceRolling] = useState(false);
  const [confirmReset, setConfirmReset] = useState(false);
  const [freshEngine] = useState(location.state?.engine || "");
  const streamEndRef = useRef(null);
  const [forkHero, setForkHero] = useState("");

  const load = useCallback(async () => {
    setLoading(true);
    try {
      const w = await api(`/worlds/${id}`);
      setWorld(w);
      if (w.game) {
        setState(w.game.state);
        setSummary(w.game.summary || "");
        const t = await api(`/games/${id}/turns`).catch(() => []);
        setTurns(t);
      }
    } catch (e) { setError(e.message); }
    finally { setLoading(false); }
  }, [id]);

  useEffect(() => { load(); }, [load]);

  const scrollToBottom = () => setTimeout(() => streamEndRef.current?.scrollIntoView({ behavior: "smooth", block: "end" }), 80);

  const sendTurn = async (payload) => {
    setBusy(true); setError(""); setLiveRoll(null); setStageMsg("Casting the lot…"); setDiceRolling(true);
    try {
      await apiSSE(`/story/${id}/turn`, payload, (event, data) => {
        if (event === "stage") {
          if (data.stage === "rolled") { setLiveRoll(data.roll); setDiceRolling(false); setStageMsg("The dice have spoken — the storyteller writes…"); }
          else setStageMsg(data.message || "Composing…");
        } else if (event === "done") {
          setTurns((ts) => [...ts, data.turn]);
          setState(data.state);
          setSummary(data.summary || "");
          setStageMsg("");
          refresh();
          scrollToBottom();
        } else if (event === "error") {
          throw new Error(data.error || "The storyteller stumbled.");
        }
      });
    } catch (e) {
      setError(e.message);
      setStageMsg("");
    } finally {
      setBusy(false); setDiceRolling(false);
    }
  };

  const submitAction = (e) => {
    e.preventDefault();
    const text = actionText.trim();
    if (!text || busy) return;
    setActionText("");
    sendTurn({ action: text });
  };

  const resetStory = async () => {
    try {
      await api(`/games/${id}/reset`, { method: "POST", body: {} });
      setConfirmReset(false);
      await load();
    } catch (e) { setError(e.message); }
  };

  const forkHere = async () => {
    try {
      const data = await api(`/worlds/${id}/fork`, { method: "POST", body: { heroName: forkHero.trim() || "Nameless One", archetype: state?.archetype || "wanderer" } });
      navigate(`/app/w/${data.world.id}`);
    } catch (e) { setError(e.message); }
  };

  const travelTo = (place) => {
    if (!state || state.locationId === place.id) return;
    setTab("story");
    sendTurn({ action: `Travel to ${place.name}` });
  };

  if (loading) return <div className="page"><div className="empty-state"><div className="loader-rune">✦</div><p>Unrolling the maps…</p></div></div>;
  if (error && !world) return <div className="page"><div className="error-box">{error}</div><Link className="btn btn-outline" to="/app">← Back to your worlds</Link></div>;
  if (!world) return null;

  const bible = world.bible || {};
  const arch = ARCHETYPE_META[state?.archetype] || ARCHETYPE_META.wanderer;
  const place = bible.places?.find((p) => p.id === state?.locationId);
  const latest = turns[turns.length - 1];
  const hpPct = state ? (state.hp / state.maxHp) * 100 : 100;

  return (
    <div className="page world-page">
      <div className="wp-head">
        <Link className="back-link" to={world.mine ? "/app" : "/app/gallery"}>← {world.mine ? "My Worlds" : "Gallery"}</Link>
        <div className="wp-title-row">
          <div>
            <h1>{bible.title || world.title}</h1>
            <p className="wp-tag">{bible.tagline}</p>
            <div className="chip-row left">
              <span className="chip static">{world.genre}</span>
              {bible.era && <span className="chip static">{bible.era}</span>}
              {world.mine
                ? <span className={`chip static ${world.published ? "on" : ""}`}>{world.published ? "● Published" : "○ Private"}</span>
                : <span className="chip static">by {world.ownerName}</span>}
              {world.forkedFrom && <span className="chip static">forked tale</span>}
            </div>
          </div>
          {world.mine && (
            <div className="row-gap">
              {confirmReset ? (
                <>
                  <button className="btn btn-danger btn-sm" onClick={resetStory}>Really restart?</button>
                  <button className="btn btn-outline btn-sm" onClick={() => setConfirmReset(false)}>Keep tale</button>
                </>
              ) : (
                <button className="btn btn-outline btn-sm" onClick={() => setConfirmReset(true)}>↺ Restart story</button>
              )}
            </div>
          )}
        </div>
        {freshEngine && <div className="ok-box">✦ This world was forged by {freshEngine === "llm" ? "a language model" : "the offline worldforge"}.</div>}
      </div>

      <div className="tabs">
        <button className={tab === "story" ? "active" : ""} onClick={() => setTab("story")}>📖 Story {state ? `· turn ${turns.length}` : ""}</button>
        <button className={tab === "overview" ? "active" : ""} onClick={() => setTab("overview")}>🗺️ World Overview</button>
        <button className={tab === "journal" ? "active" : ""} onClick={() => setTab("journal")}>📜 Journal</button>
      </div>

      {error && <div className="error-box">{error}</div>}

      {tab === "story" && !state && (
        <div className="card form-card fork-card">
          <h3>You haven't taken a role in this world yet.</h3>
          <p className="muted">Fork a copy to play it as your own telling — the original stays untouched.</p>
          <label className="field">Hero name
            <input className="input" value={forkHero} onChange={(e) => setForkHero(e.target.value)} placeholder="e.g. Wren Halloway" maxLength={40} />
          </label>
          <button className="btn btn-gold" onClick={forkHere}>✦ Begin my telling</button>
          <p className="tiny muted">Signed in as {user?.email}.</p>
        </div>
      )}

      {tab === "story" && state && (
        <div className="story-layout">
          {/* ── Hero panel ── */}
          <aside className="panel hero-panel">
            <div className="hero-id">
              <span className="hero-avatar">{arch.icon}</span>
              <div>
                <strong>{state.heroName}</strong>
                <small>{arch.label} · Level {state.level}</small>
              </div>
            </div>
            <div className="hero-stat">
              <span>Health</span><strong className={hpPct <= 30 ? "danger-text" : ""}>{state.hp} / {state.maxHp}</strong>
            </div>
            <Bar value={state.hp} max={state.maxHp} cls={hpPct <= 30 ? "low" : ""} />
            <div className="hero-stat">
              <span>Experience</span><strong>{state.xp} XP</strong>
            </div>
            <Bar value={state.xp % 100} max={100} cls="xp" />
            <div className="hero-facts">
              <span>🪙 <strong>{state.gold}</strong> gold</span>
              <span>📅 Day {state.day} · {state.phase}</span>
              <span>📍 {place?.name || state.locationId}</span>
            </div>
            <div className="hero-stats">
              <span>💪 Vigor <i>{"●".repeat(state.stats.vigor)}{"○".repeat(3 - state.stats.vigor)}</i></span>
              <span>🧠 Wits <i>{"●".repeat(state.stats.wits)}{"○".repeat(3 - state.stats.wits)}</i></span>
              <span>💬 Charm <i>{"●".repeat(state.stats.charm)}{"○".repeat(3 - state.stats.charm)}</i></span>
            </div>
            <h4 className="panel-title">🎒 Inventory</h4>
            {state.inventory.length === 0
              ? <p className="muted tiny">Empty-handed. The road provides — eventually.</p>
              : (
                <ul className="inv-list">
                  {state.inventory.map((it) => (
                    <li key={it.id}>
                      <span className="inv-icon">{ITEM_ICONS[it.kind] || "🎒"}</span>
                      <span className="inv-name">{it.name}{it.qty > 1 ? ` ×${it.qty}` : ""}</span>
                      <span className="inv-rarity" style={{ color: RARITY_COLORS[it.rarity] || "#a8b3c7" }}>{it.rarity}</span>
                    </li>
                  ))}
                </ul>
              )}
            {state.dead && (
              <div className="dead-box">
                <strong>☠ {state.heroName} has fallen.</strong>
                <p>Every legend can be begun again.</p>
                <button className="btn btn-gold btn-sm" onClick={resetStory}>↺ Begin anew</button>
              </div>
            )}
          </aside>

          {/* ── Narrative stream ── */}
          <section className="panel narr-panel">
            <div className="narr-stream">
              {turns.map((t, i) => {
                const isLatest = i === turns.length - 1;
                return (
                  <article key={t.idx} className={`turn-block ${isLatest ? "latest" : ""}`}>
                    {t.roll && <RollChip roll={t.roll} big={isLatest} />}
                    {t.playerAction && t.idx > 0 && <p className="turn-action">“{t.playerAction}”</p>}
                    <div className="narrative-text">
                      {isLatest && !busy ? <Typewriter text={t.narrative} /> : t.narrative.split("\n\n").map((p, j) => <p key={j} className="narr-para">{p}</p>)}
                    </div>
                    {isLatest && t.delta && (
                      <div className="delta-row">
                        {deltaChips(t.delta).map((c, j) => <span key={j} className={`dchip ${c.cls}`}>{c.text}</span>)}
                        {t.engine && <span className={`engine-sm ${t.engine}`}>{t.engine === "llm" ? "✍️ AI narrator" : t.engine === "fallback" ? "🔥 offline" : "📖"}</span>}
                      </div>
                    )}
                  </article>
                );
              })}
              {busy && (
                <div className="dice-box">
                  <span className={`dice ${diceRolling ? "rolling" : ""}`}>{diceRolling ? "🎲" : liveRoll ? `⚄ ${liveRoll.d20}` : "🎲"}</span>
                  <div>
                    {liveRoll && <RollChip roll={liveRoll} />}
                    <p className="muted">{stageMsg}</p>
                  </div>
                </div>
              )}
              <div ref={streamEndRef} />
            </div>

            {!state.dead && latest && (
              <div className="choices">
                {(latest.choices || []).map((c, i) => (
                  <button key={i} className="choice-btn" disabled={busy} onClick={() => sendTurn({ choiceIndex: i })}>
                    <span className={`risk-dot ${c.risk || "medium"}`} title={RISK_LABEL[c.risk] || ""} />
                    <span className="choice-main">
                      <strong>{c.text}</strong>
                      {c.hint && <small>{c.hint}</small>}
                    </span>
                    <span className="choice-risk">{RISK_LABEL[c.risk] || ""}</span>
                  </button>
                ))}
              </div>
            )}

            {!state.dead && (
              <form className="action-bar" onSubmit={submitAction}>
                <input className="input" value={actionText} onChange={(e) => setActionText(e.target.value)}
                  placeholder="…or type any action: “Search the abbey”, “Talk to Captain Wren”, “Climb the cliffs”" maxLength={600} disabled={busy} />
                <button className="btn btn-gold" type="submit" disabled={busy || !actionText.trim()}>Act ✦</button>
              </form>
            )}
            <p className="tiny muted center">
              ⚡ {user?.energy ?? "—"} energy left today · AI turns cost 1, offline turns are free · the dice are rolled on the server, never by the narrator.
            </p>
          </section>

          {/* ── Chronicle + map ── */}
          <aside className="side-stack">
            <div className="panel">
              <h4 className="panel-title">🗺️ {place?.name || "Somewhere"}</h4>
              <WorldMap bible={bible} currentId={state.locationId} onPlaceClick={travelTo} />
              <p className="tiny muted center">Tap a place to travel there.</p>
            </div>
            <div className="panel">
              <h4 className="panel-title">📜 The Chronicle</h4>
              {summary
                ? <p className="chronicle-text">{summary}</p>
                : <p className="muted tiny">The chronicler will summarize this tale every sixth turn, so the story remembers itself.</p>}
            </div>
          </aside>
        </div>
      )}

      {tab === "overview" && (
        <div className="overview-grid">
          <div className="panel span2">
            <h3 className="panel-title big">🗺️ Chart of {bible.title}</h3>
            <WorldMap bible={bible} currentId={state?.locationId} onPlaceClick={travelTo} />
            <p className="tiny muted">{state ? "Tap a place to travel there in your story." : "Fork this world to travel it yourself."}</p>
          </div>
          <div className="panel">
            <h4 className="panel-title">About this world</h4>
            {(bible.overview || "").split("\n\n").map((p, i) => <p key={i} className="overview-p">{p}</p>)}
            {bible.rules?.length > 0 && (
              <>
                <h4 className="panel-title">⚖️ Laws of this place</h4>
                <ul className="rules-list">{bible.rules.map((r, i) => <li key={i}>{r}</li>)}</ul>
              </>
            )}
          </div>
          <div className="panel">
            <h4 className="panel-title">📍 Places</h4>
            <ul className="place-list">
              {(bible.places || []).map((p) => (
                <li key={p.id} className={p.id === state?.locationId ? "current" : ""}>
                  <div className="place-row-main">
                    <strong>{p.name}</strong>
                    <span className="chip static sm">{p.type}</span>
                    <span className="danger-skulls" title={`Danger ${p.danger}/3`}>{"💀".repeat(p.danger) || "🕊️"}</span>
                  </div>
                  <p>{p.desc}</p>
                  {state && p.id !== state.locationId && (
                    <button className="btn btn-outline btn-sm" disabled={busy} onClick={() => travelTo(p)}>Travel here →</button>
                  )}
                  {p.id === state?.locationId && <span className="here-tag">You are here</span>}
                </li>
              ))}
            </ul>
          </div>
          <div className="panel">
            <h4 className="panel-title">⚔️ Factions</h4>
            {(bible.factions || []).map((f) => (
              <div key={f.id} className="mini-card">
                <strong>{f.name}</strong> <span className="chip static sm">{f.stance}</span>
                <p>{f.goal}</p>
              </div>
            ))}
            <h4 className="panel-title">🎒 Known things</h4>
            <ul className="item-comp">
              {(bible.items || []).map((it) => (
                <li key={it.id}>
                  <span>{ITEM_ICONS[it.kind] || "🎒"} <strong>{it.name}</strong></span>
                  <span className="chip static sm" style={{ color: RARITY_COLORS[it.rarity] }}>{it.rarity} · {it.kind}</span>
                  <p>{it.desc}</p>
                </li>
              ))}
            </ul>
          </div>
          <div className="panel">
            <h4 className="panel-title">🎭 People of note</h4>
            {(bible.characters || []).map((c) => {
              const rel = state?.relationships?.[c.id] ?? null;
              const at = bible.places?.find((p) => p.id === c.locationId);
              return (
                <div key={c.id} className="mini-card char-card">
                  <div className="char-head">
                    <strong>{c.name}</strong>
                    <span className="chip static sm">{c.disposition}</span>
                  </div>
                  <p className="char-role">{c.role}{at ? ` · at ${at.name}` : ""}</p>
                  <p>{c.personality}</p>
                  <p className="char-goal">Seeks: {c.goal}</p>
                  {rel !== null && (
                    <p className="rel-meter" title={`Relationship: ${rel}`}>
                      {rel > 0 ? "♥".repeat(Math.min(5, rel)) : rel < 0 ? "💔".repeat(Math.min(5, -rel)) : "○ neutral"}
                      {rel !== 0 && <small> ({rel > 0 ? "+" : ""}{rel})</small>}
                    </p>
                  )}
                </div>
              );
            })}
          </div>
        </div>
      )}

      {tab === "journal" && (
        <div className="panel journal-panel">
          <h3 className="panel-title big">📜 Journal of {state?.heroName || "the nameless"}</h3>
          {turns.length === 0 && <p className="muted">No turns yet — the first page awaits.</p>}
          <ol className="journal-list">
            {turns.map((t) => (
              <li key={t.idx} className="journal-item">
                <div className="journal-head">
                  <span className="journal-idx">Turn {t.idx}</span>
                  <strong>{t.playerAction}</strong>
                  {t.roll && <RollChip roll={t.roll} />}
                  {t.engine && <span className={`engine-sm ${t.engine}`}>{t.engine === "llm" ? "✍️ AI" : t.engine === "fallback" ? "🔥 offline" : "📖 opening"}</span>}
                </div>
                {t.narrative.split("\n\n").map((p, i) => <p key={i}>{p}</p>)}
                {t.delta && (
                  <div className="delta-row">
                    {deltaChips(t.delta).map((c, j) => <span key={j} className={`dchip ${c.cls}`}>{c.text}</span>)}
                  </div>
                )}
              </li>
            ))}
          </ol>
        </div>
      )}
    </div>
  );
}
