/**
 * Reprendre, à la nouvelle adresse, ce que l'appareil gardait à l'ancienne.
 *
 * Un navigateur range les données par adresse. Quand l'application change de
 * nom, l'ancienne adresse confie les siennes à la nouvelle — encore faut-il
 * que la nouvelle puisse les prendre sans rien écraser. La règle tient en une
 * phrase : **au moindre doute, on refuse**, et l'ancienne adresse continue de
 * fonctionner avec ses données.
 */

/** Ce qu'il faut savoir d'une base locale pour décider. */
export interface EtatAdresse {
  /** Organisation connectée (y compris celle du mode invité), sinon `null`. */
  orgSession: string | null;
  /** Nombre d'entités gardées dans la base locale. */
  entites: number;
}

export type DecisionReprise = 'tout' | 'fusionner' | 'preferences' | 'refuser';

export function decisionReprise(ancienne: EtatAdresse, nouvelle: EtatAdresse): DecisionReprise {
  // Personne n'est connecté là-bas. S'il y reste des données, elles viennent
  // d'une session disparue : les déplacer sans savoir à qui elles sont les
  // rendrait introuvables.
  if (!ancienne.orgSession) return ancienne.entites === 0 ? 'preferences' : 'refuser';
  if (!nouvelle.orgSession) return nouvelle.entites === 0 ? 'tout' : 'refuser';
  return ancienne.orgSession === nouvelle.orgSession ? 'fusionner' : 'refuser';
}

interface Versionnee {
  type: string;
  id: string;
  updatedAt: string;
}

/** Entités de l'ancienne adresse absentes de la nouvelle, ou plus récentes. */
export function entitesAReprendre<T extends Versionnee>(
  anciennes: readonly T[],
  nouvelles: readonly Versionnee[],
): T[] {
  const dates = new Map(nouvelles.map((e) => [`${e.type}/${e.id}`, e.updatedAt]));
  return anciennes.filter((e) => {
    const ici = dates.get(`${e.type}/${e.id}`);
    return ici === undefined || e.updatedAt > ici;
  });
}

/**
 * Chemin demandé par l'ancienne adresse, ou `null` s'il sort du site.
 *
 * Il arrive dans l'adresse de la page (`/?aller=…`), donc n'importe qui peut
 * l'écrire : on ne suit qu'un chemin de cette même origine.
 */
export function cheminInterne(demande: string | null, origine: string): string | null {
  if (!demande || !demande.startsWith('/')) return null;
  try {
    const url = new URL(demande, origine);
    return url.origin === origine ? url.pathname + url.search + url.hash : null;
  } catch {
    return null;
  }
}
