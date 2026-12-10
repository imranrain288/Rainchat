import React, { createContext, useContext, useState, useEffect, useCallback } from 'react';
import { api, API_ORIGIN } from '../services/api';
import {
  looksLikePhoneIdentifier,
  normalizePhone,
  resolveLocalPhoneAccount,
  saveLocalPhoneAccount,
} from '../services/contacts.service';
import { getDeviceInfo } from '../services/device.service';

const AuthContext = createContext(null);
const PREF_STORAGE_KEY = 'conversa_display_preference';

const withSavedPreference = (userObj) => {
  if (!userObj) return null;
  const savedPref = localStorage.getItem(PREF_STORAGE_KEY);
  return {
    ...userObj,
    displayPreference: savedPref || userObj.displayPreference || 'original',
  };
};

export const AuthProvider = ({ children }) => {
  const [user, setUser] = useState(() => {
    try {
      const stored = localStorage.getItem('user');
      return stored ? withSavedPreference(JSON.parse(stored)) : null;
    } catch {
      return null;
    }
  });
  const [token, setToken] = useState(() => localStorage.getItem('token') || null);
  // If we already have a cached user + token, open the app immediately (even when offline)
  const [loading, setLoading] = useState(() => {
    const savedToken = localStorage.getItem('token');
    const savedUser = localStorage.getItem('user');
    return Boolean(savedToken && !savedUser);
  });

  const syncNativeBackgroundPresence = useCallback((activeUser, activeToken) => {
    try {
      const bridge = window.ConversaNative;
      if (!bridge) return;
      if (activeUser?._id && activeToken) {
        const origin = API_ORIGIN || window.location.origin;
        bridge.startBackgroundPresence?.(origin, String(activeUser._id), String(activeToken));
      } else {
        bridge.stopBackgroundPresence?.();
      }
    } catch {
      // Ignore bridge errors on non-Android platforms
    }
  }, []);

  const logout = useCallback(() => {
    setUser(null);
    setToken(null);
    localStorage.removeItem('token');
    localStorage.removeItem('user');
    syncNativeBackgroundPresence(null, null);
  }, [syncNativeBackgroundPresence]);

  useEffect(() => {
    syncNativeBackgroundPresence(user, token);
  }, [user?._id, token, syncNativeBackgroundPresence]);

  useEffect(() => {
    let active = true;
    const verifyAuth = async () => {
      const savedToken = localStorage.getItem('token');
      if (!savedToken) {
        if (active) setLoading(false);
        return;
      }

      // Skip network verification while offline; keep the cached user signed in
      if (typeof navigator !== 'undefined' && navigator.onLine === false) {
        if (active) setLoading(false);
        return;
      }

      try {
        const res = await api.getMe();
        if (active && res.success && res.user) {
          const merged = withSavedPreference(res.user);
          setUser(merged);
          localStorage.setItem('user', JSON.stringify(merged));
        }
      } catch (err) {
        // Only log out when the server explicitly rejects the token (401/403).
        // Never wipe session when offline or experiencing temporary network errors.
        if (err?.status === 401 || err?.status === 403) {
          console.warn('Session expired or invalid:', err.message);
          if (active) logout();
        } else {
          console.warn('Offline or server unreachable; using cached session:', err?.message);
        }
      } finally {
        if (active) setLoading(false);
      }
    };

    verifyAuth();

    const handleOnline = () => {
      verifyAuth();
    };
    window.addEventListener('online', handleOnline);
    return () => {
      active = false;
      window.removeEventListener('online', handleOnline);
    };
  }, [logout]);

  const login = async (identifier, password) => {
    let data;
    try {
      data = await api.login({ identifier, password, ...getDeviceInfo() });
    } catch (primaryError) {
      if (looksLikePhoneIdentifier(identifier)) {
        const mappedIdentifier = resolveLocalPhoneAccount(identifier);
        if (mappedIdentifier) {
          data = await api.login({ identifier: mappedIdentifier, password, ...getDeviceInfo() });
        } else {
          throw primaryError;
        }
      } else {
        throw primaryError;
      }
    }
    if (data.success) {
      if (data.user?.displayPreference) {
        localStorage.setItem(PREF_STORAGE_KEY, data.user.displayPreference);
      }
      if (data.user?.phone && (data.user?.email || data.user?.username)) {
        saveLocalPhoneAccount(data.user.phone, data.user.email || data.user.username);
      }
      const merged = withSavedPreference(data.user);
      setUser(merged);
      setToken(data.token);
      localStorage.setItem('token', data.token);
      localStorage.setItem('user', JSON.stringify(merged));
    }
    return data;
  };

  const signup = async (userData) => {
    const normalizedPhone = userData?.phone ? normalizePhone(userData.phone) : '';
    const payload = { ...(normalizedPhone ? { ...userData, phone: normalizedPhone } : userData), ...getDeviceInfo() };
    const data = await api.signup(payload);
    if (data.success) {
      if (normalizedPhone && (data.user?.email || userData?.email || data.user?.username)) {
        saveLocalPhoneAccount(normalizedPhone, data.user?.email || userData?.email || data.user?.username);
      }
      const merged = withSavedPreference({
        ...data.user,
        ...(normalizedPhone && !data.user?.phone ? { phone: normalizedPhone } : {}),
      });
      setUser(merged);
      setToken(data.token);
      localStorage.setItem('token', data.token);
      localStorage.setItem('user', JSON.stringify(merged));
    }
    return data;
  };

  const linkDevice = async (code) => {
    const data = await api.linkDevice({ code, ...getDeviceInfo() });
    if (data.success) {
      const merged = withSavedPreference(data.user);
      setUser(merged);
      setToken(data.token);
      localStorage.setItem('token', data.token);
      localStorage.setItem('user', JSON.stringify(merged));
    }
    return data;
  };

  const updateProfile = async (profileData) => {
    if (profileData?.displayPreference) {
      localStorage.setItem(PREF_STORAGE_KEY, profileData.displayPreference);
    }
    if (profileData?.phone) {
      const baseEmailOrUser = user?.email || user?.username;
      if (baseEmailOrUser) {
        saveLocalPhoneAccount(profileData.phone, baseEmailOrUser);
      }
    }

    const baseUser = user || JSON.parse(localStorage.getItem('user') || '{}');
    const optimisticUser = withSavedPreference({
      ...baseUser,
      ...profileData,
    });
    setUser(optimisticUser);
    localStorage.setItem('user', JSON.stringify(optimisticUser));

    try {
      const data = await api.updateProfile(profileData);
      if (data && (data.success || data.user)) {
        const mergedUser = withSavedPreference({
          ...optimisticUser,
          ...(data.user || {}),
          ...(profileData.displayPreference ? { displayPreference: profileData.displayPreference } : {}),
        });
        setUser(mergedUser);
        localStorage.setItem('user', JSON.stringify(mergedUser));
        return { success: true, user: mergedUser };
      }
      return { success: true, user: optimisticUser, ...data };
    } catch (err) {
      if (err?.status && err.status >= 400 && err.status < 500) {
        setUser(baseUser);
        localStorage.setItem('user', JSON.stringify(baseUser));
        throw err;
      }
      console.warn('Remote profile sync warning (saved locally):', err?.message);
      return { success: true, user: optimisticUser };
    }
  };

  const deleteAccount = async () => {
    const data = await api.deleteAccount();
    if (data.success) logout();
    return data;
  };

  return (
    <AuthContext.Provider
      value={{
        user,
        token,
        loading,
        isAuthenticated: !!user && !!token,
        login,
        signup,
        linkDevice,
        logout,
        updateProfile,
        deleteAccount,
      }}
    >
      {children}
    </AuthContext.Provider>
  );
};

export const useAuth = () => {
  const context = useContext(AuthContext);
  if (!context) {
    throw new Error('useAuth must be used within an AuthProvider');
  }
  return context;
};
