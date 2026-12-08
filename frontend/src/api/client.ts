/**
 * Copyright (c) 2026 Sudeep J Shivashettar. All rights reserved.
 * Author: Sudeep J Shivashettar
 * Project: BlockCred - Decentralised Certificate Issuance and Verification System Using Blockchain
 *
 * SPDX-License-Identifier: UNLICENSED
 */
// Central API client: envelope, single place for auth headers, 401
// refresh-and-retry, error mapping, and request IDs. Nothing else in this app calls
// fetch directly.
// VITE_API_BASE_URL must include a scheme (https://). Without one, `${BASE_URL}${path}`
// below is a scheme-relative string that fetch() resolves against the current page's
// origin instead of the API host. It still "works" in dev (http://localhost:5173 has
// a scheme) but silently breaks every request in prod if the env var is ever set to a
// bare hostname. Normalize defensively so a misconfigured env var fails loudly in the
// console instead of producing a mystifyingly-malformed request URL.
const RAW_BASE_URL = import.meta.env.VITE_API_BASE_URL as string;
if (!RAW_BASE_URL) {
  throw new Error('VITE_API_BASE_URL is not set.');
}
const BASE_URL = /^https?:\/\//.test(RAW_BASE_URL) ? RAW_BASE_URL : `https://${RAW_BASE_URL}`;
if (BASE_URL !== RAW_BASE_URL) {
  console.error(
    `VITE_API_BASE_URL ("${RAW_BASE_URL}") is missing its scheme -- falling back to ` +
      `"${BASE_URL}". Fix the environment variable; do not rely on this fallback.`
  );
}

let accessToken: string | null = null;
let refreshPromise: Promise<boolean> | null = null;
let onUnauthorized: (() => void) | null = null;

export function setAccessToken(token: string | null) {
  accessToken = token;
}
export function getAccessToken() {
  return accessToken;
}
// AuthContext registers a callback so a failed refresh can clear session state and
// redirect to login, without client.ts needing to import React/router.
export function setUnauthorizedHandler(fn: (() => void) | null) {
  onUnauthorized = fn;
}

export class ApiClientError extends Error {
  code: string;
  status: number;
  requestId?: string;
  retryAfterSeconds?: number;
  constructor(code: string, message: string, status: number, requestId?: string, retryAfterSeconds?: number) {
    super(message);
    this.code = code;
    this.status = status;
    this.requestId = requestId;
    this.retryAfterSeconds = retryAfterSeconds;
  }
}

async function refreshAccessToken(): Promise<boolean> {
  if (!refreshPromise) {
    refreshPromise = (async () => {
      try {
        const res = await fetch(`${BASE_URL}/api/v1/auth/refresh`, { method: "POST", credentials: "include" });
        const body = await res.json().catch(() => null);
        if (res.ok && body?.success) {
          setAccessToken(body.data.accessToken);
          return true;
        }
        setAccessToken(null);
        return false;
      } catch {
        setAccessToken(null);
        return false;
      } finally {
        refreshPromise = null;
      }
    })();
  }
  return refreshPromise;
}

type RequestOptions = {
  method?: "GET" | "POST" | "PATCH" | "PUT" | "DELETE";
  body?: unknown;
  skipAuth?: boolean;
  rawBody?: BodyInit;
  contentType?: string;
  headers?: Record<string, string>;
};

export async function apiRequest<T>(path: string, options: RequestOptions = {}): Promise<T> {
  const { method = "GET", body, skipAuth, rawBody, contentType, headers: extraHeaders } = options;

  const doFetch = async () => {
    const headers: Record<string, string> = { ...extraHeaders };
    if (!skipAuth && accessToken) headers.Authorization = `Bearer ${accessToken}`;
    let fetchBody: BodyInit | undefined;
    if (rawBody !== undefined) {
      fetchBody = rawBody;
      if (contentType) headers["Content-Type"] = contentType;
    } else if (body !== undefined) {
      headers["Content-Type"] = "application/json";
      fetchBody = JSON.stringify(body);
    }
    return fetch(`${BASE_URL}${path}`, { method, headers, body: fetchBody, credentials: "include" });
  };

  let res = await doFetch();

  if (res.status === 401 && !skipAuth) {
    const refreshed = await refreshAccessToken();
    if (refreshed) {
      res = await doFetch();
    } else {
      onUnauthorized?.();
    }
  }

  let json: { success: boolean; data?: T; error?: { code: string; message: string }; requestId?: string } | null = null;
  try {
    json = await res.json();
  } catch {
    // no/invalid JSON body
  }

  if (!res.ok || !json?.success) {
    const err = json?.error || { code: "INTERNAL_ERROR", message: "Something went wrong. Please try again." };
    const retryAfter = res.headers.get("Retry-After");
    throw new ApiClientError(err.code, err.message, res.status, json?.requestId, retryAfter ? Number(retryAfter) : undefined);
  }

  return json.data as T;
}

export function apiBaseUrl() {
  return BASE_URL;
}
