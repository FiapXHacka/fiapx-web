import { useEffect, useRef, useState } from 'react';
import type { Video, VideoApi, VideoStatus } from './api';
import { coverOf, framesOfVideo, setCover, thumbnail } from './frames';
import type { Upload } from './useUploads';

const STATUS: Record<VideoStatus, string> = {
  PENDING_UPLOAD: 'Envio não concluído',
  UPLOADED: 'Na fila',
  PROCESSING: 'Extraindo imagens',
  COMPLETED: 'Pronto',
  FAILED: 'Falhou',
  EXPIRED: 'Envio expirado',
};

const FAILURES: Record<string, string> = {
  INVALID_VIDEO: 'O arquivo está corrompido ou não é um vídeo. Confira se ele abre no seu computador.',
  VIDEO_TOO_LONG: 'O vídeo passa do limite de 10 minutos. Corte em partes e envie de novo.',
  VIDEO_TOO_LARGE: 'O vídeo passa do limite de 500 MB. Reduza o tamanho e envie de novo.',
  NO_FRAMES_EXTRACTED: 'Não encontramos nenhuma imagem neste vídeo.',
  PROCESSING_TIMEOUT: 'O processamento demorou demais. Envie uma versão menor do vídeo.',
  MAX_ATTEMPTS_EXCEEDED: 'Tivemos um problema ao processar este vídeo. Envie de novo.',
};

const RESULT_DAYS = 30; // lifecycle of results/ in the bucket (ADR-0008)
const day = new Intl.DateTimeFormat('pt-BR', { day: 'numeric', month: 'short' });
const dateTime = new Intl.DateTimeFormat('pt-BR', { day: 'numeric', month: 'short', hour: '2-digit', minute: '2-digit' });

export function UploadCard({ upload, onRetry, onRemove }: { upload: Upload; onRetry: () => void; onRemove: () => void }) {
  const { file, state, progress, poster, error } = upload;
  const stopped = state === 'failed' || state === 'refused';
  const label = state === 'waiting' ? 'Aguardando a vez' : progress < 1 ? `Enviando, ${Math.floor(progress * 100)}%` : 'Confirmando';
  return (
    <li className="card">
      <div className="cover" data-dim={!stopped}>
        {poster && <img src={poster} alt="" />}
        {!stopped && <progress value={progress} aria-label={`Envio de ${file.name}`} />}
      </div>
      <div className="info">
        <h2>{file.name}</h2>
        {stopped ? (
          <p className="error" role="alert">
            {error}
          </p>
        ) : (
          <p className="status" data-status="UPLOADED">
            {label}
          </p>
        )}
      </div>
      <div className="actions">
        {state === 'failed' && (
          <button onClick={onRetry} aria-label={`Tentar enviar ${file.name} de novo`}>
            Tentar de novo
          </button>
        )}
        <button className="link" onClick={onRemove} aria-label={`${stopped ? 'Dispensar' : 'Cancelar envio de'} ${file.name}`}>
          {stopped ? 'Dispensar' : 'Cancelar'}
        </button>
      </div>
    </li>
  );
}

interface VideoCardProps {
  video: Video;
  api: VideoApi;
  onDownload: (id: string) => Promise<void>;
}

export function VideoCard({ video: v, api, onDownload }: VideoCardProps) {
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const until = v.completedAt ? new Date(new Date(v.completedAt).getTime() + RESULT_DAYS * 86_400_000) : null;
  const available = v.status === 'COMPLETED' && until !== null && until.getTime() > Date.now();
  const working = v.status === 'UPLOADED' || v.status === 'PROCESSING';

  const download = async () => {
    setBusy(true);
    setError(null);
    try {
      await onDownload(v.id);
    } catch (e) {
      setError(e instanceof Error ? e.message : 'Não foi possível baixar.');
    } finally {
      setBusy(false);
    }
  };

  const details = [dateTime.format(new Date(v.createdAt))];
  if (v.status === 'COMPLETED') {
    if (v.frameCount !== null) details.push(`${v.frameCount} ${v.frameCount === 1 ? 'imagem' : 'imagens'}`);
    if (until) details.push(available ? `até ${day.format(until)}` : 'imagens já apagadas');
  }

  return (
    <li className="card">
      {available ? (
        <a className="cover" href={`#video/${v.id}`} aria-label={`Ver imagens de ${v.fileName}`}>
          <Cover api={api} id={v.id} />
          <span className="open">Ver imagens</span>
        </a>
      ) : (
        <div className="cover" data-dim={working} data-failed={v.status === 'FAILED'}>
          {coverOf(v.id) ? <img src={coverOf(v.id)} alt="" /> : !working && <span className="none">Sem imagem</span>}
          {working && <span className="scan" data-running={v.status === 'PROCESSING'} aria-hidden="true" />}
        </div>
      )}
      <div className="info">
        <h2>{v.fileName}</h2>
        <p className="status" data-status={v.status}>
          {STATUS[v.status]}
        </p>
        <p className="muted">{details.join(' · ')}</p>
        {v.status === 'FAILED' && (
          <p className="error">{FAILURES[v.errorCode ?? ''] ?? v.errorMessage ?? 'Não foi possível processar este vídeo.'}</p>
        )}
        {error && (
          <p className="error" role="alert">
            {error}
          </p>
        )}
      </div>
      {available && (
        <div className="actions">
          <button onClick={download} disabled={busy} aria-label={`Baixar imagens de ${v.fileName}`}>
            Baixar .zip
          </button>
        </div>
      )}
    </li>
  );
}

/** The frame in the middle of the video: the first one is often black. */
function Cover({ api, id }: { api: VideoApi; id: string }) {
  const box = useRef<HTMLSpanElement>(null);
  const [url, setUrl] = useState(() => coverOf(id));

  useEffect(() => {
    if (coverOf(id)) return;
    const abort = new AbortController();
    const observer = new IntersectionObserver(async ([seen]) => {
      if (!seen?.isIntersecting) return;
      observer.disconnect();
      try {
        const frames = framesOfVideo(api, id);
        const entries = await frames.list();
        const middle = entries[Math.floor(entries.length / 2)];
        if (!middle) return;
        const small = await thumbnail(await frames.image(middle, abort.signal));
        if (!abort.signal.aborted) setUrl(setCover(id, small));
      } catch {
        // The card works without a picture; the gallery reports the reason when it is opened.
      }
    });
    observer.observe(box.current!);
    return () => {
      observer.disconnect();
      abort.abort();
    };
  }, [api, id]);

  return <span ref={box}>{url && <img src={url} alt="" />}</span>;
}
