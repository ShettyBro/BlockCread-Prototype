/**
 * Copyright (c) 2026 Sudeep J Shivashettar. All rights reserved.
 * Author: Sudeep J Shivashettar
 * Project: BlockCred - Decentralised Certificate Issuance and Verification System Using Blockchain
 *
 * SPDX-License-Identifier: UNLICENSED
 */
import { apiRequest, setAccessToken } from "./client";
import type { AuthUser } from "./types";

type LoginResponse = {
  accessToken: string;
  accessTokenExpiresIn: number;
  forcePasswordReset: boolean;
  user: AuthUser;
};

export const authApi = {
  async login(loginId: string, password: string) {
    const data = await apiRequest<LoginResponse>("/api/v1/auth/login", {
      method: "POST",
      body: { loginId, password },
      skipAuth: true,
    });
    setAccessToken(data.accessToken);
    return data;
  },

  async refresh() {
    const data = await apiRequest<{ accessToken: string; accessTokenExpiresIn: number }>("/api/v1/auth/refresh", {
      method: "POST",
      skipAuth: true,
    });
    setAccessToken(data.accessToken);
    return data;
  },

  async logout() {
    try {
      await apiRequest("/api/v1/auth/logout", { method: "POST" });
    } finally {
      setAccessToken(null);
    }
  },

  changePassword(currentPassword: string, newPassword: string) {
    return apiRequest<{ passwordChanged: true }>("/api/v1/auth/change-password", {
      method: "POST",
      body: { currentPassword, newPassword },
    });
  },

  me() {
    return apiRequest<AuthUser & { email?: string; forcePasswordReset: boolean }>("/api/v1/auth/me");
  },

  forgotPassword() {
    return apiRequest<{ message: string }>("/api/v1/auth/forgot-password", { method: "POST", skipAuth: true });
  },
};
