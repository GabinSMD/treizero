/**
 * Dossards portés par deux équipes.
 *
 * Deux appareils hors ligne qui inscrivent chacun une équipe prennent le même
 * numéro : aucun ne connaît l'inscription de l'autre. Le doublon apparaît au
 * retour du réseau, et il coûte cher : l'appel au micro, la saisie rapide et les
 * convocations se font par numéro.
 *
 * On le répare avant le tirage ; après, les dossards ne changent plus (§3.B.8).
 */
import type { Team } from '../types';

/** Numéros portés par plusieurs équipes, du plus petit au plus grand. */
export function dossardsEnDouble(teams: Pick<Team, 'number'>[]): number[] {
  const vus = new Set<number>();
  const doubles = new Set<number>();
  for (const { number } of teams) {
    if (vus.has(number)) doubles.add(number);
    vus.add(number);
  }
  return [...doubles].sort((a, b) => a - b);
}

/**
 * Nouveaux numéros pour qu'il n'y ait plus de doublon. Une équipe par numéro
 * garde le sien, les autres passent à la suite.
 *
 * Le choix ne dépend que des données : deux appareils qui réparent en même temps
 * arrivent au même résultat.
 */
export function corrigerDossardsEnDouble(
  teams: Pick<Team, 'id' | 'number'>[],
): { id: string; number: number }[] {
  const doubles = new Set(dossardsEnDouble(teams));
  let prochain = teams.reduce((max, t) => Math.max(max, t.number), 0) + 1;
  const gardes = new Set<number>();
  const changements: { id: string; number: number }[] = [];
  const tries = [...teams].sort(
    (a, b) => a.number - b.number || (a.id < b.id ? -1 : a.id > b.id ? 1 : 0),
  );
  for (const t of tries) {
    if (!doubles.has(t.number)) continue;
    if (!gardes.has(t.number)) {
      gardes.add(t.number);
      continue;
    }
    changements.push({ id: t.id, number: prochain++ });
  }
  return changements;
}
