/**
 * Les adresses de l'application.
 *
 * Une seule adresse sert tout : la présentation pour un visiteur, le tableau
 * de bord pour un utilisateur connecté. Quand l'application a changé de nom,
 * l'ancien reste servi — par les mêmes fichiers — le temps que les appareils
 * suivent : `VITE_SITE_ORIGIN` porte l'adresse actuelle, `VITE_ANCIENNE_ORIGINE`
 * celle qu'elle a quittée.
 *
 * Vides en développement et sur un déploiement qui n'a jamais déménagé : rien
 * ne change.
 */
const origine = (valeur: string | undefined) => (valeur ?? '').trim().replace(/\/+$/, '');

export const SITE_ORIGIN = origine(import.meta.env.VITE_SITE_ORIGIN as string | undefined);
export const ANCIENNE_ORIGINE = origine(
  import.meta.env.VITE_ANCIENNE_ORIGINE as string | undefined,
);

/** Vrai si cette page est ouverte à l'adresse que l'application a quittée. */
export function aAncienneAdresse(): boolean {
  return SITE_ORIGIN !== '' && window.location.origin === ANCIENNE_ORIGINE;
}

/** Origine à écrire dans un lien ou un QR code à distribuer. */
export function origineAPartager(): string {
  return SITE_ORIGIN || window.location.origin;
}

/**
 * Le même écran, à l'adresse actuelle.
 *
 * On passe par la racine (`/?aller=…`) et jamais par le chemin lui-même :
 * l'adresse actuelle a longtemps redirigé ses chemins vers l'ancienne, avec
 * des redirections permanentes que les navigateurs gardent en mémoire. Y aller
 * directement ferait tourner ces appareils en rond.
 */
export function adresseActuelle(chemin: string): string {
  return chemin === '/'
    ? `${SITE_ORIGIN}/`
    : `${SITE_ORIGIN}/?aller=${encodeURIComponent(chemin)}`;
}
