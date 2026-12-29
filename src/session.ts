export interface Session {
  token: string;
  expiresAt: number;
  name: string;
  email: string;
}

const KEY = 'fiapx.session';

/** Reads the name and e-mail for display only: the services are the ones that validate the token. */
export function profileFromToken(token: string): { name: string; email: string } {
  try {
    const payload = (token.split('.')[1] ?? '').replace(/-/g, '+').replace(/_/g, '/');
    const bytes = Uint8Array.from(atob(payload), (c) => c.charCodeAt(0));
    const claims = JSON.parse(new TextDecoder().decode(bytes)) as { name?: string; email?: string };
    return { name: claims.name ?? claims.email ?? '', email: claims.email ?? '' };
  } catch {
    return { name: '', email: '' };
  }
}

export function startSession(token: string, expiresInSeconds: number): Session {
  const session = { token, expiresAt: Date.now() + expiresInSeconds * 1000, ...profileFromToken(token) };
  sessionStorage.setItem(KEY, JSON.stringify(session));
  return session;
}

export function loadSession(): Session | null {
  try {
    const session = JSON.parse(sessionStorage.getItem(KEY) ?? 'null') as Session | null;
    return session && session.expiresAt > Date.now() ? session : null;
  } catch {
    return null;
  }
}

export function endSession(): void {
  sessionStorage.removeItem(KEY);
}
