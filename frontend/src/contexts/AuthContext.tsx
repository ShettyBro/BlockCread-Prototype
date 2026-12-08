/**
 * Copyright (c) 2026 Sudeep J Shivashettar. All rights reserved.
 * Author: Sudeep J Shivashettar
 * Project: BlockCred - Decentralised Certificate Issuance and Verification System Using Blockchain
 *
 * SPDX-License-Identifier: UNLICENSED
 */
import { createContext, useCallback, useContext, useEffect, useState, type ReactNode } from "react";
import { authApi } from "../api/auth";
import { setUnauthorizedHandler } from "../api/client";
import { ApiClientError } from "../api/client";
import type { AuthUser } from "../api/types";

type AuthState = {
  user: AuthUser | null;
  loading: boolean;
  forcePasswordReset: boolean;
  login: (loginId: string, password: string) => Promise<AuthUser>;
  logout: () => Promise<void>;
  clearForcePasswordReset: () => void;
};

const AuthContext = createContext<AuthState | null>(null);

export function AuthProvider({ children }: { children: ReactNode }) {
  const [user, setUser] = useState<AuthUser | null>(null);
  const [loading, setLoading] = useState(true);
  const [forcePasswordReset, setForcePasswordReset] = useState(false);

  useEffect(() => {
    setUnauthorizedHandler(() => {
      setUser(null);
      setForcePasswordReset(false);
    });
    return () => setUnauthorizedHandler(null);
  }, []);

  // The access token only ever lives in memory. On a hard page reload it's gone, so
  // the only way to know if the visitor still has a valid session is to try the
  // refresh-token cookie once on mount.
  useEffect(() => {
    (async () => {
      try {
        await authApi.refresh();
        const profile = await authApi.me();
        setUser(profile);
        setForcePasswordReset(profile.forcePasswordReset);
      } catch {
        setUser(null);
      } finally {
        setLoading(false);
      }
    })();
  }, []);

  const login = useCallback(async (loginId: string, password: string) => {
    const result = await authApi.login(loginId, password);
    setUser(result.user);
    setForcePasswordReset(result.forcePasswordReset);
    return result.user;
  }, []);

  const logout = useCallback(async () => {
    // Clear local session state immediately so the UI responds instantly: the
    // server-side refresh-token revocation doesn't need to block that.
    setUser(null);
    setForcePasswordReset(false);
    authApi.logout().catch(() => {});
  }, []);

  const clearForcePasswordReset = useCallback(() => setForcePasswordReset(false), []);

  return (
    <AuthContext.Provider value={{ user, loading, forcePasswordReset, login, logout, clearForcePasswordReset }}>
      {children}
    </AuthContext.Provider>
  );
}

export function useAuth() {
  const ctx = useContext(AuthContext);
  if (!ctx) throw new Error("useAuth must be used inside <AuthProvider>");
  return ctx;
}

export function isApiError(err: unknown): err is ApiClientError {
  return err instanceof ApiClientError;
}
