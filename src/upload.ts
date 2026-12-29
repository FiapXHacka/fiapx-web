import { ApiError, type VideoApi } from './api';

export const MAX_SIZE_BYTES = 500 * 1024 * 1024;
export const MAX_DURATION_SECONDS = 10 * 60;

// Browsers leave File.type empty for some of these, so the extension decides (same list as video-api, ADR-0018).
const CONTENT_TYPES: Record<string, string> = {
  mp4: 'video/mp4',
  mov: 'video/quicktime',
  avi: 'video/x-msvideo',
  mkv: 'video/x-matroska',
};

export const ACCEPT = Object.keys(CONTENT_TYPES).map((e) => `.${e}`).join(',');

export function contentTypeOf(fileName: string): string | null {
  const dot = fileName.lastIndexOf('.');
  return dot < 0 ? null : (CONTENT_TYPES[fileName.slice(dot + 1).toLowerCase()] ?? null);
}

export function rejectionOf(file: { name: string; size: number }): string | null {
  if (!contentTypeOf(file.name)) return 'Formato não suportado. Envie .mp4, .mov, .avi ou .mkv.';
  if (file.size === 0) return 'O arquivo está vazio.';
  if (file.size > MAX_SIZE_BYTES) return 'O vídeo passa do limite de 500 MB.';
  return null;
}

/** Length and a picture of the file, when the browser can read its format (the worker checks the rules anyway). */
function inspect(file: File): Promise<{ seconds: number | null; poster: Blob | null }> {
  return new Promise((resolve) => {
    const url = URL.createObjectURL(file);
    const video = document.createElement('video');
    let seconds: number | null = null;
    const finish = (poster: Blob | null) => {
      window.clearTimeout(timer);
      video.onerror = null;
      video.removeAttribute('src');
      video.load();
      URL.revokeObjectURL(url);
      resolve({ seconds, poster });
    };
    const timer = window.setTimeout(() => finish(null), 4000);
    video.preload = 'auto';
    video.muted = true;
    video.onloadeddata = () => {
      seconds = Number.isFinite(video.duration) ? video.duration : null;
      video.currentTime = (seconds ?? 0) / 2;
    };
    video.onseeked = () => {
      const canvas = document.createElement('canvas');
      canvas.width = 480;
      canvas.height = Math.round((480 * video.videoHeight) / video.videoWidth) || 270;
      canvas.getContext('2d')?.drawImage(video, 0, 0, canvas.width, canvas.height);
      canvas.toBlob(finish, 'image/webp', 0.8);
    };
    video.onerror = () => finish(null);
    video.src = url;
  });
}

export function sleep(ms: number, signal: AbortSignal): Promise<void> {
  return new Promise((resolve, reject) => {
    if (signal.aborted) return reject(signal.reason);
    const abort = () => {
      clearTimeout(timer);
      reject(signal.reason);
    };
    const timer = setTimeout(() => {
      signal.removeEventListener('abort', abort);
      resolve();
    }, ms);
    signal.addEventListener('abort', abort, { once: true });
  });
}

/** Tries again after each delay while the failure is a temporary one. */
export async function withRetry<T>(
  task: () => Promise<T>,
  signal: AbortSignal,
  delays: number[] = [1000, 3000, 8000],
): Promise<T> {
  for (let attempt = 0; ; attempt++) {
    try {
      return await task();
    } catch (error) {
      const delay = delays[attempt];
      const temporary = error instanceof ApiError && (error.status === 0 || error.status >= 500 || error.status === 429);
      if (signal.aborted || !temporary || delay === undefined) throw error;
      await sleep(error.retryAfter ? error.retryAfter * 1000 : delay, signal);
    }
  }
}

/** PUT straight to the bucket. XMLHttpRequest because fetch does not report upload progress. */
function putFile(
  url: string,
  file: File,
  contentType: string,
  onProgress: (fraction: number) => void,
  signal: AbortSignal,
): Promise<void> {
  return new Promise((resolve, reject) => {
    if (signal.aborted) return reject(signal.reason);
    const xhr = new XMLHttpRequest();
    const abort = () => xhr.abort();
    signal.addEventListener('abort', abort);
    xhr.upload.onprogress = (e) => e.lengthComputable && onProgress(e.loaded / e.total);
    xhr.onload = () =>
      xhr.status >= 200 && xhr.status < 300
        ? resolve()
        : reject(new ApiError(xhr.status, 'O envio não foi aceito. Tente de novo.'));
    xhr.onerror = () => reject(new ApiError(0, 'A conexão caiu durante o envio.'));
    xhr.onabort = () => reject(signal.reason);
    xhr.onloadend = () => signal.removeEventListener('abort', abort);
    xhr.open('PUT', url);
    xhr.setRequestHeader('Content-Type', contentType);
    xhr.send(file);
  });
}

export interface UploadEvents {
  onPoster(poster: Blob): void;
  onCreated(videoId: string): void;
  onProgress(fraction: number): void;
}

/** The three calls of ADR-0008: create, PUT to the bucket, confirm. */
export async function sendVideo(api: VideoApi, file: File, events: UploadEvents, signal: AbortSignal): Promise<void> {
  const { seconds, poster } = await inspect(file);
  signal.throwIfAborted();
  if (poster) events.onPoster(poster);
  if (seconds !== null && seconds > MAX_DURATION_SECONDS) throw new Error('O vídeo passa do limite de 10 minutos.');

  const contentType = contentTypeOf(file.name)!;
  // Creating is not idempotent, so only the rate limit (nothing was created) is retried.
  const create = async () => {
    for (let attempt = 0; ; attempt++) {
      try {
        return await api.create(file.name, contentType, file.size, signal);
      } catch (error) {
        if (!(error instanceof ApiError && error.status === 429) || attempt >= 5) throw error;
        await sleep((error.retryAfter ?? 10) * 1000, signal);
      }
    }
  };
  const video = await create();
  events.onCreated(video.videoId);
  await withRetry(() => putFile(video.uploadUrl, file, contentType, events.onProgress, signal), signal);
  await withRetry(() => api.completeUpload(video.videoId, signal), signal); // safe to repeat: the API ignores duplicates
}

/** Runs at most `limit` tasks at once; the others wait in order. */
export function createLimiter(limit: number) {
  let running = 0;
  const waiting: (() => void)[] = [];
  return async <T>(task: () => Promise<T>): Promise<T> => {
    if (running >= limit) await new Promise<void>((go) => waiting.push(go));
    else running++;
    try {
      return await task();
    } finally {
      const next = waiting.shift();
      if (next) next();
      else running--;
    }
  };
}
