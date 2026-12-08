import React, { createContext, useCallback, useContext, useEffect, useState } from "react";
import { api } from "./api.js";

const AuthCtx = createContext(null);
export const useAuth = () => useContext(AuthCtx);

export function AuthProvider({ children }) {
  const [user, setUser] = useState(null);
  const [loading, setLoading] = useState(true);

  const refresh = useCallback(async () => {
    try {
      const data = await api("/auth/me");
      setUser(data.user);
      return data.user;
    } catch {
      setUser(null);
      return null;
    } finally {
      setLoading(false);
    }
  }, []);

  useEffect(() => { refresh(); }, [refresh]);

  const login = useCallback(async (email, password) => {
    const data = await api("/auth/login", { method: "POST", body: { email, password } });
    setUser(data.user);
    return data.user;
  }, []);

  const register = useCallback(async (payload) => {
    const data = await api("/auth/register", { method: "POST", body: payload });
    setUser(data.user);
    return data.user;
  }, []);

  const demoLogin = useCallback(async () => {
    return login("demo@mythos.app", "demo1234");
  }, [login]);

  const logout = useCallback(async () => {
    try { await api("/auth/logout", { method: "POST", body: {} }); } catch { /* ignore */ }
    setUser(null);
  }, []);

  return (
    <AuthCtx.Provider value={{ user, loading, login, register, demoLogin, logout, refresh, setUser }}>
      {children}
    </AuthCtx.Provider>
  );
}
