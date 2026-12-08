import React, { useState } from "react";
import { useNavigate } from "react-router-dom";
import { apiSSE } from "../api.js";
import { ARCHETYPE_META } from "../components/meta.js";

const GENRES = ["Fantasy", "Gothic Mystery", "Cyberpunk Noir", "Frontier", "Deep Space Opera", "Dark Fairytale"];
const TONES = ["Cinematic & grim", "Cozy & whimsical", "Dark & tense", "Comic & absurd", "Poetic & mythic"];
const SEED_IDEAS = [
  "A kingdom where memories are currency and the poor are rich",
  "A lighthouse keeper who guides ships for the dead",
  "An island city that moves one street every night",
  "A detective in a dragon-run noir city",
];
const STAGES = ["Composing places, factions & people", "Binding the world & its rules", "Writing your opening scene"];

function StatPips({ stats }) {
  return (
    <span className="stat-pips">
      {Object.entries(stats).map(([k, v]) => (
        <span key={k} className="pip-row">{k} <i>{"●".repeat(v)}{"○".repeat(3 - v)}</i></span>
      ))}
    </span>
  );
}

export default function CreateWorld() {
  const navigate = useNavigate();
  const [form, setForm] = useState({ title: "", genre: "Fantasy", tone: "Cinematic & grim", seed: "", heroName: "", archetype: "wanderer" });
  const [phase, setPhase] = useState("form"); // form | forging | error
  const [stageIdx, setStageIdx] = useState(0);
  const [stageMsg, setStageMsg] = useState("");
  const [error, setError] = useState("");

  const set = (k) => (e) => setForm((f) => ({ ...f, [k]: e.target.value }));

  const forge = async (e) => {
    e.preventDefault();
    setPhase("forging"); setStageIdx(0); setError(""); setStageMsg("");
    try {
      await apiSSE("/worlds", {
        title: form.title.trim() || undefined,
        genre: form.genre, tone: form.tone, seed: form.seed.trim(),
        archetype: form.archetype, heroName: form.heroName.trim(),
      }, (event, data) => {
        if (event === "stage") {
          setStageMsg(data.message || "");
          setStageIdx(data.stage === "binding" ? 1 : data.stage === "done" ? 2 : 0);
        } else if (event === "done") {
          setStageIdx(2);
          setTimeout(() => navigate(`/app/w/${data.world.id}`, { state: { engine: data.engine, fresh: true } }), 650);
        } else if (event === "error") {
          throw new Error(data.error || "The worldforge faltered.");
        }
      });
    } catch (err) {
      setError(err.message);
      setPhase("error");
    }
  };

  if (phase === "forging" || phase === "error") {
    return (
      <div className="page narrow">
        <div className="forge-card">
          <div className="loader-rune big">✦</div>
          <h2>{phase === "error" ? "The forge cooled…" : "Forging your world"}</h2>
          <p className="muted">{stageMsg || "Stoking the storyteller…"}</p>
          <ul className="stage-list">
            {STAGES.map((s, i) => (
              <li key={s} className={i < stageIdx ? "done" : i === stageIdx ? "active" : ""}>
                <span>{i < stageIdx ? "✓" : i === stageIdx ? "◉" : "○"}</span> {s}
              </li>
            ))}
          </ul>
          {phase === "error" ? (
            <>
              <div className="error-box">{error}</div>
              <button className="btn btn-gold" onClick={() => setPhase("form")}>Try again</button>
            </>
          ) : (
            <p className="muted tiny">A language model is inventing this world right now — give it up to a minute. If it's unreachable, the offline forge takes over seamlessly.</p>
          )}
        </div>
      </div>
    );
  }

  return (
    <div className="page narrow">
      <div className="page-head">
        <div>
          <p className="eyebrow-gold">THE WORLDFORGE</p>
          <h1>Describe a place.<br /><em>We'll build the world around it.</em></h1>
        </div>
      </div>

      <form className="card form-card" onSubmit={forge}>
        <label className="field">Genre
          <div className="chip-row">
            {GENRES.map((g) => (
              <button type="button" key={g} className={`chip ${form.genre === g ? "active" : ""}`} onClick={() => setForm((f) => ({ ...f, genre: g }))}>{g}</button>
            ))}
          </div>
        </label>

        <label className="field">Tone
          <div className="chip-row">
            {TONES.map((t) => (
              <button type="button" key={t} className={`chip ${form.tone === t ? "active" : ""}`} onClick={() => setForm((f) => ({ ...f, tone: t }))}>{t}</button>
            ))}
          </div>
        </label>

        <label className="field">Your seed — one sentence is plenty
          <textarea className="input area" rows={3} value={form.seed} onChange={set("seed")}
            placeholder="e.g. A drowned kingdom where the tide brings back what it takes…" maxLength={500} />
          <span className="seed-chips">
            {SEED_IDEAS.map((s) => (
              <button type="button" key={s} className="seed-chip" onClick={() => setForm((f) => ({ ...f, seed: s }))}>✦ {s}</button>
            ))}
          </span>
        </label>

        <label className="field">World title <small className="muted">(optional — the forge will invent one)</small>
          <input className="input" value={form.title} onChange={set("title")} placeholder="Leave blank for a surprise" maxLength={60} />
        </label>

        <div className="divider" />
        <p className="field-label">Now — who are you in this world?</p>
        <label className="field">Hero name
          <input className="input" value={form.heroName} onChange={set("heroName")} placeholder="e.g. Wren Halloway" required maxLength={40} />
        </label>
        <div className="arche-grid">
          {Object.entries(ARCHETYPE_META).map(([key, a]) => (
            <button type="button" key={key}
              className={`arch-card ${form.archetype === key ? "selected" : ""}`}
              onClick={() => setForm((f) => ({ ...f, archetype: key }))}>
              <span className="arch-icon">{a.icon}</span>
              <strong>{a.label}</strong>
              <StatPips stats={a.stats} />
              <p>{a.blurb}</p>
            </button>
          ))}
        </div>

        {error && <div className="error-box">{error}</div>}
        <button className="btn btn-gold btn-lg wfull" type="submit">✦ Forge this world</button>
        <p className="muted tiny center">Uses 1 storyteller energy when narrated by the LLM. Offline turns are always free.</p>
      </form>
    </div>
  );
}
