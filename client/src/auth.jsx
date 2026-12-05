import { createContext, useContext, useEffect, useState } from 'react';
import { get, post } from './api.js';
import { closeSocket } from './socket.js';

const AuthContext = createContext(null);

export function AuthProvider({ children }) {
  const [user, setUser] = useState(undefined); // undefined = still checking

  useEffect(() => {
    get('/auth/me')
      .then((d) => setUser(d.user))
      .catch(() => setUser(null));
  }, []);

  const login = async (identifier, password) => {
    const d = await post('/auth/login', { identifier, password });
    closeSocket();
    setUser(d.user);
    return d.user;
  };

  const logout = async () => {
    await post('/auth/logout').catch(() => {});
    closeSocket();
    setUser(null);
  };

  return <AuthContext.Provider value={{ user, setUser, login, logout }}>{children}</AuthContext.Provider>;
}

export const useAuth = () => useContext(AuthContext);
