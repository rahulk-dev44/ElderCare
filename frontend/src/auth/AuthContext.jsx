import { createContext, useContext, useEffect, useState } from 'react';
import api from '../api';

const AuthContext = createContext(null);

export function AuthProvider({ children }) {
  // Restore the logged-in user for this tab after a page refresh
  const [user, setUser] = useState(() => {
    try {
      return JSON.parse(sessionStorage.getItem('user'));
    } catch {
      return null;
    }
  });

  // Refresh the session user from the server on load, so profile changes
  // (avatar, WhatsApp details) made elsewhere show up without re-signing in.
  // If the backend is unreachable or the token expired, keep the cached user.
  useEffect(() => {
    if (!sessionStorage.getItem('token')) return;
    api.get('/auth/me')
      .then((res) => {
        setUser(res.data);
        try { sessionStorage.setItem('user', JSON.stringify(res.data)); } catch { /* ignore */ }
      })
      .catch(() => {});
  }, []);

  // Throws on failure (the Login page shows the message)
  async function login(email, password) {
    const res = await api.post('/auth/login', { email, password });
    sessionStorage.setItem('token', res.data.token);
    sessionStorage.setItem('user', JSON.stringify(res.data.user));
    setUser(res.data.user);
    return res.data.user;
  }

  function logout() {
    sessionStorage.removeItem('token');
    sessionStorage.removeItem('user');
    setUser(null);
  }

  // Merge a patch into the current user (e.g. after changing the avatar)
  // and persist it so the change survives a refresh.
  function updateUser(patch) {
    setUser((prev) => {
      if (!prev) return prev;
      const next = { ...prev, ...patch };
      try { sessionStorage.setItem('user', JSON.stringify(next)); } catch { /* ignore */ }
      return next;
    });
  }

  return <AuthContext.Provider value={{ user, login, logout, updateUser }}>{children}</AuthContext.Provider>;
}

// In any component:  const { user, login, logout } = useAuth();
export function useAuth() {
  return useContext(AuthContext);
}
