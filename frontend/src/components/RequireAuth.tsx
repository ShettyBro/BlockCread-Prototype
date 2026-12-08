/**
 * Copyright (c) 2026 Sudeep J Shivashettar. All rights reserved.
 * Author: Sudeep J Shivashettar
 * Project: BlockCred - Decentralised Certificate Issuance and Verification System Using Blockchain
 *
 * SPDX-License-Identifier: UNLICENSED
 */
import type { ReactNode } from "react";
import { Navigate, useLocation } from "react-router-dom";
import { useAuth } from "../contexts/AuthContext";
import type { Role } from "../api/types";

// Route guard, UI-level only. UI visibility is never a substitute for backend
// authorization: every real authorization decision still happens on the backend;
// this only decides what to render.
export function RequireAuth({ roles, children }: { roles: Role[]; children: ReactNode }) {
  const { user, loading, forcePasswordReset } = useAuth();
  const location = useLocation();

  if (loading) {
    return (
      <div className="flex min-h-screen items-center justify-center">
        <div
          className="h-8 w-8 animate-spin rounded-full border-2 border-t-transparent"
          style={{ borderColor: "var(--accent)", borderTopColor: "transparent" }}
        />
      </div>
    );
  }

  if (!user || !roles.includes(user.role)) {
    const loginPath =
      roles.includes("STUDENT") ? "/student/login"
      : roles.includes("RECRUITER") ? "/recruiter/login"
      : roles.includes("SUPER_ADMIN") ? "/ad-login"
      : "/institution/login";
    return <Navigate to={loginPath} state={{ from: location }} replace />;
  }

  if (forcePasswordReset && location.pathname !== "/reset-password") {
    return <Navigate to="/reset-password" replace />;
  }

  return <>{children}</>;
}
