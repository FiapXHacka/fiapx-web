import { useCallback, useEffect, useRef, useState } from 'react';
import type { Video, VideoApi, VideoPage, VideoStatus } from './api';

const POLL_MS = 3000;
const FILTERED_POLL_MS = 10_000;

const inProgress = (status: VideoStatus | undefined) => status === 'UPLOADED' || status === 'PROCESSING';

/**
 * The user's videos. Polls quickly while something on the page is being processed (ADR-0010). A filtered list cannot
 * see what is in progress, so it polls slowly instead. `onFinished` gets each video that finishes meanwhile.
 */
export function useVideos(api: VideoApi, page: number, status: VideoStatus | null, onFinished: (video: Video) => void) {
  const query = `${page}:${status}`;
  const [loaded, setLoaded] = useState<{ query: string; data: VideoPage } | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [version, setVersion] = useState(0);
  const known = useRef(new Map<string, VideoStatus>());
  const refresh = useCallback(() => setVersion((v) => v + 1), []);

  useEffect(() => {
    const abort = new AbortController();
    let timer: number | undefined;

    const load = async () => {
      let wait: number | null;
      try {
        const data = await api.list(page, status, abort.signal);
        if (abort.signal.aborted) return;
        for (const video of data.items) {
          const finished = video.status === 'COMPLETED' || video.status === 'FAILED';
          if (finished && inProgress(known.current.get(video.id))) onFinished(video);
          known.current.set(video.id, video.status);
        }
        setLoaded({ query, data });
        setError(null);
        wait = status ? FILTERED_POLL_MS : data.items.some((v) => inProgress(v.status)) ? POLL_MS : null;
      } catch (e) {
        if (abort.signal.aborted) return;
        setError(e instanceof Error ? e.message : 'Não foi possível carregar os vídeos.');
        wait = POLL_MS;
      }
      if (wait) timer = window.setTimeout(load, wait);
    };

    void load();
    return () => {
      abort.abort();
      window.clearTimeout(timer);
    };
  }, [api, page, status, query, version, onFinished]);

  return { data: loaded?.data ?? null, stale: loaded !== null && loaded.query !== query, error, refresh };
}
