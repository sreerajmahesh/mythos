import React, { useCallback, useEffect, useState } from "react";
import { Link, useNavigate } from "react-router-dom";
import { api } from "../api.js";
import { useAuth } from "../auth.jsx";
import { ARCHETYPE_META } from "../components/meta.js";

const GENRE_FILTERS = ["", "Fantasy", "Gothic Mystery", "Cyberpunk Noir", "Frontier", "Deep Space Opera"];

export default function Gallery() {
  const { user } = useAuth();
  const navigate = useNavigate();
  const [worlds, setWorlds] = useState(null);
  const [search, setSearch] = useState("");
  const [genre, setGenre] = useState("");
  const [error, setError] = useState("");
  const [forkFor, setForkFor] = useState(null);
  const [forkForm, setForkForm] = useState({ heroName: "", archetype: "wanderer" });
  const [busy, setBusy] = useState(false);

  const load = useCallback(async () => {
    try {
      const q = new URLSearchParams();
      if (search.trim()) q.set("search", search.trim());
      if (genre) q.set("genre", genre);
      const data = await api(`/gallery${q.toString() ? `?${q}` : ""}`);
      setWorlds(data);
    } catch (e) { setError(e.message); }
  }, [search, genre]);

  useEffect(() => { load(); }, [load]);

  const fork = async (world) => {
    setBusy(true); setError("");
    try {
      const data = await api(`/worlds/${world.id}/fork`, {
        method: "POST",
        body: { heroName: forkForm.heroName.trim() || "Nameless One", archetype: forkForm.archetype },
      });
      navigate(`/app/w/${data.world.id}`);
    } catch (e) { setError(e.message); }
    finally { setBusy(false); }
  };

  return (
    <div className="page">
      <div className="page-head">
        <div>
          <p className="eyebrow-gold">THE GALLERY OF PUBLISHED FATES</p>
          <h1>Worlds waiting for <em>their teller.</em></h1>
          <p className="page-sub">Fork any published world to play your own version of it — same map, different hero, different ending.</p>
        </div>
      </div>

      <div className="gallery-tools">
        <form className="search-form" onSubmit={(e) => { e.preventDefault(); load(); }}>
          <input className="input" value={search} onChange={(e) => setSearch(e.target.value)} placeholder="Search worlds… (Enter to search)" />
        </form>
        <div className="chip-row">
          {GENRE_FILTERS.map((g) => (
            <button key={g || "all"} className={`chip ${genre === g ? "active" : ""}`} onClick={() => setGenre(g)}>
              {g || "All genres"}
            </button>
          ))}
        </div>
      </div>

      {error && <div className="error-box">{error}</div>}

      {!worlds ? (
        <div className="empty-state"><div className="loader-rune">✦</div><p>Opening the gallery…</p></div>
      ) : worlds.length === 0 ? (
        <div className="empty-state big">
          <span className="empty-rune">✦</span>
          <h2>No published worlds match — yet.</h2>
          <p>Forge one, publish it from your dashboard, and be the first name on this wall.</p>
          <Link className="btn btn-gold" to="/app/new">Forge a world</Link>
        </div>
      ) : (
        <div className="grid-cards">
          {worlds.map((w) => (
            <article key={w.id} className="world-card elev">
              <div className="wc-cover" style={{ background: `linear-gradient(135deg, hsl(${w.hue} 55% 26%), hsl(${(w.hue + 60) % 360} 60% 12%))` }}>
                <span className="wc-rune">✦</span>
                <span className="wc-genre">{w.genre}</span>
                {w.mine && <span className="wc-pub pub">● Yours</span>}
              </div>
              <div className="wc-body">
                <h3>{w.bible?.title || w.title}</h3>
                <p className="wc-tag">{w.bible?.tagline}</p>
                <p className="wc-meta">by {w.ownerName} · {w.plays} telling{w.plays === 1 ? "" : "s"} · {w.bible?.places?.length || 0} places</p>

                {w.mine ? (
                  <Link className="btn btn-gold btn-sm" to={`/app/w/${w.id}`}>Open your world →</Link>
                ) : forkFor === w.id ? (
                  <div className="fork-box">
                    <input className="input" placeholder="Hero name (optional)" maxLength={40}
                      value={forkForm.heroName} onChange={(e) => setForkForm((f) => ({ ...f, heroName: e.target.value }))} />
                    <div className="chip-row">
                      {Object.entries(ARCHETYPE_META).map(([k, a]) => (
                        <button key={k} className={`chip ${forkForm.archetype === k ? "active" : ""}`}
                          onClick={() => setForkForm((f) => ({ ...f, archetype: k }))}>{a.icon} {a.label}</button>
                      ))}
                    </div>
                    <div className="row-gap">
                      <button className="btn btn-gold btn-sm" disabled={busy} onClick={() => fork(w)}>{busy ? "Forking…" : "Begin my telling ✦"}</button>
                      <button className="btn btn-outline btn-sm" onClick={() => setForkFor(null)}>Cancel</button>
                    </div>
                  </div>
                ) : (
                  <button className="btn btn-outline btn-sm" onClick={() => setForkFor(w.id)}>Play a copy →</button>
                )}
              </div>
            </article>
          ))}
        </div>
      )}
      {!user && <p className="muted tiny">Signed in as {user?.email}.</p>}
    </div>
  );
}
