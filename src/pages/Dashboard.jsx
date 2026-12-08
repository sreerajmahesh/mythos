import React, { useCallback, useEffect, useState } from "react";
import { Link } from "react-router-dom";
import { api, timeAgo } from "../api.js";
import { useAuth } from "../auth.jsx";
import { ARCHETYPE_META } from "../components/meta.js";

export default function Dashboard() {
  const { user } = useAuth();
  const [worlds, setWorlds] = useState(null);
  const [stats, setStats] = useState(null);
  const [error, setError] = useState("");
  const [confirmDelete, setConfirmDelete] = useState(null);

  const load = useCallback(async () => {
    try {
      const [w, s] = await Promise.all([api("/worlds"), api("/stats/me")]);
      setWorlds(w); setStats(s);
    } catch (e) { setError(e.message); }
  }, []);
  useEffect(() => { load(); }, [load]);

  const togglePublish = async (world) => {
    try {
      const updated = await api(`/worlds/${world.id}`, { method: "PATCH", body: { published: !world.published } });
      setWorlds((ws) => ws.map((x) => (x.id === world.id ? { ...x, published: updated.published } : x)));
      load();
    } catch (e) { setError(e.message); }
  };

  const remove = async (world) => {
    try {
      await api(`/worlds/${world.id}`, { method: "DELETE" });
      setWorlds((ws) => ws.filter((x) => x.id !== world.id));
      setConfirmDelete(null);
      load();
    } catch (e) { setError(e.message); }
  };

  if (error && !worlds) return <div className="page"><div className="error-box">{error}</div></div>;

  return (
    <div className="page">
      <div className="page-head">
        <div>
          <p className="eyebrow-gold">YOUR COLLECTION OF FATES</p>
          <h1>Welcome back, <em>{user?.displayName?.split(" ")[0]}</em>.</h1>
          <p className="page-sub">Every world you've forged — and every hero still out there living in one.</p>
        </div>
        <Link className="btn btn-gold btn-lg" to="/app/new">✦ Forge a world</Link>
      </div>

      {stats && (
        <div className="stat-row">
          <div className="stat-tile"><strong>{stats.worlds}</strong><span>worlds forged</span></div>
          <div className="stat-tile"><strong>{stats.published}</strong><span>published</span></div>
          <div className="stat-tile"><strong>{stats.games}</strong><span>adventures begun</span></div>
          <div className="stat-tile"><strong>{stats.turns}</strong><span>turns told</span></div>
          <div className="stat-tile gold"><strong>⚡ {stats.energy}</strong><span>energy today</span></div>
        </div>
      )}

      {error && <div className="error-box">{error}</div>}

      {!worlds ? (
        <div className="empty-state"><div className="loader-rune">✦</div><p>Unrolling your maps…</p></div>
      ) : worlds.length === 0 ? (
        <div className="empty-state big">
          <span className="empty-rune">✦</span>
          <h2>No worlds yet — the page is blank and patient.</h2>
          <p>Describe a place in one sentence and the worldforge will build it around you.</p>
          <Link className="btn btn-gold btn-lg" to="/app/new">Forge your first world</Link>
        </div>
      ) : (
        <div className="grid-cards">
          {worlds.map((w) => {
            const arch = ARCHETYPE_META[w.archetype] || ARCHETYPE_META.wanderer;
            return (
              <article key={w.id} className="world-card elev">
                <div className="wc-cover" style={{ background: `linear-gradient(135deg, hsl(${w.hue} 55% 26%), hsl(${(w.hue + 60) % 360} 60% 12%))` }}>
                  <span className="wc-rune">✦</span>
                  <span className="wc-genre">{w.genre}</span>
                  <span className={`wc-pub ${w.published ? "pub" : ""}`}>{w.published ? "● Published" : "○ Private"}</span>
                </div>
                <div className="wc-body">
                  <h3>{w.bible?.title || w.title}</h3>
                  <p className="wc-tag">{w.bible?.tagline}</p>
                  <p className="wc-meta">
                    {w.hasGame
                      ? <>{arch.icon} {w.heroName} the {arch.label} · turn {w.turnCount}{w.lastPlayed ? ` · played ${timeAgo(w.lastPlayed)}` : ""}</>
                      : "No hero yet"}
                  </p>
                  <div className="wc-actions">
                    <Link className="btn btn-gold btn-sm" to={`/app/w/${w.id}`}>{w.turnCount > 0 ? "Continue →" : "Begin →"}</Link>
                    <button className="btn btn-outline btn-sm" onClick={() => togglePublish(w)}>
                      {w.published ? "Unpublish" : "Publish"}
                    </button>
                    {confirmDelete === w.id ? (
                      <button className="btn btn-danger btn-sm" onClick={() => remove(w)}>Really delete?</button>
                    ) : (
                      <button className="icon-btn danger" title="Delete world" onClick={() => setConfirmDelete(w.id)}>🗑</button>
                    )}
                  </div>
                </div>
              </article>
            );
          })}
        </div>
      )}
    </div>
  );
}
