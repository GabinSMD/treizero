/** Limiteur à fenêtre fixe, en mémoire : `max` appels par clé et par fenêtre. */
export function rateLimiter(max: number, windowMs: number): (key: string) => boolean {
  const compteur = compter(windowMs);
  return (key) => compteur.ajouter(key) <= max;
}

/**
 * Compte les échecs seulement : se connecter souvent n'est pas une attaque,
 * se tromper dix fois de suite sur le même compte y ressemble.
 */
export function echecsLimiter(max: number, windowMs: number) {
  const compteur = compter(windowMs);
  return {
    bloque: (key: string): boolean => compteur.lire(key) >= max,
    noter: (key: string): void => void compteur.ajouter(key),
    oublier: (key: string): void => compteur.effacer(key),
  };
}

function compter(windowMs: number) {
  const vus = new Map<string, { n: number; fin: number }>();
  return {
    lire(key: string): number {
      const v = vus.get(key);
      return v && v.fin > Date.now() ? v.n : 0;
    },
    ajouter(key: string): number {
      const now = Date.now();
      if (vus.size > 10_000) for (const [k, v] of vus) if (v.fin <= now) vus.delete(k);
      const v = vus.get(key);
      if (v && v.fin > now) return ++v.n;
      vus.set(key, { n: 1, fin: now + windowMs });
      return 1;
    },
    effacer: (key: string): void => void vus.delete(key),
  };
}
