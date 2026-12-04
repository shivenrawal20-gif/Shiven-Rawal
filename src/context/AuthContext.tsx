import React, { createContext, useCallback, useContext, useEffect, useState } from 'react';
import { onAuthStateChanged, signInWithPopup, signOut as firebaseSignOut, User } from 'firebase/auth';
import { auth, googleAuthProvider } from '../lib/firebase.ts';
import { AppUser, UserRole } from '../types/competition.ts';

interface AuthContextValue {
  firebaseUser: User | null;
  dbUser: AppUser | null;
  effectiveRole: UserRole;
  rolePreview: UserRole | null;
  setRolePreview: (role: UserRole | null) => void;
  loading: boolean;
  authError: string | null;
  signInWithGoogle: () => Promise<void>;
  signOut: () => Promise<void>;
  apiFetch: <T = any>(url: string, options?: RequestInit) => Promise<T>;
  refreshUser: () => Promise<void>;
}

const AuthContext = createContext<AuthContextValue | null>(null);

export function AuthProvider({ children }: { children: React.ReactNode }) {
  const [firebaseUser, setFirebaseUser] = useState<User | null>(null);
  const [dbUser, setDbUser] = useState<AppUser | null>(null);
  const [rolePreview, setRolePreview] = useState<UserRole | null>(null);
  const [loading, setLoading] = useState(true);
  const [authError, setAuthError] = useState<string | null>(null);

  const syncWithBackend = useCallback(async (user: User | null) => {
    if (!user) {
      setDbUser(null);
      setRolePreview(null);
      setLoading(false);
      return;
    }
    try {
      const token = await user.getIdToken();
      const res = await fetch('/api/me', {
        headers: { Authorization: `Bearer ${token}` },
      });
      if (res.ok) {
        const data = await res.json();
        setDbUser(data.user);
        setAuthError(null);
      } else {
        const err = await res.json().catch(() => ({}));
        setAuthError(err.error || 'Unable to verify user profile.');
      }
    } catch (error) {
      console.error('Failed to sync user profile:', error);
      setAuthError('Network error while signing in.');
    } finally {
      setLoading(false);
    }
  }, []);

  useEffect(() => {
    const unsub = onAuthStateChanged(auth, (user) => {
      setFirebaseUser(user);
      syncWithBackend(user);
    });
    return () => unsub();
  }, [syncWithBackend]);

  const signInWithGoogle = useCallback(async () => {
    setAuthError(null);
    try {
      await signInWithPopup(auth, googleAuthProvider);
    } catch (error: any) {
      if (error?.code !== 'auth/popup-closed-by-user') {
        setAuthError(error?.message || 'Google Sign-In failed.');
      }
    }
  }, []);

  const signOut = useCallback(async () => {
    await firebaseSignOut(auth);
    setDbUser(null);
    setRolePreview(null);
  }, []);

  const apiFetch = useCallback(
    async <T = any>(url: string, options: RequestInit = {}): Promise<T> => {
      const headers = new Headers(options.headers || {});
      if (!headers.has('Content-Type') && options.body) {
        headers.set('Content-Type', 'application/json');
      }
      if (auth.currentUser) {
        const token = await auth.currentUser.getIdToken();
        headers.set('Authorization', `Bearer ${token}`);
      }
      const res = await fetch(url, { ...options, headers });
      const data = await res.json().catch(() => ({}));
      if (!res.ok) {
        throw new Error(data.error || `Request failed (${res.status})`);
      }
      return data as T;
    },
    [],
  );

  const refreshUser = useCallback(async () => {
    await syncWithBackend(auth.currentUser);
  }, [syncWithBackend]);

  const effectiveRole: UserRole =
    dbUser?.role === 'super_admin' && rolePreview ? rolePreview : dbUser?.role || 'viewer';

  return (
    <AuthContext.Provider
      value={{
        firebaseUser,
        dbUser,
        effectiveRole,
        rolePreview,
        setRolePreview,
        loading,
        authError,
        signInWithGoogle,
        signOut,
        apiFetch,
        refreshUser,
      }}
    >
      {children}
    </AuthContext.Provider>
  );
}

export function useAuth() {
  const ctx = useContext(AuthContext);
  if (!ctx) throw new Error('useAuth must be used inside AuthProvider');
  return ctx;
}
