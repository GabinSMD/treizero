import { describe, expect, it } from 'vitest';
import { bilanCaisse, csvBilanCaisse, formatEuros } from '../bilanCaisse';
import type { RankGroup } from '../bracket';
import type { Team } from '../../types';

const equipe = (number: number, over: Partial<Team> = {}): Team => ({
  id: `t${number}`,
  concoursId: 'c1',
  number,
  players: [{ name: `A${number}` }, { name: `B${number}` }],
  forfait: false,
  updatedAt: '2026-01-01T00:00:00.000Z',
  ...over,
});

const groupes: RankGroup[] = [
  { rank: 1, label: 'Vainqueur', teamIds: ['t1'] },
  { rank: 2, label: 'Finaliste', teamIds: ['t2'] },
  { rank: 3, label: 'Demi-finalistes', teamIds: ['t3', 't4'] },
];

/** Doublette à 5 €/joueur : 10 € par équipe. */
const concours = {
  format: 'doublette' as const,
  miseParJoueur: 5,
  fraisPct: 0,
  status: 'tableau' as const,
};

const equipes = [
  equipe(1, { mise: 'paye' }),
  equipe(2, { mise: 'paye' }),
  equipe(3, { mise: 'non_paye' }),
  equipe(4, { mise: 'facturation' }),
  equipe(5, { forfait: true, mise: 'paye' }),
];

describe('bilan de caisse', () => {
  it('compte les mises attendues, encaissées, à facturer et dues', () => {
    const b = bilanCaisse(concours, equipes, groupes);
    expect(b.miseEquipe).toBe(1000);
    expect(b.miseParJoueur).toBe(500);
    // Le forfait ne joue pas : il n'est pas attendu, même marqué payé.
    expect(b.equipesEngagees).toBe(4);
    expect(b.forfaits).toBe(1);
    expect(b.attendues).toBe(4000);
    expect(b.reglees).toBe(2);
    expect(b.encaisse).toBe(2000);
    expect(b.aFacturer).toBe(1000);
    expect(b.restantDu).toBe(1000);
  });

  it('liste les équipes non réglées et à facturer par dossard', () => {
    const b = bilanCaisse(
      concours,
      [equipe(9), equipe(3, { mise: 'facturation' }), equipe(2), equipe(1, { mise: 'paye' })],
      [],
    );
    expect(b.nonReglees.map((t) => t.numero)).toEqual([2, 9]);
    expect(b.nonReglees[0]!.joueurs).toBe('A2 / B2');
    expect(b.facturees.map((t) => t.numero)).toEqual([3]);
  });

  it('reprend les indemnités de l’onglet Résultats, place par place', () => {
    // Pot = 4 × 10 € = 40 € ; poids 4 / 2 / 1 / 1 → 20 / 10 / 5 / 5.
    const b = bilanCaisse(concours, equipes, groupes);
    expect(b.indemnites.map((l) => [l.label, l.parEquipe, l.sousTotal])).toEqual([
      ['Vainqueur', 2000, 2000],
      ['Finaliste', 1000, 1000],
      ['Demi-finalistes', 500, 1000],
    ]);
    expect(b.indemnitesVersees).toBe(4000);
  });

  it('solde = encaissé − indemnités versées, négatif si la caisse ne suffit pas', () => {
    const b = bilanCaisse(concours, equipes, groupes);
    expect(b.solde).toBe(2000 - 4000);
  });

  it('les frais d’organisation restent dans la caisse', () => {
    const tousPayes = equipes.map((t) => ({ ...t, mise: 'paye' as const }));
    const b = bilanCaisse({ ...concours, fraisPct: 25 }, tousPayes, groupes);
    // Pot = 40 € − 25 % = 30 € : 15 / 7,50 / 3,75 → arrondis à 0,10 €.
    expect(b.indemnites.map((l) => l.parEquipe)).toEqual([1500, 750, 380]);
    expect(b.indemnitesVersees).toBe(1500 + 750 + 760);
    expect(b.solde).toBe(4000 - 3010);
  });

  it('ne paie que jusqu’au rang choisi', () => {
    const b = bilanCaisse({ ...concours, indemnitesJusquAuRang: 2 }, equipes, groupes);
    const demis = b.indemnites.find((l) => l.label === 'Demi-finalistes')!;
    expect(demis.paye).toBe(false);
    expect(demis.sousTotal).toBe(0);
    expect(b.indemnitesVersees).toBe(4000);
  });

  it('tableau en cours : aucune indemnité comptée, solde = encaissé', () => {
    // Seul le premier tour est joué : pas de vainqueur, les éliminés des
    // quarts sont numérotés à partir du rang 3.
    const partiel: RankGroup[] = [
      { rank: 3, label: 'Éliminés en quarts', teamIds: ['t1', 't2', 't3', 't4'] },
    ];
    const tousPayes = equipes.map((t) => ({ ...t, mise: 'paye' as const }));
    const b = bilanCaisse({ ...concours, indemnitesJusquAuRang: 4 }, tousPayes, partiel);
    expect(b.indemnitesEnAttente).toBe(true);
    expect(b.indemnites).toEqual([]);
    expect(b.indemnitesVersees).toBe(0);
    expect(b.solde).toBe(b.encaisse);    expect(csvBilanCaisse(b)).toContain('Indemnité;Pas encore versées : tableau en cours;;0,00');
  });

  it('concours clôturé sans finale (qualificatif) : les indemnités se comptent', () => {
    const qualifs: RankGroup[] = [{ rank: 3, label: 'Qualifiés', teamIds: ['t1', 't2'] }];
    const b = bilanCaisse({ ...concours, status: 'termine' }, equipes, qualifs);
    expect(b.indemnitesEnAttente).toBe(false);
    expect(b.indemnitesVersees).toBe(4000);
  });

  it('signale les forfaits marqués payés, sans les compter dans l’encaissé', () => {
    const b = bilanCaisse(concours, equipes, groupes);
    expect(b.forfaitsPayes).toBe(1);
    expect(b.encaisse).toBe(2000);
  });

  it('sans mise fixée, rien n’est attendu ni versé', () => {
    const b = bilanCaisse({ format: 'doublette', status: 'termine' }, equipes, groupes);
    expect(b.miseEquipe).toBeUndefined();
    expect(b.attendues).toBe(0);
    expect(b.indemnitesVersees).toBe(0);
    expect(b.solde).toBe(0);
    // Les impayés restent listés : le règlement se suit sans montant.
    expect(b.nonReglees.map((t) => t.numero)).toEqual([3]);
  });

  it('reste exact au centime avec une mise qui ne tombe pas juste en flottants', () => {
    // 1,45 € × 3 vaut 4,3500000000000005 en flottants.
    const b = bilanCaisse(
      { format: 'triplette', miseParJoueur: 1.45, status: 'termine' },
      [equipe(1, { mise: 'paye' }), equipe(2, { mise: 'paye' }), equipe(3, { mise: 'paye' })],
      [],
    );
    expect(b.miseEquipe).toBe(435);
    expect(b.encaisse).toBe(1305);
  });

  it('relit l’ancienne mise par équipe telle quelle', () => {
    const b = bilanCaisse({ format: 'triplette', miseParEquipe: 12, status: 'termine' }, [equipe(1)], []);
    expect(b.miseEquipe).toBe(1200);
    expect(b.miseParJoueur).toBeUndefined();
  });
});

