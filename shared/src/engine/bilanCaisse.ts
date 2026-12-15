/**
 * Bilan de caisse du concours, à remettre au trésorier du club.
 *
 * Il réunit deux calculs qui existent déjà ailleurs — le bilan des mises
 * (`mises.ts`) et la répartition des indemnités (`indemnites.ts`) — sur une
 * seule feuille, avec le solde que le trésorier refaisait à la main le soir du
 * concours : ce qui est entré dans la caisse moins ce qui en est sorti.
 *
 * Tout est compté en **centimes entiers**. Une mise se saisit au centime et une
 * indemnité est arrondie à 0,10 € par `repartitionIndemnites` ; en centimes,
 * chaque somme et chaque produit sont exacts, et rien ne se perd entre deux
 * additions de flottants (0,1 + 0,2). Le seul arrondi est celui des
 * indemnités, et il est écrit sur la feuille.
 */
import type { Concours, Team } from '../types';
import type { RankGroup } from './bracket';
import { libelleClubs } from './clubs';
import { repartitionIndemnites } from './indemnites';
import { bilanMises, etatMise, miseEquipe } from './mises';

/** Une équipe à relancer ou à facturer, repérée par son dossard. */
export interface EquipeCaisse {
  numero: number;
  joueurs: string;
  club: string;
}

/** Une place du classement et ce qu'elle a reçu. */
export interface LigneIndemniteCaisse {
  rank: number;
  label: string;
  nbEquipes: number;
  /** Faux au-delà du rang payé : lots ou tickets, pas d'argent. */
  paye: boolean;
  parEquipe: number;
  sousTotal: number;
}

export interface BilanCaisse {
  /** Mise d'une équipe, en centimes ; `undefined` si aucune n'est fixée. */
  miseEquipe: number | undefined;
  /** Mise par joueur, en centimes, quand c'est elle qui est saisie. */
  miseParJoueur: number | undefined;
  /** Équipes qui jouent : les forfaits n'en font pas partie. */
  equipesEngagees: number;
  forfaits: number;
  /**
   * Forfaits marqués « payé ». Hors de l'encaissé, comme dans `bilanMises` —
   * rendre ou garder leur engagement est une décision d'organisateur — mais
   * signalés : si l'argent n'a pas été rendu, il est dans la caisse.
   */
  forfaitsPayes: number;
  /** Mises attendues : chaque équipe engagée, quel que soit son règlement. */
  attendues: number;
  /** Équipes réglées. */
  reglees: number;
  /** Mises encaissées : l'argent qui est dans la caisse. */
  encaisse: number;
  /** Mises à facturer : ni dans la caisse, ni perdues. */
  aFacturer: number;
  /** Mises restant dues par les équipes non réglées. */
  restantDu: number;
  nonReglees: EquipeCaisse[];
  facturees: EquipeCaisse[];
  fraisPct: number;
  /**
   * Vrai quand le tableau principal n'est pas fini : son classement partiel
   * ferait toucher tout le pot aux premiers éliminés. Aucune indemnité n'est
   * alors comptée.
   */
  indemnitesEnAttente: boolean;
  /** Indemnités par place, dans l'ordre du classement. */
  indemnites: LigneIndemniteCaisse[];
  /** Total des indemnités versées. */
  indemnitesVersees: number;
  /** Solde de caisse : encaissé − indemnités versées. Peut être négatif. */
  solde: number;
}

/** Euros → centimes, sans laisser passer l'erreur de représentation (4,35 × 100). */
const centimes = (euros: number): number => Math.round(euros * 100);

const equipeCaisse = (t: Team): EquipeCaisse => ({
  numero: t.number,
  joueurs: t.players.map((p) => p.name).join(' / '),
  club: libelleClubs(t.players, t.club),
});

/**
 * Calcule le bilan.
 *
 * `groups` est le classement du concours principal, celui sur lequel l'onglet
 * Résultats répartit les indemnités ; vide quand la formule n'en verse pas.
 *
 * Le pot suit exactement le calcul de l'onglet Résultats — mises attendues
 * moins les frais d'organisation — pour que la feuille du trésorier et l'écran
 * de la table de marque donnent les mêmes indemnités. Sans mise fixée, il n'y a
 * rien à répartir : on ne reprend pas ici le barème d'exemple que l'onglet
 * propose pour amorcer la saisie, ce serait faire signer un montant que
 * personne n'a choisi.
 *
 * Les indemnités ne se comptent qu'une fois le classement acquis : finale
 * jouée (le vainqueur est connu) ou concours clôturé — un concours
 * qualificatif n'a pas de finale. Avant, `bracketRanking` numérote les premiers
 * éliminés à partir du rang 3 et la répartition leur donnerait tout le pot :
 * une somme jamais versée, sur un document signé.
 */
