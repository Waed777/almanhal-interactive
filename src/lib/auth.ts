// Staff sign-in with Supabase Auth (email + password) through its REST endpoints.
// Students never sign in and never have passwords.
import { config } from './config';

export type AuthSession = {
  access_token: string;
  refresh_token: string;
  expires_at: number; // unix seconds
  user: { id: string; email: string };
};

const KEY = 'ami.staff.session';
const listeners = new Set<() => void>();

export function onAuthChange(fn: () => void): () => void {
  listeners.add(fn);
  return () => listeners.delete(fn);
}
const emit = () => listeners.forEach((l) => l());

export function readSession(): AuthSession | null {
  try {
    const raw = localStorage.getItem(KEY);
    if (!raw) return null;
    const s = JSON.parse(raw) as AuthSession;
    return s?.access_token && s?.refresh_token ? s : null;
  } catch {
    return null;
  }
}

function writeSession(s: AuthSession | null) {
  try {
    if (s) localStorage.setItem(KEY, JSON.stringify(s));
    else localStorage.removeItem(KEY);
  } catch {
    /* storage unavailable (private mode): session lives only in memory for this tab */
  }
  memory = s;
  emit();
}

let memory: AuthSession | null = null;

export function clearSession() {
  writeSession(null);
}

type TokenResponse = {
  access_token: string;
  refresh_token: string;
  expires_in: number;
  expires_at?: number;
  user: { id: string; email: string };
};

export class AuthError extends Error {
  code: string;
  constructor(code: string) {
    super(code);
    this.code = code;
  }
}

async function tokenRequest(grant: 'password' | 'refresh_token', body: Record<string, string>): Promise<AuthSession> {
  let res: Response;
  try {
    res = await fetch(`${config.supabaseUrl}/auth/v1/token?grant_type=${grant}`, {
      method: 'POST',
      headers: { apikey: config.supabaseKey, 'Content-Type': 'application/json' },
      body: JSON.stringify(body),
      cache: 'no-store',
    });
  } catch {
    throw new AuthError('network');
  }
  const data = (await res.json().catch(() => ({}))) as Partial<TokenResponse> & {
    error?: string;
    error_code?: string;
    msg?: string;
    error_description?: string;
  };
  if (!res.ok || !data.access_token || !data.refresh_token || !data.user) {
    const code = data.error_code ?? data.error ?? '';
    if (res.status === 429) throw new AuthError('rate_limited');
    if (code === 'email_not_confirmed') throw new AuthError('email_not_confirmed');
    if (code === 'invalid_credentials' || code === 'invalid_grant') throw new AuthError(grant === 'password' ? 'invalid_credentials' : 'not_authenticated');
    throw new AuthError(res.status >= 500 ? 'server' : grant === 'password' ? 'invalid_credentials' : 'not_authenticated');
  }
  const now = Math.floor(Date.now() / 1000);
  return {
    access_token: data.access_token,
    refresh_token: data.refresh_token,
    expires_at: data.expires_at ?? now + (data.expires_in ?? 3600),
    user: { id: data.user.id, email: data.user.email },
  };
}

export async function signIn(email: string, password: string): Promise<AuthSession> {
  if (!config.configured) throw new AuthError('config');
  const s = await tokenRequest('password', { email: email.trim().toLowerCase(), password });
  writeSession(s);
  return s;
}

let refreshing: Promise<boolean> | null = null;
export function refreshSession(): Promise<boolean> {
  const s = memory ?? readSession();
  if (!s) return Promise.resolve(false);
  if (!refreshing) {
    refreshing = tokenRequest('refresh_token', { refresh_token: s.refresh_token })
      .then((ns) => {
        writeSession(ns);
        return true;
      })
      .catch((e: AuthError) => {
        if (e.code !== 'network') writeSession(null);
        return false;
      })
      .finally(() => {
        refreshing = null;
      });
  }
  return refreshing;
}

export async function getAccessToken(): Promise<string | null> {
  const s = memory ?? readSession();
  if (!s) return null;
  if (s.expires_at - 60 <= Math.floor(Date.now() / 1000)) {
    const ok = await refreshSession();
    if (!ok) return null;
    return (memory ?? readSession())?.access_token ?? null;
  }
  return s.access_token;
}

export async function signOut(): Promise<void> {
  const s = memory ?? readSession();
  writeSession(null);
  if (s) {
    try {
      await fetch(`${config.supabaseUrl}/auth/v1/logout`, {
        method: 'POST',
        headers: { apikey: config.supabaseKey, Authorization: `Bearer ${s.access_token}` },
      });
    } catch {
      /* the local session is already gone */
    }
  }
}
