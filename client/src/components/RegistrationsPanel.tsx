import { ArrowUp, Check, Hourglass, PenLine } from 'lucide-react';
import { useCallback, useEffect, useState } from 'react';
import { validerPreInscription, type Concours, type Player } from '@shared';
import { addTeamPreInscription } from '../db/actions';
import { softDeleteEntity } from '../db/repo';
import { api, postJson } from '../lib/api';
import { getSession } from '../lib/session';

interface Registration {
  id: string;
  players: Player[];
  club?: string;
  createdAt: string;
  /** `a_valider` : à traiter ; `liste_attente` : concours complet, en attente d'une place. */
  etat: 'a_valider' | 'liste_attente';
  /** Rang dans la liste d'attente (à partir de 1). */
  rang?: number;
}

interface RegistrationsResponse {
  registrations: Registration[];
  maxEquipes: number | null;
  occupees: number;
}

/**
 * Pré-inscriptions en ligne (table de marque) : liste les demandes reçues
 * depuis le lien public et permet de les valider (création de l'équipe) ou
 * de les refuser. Quand le concours a un nombre maximal d'équipes et qu'il est
 * complet, les demandes suivantes forment une liste d'attente (#196) : la
 * première monte d'elle-même dès qu'une place se libère, et la table peut en
 * faire monter une à la main. Nécessite un compte et du réseau.
 */
export function RegistrationsPanel({ concours }: { concours: Concours }) {
  const guest = getSession()?.guest === true;
  const [data, setData] = useState<RegistrationsResponse | null>(null);
  const [busy, setBusy] = useState<string | null>(null);
  const [erreur, setErreur] = useState<string | null>(null);

  const refresh = useCallback(async () => {
    if (guest || (typeof navigator !== 'undefined' && !navigator.onLine)) return;
    try {
      setData(
        await api<RegistrationsResponse>(`/api/registrations?concoursId=${concours.id}`),
      );
    } catch {
      // hors ligne : on réessaiera
    }
  }, [concours.id, guest]);

  useEffect(() => {
    void refresh();
    const timer = window.setInterval(() => void refresh(), 20_000);
    window.addEventListener('online', () => void refresh());
    return () => window.clearInterval(timer);
  }, [refresh]);

  const regs = data?.registrations ?? [];
  // Le message d'erreur reste lisible même si la liste vient de se vider.
  if (guest || (regs.length === 0 && !erreur)) return null;

  const aValider = regs.filter((r) => r.etat !== 'liste_attente');
  const attente = regs
    .filter((r) => r.etat === 'liste_attente')
    .sort((a, b) => (a.rang ?? 0) - (b.rang ?? 0));

  const agir = async (r: Registration, action: () => Promise<unknown>) => {
    setBusy(r.id);
    setErreur(null);
    try {
      await action();
    } catch (err) {
      setErreur(
        // `fetch` échoue avec un TypeError quand le serveur est injoignable.
        err instanceof Error && !(err instanceof TypeError)
          ? err.message
          : 'Le serveur ne répond pas. Vérifiez la connexion, puis réessayez.',
      );
    }
    await refresh();
    setBusy(null);
  };

  const accept = (r: Registration) =>
    agir(r, async () => {
      const res = await validerPreInscription({
        creerEquipe: () => addTeamPreInscription(r.id, concours.id, r.players, r.club),
        accepter: () => postJson(`/api/registrations/${r.id}/accept`, { teamId: r.id }),
        retirerEquipe: () => softDeleteEntity('team', r.id),
      });
      if (!res.ok) setErreur(res.message);
    });

  const reject = (r: Registration) => {
    const question =
      r.etat === 'liste_attente'
        ? 'Retirer cette équipe de la liste d\'attente ?'
        : 'Refuser cette pré-inscription ?';
    if (!window.confirm(question)) return;
    void agir(r, () => api(`/api/registrations/${r.id}`, { method: 'DELETE' }));
  };

  const promote = (r: Registration) =>
    agir(r, () => api(`/api/registrations/${r.id}/promote`, { method: 'POST' }));

  const joueurs = (r: Registration) => (
    <span className="reg-players">
      {r.players.map((p, i) => (
        <span key={i} className="player-chip">
          {p.name}
          {p.licence && <em className="licence"> {p.licence}</em>}
        </span>
      ))}
      {r.club && <span className="team-club"> {r.club}</span>}
    </span>
  );

  return (
    <section className="registrations-panel no-print">
      <h3>
        <PenLine className="ic" aria-hidden /> Pré-inscriptions en ligne{' '}
        {aValider.length > 0 && (
          <span className="tag tag-info">{aValider.length} à valider</span>
        )}
        {data?.maxEquipes != null && (
          <span className={`tag ${data.occupees >= data.maxEquipes ? 'tag-danger' : 'tag-ok'}`}>
            {data.occupees}/{data.maxEquipes} places
          </span>
        )}
      </h3>
      {erreur && (
        <p className="form-error" role="alert">
          {erreur}
        </p>
      )}
      {aValider.length > 0 && (
        <ul>
          {aValider.map((r) => (
            <li key={r.id}>
              {joueurs(r)}
              <span className="reg-actions">
                <button
                  className="btn btn-primary btn-sm"
                  disabled={busy === r.id}
                  onClick={() => void accept(r)}
                >
                  <Check className="ic" aria-hidden /> Valider
                </button>
                <button
                  className="btn btn-ghost btn-sm"
                  disabled={busy === r.id}
                  onClick={() => reject(r)}
                >
                  Refuser
                </button>
              </span>
            </li>
          ))}
        </ul>
      )}
      {attente.length > 0 && (
        <>
          <h4>
            <Hourglass className="ic" aria-hidden /> Liste d'attente ({attente.length})
          </h4>
          <p className="hint">
            La première équipe monte d'elle-même dès qu'une place se libère (équipe supprimée ou
            forfait, pré-inscription refusée). Elle est prévenue si elle l'a demandé.
          </p>
          <ul>
            {attente.map((r) => (
              <li key={r.id}>
                <span className="reg-rang">{r.rang}</span>
                {joueurs(r)}
                <span className="reg-actions">
                  <button
                    className="btn btn-ghost btn-sm"
                    disabled={busy === r.id}
                    onClick={() => void promote(r)}
                    title="Faire passer cette équipe dans les pré-inscriptions à valider, même si le concours est complet"
                  >
                    <ArrowUp className="ic" aria-hidden /> Faire monter
                  </button>
                  <button
                    className="btn btn-ghost btn-sm"
                    disabled={busy === r.id}
                    onClick={() => reject(r)}
                  >
                    Retirer
                  </button>
                </span>
              </li>
            ))}
          </ul>
        </>
      )}
    </section>
  );
}

