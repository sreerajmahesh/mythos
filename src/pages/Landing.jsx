import React, { useEffect, useState } from "react";
import { useNavigate } from "react-router-dom";
import EmberCanvas from "../components/EmberCanvas.jsx";
import { useAuth } from "../auth.jsx";
import { api } from "../api.js";

const FEATURES = [
  { icon: "🎲", title: "Honest dice", text: "Outcomes are rolled on the server — the narrator never gets to decide whether you succeed. It only writes what your luck earned you." },
  { icon: "✍️", title: "An LLM narrator", text: "Every turn is written live by a language model working from your world's bible, the current map position, and the story so far." },
  { icon: "📜", title: "A chronicler that remembers", text: "Every six turns the tale is summarized into a rolling chronicle, so a 60-turn adventure still remembers its beginning." },
  { icon: "🛡️", title: "Anti-cheat state engine", text: "The narrator can suggest loot, wounds and gold — but the server sanitizes, clamps and validates every change before it applies." },
  { icon: "🌐", title: "Publish & fork worlds", text: "Share your world to the gallery. Other storytellers fork a copy and play their own version — same map, different fate." },
  { icon: "🔥", title: "Fallback storyteller", text: "If the LLM is unreachable, a seeded offline engine takes over narration seamlessly. The tale never stops for a network error." },
];

const STEPS = [
  { n: "I", title: "Forge a world", text: "Describe a place in one sentence — genre, tone, a seed idea. The worldforge invents its geography, factions, people and rules." },
  { n: "II", title: "Become someone", text: "Name your hero and pick an archetype — Wanderer, Acolyte, Rogue or Knight — each shaping your stats, gold and starting gear." },
  { n: "III", title: "Roll, choose, live it", text: "Pick a choice or type any action. The server rolls, the storyteller narrates, and your inventory, wounds and reputation actually change." },
];