describe('montants au format français', () => {
  it('deux décimales, virgule, espace insécable avant l’euro', () => {
    expect(formatEuros(0)).toBe('0,00 €');
    expect(formatEuros(1250)).toBe('12,50 €');
    expect(formatEuros(5)).toBe('0,05 €');
  });

  it('sépare les milliers et garde le signe', () => {
    expect(formatEuros(123456789)).toBe('1 234 567,89 €');
    expect(formatEuros(-1230)).toBe('−12,30 €');
  });
});

describe('bilan de caisse en CSV', () => {
  const lignes = csvBilanCaisse(bilanCaisse(concours, equipes, groupes)).split('\r\n');

  it('a une ligne d’en-tête et des montants lisibles par un tableur français', () => {
    expect(lignes[0]).toBe('Rubrique;Libellé;Équipes;Montant (€)');
    expect(lignes).toContain('Mises;Mises attendues;4;40,00');
    expect(lignes).toContain('Mises;Mises encaissées;2;20,00');
    expect(lignes).toContain('Mises;Mises à facturer;1;10,00');
    expect(lignes).toContain('Mises;Mises restant dues;1;10,00');
  });

  it('nomme chaque équipe non réglée ou à facturer par son numéro', () => {
    expect(lignes).toContain('Non réglée;N° 3 — A3 / B3;1;10,00');
    expect(lignes).toContain('À facturer;N° 4 — A4 / B4;1;10,00');
  });

  it('détaille les indemnités et termine par le solde, signe moins ASCII', () => {
    expect(lignes).toContain('Indemnité;Demi-finalistes (5,00 par équipe);2;10,00');
    expect(lignes).toContain('Total;Indemnités versées;;40,00');
    expect(lignes.at(-1)).toBe('Total;Solde de caisse (encaissé − indemnités);;-20,00');
  });

  it('échappe un nom qui contient un point-virgule', () => {
    const csv = csvBilanCaisse(
      bilanCaisse(concours, [equipe(7, { players: [{ name: 'Dupont; Jean' }] })], []),
    );
    expect(csv).toContain('Non réglée;"N° 7 — Dupont; Jean";1;10,00');
  });
});
