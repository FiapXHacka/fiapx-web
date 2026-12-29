import { useCallback, useEffect, useRef, useState } from 'react';
import type { VideoApi } from './api';
import { setCover } from './frames';
import { createLimiter, rejectionOf, sendVideo } from './upload';

export interface Upload {
  key: number;
  file: File;
  state: 'waiting' | 'sending' | 'failed' | 'refused';
  progress: number;
  videoId?: string;
  poster?: string;
  error?: string;
}

let nextKey = 1;

export function useUploads(api: VideoApi, onUploaded: () => void) {
  const [uploads, setUploads] = useState<Upload[]>([]);
  const controllers = useRef(new Map<number, AbortController>());
  const [limit] = useState(() => createLimiter(3));

  useEffect(() => {
    const running = controllers.current;
    return () => running.forEach((c) => c.abort());
  }, []);

  const start = useCallback(
    (key: number, file: File) => {
      const controller = new AbortController();
      const { signal } = controller;
      controllers.current.set(key, controller);
      const patch = (change: Partial<Upload>) =>
        setUploads((all) => all.map((u) => (u.key === key ? { ...u, ...change } : u)));

      void limit(async () => {
        if (signal.aborted) return;
        patch({ state: 'sending' });
        try {
          let picture: Blob | undefined;
          const events = {
            onPoster: (blob: Blob) => {
              picture = blob;
              patch({ poster: setCover(`upload-${key}`, blob) });
            },
            onCreated: (videoId: string) => {
              if (picture) setCover(videoId, picture); // stays on the card while the video is processed
              patch({ videoId });
            },
            onProgress: (progress: number) => patch({ progress }),
          };
          await sendVideo(api, file, events, signal);
          setUploads((all) => all.filter((u) => u.key !== key));
          onUploaded();
        } catch (error) {
          if (signal.aborted) return;
          patch({ state: 'failed', error: error instanceof Error ? error.message : 'O envio falhou.' });
        } finally {
          controllers.current.delete(key);
        }
      });
    },
    [api, limit, onUploaded],
  );

  const add = useCallback(
    (files: File[]) => {
      const added = files.map((file): Upload => {
        const error = rejectionOf(file) ?? undefined;
        return { key: nextKey++, file, state: error ? 'refused' : 'waiting', progress: 0, error };
      });
      setUploads((all) => [...all, ...added]);
      for (const u of added) if (u.state === 'waiting') start(u.key, u.file);
    },
    [start],
  );

  const retry = useCallback(
    (upload: Upload) => {
      const fresh: Upload = { key: upload.key, file: upload.file, state: 'waiting', progress: 0 };
      setUploads((all) => all.map((u) => (u.key === upload.key ? fresh : u)));
      start(upload.key, upload.file);
    },
    [start],
  );

  /** Cancels it if it is running and takes it off the list. */
  const remove = useCallback((key: number) => {
    controllers.current.get(key)?.abort();
    controllers.current.delete(key);
    setUploads((all) => all.filter((u) => u.key !== key));
  }, []);

  return { uploads, add, retry, remove };
}
