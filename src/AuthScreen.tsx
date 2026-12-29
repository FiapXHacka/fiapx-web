import { useEffect, useRef, useState, type FormEvent } from 'react';
import { login, register } from './api';
import { Brand } from './Brand';
import { ThemeToggle } from './ThemeToggle';

type OnLogin = (token: string, expiresIn: number) => void;

/** Runs a form action with its busy and error state. */
function useSubmit(action: (field: (name: string) => string) => Promise<void>) {
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const onSubmit = async (event: FormEvent<HTMLFormElement>) => {
    event.preventDefault();
    const form = new FormData(event.currentTarget);
    setBusy(true);
    setError(null);
    try {
      await action((name) => String(form.get(name) ?? ''));
    } catch (e) {
      setError(e instanceof Error ? e.message : 'Não foi possível entrar.');
      setBusy(false);
    }
  };
  return { busy, error, onSubmit };
}

export function AuthScreen({ creating, notice, onLogin }: { creating: boolean; notice?: string; onLogin: OnLogin }) {
  const registered = useRef<string | null>(null);
  const { busy, error, onSubmit } = useSubmit(async (field) => {
    const email = field('email').trim();
    // If only the login below failed, trying again must not register the same account twice.
    if (creating && registered.current !== email) {
      await register(field('name').trim(), email, field('password'));
      registered.current = email;
    }
    const { accessToken, expiresIn } = await login(email, field('password'));
    onLogin(accessToken, expiresIn);
  });

  return (
    <main className="auth">
      <div className="top">
        <a href="#" className="home" aria-label="FIAP X, página inicial">
          <Brand />
        </a>
        <ThemeToggle />
      </div>
      <h1>{creating ? 'Crie sua conta' : 'Entre na sua conta'}</h1>
      {notice && <p className="muted">{notice}</p>}
      <form onSubmit={onSubmit}>
        {creating && (
          <label>
            Nome
            <input name="name" autoComplete="name" required />
          </label>
        )}
        <label>
          E-mail
          <input name="email" type="email" autoComplete="email" required />
        </label>
        <PasswordField creating={creating} />
        <Failure message={error} />
        <button className="primary" disabled={busy}>
          {busy ? 'Aguarde…' : creating ? 'Criar conta' : 'Entrar'}
        </button>
      </form>
      <p>
        {creating ? 'Já tem conta? ' : 'Ainda não tem conta? '}
        <a href={creating ? '#entrar' : '#criar-conta'}>{creating ? 'Entrar' : 'Criar conta'}</a>
      </p>
    </main>
  );
}

export function RenewDialog({ email, onLogin, onLogout }: { email: string; onLogin: OnLogin; onLogout: () => void }) {
  const dialog = useRef<HTMLDialogElement>(null);
  useEffect(() => dialog.current?.showModal(), []);
  const { busy, error, onSubmit } = useSubmit(async (field) => {
    const { accessToken, expiresIn } = await login(email, field('password'));
    onLogin(accessToken, expiresIn);
  });

  return (
    <dialog ref={dialog} aria-labelledby="renew-title" onCancel={(e) => e.preventDefault()}>
      <form onSubmit={onSubmit}>
        <h2 id="renew-title">Sua sessão expirou</h2>
        <p>Digite a senha de {email} para continuar. Os envios em andamento não se perdem.</p>
        <input type="hidden" name="username" autoComplete="username" value={email} readOnly />
        <PasswordField creating={false} />
        <Failure message={error} />
        <div className="actions">
          <button className="primary" disabled={busy}>
            {busy ? 'Aguarde…' : 'Continuar'}
          </button>
          <button type="button" className="link" onClick={onLogout}>
            Sair
          </button>
        </div>
      </form>
    </dialog>
  );
}

function PasswordField({ creating }: { creating: boolean }) {
  const [visible, setVisible] = useState(false);
  return (
    <div className="field">
      <label htmlFor="password">Senha</label>
      <div className="password">
        <input
          id="password"
          name="password"
          type={visible ? 'text' : 'password'}
          autoComplete={creating ? 'new-password' : 'current-password'}
          minLength={creating ? 8 : undefined}
          aria-describedby={creating ? 'password-hint' : undefined}
          required
        />
        <button type="button" className="link" onClick={() => setVisible(!visible)}>
          {visible ? 'Ocultar' : 'Mostrar'}
        </button>
      </div>
      {creating && (
        <span id="password-hint" className="muted">
          Pelo menos 8 caracteres.
        </span>
      )}
    </div>
  );
}

function Failure({ message }: { message: string | null }) {
  return message ? (
    <p className="error" role="alert">
      {message}
    </p>
  ) : null;
}
