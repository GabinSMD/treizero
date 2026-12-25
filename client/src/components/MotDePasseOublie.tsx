import { useEffect, useState, type FormEvent } from 'react';
import { api, postJson } from '../lib/api';

/**
 * Choisir un nouveau mot de passe avec un code : reçu par e-mail si le serveur
 * sait en envoyer, donné par le responsable du club, ou gardé en secours.
 */
export function MotDePasseOublie<T>({
  codeInitial,
  onSession,
  onRetour,
}: {
  codeInitial: string;
  onSession: (session: T) => Promise<void>;
  onRetour: () => void;
}) {
  const [parEmail, setParEmail] = useState(false);
  const [email, setEmail] = useState('');
  const [envoye, setEnvoye] = useState(false);
  const [code, setCode] = useState(codeInitial);
  const [password, setPassword] = useState('');
  const [error, setError] = useState<string | null>(null);
  const [busy, setBusy] = useState(false);

  useEffect(() => {
    api<{ email: boolean }>('/api/auth/options')
      .then((o) => setParEmail(o.email))
      .catch(() => undefined);
  }, []);

  const lancer = async (e: FormEvent, action: () => Promise<void>) => {
    e.preventDefault();
    setError(null);
    setBusy(true);
    try {
      await action();
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Serveur injoignable');
    } finally {
      setBusy(false);
    }
  };

  return (
    <>
      <h2 className="login-titre">Nouveau mot de passe</h2>
      {parEmail && !codeInitial && (
        <form
          onSubmit={(e) =>
            void lancer(e, async () => {
              await postJson('/api/auth/forgot', { email });
              setEnvoye(true);
            })
          }
        >
          <label>
            E-mail du compte
            <input
              type="email"
              autoComplete="email"
              value={email}
              onChange={(e) => setEmail(e.target.value)}
              required
            />
          </label>
          <button className="btn btn-block" disabled={busy || envoye}>
            Recevoir un lien
          </button>
          {envoye && (
            <p className="login-guest-hint" role="status">
              Si un compte existe avec cette adresse, un lien valable une heure vient de partir.
              Regardez aussi dans les indésirables.
            </p>
          )}
        </form>
      )}
      <form
        onSubmit={(e) =>
          void lancer(e, async () =>
            onSession(await postJson<T>('/api/auth/reset', { code, password })),
          )
        }
      >
        {!codeInitial && (
          <>
            <p className="login-guest-hint">
              Saisissez votre code de secours, ou demandez un code à la personne qui a créé le
              compte du club : elle l'obtient dans « Mon club ».
            </p>
            <label>
              Code
              <input
                value={code}
                onChange={(e) => setCode(e.target.value.toUpperCase())}
                placeholder="XXXX-XXXX-XXXX-XXXX"
                autoComplete="one-time-code"
                maxLength={30}
                required
              />
            </label>
          </>
        )}
        <label>
          Nouveau mot de passe
          <input
            type="password"
            autoComplete="new-password"
            placeholder="8 caractères minimum"
            minLength={8}
            value={password}
            onChange={(e) => setPassword(e.target.value)}
            required
          />
        </label>
        {error && <p className="form-error">{error}</p>}
        <button className="btn btn-primary btn-block" disabled={busy}>
          Enregistrer et se connecter
        </button>
      </form>
      <button type="button" className="btn btn-ghost btn-block" onClick={onRetour}>
        Retour à la connexion
      </button>
    </>
  );
}
