import React from "react";
import { NavLink, Outlet, useNavigate } from "react-router-dom";
import { useAuth } from "../auth.jsx";

const NAV = [
  { to: "/app", label: "My Worlds", icon: "🗺️", end: true },
  { to: "/app/new", label: "Forge a World", icon: "✦" },
  { to: "/app/gallery", label: "Gallery", icon: "🌐" },
  { to: "/app/profile", label: "Profile", icon: "👤" },
];

export default function Shell() {
  const { user, logout } = useAuth();
  const navigate = useNavigate();
  const initial = (user?.displayName || "?").trim().charAt(0).toUpperCase();

  const signOut = async () => {
    await logout();
    navigate("/");
  };

  return (
    <div className="shell">
      <aside className="sidebar">
        <div className="side-brand">
          <span className="brand-rune">✦</span>
          <span>MYTHOS</span>
        </div>
        <nav className="side-nav">
          {NAV.map((n) => (
            <NavLink key={n.to} to={n.to} end={n.end} className={({ isActive }) => (isActive ? "active" : "")}>
              <span className="nav-icon">{n.icon}</span> {n.label}
            </NavLink>
          ))}
        </nav>
        <div className="side-foot">
          <div className="energy-pill" title="Storyteller energy — spent per AI-narrated turn, refills daily. Offline turns are free.">
            <span>⚡ {user?.energy ?? "—"}</span>
            <small>storyteller energy / day</small>
          </div>
          <div className="user-card">
            <span className="avatar">{initial}</span>
            <span className="user-meta">
              <strong>{user?.displayName}</strong>
              <small>{user?.email}</small>
            </span>
            <button className="icon-btn" onClick={signOut} title="Sign out" aria-label="Sign out">⎋</button>
          </div>
        </div>
      </aside>
      <main className="main">
        <div className="mobile-bar">
          <span className="brand-rune">✦</span> MYTHOS
          <span className="energy-pill sm"><span>⚡ {user?.energy ?? "—"}</span></span>
          <button className="icon-btn" onClick={signOut} aria-label="Sign out">⎋</button>
        </div>
        <nav className="mobile-nav">
          {NAV.map((n) => (
            <NavLink key={n.to} to={n.to} end={n.end} className={({ isActive }) => (isActive ? "active" : "")}>
              {n.icon} {n.label}
            </NavLink>
          ))}
        </nav>
        <Outlet />
      </main>
    </div>
  );
}
