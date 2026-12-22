import type { DatabaseSync } from 'node:sqlite';
import type { EntityRow, RegistrationRow, ShareRow } from './db.js';

/**
 * Liste d'attente des pré-inscriptions en ligne (issue #196).
 *
 * Un concours peut fixer un nombre maximal d'équipes (`Concours.maxEquipes`).
 * Au-delà, une pré-inscription envoyée depuis le lien public passe **en liste
 * d'attente**, avec son rang. Dès qu'une place se libère (équipe supprimée ou
 * déclarée forfait, pré-inscription refusée, plafond relevé), la première
 * équipe en attente monte : elle redevient une pré-inscription ordinaire, que
 * la table de marque valide comme les autres. Au tirage (le concours quitte
 * l'état « inscriptions »), la liste est close et les équipes restantes sont
 * prévenues.
 */

/**
 * Où en est une pré-inscription :
 * - `a_valider` : en attente de la table de marque (elle occupe une place) ;
 * - `liste_attente` : concours complet, elle attend son tour ;
 * - `validee` : la table de marque en a fait une équipe ;
 * - `close` : la liste d'attente a été fermée au tirage, sans place pour elle
 *   (y compris une équipe sortie de la liste mais pas validée avant le tirage) ;
 * - `refusee` : la table de marque l'a refusée, ou retirée de la liste d'attente.
 */
export type EtatPreInscription = 'a_valider' | 'liste_attente' | 'validee' | 'close' | 'refusee';

export interface PreInscriptionAttente {
  id: string;
  etat: EtatPreInscription;
  /** Horodatage ISO de l'envoi : il fixe l'ordre de la liste d'attente. */
  creeLe: string;
}

/* ------------------------------------------------------------------ */
/* Calculs (sans base)                                                 */
/* ------------------------------------------------------------------ */

/**
 * Places prises sur le concours.
 *
 * `equipes` : équipes inscrites et non forfait. Une pré-inscription validée
 * compte en plus tant que son équipe n'est pas encore arrivée au serveur
 * (`valideesEnRoute`) : la tablette crée l'équipe localement et la synchronise
 * ensuite, et sans cela la place semblerait libre entre les deux.
 */
export function placesOccupees(
  equipes: number,
  preInscriptions: PreInscriptionAttente[],
  valideesEnRoute: ReadonlySet<string> = new Set(),
): number {
  let n = equipes;
  for (const p of preInscriptions) {
    if (p.etat === 'a_valider') n += 1;
    else if (p.etat === 'validee' && valideesEnRoute.has(p.id)) n += 1;
  }
  return n;
}

/** État d'une pré-inscription qui arrive : à valider, ou en liste d'attente si c'est complet. */
export function etatNouvellePreInscription(
  maxEquipes: number | undefined,
  occupees: number,
): 'a_valider' | 'liste_attente' {
  return maxEquipes !== undefined && occupees >= maxEquipes ? 'liste_attente' : 'a_valider';
}

function fileAttente(preInscriptions: PreInscriptionAttente[]): PreInscriptionAttente[] {
  return preInscriptions
    .filter((p) => p.etat === 'liste_attente')
    .sort((a, b) =>
      a.creeLe < b.creeLe ? -1 : a.creeLe > b.creeLe ? 1 : a.id < b.id ? -1 : a.id > b.id ? 1 : 0,
    );
}

/**
 * Pré-inscriptions en attente qui montent, dans l'ordre d'arrivée : autant que
 * de places libres, toutes si le concours n'a plus de plafond.
 */
export function aPromouvoir(
  maxEquipes: number | undefined,
  occupees: number,
  preInscriptions: PreInscriptionAttente[],
): string[] {
  const file = fileAttente(preInscriptions);
  const libres = maxEquipes === undefined ? file.length : Math.max(0, maxEquipes - occupees);
  return file.slice(0, libres).map((p) => p.id);
}

/** Rang (à partir de 1) d'une pré-inscription dans la liste d'attente, `undefined` hors liste. */
export function rangListeAttente(
  preInscriptions: PreInscriptionAttente[],
  id: string,
): number | undefined {
  const i = fileAttente(preInscriptions).findIndex((p) => p.id === id);
  return i < 0 ? undefined : i + 1;
}

/** Plafond lisible dans les données d'un concours, `undefined` s'il est absent ou invalide. */
export function lireMaxEquipes(concours: { maxEquipes?: unknown }): number | undefined {
  const m = concours.maxEquipes;
  return typeof m === 'number' && Number.isInteger(m) && m > 0 ? m : undefined;
}

