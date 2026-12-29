import { useState } from 'react';
import { accountsOpen } from './api';
import { Brand } from './Brand';
import { SAMPLE_URL, sampleFrames } from './frames';
import { Viewer } from './Gallery';
import { Scene } from './Scene';
import { ThemeToggle } from './ThemeToggle';
import { Player, Strip, useClip } from './Timeline';
import type { ZipEntry } from './zip';

export function Landing() {
  const clip = useClip();
  const [entries, setEntries] = useState<ZipEntry[]>([]);
  const [open, setOpen] = useState<number | null>(null);
  const [error, setError] = useState<string | null>(null);

  const openSample = async (index: number) => {
    setError(null);
    try {
      setEntries(await sampleFrames.list());
      setOpen(index);
    } catch (e) {
      setError(e instanceof Error ? e.message : 'Não foi possível abrir o exemplo.');
    }
  };

  return (
    <div className="landing">
      <header className="bar">
        <Brand />
        <nav aria-label="Conta">
          <ThemeToggle />
          {accountsOpen ? (
            <>
              <a href="#entrar">Entrar</a>
              <a className="button" href="#criar-conta">
                Criar conta
              </a>
            </>
          ) : (
            <span className="muted">Contas ainda não disponíveis</span>
          )}
        </nav>
      </header>

      <main>
        <section className="hero">
          <div>
            <h1>Cada segundo do vídeo vira uma imagem</h1>
            <p>Envie seus vídeos e receba um .zip com um PNG de cada segundo, pronto para revisar, documentar ou publicar.</p>
            {accountsOpen ? (
              <a className="button primary" href="#criar-conta">
                Criar conta
              </a>
            ) : (
              <button className="primary" onClick={() => openSample(0)}>
                Ver um exemplo
              </button>
            )}
          </div>
          <Player clip={clip} />
        </section>
        <Strip clip={clip} onOpen={openSample} />
        <p className="sample">
          Este exemplo passou pela plataforma. Abra uma imagem ou{' '}
          <a href={SAMPLE_URL} download="exemplo-fiapx.zip">
            baixe o .zip de exemplo
          </a>
          .
        </p>
        {error && (
          <p className="error" role="alert">
            {error}
          </p>
        )}
        {open !== null && (
          <Viewer frames={sampleFrames} entries={entries} index={open} onIndex={setOpen} onClose={() => setOpen(null)} />
        )}

        <section className="uses">
          <h2>Pare de pausar o vídeo para capturar a tela</h2>
          <ul>
            <li>
              <Slide />
              <h3>Aulas e palestras</h3>
              <p>Recupere os slides que passaram na tela e monte seu material de estudo.</p>
            </li>
            <li>
              <Inspection />
              <h3>Vistorias</h3>
              <p>Filme o local uma vez e anexe ao relatório a imagem exata do problema.</p>
            </li>
            <li>
              <CoverPick />
              <h3>Capas e divulgação</h3>
              <p>Compare os momentos lado a lado e escolha o melhor para a capa.</p>
            </li>
            <li>
              <Labels />
              <h3>Dados para visão computacional</h3>
              <p>Obtenha imagens em intervalos regulares, prontas para anotar.</p>
            </li>
          </ul>
        </section>

        <section className="how">
          <h2>Do vídeo ao .zip</h2>
          <ol>
            <li>
              <h3>Envie</h3>
              <p>Arraste vários vídeos de uma vez. Se a conexão oscilar, o envio tenta de novo sozinho.</p>
            </li>
            <li>
              <h3>Acompanhe</h3>
              <p>O status de cada vídeo se atualiza na tela. Se algum falhar, avisamos por e-mail com o motivo.</p>
            </li>
            <li>
              <h3>Baixe</h3>
              <p>As imagens chegam numeradas na ordem do vídeo, em um único arquivo.</p>
            </li>
          </ol>
        </section>

        <section className="facts">
          <h2>Antes de enviar</h2>
          <dl>
            <div>
              <dt>Formatos</dt>
              <dd>MP4, MOV, AVI e MKV</dd>
            </div>
            <div>
              <dt>Tamanho</dt>
              <dd>Até 500 MB por vídeo</dd>
            </div>
            <div>
              <dt>Duração</dt>
              <dd>Até 10 minutos por vídeo</dd>
            </div>
            <div>
              <dt>Quem vê</dt>
              <dd>Só você, com a sua conta</dd>
            </div>
            <div>
              <dt>Por quanto tempo</dt>
              <dd>O vídeo é apagado após 7 dias, e as imagens após 30</dd>
            </div>
          </dl>
        </section>

        {accountsOpen && (
          <section className="last">
            <h2>Comece pelo vídeo que já está no seu computador</h2>
            <a className="button primary" href="#criar-conta">
              Criar conta
            </a>
          </section>
        )}
      </main>

      <footer className="bar">
        <Brand />
        {accountsOpen && <a href="#criar-conta">Criar conta</a>}
      </footer>
    </div>
  );
}

function Slide() {
  return (
    <svg viewBox="0 0 160 100" aria-hidden="true">
      <rect width="160" height="100" fill="#2b3a42" />
      <rect x="18" y="12" width="124" height="70" rx="2" fill="#f7f5ee" />
      <path d="M28 24 H82 M28 33 H66" stroke="#23282b" strokeWidth="4" />
      <path d="M30 72 V58 H42 V72Z M48 72 V48 H60 V72Z M66 72 V54 H78 V72Z" fill="#6c9d95" />
      <path d="M84 72 V40 H96 V72Z" fill="#ed145b" />
      <circle cx="120" cy="46" r="13" fill="#6c9d95" />
      <path d="M120 46 V33 A13 13 0 0 1 133 46Z" fill="#ed145b" />
      <path d="M8 100 Q22 80 36 100Z M52 100 Q66 82 80 100Z M98 100 Q112 80 126 100Z" fill="#151d21" />
    </svg>
  );
}

function Inspection() {
  return (
    <svg viewBox="0 0 160 100" aria-hidden="true">
      <rect width="160" height="100" fill="#cbb9a3" />
      <path d="M0 25 H160 M0 50 H160 M0 75 H160 M30 0 V25 M90 0 V25 M140 0 V25 M60 25 V50 M120 25 V50 M30 50 V75 M90 50 V75 M140 50 V75 M60 75 V100 M120 75 V100" stroke="#ab967d" strokeWidth="2" />
      <path d="M96 0 L88 20 L99 34 L86 52 L95 66 L84 84 L90 100" fill="none" stroke="#3c2f25" strokeWidth="3.5" />
      <circle cx="92" cy="48" r="27" fill="none" stroke="#ed145b" strokeWidth="4" />
    </svg>
  );
}

function CoverPick() {
  return (
    <div className="pick" aria-hidden="true">
      {[0.2, 0.4, 0.66, 0.86].map((t) => (
        <Scene key={t} t={t} />
      ))}
    </div>
  );
}

function Labels() {
  return (
    <div className="labels" aria-hidden="true">
      <Scene t={0.5} />
      <svg viewBox="0 0 160 100">
        <path d="M61 65 H97 V88 H61Z" fill="none" stroke="#ffe08a" strokeWidth="2" />
        <path d="M61 55 H84 V65 H61Z" fill="#ffe08a" />
        <text x="64" y="62.5" fontSize="7" fontWeight="700" fill="#23282b">
          van
        </text>
      </svg>
    </div>
  );
}
