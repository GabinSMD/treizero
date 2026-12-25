/**
 * Qui publie le site, qui l'héberge, comment écrire. Une information absente
 * reste à `null` : la page l'annonce comme à venir, elle n'invente rien.
 */
export const EDITEUR: {
  nom: string | null;
  contact: string | null;
  hebergeur: { nom: string; adresse: string; telephone: string } | null;
} = {
  nom: null,
  contact: null,
  hebergeur: null,
};
