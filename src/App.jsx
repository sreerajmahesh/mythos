import React from "react";
import { Routes, Route, Navigate, useLocation } from "react-router-dom";
import { useAuth } from "./auth.jsx";
import Shell from "./components/Shell.jsx";
import Landing from "./pages/Landing.jsx";
import Dashboard from "./pages/Dashboard.jsx";
import CreateWorld from "./pages/CreateWorld.jsx";
import WorldPage from "./pages/WorldPage.jsx";
import Gallery from "./pages/Gallery.jsx";
import Profile from "./pages/Profile.jsx";

function Protected({ children }) {
  const { user, loading } = useAuth();
  const location = useLocation();
  if (loading) return <div className="boot-screen"><div className="loader-rune">✦</div><p>Unrolling your fate…</p></div>;
  if (!user) return <Navigate to="/" replace state={{ from: location.pathname }} />;
  return children;
}

function NotFound() {
  return (
    <div className="boot-screen">
      <div className="loader-rune">✦</div>
      <h1>404 — this page was never written.</h1>
      <p>Even unfinished tales have better manners than that.</p>
      <a className="btn btn-gold" href="/">Return to the beginning</a>
    </div>
  );
}

export default function App() {
  return (
    <Routes>
      <Route path="/" element={<Landing />} />
      <Route path="/app" element={<Protected><Shell /></Protected>}>
        <Route index element={<Dashboard />} />
        <Route path="new" element={<CreateWorld />} />
        <Route path="w/:id" element={<WorldPage />} />
        <Route path="gallery" element={<Gallery />} />
        <Route path="profile" element={<Profile />} />
      </Route>
      <Route path="*" element={<NotFound />} />
    </Routes>
  );
}
