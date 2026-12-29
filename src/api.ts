const configuredUrl: string = import.meta.env.VITE_API_URL ?? '';
/** Empty means the same origin as the page. */
const API_URL = configuredUrl.replace(/\/+$/, '');

/** False on a public build made without an API: the site then shows the product without offering accounts. */
export const accountsOpen = import.meta.env.DEV || configuredUrl !== '';

export type VideoStatus = 'PENDING_UPLOAD' | 'UPLOADED' | 'PROCESSING' | 'COMPLETED' | 'FAILED' | 'EXPIRED';

export interface Video {
  id: string;
  fileName: string;
  status: VideoStatus;
  frameCount: number | null;
  errorCode: string | null;
  errorMessage: string | null;
  createdAt: string;
  completedAt: string | null;
}

export interface VideoDetail {
  id: string;
  fileName: string;
  resultSizeBytes: number | null;
}

export interface VideoPage {
  items: Video[];
  page: number;
  pageSize: number;
  total: number;
}

export interface CreatedVideo {
  videoId: string;
  uploadUrl: string;
  expiresAt: string;
}

export class ApiError extends Error {
  constructor(
    readonly status: number,
    message: string,
    /** Seconds to wait before trying again (429). */
    readonly retryAfter: number | null = null,
  ) {
    super(message);
  }
}

interface Problem {
  title?: string;
  detail?: string;
  errors?: Record<string, string[]>;
}

/** The services answer errors as RFC 9457 problem details; validation errors come per field. */
export function problemMessage(status: number, problem: Problem | null): string {
  const fields = Object.values(problem?.errors ?? {}).flat();
  if (fields.length > 0) return fields.join(' ');
  if (problem?.detail) return problem.detail;
  if (status >= 500) return 'O serviço está indisponível. Tente de novo em instantes.';
  return problem?.title ?? `Erro ${status}.`;
}

async function send(path: string, init: RequestInit = {}, token?: string): Promise<Response> {
  const headers = new Headers(init.headers);
  if (token) headers.set('Authorization', `Bearer ${token}`);
  if (init.body) headers.set('Content-Type', 'application/json');

  let response: Response;
  try {
    response = await fetch(API_URL + path, { ...init, headers });
  } catch (error) {
    if (init.signal?.aborted) throw error;
    throw new ApiError(0, 'Sem conexão com a plataforma. Verifique se ela está no ar.');
  }
  if (!response.ok) {
    const problem = (await response.json().catch(() => null)) as Problem | null;
    const retryAfter = Number(response.headers.get('Retry-After')) || null;
    throw new ApiError(response.status, problemMessage(response.status, problem), retryAfter);
  }
  return response;
}

export async function login(email: string, password: string): Promise<{ accessToken: string; expiresIn: number }> {
  try {
    const response = await send('/auth/login', { method: 'POST', body: JSON.stringify({ email, password }) });
    return await response.json();
  } catch (error) {
    if (error instanceof ApiError && error.status === 401) throw new ApiError(401, 'E-mail ou senha incorretos.');
    throw error;
  }
}

export async function register(name: string, email: string, password: string): Promise<void> {
  try {
    await send('/auth/register', { method: 'POST', body: JSON.stringify({ name, email, password }) });
  } catch (error) {
    if (error instanceof ApiError && error.status === 409) {
      throw new ApiError(409, 'Já existe uma conta com este e-mail. Entre com ela.');
    }
    throw error;
  }
}

export interface Auth {
  token(): string;
  /** Asks the user to sign in again; resolves once there is a new token. */
  renew(): Promise<void>;
}

export type VideoApi = ReturnType<typeof videoApi>;

/** Calls that need the token. On a 401 they wait for a new sign-in and go on, so an upload survives the expiry. */
export function videoApi(auth: Auth) {
  const authed = async (path: string, init?: RequestInit) => {
    const token = auth.token();
    try {
      return await send(path, init, token);
    } catch (error) {
      if (!(error instanceof ApiError && error.status === 401)) throw error;
      if (auth.token() === token) await auth.renew();
      return send(path, init, auth.token());
    }
  };

  return {
    async list(page: number, status: VideoStatus | null, signal?: AbortSignal): Promise<VideoPage> {
      return (await authed(`/videos?page=${page}&pageSize=20${status ? `&status=${status}` : ''}`, { signal })).json();
    },

    async get(id: string): Promise<VideoDetail> {
      return (await authed(`/videos/${encodeURIComponent(id)}`)).json();
    },

    async create(fileName: string, contentType: string, sizeBytes: number, signal?: AbortSignal): Promise<CreatedVideo> {
      const body = JSON.stringify({ fileName, contentType, sizeBytes });
      return (await authed('/videos', { method: 'POST', body, signal })).json();
    },

    async completeUpload(id: string, signal?: AbortSignal): Promise<void> {
      await authed(`/videos/${id}/upload-complete`, { method: 'POST', signal });
    },

    /**
     * A link cannot carry the token, so this follows the 302 with fetch, takes the final presigned URL and drops the
     * body: the browser then downloads the zip itself, without holding it in memory.
     * Works while the page and the API share an origin. On GitHub Pages the API has to return the URL as JSON.
     */
    async downloadUrl(id: string): Promise<string> {
      const response = await authed(`/videos/${encodeURIComponent(id)}/download`);
      await response.body?.cancel();
      return response.url;
    },
  };
}
