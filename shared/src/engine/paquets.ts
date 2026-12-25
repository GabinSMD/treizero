/**
 * Découpe les modifications à envoyer au serveur.
 *
 * Un envoi trop lourd est refusé en entier, et serait refusé à chaque essai :
 * quelques photos suffiraient à bloquer aussi les scores. On s'arrête donc avant
 * le plafond ; la suite part à l'échange suivant. Un élément qui dépasse le
 * plafond à lui seul part seul, sans retenir les autres.
 */
export const MAX_CARACTERES_ENVOI = 700_000;

export function premierPaquet<T>(
  elements: T[],
  poids: (element: T) => number,
  max: number = MAX_CARACTERES_ENVOI,
): T[] {
  const paquet: T[] = [];
  let total = 0;
  for (const element of elements) {
    const p = poids(element);
    if (paquet.length > 0 && total + p > max) break;
    paquet.push(element);
    total += p;
  }
  return paquet;
}
