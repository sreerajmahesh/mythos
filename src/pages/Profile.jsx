import React, { useEffect, useState } from "react";
import { api } from "../api.js";
import { useAuth } from "../auth.jsx";

export default function Profile() {
  const { user, refresh, setUser } = useAuth();
  const [stats, setStats] = useState(null);
  const [name, setName] = useState(user?.displayName || "");
  const [pw, setPw] = useState({ currentPassword: "", newPassword: "" });
  const [msg, setMsg] = useState("");
  const [error, setError] = useState("");

  useEffect(() => {
    api("/stats/me").then(setStats).catch((e) => setError(e.message));
  }, []);

  useEffect(() => { if (user) setName(user.displayName); }, [user]);

  const saveName = async (e) => {
    e.preventDefault(); setMsg(""); setError("");
    try {
      const data = await api("/auth/me", { method: "PATCH", body: { displayName: name.trim() } });
      setUser(data.user); setMsg("Name updated. The chronicler will spell it right from now on.");
    } catch (err) { setError(err.message); }
  };

  const savePassword = async (e) => {
    e.preventDefault(); setMsg(""); setError("");
    try {
      await api("/auth/me", { method: "PATCH", body: pw });
      setPw({ currentPassword: "", newPassword: "" });
      setMsg("Password changed. Your old tales remain safe.");
      refresh();
    } catch (err) { setError(err.message); }
  };

  return (
    <div className="page narrow">
      <div className="page-head">
        <div>
          <p className="eyebrow-gold">THE STORYTELLER</p>
          <h1>{user?.displayName}</h1>
          <p className="page-sub">{user?.email} · telling tales since {user?.createdAt ? new Date(user.createdAt).toLocaleDateString([], { year: "numeric", month: "long", day: "numeric" }) : "—"}</p>
        </div>
      </div>

      {msg && <div className="ok-box">✓ {msg}</div>}
      {error && <div className="error-box">{error}</div>}

      {stats && (
        <div className="stat-row">
          <div className="stat-tile"><strong>{stats.worlds}</strong><span>worlds forged</span></div>
          <div className="stat-tile"><strong>{stats.published}</strong><span>published</span></div>
          <div className="stat-tile"><strong>{stats.games}</strong><span>adventures begun</span></div>
          <div className="stat-tile"><strong>{stats.turns}</strong><span>turns told</span></div>
          <div className="stat-tile gold"><strong>⚡ {stats.energy}</strong><span>energy today</span></div>
        </div>
      )}

      <form className="card form-card" onSubmit={saveName}>
        <h3>Storyteller name</h3>
        <label className="field">
          <input className="input" value={name} onChange={(e) => setName(e.target.value)} maxLength={40} required />
        </label>
        <button className="btn btn-gold" type="submit">Save name</button>
      </form>

      <form className="card form-card" onSubmit={savePassword}>
        <h3>Change password</h3>
        <label className="field">Current password
          <input className="input" type="password" value={pw.currentPassword} onChange={(e) => setPw((p) => ({ ...p, currentPassword: e.target.value }))} required />
        </label>
        <label className="field">New password
          <input className="input" type="password" value={pw.newPassword} onChange={(e) => setPw((p) => ({ ...p, newPassword: e.target.value }))} minLength={8} required placeholder="Minimum 8 characters" />
        </label>
        <button className="btn btn-outline" type="submit">Change password</button>
      </form>

      <div className="card form-card">
        <h3>About storyteller energy ⚡</h3>
        <p className="muted">
          Each AI-narrated turn spends 1 energy (30/day, refilling at midnight). Turns told by the
          offline fallback storyteller are free and unlimited — so the tale never truly stops turning.
        </p>
      </div>
    </div>
  );
}