export function bilanCaisse(
  concours: Pick<
    Concours,
    | 'format'
    | 'miseParJoueur'
    | 'miseParEquipe'
    | 'fraisPct'
    | 'indemnitesJusquAuRang'
    | 'status'
  >,
  teams: Team[],
  groups: RankGroup[],
): BilanCaisse {
  const miseEuros = miseEquipe(concours);
  const mise = miseEuros === undefined ? 0 : centimes(miseEuros);
  const mises = bilanMises(teams, mise);
  const engagees = teams.length - mises.forfaits;
  const fraisPct = concours.fraisPct ?? 0;

  const pot = Math.max(0, (miseEuros ?? 0) * engagees * (1 - fraisPct / 100));
  const classementAcquis = concours.status === 'termine' || groups.some((g) => g.rank === 1);
  const repartition = repartitionIndemnites(
    classementAcquis ? groups : [],
    pot,
    concours.indemnitesJusquAuRang,
    engagees,
  );
  const indemnites = repartition.lignes.map((l) => {
    const parEquipe = l.paye ? centimes(l.parEquipe) : 0;
    return {
      rank: l.rank,
      label: l.label,
      nbEquipes: l.nbEquipes,
      paye: l.paye,
      parEquipe,
      // Recalculé en entiers plutôt que relu : le sous-total est alors
      // exactement « par équipe × équipes », ce que le trésorier vérifiera.
      sousTotal: parEquipe * l.nbEquipes,
    };
  });
  const indemnitesVersees = indemnites.reduce((s, l) => s + l.sousTotal, 0);

  const parNumero = [...teams].sort((a, b) => a.number - b.number);
  const avecEtat = (etat: 'non_paye' | 'facturation') =>
    parNumero.filter((t) => !t.forfait && etatMise(t) === etat).map(equipeCaisse);

  return {
    miseEquipe: miseEuros === undefined ? undefined : mise,
    miseParJoueur:
      concours.miseParJoueur === undefined ? undefined : centimes(concours.miseParJoueur),
    equipesEngagees: engagees,
    forfaits: mises.forfaits,
    forfaitsPayes: teams.filter((t) => t.forfait && etatMise(t) === 'paye').length,
    attendues: engagees * mise,
    reglees: mises.parEtat.paye,
    encaisse: mises.encaisse,
    aFacturer: mises.aFacturer,
    restantDu: mises.restantDu,
    nonReglees: avecEtat('non_paye'),
    facturees: avecEtat('facturation'),
    fraisPct,
    indemnitesEnAttente: !classementAcquis && groups.length > 0,
    indemnites,
    indemnitesVersees,
    solde: mises.encaisse - indemnitesVersees,
  };
}

/**
 * Montant en euros au format français : « 1 234,50 € », « −12,30 € ».
 *
 * Toujours deux décimales : sur un compte, « 12 € » et « 12,5 € » se lisent mal
 * à côté de « 12,40 € ». Écrit à la main plutôt qu'avec `toLocaleString` : le
 * séparateur de milliers de l'ICU change selon le moteur, et un document signé
 * ne doit pas dépendre du navigateur. Espace insécable, pour que le montant ne
 * se coupe pas en fin de ligne.
 */
export function formatEuros(cts: number): string {
  return `${montantFr(cts, ' ')} €`;
}

function montantFr(cts: number, milliers: string): string {
  const signe = cts < 0 ? '−' : '';
  const abs = Math.abs(Math.round(cts));
  const entiers = String(Math.floor(abs / 100)).replace(/\B(?=(\d{3})+(?!\d))/g, milliers);
  const decimales = String(abs % 100).padStart(2, '0');
  return `${signe}${entiers},${decimales}`;
}

/** Échappe une valeur pour un CSV à séparateur point-virgule (tableur FR). */
function cellule(valeur: string | number): string {
  const s = String(valeur);
  if (/[";\n\r]/.test(s)) return `"${s.replace(/"/g, '""')}"`;
  return s;
}

/**
 * Montant pour un tableur français : virgule décimale, ni séparateur de
 * milliers ni symbole, signe moins ASCII — sinon la cellule se lit comme du
 * texte et la colonne ne s'additionne plus.
 */
function montantCsv(cts: number): string {
  return montantFr(cts, '').replace('−', '-');
}

/**
 * Le même bilan en CSV, pour la comptabilité du club.
 *
 * Une ligne par écriture, sur quatre colonnes fixes — rubrique, libellé,
 * nombre d'équipes, montant — plutôt qu'une mise en page de feuille : le
 * trésorier filtre et additionne, il ne relit pas une impression.
 */
export function csvBilanCaisse(b: BilanCaisse): string {
  const lignes: (string | number)[][] = [['Rubrique', 'Libellé', 'Équipes', 'Montant (€)']];
  const mise = b.miseEquipe ?? 0;
  lignes.push(['Mises', 'Mise par équipe', '', montantCsv(mise)]);
  lignes.push(['Mises', 'Mises attendues', b.equipesEngagees, montantCsv(b.attendues)]);
  lignes.push(['Mises', 'Mises encaissées', b.reglees, montantCsv(b.encaisse)]);
  lignes.push(['Mises', 'Mises à facturer', b.facturees.length, montantCsv(b.aFacturer)]);
  lignes.push(['Mises', 'Mises restant dues', b.nonReglees.length, montantCsv(b.restantDu)]);
  for (const t of b.nonReglees) {
    lignes.push(['Non réglée', `N° ${t.numero} — ${t.joueurs}`, 1, montantCsv(mise)]);
  }
  for (const t of b.facturees) {
    lignes.push(['À facturer', `N° ${t.numero} — ${t.joueurs}`, 1, montantCsv(mise)]);
  }
  for (const l of b.indemnites) {
    lignes.push([
      'Indemnité',
      l.paye
        ? `${l.label} (${montantCsv(l.parEquipe)} par équipe)`
        : `${l.label} (lots / tickets)`,
      l.nbEquipes,
      montantCsv(l.sousTotal),
    ]);
  }
  if (b.indemnitesEnAttente) {
    lignes.push(['Indemnité', 'Pas encore versées : tableau en cours', '', montantCsv(0)]);
  }
  lignes.push(['Total', 'Indemnités versées', '', montantCsv(b.indemnitesVersees)]);
  lignes.push(['Total', 'Solde de caisse (encaissé − indemnités)', '', montantCsv(b.solde)]);
  return lignes.map((l) => l.map(cellule).join(';')).join('\r\n');
}
