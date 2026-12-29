import { useCallback, useEffect, useState, useSyncExternalStore, type DragEvent } from 'react';
import type { Video, VideoApi, VideoStatus } from './api';
import { Brand } from './Brand';
import { Gallery } from './Gallery';
import { Scene } from './Scene';
import { ThemeToggle } from './ThemeToggle';
import { ACCEPT } from './upload';
import { useUploads } from './useUploads';
import { useVideos } from './useVideos';
import { UploadCard, VideoCard } from './VideoCard';

const FILTERS: [label: string, status: VideoStatus | null][] = [
  ['Todos', null],
  ['Prontos', 'COMPLETED'],
  ['Com falha', 'FAILED'],
];

const onConnection = (notify: () => void) => {
  window.addEventListener('online', notify);
  window.addEventListener('offline', notify);
  return () => {
    window.removeEventListener('online', notify);
    window.removeEventListener('offline', notify);
  };
};

interface Props {
  api: VideoApi;
  /** The video whose images are open, if any. The list stays mounted behind it, so uploads go on. */
  openId: string | null;
  name: string;
  onLogout: () => void;
}

export function VideosScreen({ api, openId, name, onLogout }: Props) {
  const [page, setPage] = useState(1);
  const [filter, setFilter] = useState<VideoStatus | null>(null);
  const [notice, setNotice] = useState<string | null>(null);
  const online = useSyncExternalStore(onConnection, () => navigator.onLine);

  const finished = useCallback((video: Video) => {
    setNotice(video.status === 'COMPLETED' ? `${video.fileName} está pronto para baixar.` : `${video.fileName} falhou.`);
  }, []);
  const { data, stale, error, refresh } = useVideos(api, page, filter, finished);
  const { uploads, add, retry, remove } = useUploads(api, refresh);

  useEffect(() => {
    if (!notice) return;
    const timer = window.setTimeout(() => setNotice(null), 8000);
    return () => window.clearTimeout(timer);
  }, [notice]);

  const download = useCallback(async (id: string) => window.location.assign(await api.downloadUrl(id)), [api]);

  const active = uploads.filter((u) => u.state === 'waiting' || u.state === 'sending');
  const sending = active.length > 0;
  useEffect(() => {
    if (!sending) return;
    const warn = (event: BeforeUnloadEvent) => event.preventDefault();
    window.addEventListener('beforeunload', warn);
    return () => window.removeEventListener('beforeunload', warn);
  }, [sending]);

  // A video being sent from this page already shows its progress above the list.
  const activeIds = new Set(active.map((u) => u.videoId));
  const videos = data?.items.filter((v) => !activeIds.has(v.id)) ?? [];
  const lastPage = data ? Math.max(1, Math.ceil(data.total / data.pageSize)) : 1;
  const empty = data !== null && !stale && videos.length === 0;

  return (
    <div className="shell">
      <header className="bar">
        <Brand />
        <span className="user">{name}</span>
        <ThemeToggle />
        <button className="link" onClick={onLogout}>
          Sair
        </button>
      </header>
      {!online && (
        <p className="offline" role="status">
          Você está sem internet. Os envios continuam quando a conexão voltar.
        </p>
      )}
      <main>
        {openId && (
          <Gallery key={openId} api={api} id={openId} title={data?.items.find((v) => v.id === openId)?.fileName} onDownload={download} />
        )}
        <div hidden={openId !== null}>
          <DropZone onFiles={add} compact={videos.length + uploads.length > 0} />
          <div className="heading">
            <h1>Meus vídeos</h1>
            <div className="filters" role="group" aria-label="Filtrar por status">
              {FILTERS.map(([label, status]) => (
                <button
                  key={label}
                  aria-pressed={filter === status}
                  onClick={() => {
                    setFilter(status);
                    setPage(1);
                  }}
                >
                  {label}
                </button>
              ))}
            </div>
          </div>
          {error && (
            <p className="error" role="alert">
              {error} Tentando de novo…
            </p>
          )}
          {!data && !error && <p className="muted">Carregando…</p>}
          {empty && uploads.length === 0 && (
            <div className="empty">
              <div className="empty-strip" aria-hidden="true">
                {[0.12, 0.3, 0.5, 0.7, 0.9].map((t) => (
                  <Scene key={t} t={t} />
                ))}
              </div>
              <p>{filter ? 'Nenhum vídeo com este status.' : 'As imagens dos seus vídeos vão aparecer aqui.'}</p>
            </div>
          )}
          <ul className="grid" aria-busy={stale}>
            {uploads.map((u) => (
              <UploadCard key={u.key} upload={u} onRetry={() => retry(u)} onRemove={() => remove(u.key)} />
            ))}
            {videos.map((v) => (
              <VideoCard key={v.id} video={v} api={api} onDownload={download} />
            ))}
          </ul>
          {lastPage > 1 && (
            <nav className="pages" aria-label="Páginas">
              <button disabled={page <= 1} onClick={() => setPage(page - 1)}>
                Anterior
              </button>
              <span className="muted">
                Página {page} de {lastPage}
              </span>
              <button disabled={page >= lastPage} onClick={() => setPage(page + 1)}>
                Próxima
              </button>
            </nav>
          )}
        </div>
      </main>
      <div className="toast" role="status" data-shown={notice !== null}>
        {notice}
      </div>
    </div>
  );
}

function DropZone({ onFiles, compact }: { onFiles: (files: File[]) => void; compact: boolean }) {
  const [over, setOver] = useState(false);

  // A file dropped outside the area would make the browser leave the page and lose the uploads.
  useEffect(() => {
    const ignore = (event: Event) => event.preventDefault();
    window.addEventListener('dragover', ignore);
    window.addEventListener('drop', ignore);
    return () => {
      window.removeEventListener('dragover', ignore);
      window.removeEventListener('drop', ignore);
    };
  }, []);

  const drop = (event: DragEvent) => {
    event.preventDefault();
    setOver(false);
    onFiles([...event.dataTransfer.files]);
  };
  return (
    <label className="drop" data-compact={compact} data-over={over} onDragOver={() => setOver(true)} onDragLeave={() => setOver(false)} onDrop={drop}>
      <input
        type="file"
        multiple
        accept={ACCEPT}
        onChange={(e) => {
          onFiles([...(e.target.files ?? [])]);
          e.target.value = ''; // lets the same file be chosen again
        }}
      />
      <strong>{over ? 'Solte para enviar' : 'Arraste seus vídeos para cá'}</strong>
      <span className="button primary">Escolher vídeos</span>
      <span className="muted">MP4, MOV, AVI ou MKV, até 500 MB e 10 minutos cada</span>
    </label>
  );
}