/* ------------------------------------------------------------------ */
/* Base                                                                */
/* ------------------------------------------------------------------ */

export interface MessagePush {
  title: string;
  body: string;
  url: string;
}

/** Envoie une notification aux téléphones abonnés à une pré-inscription. */
export type NotifierPreInscription = (registrationId: string, message: MessagePush) => Promise<void>;

export interface ListeAttente {
  /**
   * Remet la liste d'attente d'un concours à jour : fait monter les équipes en
   * attente tant qu'il y a de la place, ou ferme la liste si le tirage a eu
   * lieu. Les notifications partent en arrière-plan.
   */
  actualiser(orgId: string, concoursId: string): void;
  /** Places prises et plafond, pour classer une pré-inscription qui arrive. */
  capacite(orgId: string, concoursId: string): { occupees: number; maxEquipes?: number };
  /** Pré-inscriptions du concours, pour le calcul des rangs. */
  preInscriptions(orgId: string, concoursId: string): PreInscriptionAttente[];
  /** Fait monter une équipe en attente, à la main. `false` si elle n'était pas en attente. */
  promouvoir(orgId: string, registrationId: string): boolean;
  /**
   * La table de marque refuse une pré-inscription (ou la retire de la liste
   * d'attente) : elle est marquée refusée et l'équipe est prévenue. La place
   * libérée revient à la liste d'attente. `false` si elle n'était ni à valider
   * ni en attente.
   */
  refuser(orgId: string, registrationId: string): boolean;
  /**
   * La table de marque a validé une pré-inscription : `teamId` est l'équipe
   * créée sur la tablette. `false` si elle n'était pas à valider. Rejouer la
   * même validation (même `teamId`) réussit : la tablette réessaie quand la
   * première réponse s'est perdue.
   */
  valider(orgId: string, registrationId: string, teamId: string): boolean;
}

