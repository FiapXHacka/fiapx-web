import { Component, useCallback, useMemo, useRef, useState, useSyncExternalStore, type ReactNode } from 'react';
import { accountsOpen, ApiError, videoApi, type Auth } from './api';
import { AuthScreen, RenewDialog } from './AuthScreen';
import { clearCovers } from './frames';
import { Landing } from './Landing';
import { endSession, loadSession, startSession, type Session } from './session';
import { VideosScreen } from './VideosScreen';

const onHashChange = (notify: () => void) => {
  window.addEventListener('hashchange', notify);
  return () => window.removeEventListener('hashchange', notify);
};

export function App() {
  const hash = useSyncExternalStore(onHashChange, () => window.location.hash);
  const [session, setSession] = useState(loadSession);

  if (!accountsOpen) return <Landing />;
  if (session) {
    const logout = () => {
      endSession();
      clearCovers();
      setSession(null);
      window.location.hash = '';
    };
    return <SignedIn initial={session} hash={hash} onLogout={logout} />;
  }
  if (hash === '#entrar' || hash === '#criar-conta') {
    const enter = (token: string, expiresIn: number) => {
      setSession(startSession(token, expiresIn));
      window.location.hash = '#videos';
    };
    return <AuthScreen key={hash} creating={hash === '#criar-conta'} onLogin={enter} />;
  }
  if (hash.startsWith('#video')) return <AuthScreen creating={false} notice="Entre para ver seus vídeos." onLogin={(t, e) => setSession(startSession(t, e))} />;
  return <Landing />;
}

/** Keeps the app mounted when the token expires: uploads wait for the new sign-in instead of being lost. */
function SignedIn({ initial, hash, onLogout }: { initial: Session; hash: string; onLogout: () => void }) {
  const session = useRef(initial);
  const pending = useRef<{ promise: Promise<void>; resolve: () => void; reject: (e: Error) => void } | null>(null);
  const [renewing, setRenewing] = useState(false);

  const api = useMemo(() => {
    const auth: Auth = {
      token: () => session.current.token,
      renew: () => {
        if (!pending.current) {
          pending.current = Promise.withResolvers<void>();
          setRenewing(true);
        }
        return pending.current.promise;
      },
    };
    return videoApi(auth);
  }, []);

  const renewed = useCallback((token: string, expiresIn: number) => {
    session.current = startSession(token, expiresIn);
    pending.current?.resolve();
    pending.current = null;
    setRenewing(false);
  }, []);

  const logout = () => {
    pending.current?.reject(new ApiError(401, 'Sessão encerrada.'));
    onLogout();
  };

  return (
    <>
      <VideosScreen api={api} openId={/^#video\/(.+)/.exec(hash)?.[1] ?? null} name={initial.name} onLogout={logout} />
      {renewing && <RenewDialog email={initial.email} onLogin={renewed} onLogout={logout} />}
    </>
  );
}

export class ErrorBoundary extends Component<{ children: ReactNode }, { failed: boolean }> {
  override state = { failed: false };

  static getDerivedStateFromError() {
    return { failed: true };
  }

  override render() {
    if (!this.state.failed) return this.props.children;
    return (
      <main className="auth">
        <h1>Algo deu errado nesta página</h1>
        <p>Os vídeos que você já enviou continuam sendo processados.</p>
        <button className="primary" onClick={() => window.location.reload()}>
          Recarregar
        </button>
      </main>
    );
  }
}
