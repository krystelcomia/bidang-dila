import React, { createContext, useCallback, useContext, useEffect, useState } from 'react';
import { apiFetch } from '../lib/api';
import type { PublicSettings, User } from '../lib/types';

interface AuthContextValue {
  user: User | null;
  publicSettings: PublicSettings;
  loading: boolean;
  refreshUser: () => Promise<void>;
  login: (identifier: string, password: string, rememberMe: boolean) => Promise<User>;
  register: (payload: {
    fullName: string;
    studentId: string;
    email: string;
    username: string;
    password: string;
    confirmPassword: string;
    gradeLevel?: string;
    section?: string;
  }) => Promise<User>;
  logout: () => Promise<void>;
}

const DEFAULT_SETTINGS: PublicSettings = {
  questionAssignmentMode: 'random',
  defaultPrepSeconds: 15,
  allowTranscriptEditBeforeSubmit: true,
};

const AuthContext = createContext<AuthContextValue | null>(null);

export function AuthProvider({ children }: { children: React.ReactNode }) {
  const [user, setUser] = useState<User | null>(null);
  const [publicSettings, setPublicSettings] = useState<PublicSettings>(DEFAULT_SETTINGS);
  const [loading, setLoading] = useState(true);

  const refreshUser = useCallback(async () => {
    try {
      const data = await apiFetch<{ user: User | null; publicSettings: PublicSettings }>(
        '/api/auth/me'
      );
      setUser(data.user);
      if (data.publicSettings) {
        setPublicSettings(data.publicSettings);
      }
    } catch {
      setUser(null);
    } finally {
      setLoading(false);
    }
  }, []);

  useEffect(() => {
    void refreshUser();
  }, [refreshUser]);

  const login = useCallback(async (identifier: string, password: string, rememberMe: boolean) => {
    const data = await apiFetch<{ user: User }>('/api/auth/login', {
      method: 'POST',
      body: JSON.stringify({ identifier, password, rememberMe }),
    });
    setUser(data.user);
    return data.user;
  }, []);

  const register = useCallback(
    async (payload: {
      fullName: string;
      studentId: string;
      email: string;
      username: string;
      password: string;
      confirmPassword: string;
      gradeLevel?: string;
      section?: string;
    }) => {
      const data = await apiFetch<{ user: User }>('/api/auth/register', {
        method: 'POST',
        body: JSON.stringify(payload),
      });
      setUser(data.user);
      return data.user;
    },
    []
  );

  const logout = useCallback(async () => {
    try {
      await apiFetch('/api/auth/logout', { method: 'POST' });
    } finally {
      setUser(null);
    }
  }, []);

  return (
    <AuthContext.Provider
      value={{ user, publicSettings, loading, refreshUser, login, register, logout }}
    >
      {children}
    </AuthContext.Provider>
  );
}

export function useAuth(): AuthContextValue {
  const ctx = useContext(AuthContext);
  if (!ctx) {
    throw new Error('useAuth must be used inside AuthProvider');
  }
  return ctx;
}
