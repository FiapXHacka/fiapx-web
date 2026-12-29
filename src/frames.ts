import { ApiError, type VideoApi } from './api';
import { createLimiter } from './upload';
import { listZip, readEntry, type ReadRange, type ZipEntry } from './zip';

/** The images of one processed video, read one at a time from its .zip. */
export interface Frames {
  list(): Promise<ZipEntry[]>;
  image(entry: ZipEntry, signal?: AbortSignal): Promise<Blob>;
}

const URL_LIFETIME_MS = 4 * 60 * 1000; // the presigned URL lasts 5 minutes (ADR-0008)

function framesOf(open: () => Promise<{ read: ReadRange; size: number }>): Frames {
  const limit = createLimiter(4);
  let opened: ReturnType<typeof open> | undefined;
  let entries: Promise<ZipEntry[]> | undefined;
  const file = () => (opened ??= open().catch((e) => ((opened = undefined), Promise.reject(e))));

  return {
    list: () =>
      (entries ??= (async () => {
        const { read, size } = await file();
        return (await listZip(read, size)).filter((e) => e.name.endsWith('.png'));
      })().catch((e) => ((entries = undefined), Promise.reject(e)))),
    image: (entry, signal) =>
      limit(async () => {
        signal?.throwIfAborted();
        return readEntry((await file()).read, entry, 'image/png', signal);
      }),
  };
}

export function framesOfVideo(api: VideoApi, id: string): Frames {
  let url: Promise<string> | undefined;
  let expiresAt = 0;
  const currentUrl = () => {
    if (!url || Date.now() > expiresAt) {
      expiresAt = Date.now() + URL_LIFETIME_MS;
      url = api.downloadUrl(id).catch((e) => ((url = undefined), Promise.reject(e)));
    }
    return url;
  };

  const read: ReadRange = async (start, end, signal) => {
    let response: Response;
    try {
      response = await fetch(await currentUrl(), { headers: { Range: `bytes=${start}-${end - 1}` }, signal });
    } catch (e) {
      if (signal?.aborted || e instanceof ApiError) throw e;
      throw new ApiError(0, 'Sem conexão. Tente de novo.');
    }
    // Anything but 206 would be the whole file, which can be over 1 GB.
    if (response.status !== 206) {
      await response.body?.cancel();
      url = undefined;
      throw new ApiError(response.status, 'Não foi possível abrir as imagens deste vídeo.');
    }
    return new Uint8Array(await response.arrayBuffer());
  };

  return framesOf(async () => ({ read, size: (await api.get(id)).resultSizeBytes ?? 0 }));
}

export const SAMPLE_URL = `${import.meta.env.BASE_URL}exemplo.zip`;

/** The sample on the landing page: a clip that went through the platform. Small, so it is loaded whole. */
export const sampleFrames = framesOf(async () => {
  const response = await fetch(SAMPLE_URL);
  if (!response.ok) throw new ApiError(response.status, 'Não foi possível abrir o exemplo.');
  const blob = await response.blob();
  return { size: blob.size, read: async (start, end) => new Uint8Array(await blob.slice(start, end).arrayBuffer()) };
});

/** Frames are full-size PNGs: the grid keeps small copies, so long videos do not fill the memory. */
export async function thumbnail(blob: Blob, width = 480): Promise<Blob> {
  const bitmap = await createImageBitmap(blob, { resizeWidth: width, resizeQuality: 'medium' });
  const canvas = new OffscreenCanvas(bitmap.width, bitmap.height);
  canvas.getContext('2d')!.drawImage(bitmap, 0, 0);
  bitmap.close();
  return canvas.convertToBlob({ type: 'image/webp', quality: 0.8 });
}

/** One frame per second, starting at zero. */
export function timeOf(index: number): string {
  return `${Math.floor(index / 60)}:${String(index % 60).padStart(2, '0')}`;
}

/** Pictures already shown on the cards, by video id: a poster of the file being sent, or a frame of the result. */
const covers = new Map<string, string>();

export const coverOf = (id: string) => covers.get(id);

export function setCover(id: string, blob: Blob): string {
  const url = URL.createObjectURL(blob);
  covers.set(id, url);
  return url;
}

export function clearCovers(): void {
  covers.forEach((url) => URL.revokeObjectURL(url));
  covers.clear();
}
