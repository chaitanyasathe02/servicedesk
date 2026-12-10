import type { PublicUser } from './types';

export class ApiError extends Error {
  readonly statusCode: number;
  readonly messages: string[];

  constructor(statusCode: number, message: string | string[]) {
    const messages = Array.isArray(message) ? message : [message];
    super(messages.join('; '));
    this.name = 'ApiError';
    this.statusCode = statusCode;
    this.messages = messages;
  }
}

export interface RefreshResult {
  accessToken: string;
  user: PublicUser;
}

let accessToken: string | null = null;
let refreshInFlight: Promise<RefreshResult> | null = null;
let onSessionLost: (() => void) | null = null;

export function setAccessToken(token: string | null): void {
  accessToken = token;
}

/** Called when a refresh fails mid-session so the app can clear state and go to /login. */
export function setSessionLostHandler(handler: (() => void) | null): void {
  onSessionLost = handler;
}

async function parseError(res: Response): Promise<ApiError> {
  try {
    const body = (await res.json()) as { message?: string | string[] };
    return new ApiError(res.status, body.message ?? res.statusText);
  } catch {
    return new ApiError(res.status, res.statusText || 'Request failed');
  }
}

function send(path: string, init: RequestInit, token: string | null): Promise<Response> {
  const headers = new Headers(init.headers);
  if (init.body) headers.set('Content-Type', 'application/json');
  if (token) headers.set('Authorization', `Bearer ${token}`);
  return fetch(`/api${path}`, { ...init, headers, credentials: 'include' });
}

/** Refreshes the access token. Concurrent callers share one request. */
export function refreshSession(): Promise<RefreshResult> {
  refreshInFlight ??= (async () => {
    try {
      const res = await send('/auth/refresh', { method: 'POST' }, null);
      if (!res.ok) throw await parseError(res);
      const data = (await res.json()) as RefreshResult;
      accessToken = data.accessToken;
      return data;
    } finally {
      refreshInFlight = null;
    }
  })();
  return refreshInFlight;
}

export async function request<T>(path: string, init: RequestInit = {}): Promise<T> {
  const isAuthPath = path.startsWith('/auth/');
  let res = await send(path, init, accessToken);

  if (res.status === 401 && !isAuthPath) {
    try {
      const { accessToken: fresh } = await refreshSession();
      res = await send(path, init, fresh);
    } catch {
      accessToken = null;
      onSessionLost?.();
      throw new ApiError(401, 'Session expired');
    }
  }

  if (!res.ok) throw await parseError(res);
  if (res.status === 204) return undefined as T;
  return (await res.json()) as T;
}