export function creerListeAttente(
  db: DatabaseSync,
  notifier: NotifierPreInscription,
): ListeAttente {
  const selectConcours = db.prepare(
    "SELECT * FROM entities WHERE org_id = ? AND type = 'concours' AND id = ? AND deleted = 0",
  );
  const countTeams = db.prepare(`
    SELECT COUNT(*) AS n FROM entities
    WHERE org_id = ? AND type = 'team' AND deleted = 0
      AND json_extract(data, '$.concoursId') = ?
      AND COALESCE(json_extract(data, '$.forfait'), 0) = 0
  `);
  const teamKnown = db.prepare(
    "SELECT 1 AS ok FROM entities WHERE org_id = ? AND type = 'team' AND id = ?",
  );
  const selectRows = db.prepare(
    'SELECT * FROM registrations WHERE org_id = ? AND concours_id = ? ORDER BY created_at',
  );
  const selectRow = db.prepare('SELECT * FROM registrations WHERE id = ? AND org_id = ?');
  const setEtat = db.prepare(
    'UPDATE registrations SET etat = ? WHERE id = ? AND org_id = ? AND etat = ?',
  );
  const monter = db.prepare(
    "UPDATE registrations SET etat = 'a_valider', montee = 1 WHERE id = ? AND org_id = ? AND etat = 'liste_attente'",
  );
  const setValidee = db.prepare(
    "UPDATE registrations SET etat = 'validee', team_id = ? WHERE id = ? AND org_id = ? AND etat = 'a_valider'",
  );
  const deleteSubs = db.prepare('DELETE FROM registration_subs WHERE registration_id = ?');
  const selectShare = db.prepare(
    'SELECT * FROM shares WHERE org_id = ? AND concours_id = ? AND revoked = 0',
  );

  const lireConcours = (orgId: string, concoursId: string) => {
    const row = selectConcours.get(orgId, concoursId) as unknown as EntityRow | undefined;
    if (!row?.data) return undefined;
    return JSON.parse(row.data) as { name?: string; status?: string; maxEquipes?: unknown };
  };

  const lignes = (orgId: string, concoursId: string) =>
    selectRows.all(orgId, concoursId) as unknown as RegistrationRow[];

  const versAttente = (r: RegistrationRow): PreInscriptionAttente => ({
    id: r.id,
    etat: r.etat,
    creeLe: r.created_at,
  });

  const lienPublic = (orgId: string, concoursId: string): string => {
    const share = selectShare.get(orgId, concoursId) as unknown as ShareRow | undefined;
    return share ? `/p/${share.token}` : '/';
  };

  const envoyer = async (registrationId: string, message: MessagePush): Promise<void> => {
    try {
      await notifier(registrationId, message);
    } catch {
      // Une notification perdue ne doit pas faire échouer la requête.
    }
  };

  /** Dernier message d'une pré-inscription : les adresses de notification ne servent plus. */
  const envoyerDernier = async (registrationId: string, message: MessagePush): Promise<void> => {
    await envoyer(registrationId, message);
    try {
      deleteSubs.run(registrationId);
    } catch {
      // Base fermée entre-temps : `openDb` les supprime au démarrage suivant.
    }
  };

  const prevenirMontee = (orgId: string, concoursId: string, nom: string, id: string) =>
    void envoyer(id, {
      title: 'Une place s\'est libérée',
      body: `${nom} : votre équipe sort de la liste d'attente. La table de marque va valider votre inscription.`,
      url: lienPublic(orgId, concoursId),
    });

  const capacite: ListeAttente['capacite'] = (orgId, concoursId) => {
    const concours = lireConcours(orgId, concoursId);
    const rows = lignes(orgId, concoursId);
    const equipes = Number((countTeams.get(orgId, concoursId) as { n: number }).n);
    const enRoute = new Set(
      rows
        .filter((r) => r.etat === 'validee' && r.team_id && !teamKnown.get(orgId, r.team_id))
        .map((r) => r.id),
    );
    return {
      occupees: placesOccupees(equipes, rows.map(versAttente), enRoute),
      maxEquipes: concours ? lireMaxEquipes(concours) : undefined,
    };
  };

  const liste: ListeAttente = {
    capacite,

    preInscriptions: (orgId, concoursId) => lignes(orgId, concoursId).map(versAttente),

    actualiser(orgId, concoursId) {
      const rows = lignes(orgId, concoursId);
      // Une équipe sortie de la liste mais pas encore validée est concernée
      // par la fermeture au tirage.
      const enJeu = (r: RegistrationRow) =>
        r.etat === 'liste_attente' || (r.etat === 'a_valider' && r.montee === 1);
      if (!rows.some(enJeu)) return;
      const concours = lireConcours(orgId, concoursId);
      if (!concours) return;
      const nom = concours.name ?? 'Concours';

      if (concours.status !== 'inscriptions') {
        for (const r of rows) {
          if (!enJeu(r)) continue;
          if (setEtat.run('close', r.id, orgId, r.etat).changes === 0) continue;
          void envoyerDernier(r.id, {
            title: 'Liste d\'attente close',
            body: `${nom} : le tirage a eu lieu et aucune place ne vous a été attribuée. Merci de votre intérêt.`,
            url: lienPublic(orgId, concoursId),
          });
        }
        return;
      }

      const { occupees, maxEquipes } = capacite(orgId, concoursId);
      for (const id of aPromouvoir(maxEquipes, occupees, rows.map(versAttente))) {
        if (monter.run(id, orgId).changes === 0) continue;
        prevenirMontee(orgId, concoursId, nom, id);
      }
    },

    promouvoir(orgId, registrationId) {
      const row = selectRow.get(registrationId, orgId) as unknown as RegistrationRow | undefined;
      if (!row || row.etat !== 'liste_attente') return false;
      if (monter.run(row.id, orgId).changes === 0) return false;
      const nom = lireConcours(orgId, row.concours_id)?.name ?? 'Concours';
      prevenirMontee(orgId, row.concours_id, nom, row.id);
      return true;
    },

    refuser(orgId, registrationId) {
      const row = selectRow.get(registrationId, orgId) as unknown as RegistrationRow | undefined;
      if (!row || (row.etat !== 'a_valider' && row.etat !== 'liste_attente')) return false;
      if (setEtat.run('refusee', row.id, orgId, row.etat).changes === 0) return false;
      const nom = lireConcours(orgId, row.concours_id)?.name ?? 'Concours';
      void envoyerDernier(row.id, {
        title: 'Pré-inscription refusée',
        body: `${nom} : l'organisateur n'a pas retenu votre pré-inscription.`,
        url: lienPublic(orgId, row.concours_id),
      });
      liste.actualiser(orgId, row.concours_id);
      return true;
    },

    valider(orgId, registrationId, teamId) {
      if (setValidee.run(teamId, registrationId, orgId).changes === 0) {
        const row = selectRow.get(registrationId, orgId) as unknown as RegistrationRow | undefined;
        return row?.etat === 'validee' && row.team_id === teamId;
      }
      deleteSubs.run(registrationId);
      return true;
    },
  };
  return liste;
}
