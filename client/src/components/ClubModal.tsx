import { Check } from 'lucide-react';
import { useEffect, useState } from 'react';
import { api, postJson } from '../lib/api';
import { useSession } from '../db/hooks';
import { Modal } from './Modal';
import { MonCompte } from './MonCompte';

interface Member {
  id: string;
  name: string;
  email: string;
  created_at: string;
}

/**
 * Équipe du club : liste des membres du compte et génération de codes
 * d'invitation (valables 7 jours) pour ajouter des co-organisateurs.
 */
export function ClubModal({ onClose }: { onClose: () => void }) {
  const session = useSession();
  const [members, setMembers] = useState<Member[] | null>(null);
  const [responsable, setResponsable] = useState<string | null>(null);
  /** Code donné à un membre qui a oublié son mot de passe. */
  const [codeMembre, setCodeMembre] = useState<{ nom: string; code: string } | null>(null);
  const [invite, setInvite] = useState<{ code: string; expiresAt: string } | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [busy, setBusy] = useState(false);
  const [copied, setCopied] = useState(false);

  useEffect(() => {
    api<{ members: Member[]; responsable: string }>('/api/org/members')
      .then((res) => {
        setMembers(res.members);
        setResponsable(res.responsable);
      })
      .catch((err) =>
        setError(err instanceof Error ? err.message : 'Serveur injoignable (hors ligne ?)'),
      );
  }, []);

  const generate = async () => {
    setBusy(true);
    setError(null);
    try {
      setInvite(await postJson<{ code: string; expiresAt: string }>('/api/org/invites', {}));
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Génération impossible');
    } finally {
      setBusy(false);
    }
  };

  const surMembre = async (action: () => Promise<void>) => {
    setBusy(true);
    setError(null);
    try {
      await action();
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Serveur injoignable');
    } finally {
      setBusy(false);
    }
  };

  const donnerCode = (m: Member) =>
    surMembre(async () => {
      const { code } = await postJson<{ code: string }>(`/api/org/members/${m.id}/reset-code`, {});
      setCodeMembre({ nom: m.name, code });
    });

  const retirer = (m: Member) => {
    if (
      !window.confirm(
        `Retirer ${m.name} du club ? Son compte sera supprimé et ses appareils ne recevront plus ` +
          'les concours. Les concours du club ne changent pas. Les codes d\'invitation en cours ' +
          'seront annulés.',
      )
    ) {
      return;
    }
    void surMembre(async () => {
      await api(`/api/org/members/${m.id}`, { method: 'DELETE' });
      setMembers((liste) => liste?.filter((x) => x.id !== m.id) ?? null);
      setInvite(null);
    });
  };

  const copy = async () => {
    if (!invite) return;
    await navigator.clipboard.writeText(invite.code).catch(() => undefined);
    setCopied(true);
    setTimeout(() => setCopied(false), 2000);
  };

  return (
    <Modal title={`${session?.org.name ?? 'Mon club'}`} onClose={onClose}>
      <p className="hint">
        Plusieurs organisateurs peuvent travailler sur les mêmes concours : chacun son
        compte, les données se synchronisent entre les appareils du club.
      </p>
      {error && <p className="form-error">{error}</p>}

      <h3>Membres</h3>
      <ul className="club-members">
        {(members ?? []).map((m) => (
          <li key={m.id}>
            <span>
              <strong>{m.name}</strong> <span className="hint">{m.email}</span>
              {m.id === responsable && <span className="hint"> · responsable</span>}
            </span>
            {responsable === session?.user.id && m.id !== responsable && (
              <span className="compte-actions">
                <button
                  className="btn btn-ghost btn-sm"
                  disabled={busy}
                  onClick={() => void donnerCode(m)}
                >
                  Mot de passe oublié
                </button>
                <button
                  className="btn btn-ghost btn-sm"
                  disabled={busy}
                  aria-label={`Retirer ${m.name} du club`}
                  onClick={() => retirer(m)}
                >
                  Retirer
                </button>
              </span>
            )}
          </li>
        ))}
        {members === null && !error && <li className="hint">Chargement…</li>}
      </ul>
      {codeMembre && (
        <div className="invite-code-box">
          <code className="invite-code">{codeMembre.code}</code>
          <p className="hint">
            Donnez ce code à {codeMembre.nom} : sur l'écran de connexion, « Mot de passe oublié ? »
            lui permet d'en choisir un nouveau. Valable 24 heures, une seule fois.
          </p>
        </div>
      )}

      <h3>Inviter un co-organisateur</h3>
      {invite ? (
        <div className="invite-code-box">
          <code className="invite-code">{invite.code}</code>
          <button className="btn btn-primary btn-sm" onClick={() => void copy()}>
            {copied ? <><Check className="ic" aria-hidden /> {'Copié'}</> : 'Copier'}
          </button>
          <p className="hint">
            Transmettez ce code : sur l'écran « Créer un compte club », il suffit de le
            saisir dans « Code d'invitation » pour rejoindre {session?.org.name}. Valable
            7 jours.
          </p>
        </div>
      ) : (
        <button className="btn btn-primary" disabled={busy} onClick={() => void generate()}>
          Générer un code d'invitation
        </button>
      )}

      {members && (
        <MonCompte seul={members.length === 1} club={session?.org.name ?? 'le club'} />
      )}
    </Modal>
  );
}
