import { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import type { VideoApi } from './api';
import { framesOfVideo, thumbnail, timeOf, type Frames } from './frames';
import type { ZipEntry } from './zip';

const messageOf = (e: unknown) => (e instanceof Error ? e.message : 'Não foi possível abrir as imagens.');

/** All the images of a video, in a grid. */
export function Gallery({ api, id, title, onDownload }: { api: VideoApi; id: string; title?: string; onDownload: (id: string) => Promise<void> }) {
  const frames = useMemo(() => framesOfVideo(api, id), [api, id]);
  const [entries, setEntries] = useState<ZipEntry[] | null>(null);
  const [name, setName] = useState('');
  const [error, setError] = useState<string | null>(null);
  const [attempt, setAttempt] = useState(0);
  const [open, setOpen] = useState<number | null>(null);
  const heading = useRef<HTMLHeadingElement>(null);

  useEffect(() => {
    window.scrollTo(0, 0);
    heading.current?.focus();
  }, [id]);

  useEffect(() => {
    let current = true;
    setError(null);
    frames.list().then(
      (found) => current && setEntries(found),
      (e) => current && setError(messageOf(e)),
    );
    if (!title) api.get(id).then((v) => current && setName(v.fileName), () => {});
    return () => {
      current = false;
    };
  }, [api, frames, id, title, attempt]);

  const download = () => onDownload(id).catch((e) => setError(messageOf(e)));

  return (
    <section className="gallery">
      <a href="#videos">Voltar para Meus vídeos</a>
      <div className="heading">
        <div>
          <h1 ref={heading} tabIndex={-1}>
            {title ?? (name || 'Imagens do vídeo')}
          </h1>
          {entries && (
            <p className="muted">
              {entries.length} {entries.length === 1 ? 'imagem' : 'imagens'}, uma por segundo
            </p>
          )}
        </div>
        <button className="primary" onClick={download}>
          Baixar tudo (.zip)
        </button>
      </div>
      {error && (
        <p className="error" role="alert">
          {error}{' '}
          <button className="link" onClick={() => setAttempt(attempt + 1)}>
            Tentar de novo
          </button>
        </p>
      )}
      {!entries && !error && <p className="muted">Abrindo as imagens…</p>}
      {entries && (
        <ul className="grid frames">
          {entries.map((entry, i) => (
            <li key={entry.name}>
              <button className="thumb" onClick={() => setOpen(i)} aria-label={`Abrir a imagem de ${timeOf(i)}`}>
                <Thumb frames={frames} entry={entry} />
                <span className="time">{timeOf(i)}</span>
              </button>
            </li>
          ))}
        </ul>
      )}
      {entries && open !== null && (
        <Viewer frames={frames} entries={entries} index={open} onIndex={setOpen} onClose={() => setOpen(null)} />
      )}
    </section>
  );
}

/** Loads the image only when it gets near the screen. */
function Thumb({ frames, entry }: { frames: Frames; entry: ZipEntry }) {
  const box = useRef<HTMLSpanElement>(null);
  const [url, setUrl] = useState<string | null>(null);
  const [failed, setFailed] = useState(false);

  useEffect(() => {
    const abort = new AbortController();
    let made: string | undefined;
    const observer = new IntersectionObserver(
      async ([seen]) => {
        if (!seen?.isIntersecting) return;
        observer.disconnect();
        try {
          const small = await thumbnail(await frames.image(entry, abort.signal));
          if (abort.signal.aborted) return;
          made = URL.createObjectURL(small);
          setUrl(made);
        } catch {
          if (!abort.signal.aborted) setFailed(true);
        }
      },
      { rootMargin: '300px' },
    );
    observer.observe(box.current!);
    return () => {
      observer.disconnect();
      abort.abort();
      if (made) URL.revokeObjectURL(made);
    };
  }, [frames, entry]);

  return (
    <span ref={box} className="shot">
      {url && <img src={url} alt="" />}
      {failed && <span className="muted">Não carregou</span>}
    </span>
  );
}

interface ViewerProps {
  frames: Frames;
  entries: ZipEntry[];
  index: number;
  onIndex: (index: number) => void;
  onClose: () => void;
}

/** One image at full size, with the arrow keys to move through the video. */
export function Viewer({ frames, entries, index, onIndex, onClose }: ViewerProps) {
  const dialog = useRef<HTMLDialogElement>(null);
  const [shown, setShown] = useState<{ index: number; url: string } | null>(null);
  const [error, setError] = useState<string | null>(null);
  const entry = entries[index]!;

  useEffect(() => dialog.current?.showModal(), []);

  useEffect(() => {
    const abort = new AbortController();
    let url: string | undefined;
    setError(null);
    frames.image(entry, abort.signal).then(
      (blob) => {
        if (abort.signal.aborted) return;
        url = URL.createObjectURL(blob);
        setShown({ index, url });
      },
      (e) => !abort.signal.aborted && setError(messageOf(e)),
    );
    return () => {
      abort.abort();
      // The old image stays on screen until the next one is ready.
      if (url) window.setTimeout(() => URL.revokeObjectURL(url!), 30_000);
    };
  }, [frames, entry, index]);

  const move = useCallback(
    (by: number) => {
      const next = index + by;
      if (next >= 0 && next < entries.length) onIndex(next);
    },
    [entries.length, index, onIndex],
  );

  const ready = shown?.index === index;
  return (
    <dialog
      ref={dialog}
      className="viewer"
      aria-label="Imagem do vídeo"
      onClose={onClose}
      onKeyDown={(e) => {
        if (e.key === 'ArrowRight') move(1);
        if (e.key === 'ArrowLeft') move(-1);
      }}
    >
      <div className="viewer-bar">
        <p aria-live="polite">
          <strong className="time">{timeOf(index)}</strong> <span>{entry.name}</span>
        </p>
        <a className="button" aria-disabled={!ready} href={ready ? shown.url : undefined} download={entry.name}>
          Salvar imagem
        </a>
        <button onClick={() => dialog.current?.close()}>Fechar</button>
      </div>
      <div className="stage" aria-busy={!ready && !error}>
        {error ? <p role="alert">{error}</p> : shown && <img src={shown.url} alt={`Vídeo em ${timeOf(shown.index)}`} />}
      </div>
      <div className="viewer-bar moves">
        <button disabled={index === 0} onClick={() => move(-1)}>
          Anterior
        </button>
        <span className="time">
          {index + 1} de {entries.length}
        </span>
        <button disabled={index === entries.length - 1} onClick={() => move(1)}>
          Próxima
        </button>
      </div>
    </dialog>
  );
}
