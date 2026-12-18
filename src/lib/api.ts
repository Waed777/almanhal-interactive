import { config } from './config';
import { getAccessToken, refreshSession, clearSession } from './auth';

export class ApiError extends Error {
  code: string;
  status: number;
  detail?: string;
  constructor(code: string, status = 0, detail?: string) {
    super(code);
    this.code = code;
    this.status = status;
    this.detail = detail;
  }
}

type RpcOptions = {
  /** 'staff' sends the signed-in staff JWT; 'public' sends only the publishable key. */
  as?: 'public' | 'staff';
  /** Retries for network / 5xx failures. Only use for calls that are safe to repeat. */
  retries?: number;
  timeoutMs?: number;
};

const sleep = (ms: number) => new Promise((r) => setTimeout(r, ms));

function mapPgError(status: number, body: { code?: string; message?: string; details?: string; hint?: string }): ApiError {
  const msg = body?.message ?? '';
  if (body?.code === '42501' || msg === 'forbidden') return new ApiError(msg === 'not_authenticated' ? 'not_authenticated' : 'forbidden', status);
  if (msg === 'not_authenticated') return new ApiError('not_authenticated', status);
  if (body?.code === '23505') return new ApiError('duplicate', status);
  if (body?.code === '23514' || body?.code === '22P02' || body?.code === '22007' || body?.code === '22008') return new ApiError('invalid_data', status);
  if (body?.code === 'P0002' || msg === 'not_found') return new ApiError('not_found', status);
  if (msg.startsWith('invalid_content')) return new ApiError('invalid_content', status, msg.replace(/^invalid_content:\s*/, ''));
  if (/^[a-z_]+$/.test(msg)) return new ApiError(msg, status);
  if (status === 401) return new ApiError('not_authenticated', status);
  return new ApiError('server', status, msg);
}

async function once(fn: string, args: Record<string, unknown>, as: 'public' | 'staff', timeoutMs: number): Promise<unknown> {
  const headers: Record<string, string> = {
    apikey: config.supabaseKey,
    'Content-Type': 'application/json',
    Accept: 'application/json',
  };
  if (as === 'staff') {
    const token = await getAccessToken();
    if (!token) throw new ApiError('not_authenticated', 401);
    headers.Authorization = `Bearer ${token}`;
  }
  const ctrl = new AbortController();
  const timer = setTimeout(() => ctrl.abort(), timeoutMs);
  let res: Response;
  try {
    res = await fetch(`${config.supabaseUrl}/rest/v1/rpc/${fn}`, {
      method: 'POST',
      headers,
      body: JSON.stringify(args),
      signal: ctrl.signal,
      cache: 'no-store',
    });
  } catch (e) {
    throw new ApiError(ctrl.signal.aborted ? 'timeout' : 'network');
  } finally {
    clearTimeout(timer);
  }
  const text = await res.text();
  let body: unknown = null;
  try {
    body = text ? JSON.parse(text) : null;
  } catch {
    body = null;
  }
  if (!res.ok) {
    if (res.status >= 500) throw new ApiError('server', res.status);
    throw mapPgError(res.status, (body ?? {}) as { code?: string; message?: string });
  }
  return body;
}

/** Calls a Postgres function through the Supabase REST API. */
export async function rpc<T>(fn: string, args: Record<string, unknown> = {}, opts: RpcOptions = {}): Promise<T> {
  if (!config.configured) throw new ApiError('config');
  const as = opts.as ?? 'public';
  const retries = opts.retries ?? 0;
  const timeoutMs = opts.timeoutMs ?? 15000;
  let attempt = 0;
  let refreshed = false;
  for (;;) {
    try {
      return (await once(fn, args, as, timeoutMs)) as T;
    } catch (err) {
      const e = err as ApiError;
      if (as === 'staff' && e.code === 'not_authenticated' && !refreshed) {
        refreshed = true;
        const ok = await refreshSession().catch(() => false);
        if (ok) continue;
        clearSession();
      }
      const transient = e.code === 'network' || e.code === 'timeout' || e.code === 'server';
      if (transient && attempt < retries) {
        await sleep([700, 1600, 3200, 5000][attempt] ?? 5000);
        attempt += 1;
        continue;
      }
      throw e;
    }
  }
}

/** Public functions answer {ok:false, error} instead of failing; turn that into an ApiError. */
export async function publicCall<T>(fn: string, args: Record<string, unknown>, retries = 0): Promise<T> {
  const res = await rpc<{ ok: boolean; error?: string } & T>(fn, args, { as: 'public', retries });
  if (!res || res.ok !== true) throw new ApiError(res?.error ?? 'server', 400);
  return res as T;
}

export const staffCall = <T>(fn: string, args: Record<string, unknown> = {}, retries = 1) =>
  rpc<T>(fn, args, { as: 'staff', retries });
