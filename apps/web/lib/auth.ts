'use client';

/**
 * Browser session helpers.
 *
 * A real session is an access + refresh token issued by the API after OTP login.
 * Demo mode is separate: it only shows sample data stored in this browser and
 * never grants access to anything on the server (or to the admin area).
 */

export interface SessionUser {
  id: string;
  phone: string;
  name?: string | null;
  email?: string | null;
  role: 'SUPER_ADMIN' | 'ADMIN' | 'BUSINESS_OWNER' | 'BUSINESS_STAFF' | 'CUSTOMER';
  businessId?: string | null;
  business?: { id: string; name: string; status: string; category?: string } | null;
}

const ACCESS = 'collectflow_token';
const REFRESH = 'collectflow_refresh';
const USER = 'collectflow_user';
const DEMO = 'collectflow_demo';

export function saveSession(s: { user?: SessionUser; accessToken: string; refreshToken: string }) {
  localStorage.setItem(ACCESS, s.accessToken);
  localStorage.setItem(REFRESH, s.refreshToken);
  if (s.user) localStorage.setItem(USER, JSON.stringify(s.user));
  localStorage.removeItem(DEMO);
}

export function clearSession() {
  [ACCESS, REFRESH, USER, DEMO].forEach((k) => localStorage.removeItem(k));
}

export function storedUser(): SessionUser | null {
  try {
    const raw = localStorage.getItem(USER);
    return raw && localStorage.getItem(ACCESS) ? (JSON.parse(raw) as SessionUser) : null;
  } catch {
    return null;
  }
}

export function startDemo() {
  [ACCESS, REFRESH, USER].forEach((k) => localStorage.removeItem(k));
  localStorage.setItem(DEMO, '1');
}

export function isDemo() {
  return localStorage.getItem(DEMO) === '1' && !localStorage.getItem(ACCESS);
}

/** Reads the API's `{ success, data }` envelope, throwing the server's message on errors. */
async function unwrap(res: Response) {
  let body: any = null;
  try {
    body = await res.json();
  } catch {}
  if (!res.ok) {
    const msg = body?.message || body?.error?.message || (res.status === 429 ? 'Too many attempts. Please wait a minute.' : `Request failed (${res.status})`);
    const err = new Error(Array.isArray(msg) ? msg[0] : msg) as Error & { status?: number; errors?: any };
    err.status = res.status;
    err.errors = body?.errors;
    throw err;
  }
  return body && typeof body === 'object' && 'data' in body ? body.data : body;
}

let refreshing: Promise<boolean> | null = null;

async function refresh(): Promise<boolean> {
  const token = localStorage.getItem(REFRESH);
  if (!token) return false;
  refreshing ??= (async () => {
    try {
      const res = await fetch('/api/auth/refresh', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ refreshToken: token }),
      });
      const data = await unwrap(res);
      saveSession({ accessToken: data.accessToken, refreshToken: data.refreshToken });
      return true;
    } catch {
      return false;
    } finally {
      refreshing = null;
    }
  })();
  return refreshing;
}

/** fetch() against the API with the access token, refreshing it once if it expired. */
export async function api<T = any>(path: string, init: RequestInit & { json?: unknown } = {}): Promise<T> {
  const { json, ...rest } = init;
  const call = () => {
    const headers = new Headers(rest.headers);
    const token = localStorage.getItem(ACCESS);
    if (token) headers.set('Authorization', `Bearer ${token}`);
    if (json !== undefined) headers.set('Content-Type', 'application/json');
    return fetch(`/api${path}`, { ...rest, headers, body: json !== undefined ? JSON.stringify(json) : rest.body });
  };
  let res = await call();
  if (res.status === 401 && (await refresh())) res = await call();
  return unwrap(res);
}

/** Public (no token) API call, e.g. sending or verifying an OTP. */
export async function publicApi<T = any>(path: string, json: unknown): Promise<T> {
  const res = await fetch(`/api${path}`, { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify(json) });
  return unwrap(res);
}

/** Asks the server who is logged in. Returns null if the session is missing or invalid. */
export async function currentUser(): Promise<SessionUser | null> {
  if (!localStorage.getItem(ACCESS) && !localStorage.getItem(REFRESH)) return null;
  try {
    const me = await api<SessionUser>('/auth/me');
    const prev = storedUser();
    const merged = { ...prev, ...me } as SessionUser;
    localStorage.setItem(USER, JSON.stringify(merged));
    return merged;
  } catch (e: any) {
    if (e?.status === 401 || e?.status === 403) clearSession();
    return null;
  }
}

export async function logout() {
  const refreshToken = localStorage.getItem(REFRESH);
  try {
    if (localStorage.getItem(ACCESS)) await api('/auth/logout', { method: 'POST', json: { refreshToken } });
  } catch {}
  clearSession();
}

export function homeFor(user: SessionUser) {
  if (user.role === 'SUPER_ADMIN' || user.role === 'ADMIN') return '/admin';
  if (user.role === 'CUSTOMER') return '/portal';
  return user.businessId ? '/dashboard' : '/register?step=2';
}
