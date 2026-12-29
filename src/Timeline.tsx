import { useEffect, useState } from 'react';
import { Scene } from './Scene';

const SECONDS = 8;
const FRAMES = Array.from({ length: SECONDS }, (_, i) => i);

/** What the product does, played once: each second of the clip leaves an image behind. */
export function useClip() {
  const [elapsed, setElapsed] = useState(() =>
    window.matchMedia('(prefers-reduced-motion: reduce)').matches ? SECONDS : 0,
  );
  const playing = elapsed < SECONDS;

  useEffect(() => {
    if (!playing) return;
    let last = performance.now();
    let frame = requestAnimationFrame(function tick(now) {
      // The first frame's timestamp can be earlier than performance.now() above.
      const delta = Math.min(Math.max(now - last, 0), 100) / 1000;
      last = now;
      setElapsed((e) => Math.min(SECONDS, e + delta));
      frame = requestAnimationFrame(tick);
    });
    return () => cancelAnimationFrame(frame);
  }, [playing]);

  return { elapsed, playing, replay: () => setElapsed(0) };
}

type Clip = ReturnType<typeof useClip>;

export function Player({ clip }: { clip: Clip }) {
  return (
    <figure className="player">
      <Scene t={clip.elapsed / SECONDS} />
      <figcaption>
        <span>viagem.mp4</span>
        {clip.playing ? (
          <span className="time">00:0{Math.floor(clip.elapsed)}</span>
        ) : (
          <button className="link" onClick={clip.replay}>
            Ver de novo
          </button>
        )}
      </figcaption>
    </figure>
  );
}

export function Strip({ clip, onOpen }: { clip: Clip; onOpen: (index: number) => void }) {
  return (
    <div className="strip">
      {FRAMES.map((i) => {
        const middle = i + 0.5; // where ffmpeg takes the image of each second
        const taken = clip.elapsed > middle;
        return (
          <button key={i} className="frame" data-taken={taken} disabled={!taken} onClick={() => onOpen(i)} aria-label={`Abrir a imagem do segundo ${i}`}>
            <span className="time">{i}s</span>
            <span className="shot">{taken && <Scene t={middle / SECONDS} />}</span>
            <span className="file">frame_000{i + 1}.png</span>
          </button>
        );
      })}
      {clip.playing && <i className="playhead" style={{ left: `${(clip.elapsed / SECONDS) * 100}%` }} />}
    </div>
  );
}
