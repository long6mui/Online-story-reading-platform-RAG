import React, { createContext, useEffect, useMemo, useState } from 'react';
import defaultAvatar from '~/assets/images/default_user.jpg';
import { AUTH_EXPIRED_EVENT, clearStoredSession } from './authSession';

const API_URL = process.env.REACT_APP_API_URL || 'http://localhost:5000/api';

export const AuthContext = createContext();

const storedUser = () => {
  try {
    return JSON.parse(localStorage.getItem('user')) || null;
  } catch {
    return null;
  }
};

export const AuthProvider = ({ children }) => {
  const [user, setUser] = useState(storedUser);
  const [sessionMessage, setSessionMessage] = useState('');

  const login = (safeUser, token) => {
    localStorage.setItem('token', token);
    localStorage.setItem('user', JSON.stringify(safeUser));
    localStorage.removeItem('userData');
    setSessionMessage('');
    setUser(safeUser);
  };

  const logout = () => {
    clearStoredSession();
    setSessionMessage('');
    setUser(null);
  };

  useEffect(() => {
    const onExpired = (event) => {
      setUser(null);
      setSessionMessage(event.detail?.message || 'Phiên đăng nhập đã hết hạn.');
    };
    window.addEventListener(AUTH_EXPIRED_EVENT, onExpired);
    return () => window.removeEventListener(AUTH_EXPIRED_EVENT, onExpired);
  }, []);

  useEffect(() => {
    const token = localStorage.getItem('token');
    if (!token || !user) return undefined;
    const controller = new AbortController();
    fetch(`${API_URL}/users/me`, {
      headers: { Authorization: `Bearer ${token}` },
      signal: controller.signal,
    })
      .then(async (response) => {
        if (response.status === 401) {
          clearStoredSession();
          setUser(null);
          setSessionMessage('Phiên đăng nhập đã hết hạn. Vui lòng đăng nhập lại.');
          return;
        }
        if (!response.ok) return;
        const safeUser = await response.json();
        localStorage.setItem('user', JSON.stringify(safeUser));
        setUser(safeUser);
      })
      .catch((error) => {
        if (error.name !== 'AbortError') setSessionMessage('Không thể xác minh phiên đăng nhập lúc này.');
      });
    return () => controller.abort();
  }, []); // eslint-disable-line react-hooks/exhaustive-deps -- Verify the stored token once when the app opens.

  const value = useMemo(() => ({
    isLoggedIn: Boolean(user),
    user,
    setUser,
    userInfo: user,
    userAvatar: user?.useravatar || defaultAvatar,
    userRole: user?.role || null,
    token: localStorage.getItem('token'),
    sessionMessage,
    clearSessionMessage: () => setSessionMessage(''),
    login,
    logout,
  }), [sessionMessage, user]);

  return <AuthContext.Provider value={value}>{children}</AuthContext.Provider>;
};
