/**
 * Ce que le lien public d'un concours laisse sortir.
 *
 * Toute personne qui a le lien lit cette réponse, même ce que la page n'affiche
 * pas. On liste donc ce qui sort au lieu de retirer ce qui gêne : un champ
 * ajouté demain à une équipe reste privé tant qu'il n'est pas inscrit ici.
 */

type Donnees = Record<string, unknown>;

/** Réglages dont la page publique a besoin pour nommer, classer et dessiner. */
const CHAMPS_CONCOURS = [
  'id',
  'name',
  'date',
  'lieu',
  'format',
  'mode',
  'discipline',
  'category',
  'categorieAge',
  'critereSexe',
  'critereClassification',
  'status',
  'scoreMax',
  'nbTerrains',
  'nbRondes',
  'nbQualifies',
  'tempsLimite',
  'maxEquipes',
  'libelleTerrains',
  'decalageTerrain',
  'decalageEquipe',
  'consolante',
  'complementaire',
  'formule',
  'recupCadrage',
  'parGroupes',
  'retirageParTour',
  'tirageDiffere',
  'ggStrict',
  'vainqueurSeul',
  'permutationsClassement',
  'ordreClassement',
  'createdAt',
  'updatedAt',
] as const;

/** Ni licences, ni paiements, ni remplacements. */
const CHAMPS_EQUIPE = [
  'id',
  'concoursId',
  'number',
  'club',
  'forfait',
  'updatedAt',
] as const;

const CHAMPS_JOUEUR = ['name', 'club'] as const;

function garder(source: Donnees, champs: readonly string[]): Donnees {
  const sortie: Donnees = {};
  for (const champ of champs) if (source[champ] !== undefined) sortie[champ] = source[champ];
  return sortie;
}

export function concoursPublic(concours: Donnees): Donnees {
  return garder(concours, CHAMPS_CONCOURS);
}

export function equipePublique(equipe: Donnees): Donnees {
  const joueurs = Array.isArray(equipe.players) ? (equipe.players as Donnees[]) : [];
  return {
    ...garder(equipe, CHAMPS_EQUIPE),
    players: joueurs.map((j) => garder(j ?? {}, CHAMPS_JOUEUR)),
  };
}