/**
 * Avertissement avant le tirage (#196) : des pré-inscriptions attendent encore
 * la table de marque. Au tirage, celles qui sont sorties de la liste d'attente
 * sont closes. On prévient sans bloquer le tirage.
 */
export function AvertissementPreInscriptions({
  concours,
  onGo,
}: {
  concours: Concours;
  onGo: () => void;
}) {
  const guest = getSession()?.guest === true;
  const ouvert = concours.status === 'inscriptions';
  const [aValider, setAValider] = useState(0);

  useEffect(() => {
    if (guest || !ouvert) return;
    const refresh = async () => {
      if (typeof navigator !== 'undefined' && !navigator.onLine) return;
      try {
        const res = await api<RegistrationsResponse>(
          `/api/registrations?concoursId=${concours.id}`,
        );
        setAValider(res.registrations.filter((r) => r.etat === 'a_valider').length);
      } catch {
        // hors ligne : on réessaiera
      }
    };
    void refresh();
    const timer = window.setInterval(() => void refresh(), 20_000);
    return () => window.clearInterval(timer);
  }, [concours.id, guest, ouvert]);

  if (guest || !ouvert || aValider === 0) return null;
  return (
    <button className="declarations-banner no-print" onClick={onGo}>
      <PenLine className="ic" aria-hidden /> {aValider} pré-inscription{aValider > 1 ? 's' : ''} à
      valider (onglet Équipes). Après le tirage, celles sorties de la liste d'attente seront
      closes.
    </button>
  );
}