export default function Landing() {
  const { user, login, register, demoLogin } = useAuth();
  const navigate = useNavigate();
  const [tab, setTab] = useState("login");
  const [form, setForm] = useState({ displayName: "", email: "", password: "" });
  const [error, setError] = useState("");
  const [busy, setBusy] = useState(false);
  const [worlds, setWorlds] = useState([]);

  useEffect(() => {
    api("/gallery").then((d) => setWorlds(d.slice(0, 3))).catch(() => {});
  }, []);

  const set = (k) => (e) => setForm((f) => ({ ...f, [k]: e.target.value }));

  const submit = async (e) => {
    e.preventDefault();
    setError(""); setBusy(true);
    try {
      if (tab === "register") await register(form);
      else await login(form.email, form.password);
      navigate("/app");
    } catch (err) {
      setError(err.message);
    } finally { setBusy(false); }
  };

  const demo = async () => {
    setError(""); setBusy(true);
    try { await demoLogin(); navigate("/app"); }
    catch (err) { setError(err.message); }
    finally { setBusy(false); }
  };

  const scrollToAuth = () => document.getElementById("auth")?.scrollIntoView({ behavior: "smooth" });

  return (
    <div className="landing">
      <header className="l-header">
        <a className="brand" href="#top"><span className="brand-rune">✦</span> MYTHOS</a>
        <nav className="l-nav">
          <a href="#how">How it works</a>
          <a href="#engine">The engine</a>
          <a href="#worlds">Published worlds</a>
        </nav>
        {user
          ? <button className="btn btn-gold btn-sm" onClick={() => navigate("/app")}>Enter your worlds →</button>
          : <button className="btn btn-gold btn-sm" onClick={scrollToAuth}>Begin your myth</button>}
      </header>

      <section className="l-hero" id="top">
        <EmberCanvas className="hero-canvas" density={90} />
        <div className="l-hero-inner">
          <p className="eyebrow-gold">AN AI LIVING-STORY ENGINE</p>
          <h1>Your myth.<br />Your rules.<br /><em>Written live.</em></h1>
          <p className="hero-sub">
            Forge a world in one sentence. Then step inside it: a game server rolls your dice,
            an AI storyteller narrates the consequences, and every choice actually changes
            your health, your gold, your gear — and who trusts you.
          </p>
          <div className="hero-ctas">
            {user
              ? <button className="btn btn-gold btn-lg" onClick={() => navigate("/app")}>Continue your story →</button>
              : <button className="btn btn-gold btn-lg" onClick={scrollToAuth}>Forge your first world</button>}
            <a className="btn btn-outline btn-lg" href="#worlds">See published worlds</a>
          </div>
          <p className="engine-badge">
            🎲 server-rolled dice · ✍️ LLM narrator · 🛡️ anti-cheat state engine · 🔥 offline fallback storyteller
          </p>
        </div>
      </section>

      <section className="l-section" id="how">
        <p className="eyebrow-gold center">THE RITE OF PASSAGE</p>
        <h2 className="l-title">Three steps into <em>another life</em></h2>
        <div className="steps">
          {STEPS.map((s) => (
            <article key={s.n} className="step-card">
              <span className="step-numeral">{s.n}</span>
              <h3>{s.title}</h3>
              <p>{s.text}</p>
            </article>
          ))}
        </div>
      </section>

      <section className="l-section alt" id="engine">
        <p className="eyebrow-gold center">UNDER THE HOOD</p>
        <h2 className="l-title">A narrator with a <em>rulebook</em></h2>
        <p className="l-lede">Most AI stories are vibes. Mythos is a game engine wearing a storyteller's cloak — here's the machinery:</p>
        <div className="cards-3">
          {FEATURES.map((f) => (
            <article key={f.title} className="feat-card">
              <span className="feat-icon">{f.icon}</span>
              <h3>{f.title}</h3>
              <p>{f.text}</p>
            </article>
          ))}
        </div>
      </section>

      {worlds.length > 0 && (
        <section className="l-section" id="worlds">
          <p className="eyebrow-gold center">FROM THE GALLERY</p>
          <h2 className="l-title">Worlds other storytellers <em>published</em></h2>
          <div className="land-worlds">
            {worlds.map((w) => (
              <article key={w.id} className="world-card">
                <div className="wc-cover" style={{ background: `linear-gradient(135deg, hsl(${w.hue} 55% 26%), hsl(${(w.hue + 60) % 360} 60% 12%))` }}>
                  <span className="wc-rune">✦</span>
                  <span className="wc-genre">{w.genre}</span>
                </div>
                <div className="wc-body">
                  <h3>{w.bible?.title || w.title}</h3>
                  <p className="wc-tag">{w.bible?.tagline}</p>
                  <p className="wc-meta">by {w.ownerName} · {w.plays} telling{w.plays === 1 ? "" : "s"}</p>
                  <button className="btn btn-outline btn-sm" onClick={() => (user ? navigate("/app/gallery") : scrollToAuth())}>
                    Play a copy →
                  </button>
                </div>
              </article>
            ))}
          </div>
        </section>
      )}

      <section className="l-section" id="auth">
        <div className="auth-wrap">
          <div className="auth-copy">
            <p className="eyebrow-gold">BEGIN THE TALE</p>
            <h2 className="l-title left">Your worlds<br />are <em>waiting.</em></h2>
            <p className="l-lede left">
              Create an account to forge worlds, keep your heroes between visits,
              and publish your creations for other storytellers to fork.
            </p>
            <ul className="auth-perks">
              <li>✦ Unlimited offline-mode turns</li>
              <li>✦ 30 AI-narrated turns of storyteller energy, daily</li>
              <li>✦ Your heroes persist — wounded, broke, levelled, alive</li>
            </ul>
          </div>

          {user ? (
            <div className="auth-card">
              <span className="feat-icon">✦</span>
              <h3>Signed in as {user.displayName}</h3>
              <p className="muted">Your worlds, heroes and unspent turns are right where you left them.</p>
              <button className="btn btn-gold btn-lg" onClick={() => navigate("/app")}>Enter your worlds →</button>
            </div>
          ) : (
            <form className="auth-card" onSubmit={submit}>
              <div className="auth-tabs">
                <button type="button" className={tab === "login" ? "active" : ""} onClick={() => { setTab("login"); setError(""); }}>Sign in</button>
                <button type="button" className={tab === "register" ? "active" : ""} onClick={() => { setTab("register"); setError(""); }}>Create account</button>
              </div>
              {tab === "register" && (
                <label className="field">Storyteller name
                  <input className="input" value={form.displayName} onChange={set("displayName")} placeholder="e.g. Wren Halloway" required />
                </label>
              )}
              <label className="field">Email
                <input className="input" type="email" value={form.email} onChange={set("email")} placeholder="you@somewhere.quiet" required />
              </label>
              <label className="field">Password
                <input className="input" type="password" value={form.password} onChange={set("password")} placeholder="Minimum 8 characters" required minLength={tab === "register" ? 8 : undefined} />
              </label>
              {error && <div className="error-box">{error}</div>}
              <button className="btn btn-gold btn-lg wfull" type="submit" disabled={busy}>
                {busy ? "Turning the page…" : tab === "register" ? "Begin your myth ✦" : "Sign in →"}
              </button>
              <div className="auth-div">or</div>
              <button type="button" className="btn btn-outline wfull" onClick={demo} disabled={busy}>
                ▶ One-click demo — no signup
              </button>
              <p className="muted tiny center">Demo signs you in as demo@mythos.app with two published worlds ready to play.</p>
            </form>
          )}
        </div>
      </section>

      <footer className="l-footer">
        <span className="brand"><span className="brand-rune">✦</span> MYTHOS</span>
        <p>Every telling is rolled server-side, narrated live, and remembered. Clear skies, bright moons — and may your dice be kind.</p>
        <p className="tiny muted">Built with React, Express, SQLite and a language model. Dice rolled on the server; the story never cheats.</p>
      </footer>
    </div>
  );
}
