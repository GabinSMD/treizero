import { useState, type FormEvent } from 'react';
import { postJson } from '../lib/api';
import { clearSession, setSession, type Session } from '../lib/session';
import { compterEnAttente, wipeLocalData } from '../db/local';

type Action = 'secours' | 'passe' | 'supprimer';

/** Son propre compte : mot de passe, code de secours, suppression. */
export function MonCompte({ seul, club }: { seul: boolean; club: string }) {
  const [action, setAction] = useState<Action | null>(null);
  const [password, setPassword] = useState('');
  const [next, setNext] = useState('');
  const [code, setCode] = useState<string | null>(null);
  const [info, setInfo] = useState<string | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [busy, setBusy] = useState(false);

  const ouvrir = (a: Action | null) => {
    setAction(a);
    setPassword('');
    setNext('');
    setCode(null);
    setInfo(null);
    setError(null);
  };

  const submit = async (e: FormEvent) => {
    e.preventDefault();
    setError(null);
    setBusy(true);
    try {
      if (action === 'secours') {
        const res = await postJson<{ code: string }>('/api/me/recovery-code', { password });
        ouvrir(null);
        setCode(res.code);
      } else if (action === 'passe') {
        setSession(await postJson<Session>('/api/me/password', { password, next }));
        ouvrir(null);
        setInfo('Mot de passe changé. Vos autres appareils devront se reconnecter.');
      } else {
        const enAttente = await compterEnAttente();
        const pertes =
          (seul ? ` Tous les concours de ${club} seront effacés du serveur et de cet appareil.` : '') +
          (enAttente > 0 ? ' Des modifications de cet appareil ne sont pas encore envoyées : elles seront perdues.' : '');
        if (!window.confirm(`Supprimer définitivement votre compte ?${pertes}`)) return;
        await postJson('/api/me/delete', { password });
        await wipeLocalData();
        clearSession();
      }
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Serveur injoignable');
    } finally {
      setBusy(false);
    }
  };

  return (
    <section className="compte-section">
      <h3>Mon compte</h3>
      {code && (
        <div className="invite-code-box">
          <code className="invite-code">{code}</code>
          <p className="hint">
            Notez ce code et gardez-le en lieu sûr : il ne sera plus affiché. Il permet de choisir
            un nouveau mot de passe, une seule fois.
          </p>
        </div>
      )}
      {info && <p className="hint">{info}</p>}
      {action === null ? (
        <div className="compte-actions">
          <button className="btn btn-ghost btn-sm" onClick={() => ouvrir('secours')}>
            Obtenir un code de secours
          </button>
          <button className="btn btn-ghost btn-sm" onClick={() => ouvrir('passe')}>
            Changer mon mot de passe
          </button>
          <button className="btn btn-ghost btn-sm" onClick={() => ouvrir('supprimer')}>
            Supprimer mon compte
          </button>
        </div>
      ) : (
        <form className="compte-form" onSubmit={(e) => void submit(e)}>
          {action === 'secours' && (
            <p className="hint">Il vous dépannera si vous oubliez votre mot de passe.</p>
          )}
          {action === 'supprimer' && (
            <p className="hint">
              {seul
                ? `Vous êtes le seul membre : ${club} et tous ses concours seront effacés.`
                : 'Les concours du club restent aux autres membres.'}
            </p>
          )}
          <label>
            Mot de passe actuel
            <input
              type="password"
              autoComplete="current-password"
              value={password}
              onChange={(e) => setPassword(e.target.value)}
              required
              autoFocus
            />
          </label>
          {action === 'passe' && (
            <label>
              Nouveau mot de passe
              <input
                type="password"
                autoComplete="new-password"
                placeholder="8 caractères minimum"
                minLength={8}
                value={next}
                onChange={(e) => setNext(e.target.value)}
                required
              />
            </label>
          )}
          {error && <p className="form-error">{error}</p>}
          <div className="compte-actions">
            <button className="btn btn-primary btn-sm" disabled={busy}>
              {action === 'secours'
                ? 'Afficher le code'
                : action === 'passe'
                  ? 'Changer'
                  : 'Supprimer mon compte'}
            </button>
            <button type="button" className="btn btn-ghost btn-sm" onClick={() => ouvrir(null)}>
              Annuler
            </button>
          </div>
        </form>
      )}
    </section>
  );
}
