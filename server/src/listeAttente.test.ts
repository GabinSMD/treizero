import { describe, it } from 'node:test';
import assert from 'node:assert/strict';
import { openDb } from './db.js';
import {
  aPromouvoir,
  creerListeAttente,
  etatNouvellePreInscription,
  placesOccupees,
  rangListeAttente,
  type MessagePush,
  type PreInscriptionAttente,
} from './listeAttente.js';

const pre = (
  id: string,
  etat: PreInscriptionAttente['etat'],
  creeLe: string,
): PreInscriptionAttente => ({ id, etat, creeLe });

describe('placesOccupees', () => {
  it('compte les équipes et les pré-inscriptions à valider, pas la liste d attente', () => {
    assert.equal(
      placesOccupees(5, [
        pre('a', 'a_valider', '1'),
        pre('b', 'liste_attente', '2'),
        pre('c', 'close', '3'),
      ]),
      6,
    );
  });

  it('compte une pré-inscription validée tant que son équipe n est pas arrivée', () => {
    assert.equal(placesOccupees(2, [pre('a', 'validee', '1')], new Set(['a'])), 3);
    assert.equal(placesOccupees(3, [pre('a', 'validee', '1')], new Set()), 3);
  });
});

describe('etatNouvellePreInscription', () => {
  it('sans plafond, toute pré-inscription est à valider', () => {
    assert.equal(etatNouvellePreInscription(undefined, 500), 'a_valider');
  });

  it('passe en liste d attente quand le concours est complet', () => {
    assert.equal(etatNouvellePreInscription(16, 15), 'a_valider');
    assert.equal(etatNouvellePreInscription(16, 16), 'liste_attente');
    assert.equal(etatNouvellePreInscription(16, 18), 'liste_attente');
  });
});

describe('aPromouvoir et rangListeAttente', () => {
  const attente = [
    pre('c', 'liste_attente', '2026-05-01T10:00:03Z'),
    pre('a', 'liste_attente', '2026-05-01T10:00:01Z'),
    pre('x', 'a_valider', '2026-05-01T09:00:00Z'),
    pre('b', 'liste_attente', '2026-05-01T10:00:02Z'),
  ];

  it('fait monter les premières équipes en attente, dans l ordre d arrivée', () => {
    assert.deepEqual(aPromouvoir(16, 15, attente), ['a']);
    assert.deepEqual(aPromouvoir(16, 14, attente), ['a', 'b']);
  });

  it('ne fait monter personne quand le concours est complet', () => {
    assert.deepEqual(aPromouvoir(16, 16, attente), []);
    assert.deepEqual(aPromouvoir(16, 17, attente), []);
  });

  it('fait monter tout le monde quand le plafond est retiré', () => {
    assert.deepEqual(aPromouvoir(undefined, 40, attente), ['a', 'b', 'c']);
  });

  it('donne le rang à partir de 1, undefined hors liste', () => {
    assert.equal(rangListeAttente(attente, 'a'), 1);
    assert.equal(rangListeAttente(attente, 'c'), 3);
    assert.equal(rangListeAttente(attente, 'x'), undefined);
    assert.equal(rangListeAttente(attente, 'inconnu'), undefined);
  });
});

describe('creerListeAttente (base en mémoire)', () => {
  const ORG = 'org1';
  const CID = 'c1';

  function monter(status = 'inscriptions', maxEquipes: number | undefined = 2) {
    const db = openDb(':memory:');
    db.prepare("INSERT INTO orgs (id, name, created_at) VALUES (?, 'Club', '2026-01-01')").run(ORG);
    const envois: { id: string; message: MessagePush }[] = [];
    const liste = creerListeAttente(db, async (id, message) => {
      envois.push({ id, message });
    });
    let seq = 0;
    const entite = (type: string, id: string, data: unknown, deleted = 0) =>
      db
        .prepare(
          `INSERT INTO entities (org_id, type, id, data, updated_at, deleted, device_id, seq)
           VALUES (?, ?, ?, ?, '2026-01-01', ?, 'd', ?)
           ON CONFLICT (org_id, type, id) DO UPDATE SET data = excluded.data, deleted = excluded.deleted`,
        )
        .run(ORG, type, id, data === null ? null : JSON.stringify(data), deleted, ++seq);
    const concours = (s: string, max: number | undefined) =>
      entite('concours', CID, { id: CID, name: 'Doublette du samedi', status: s, maxEquipes: max });
    concours(status, maxEquipes);
    const equipe = (id: string, forfait = false) =>
      entite('team', id, { id, concoursId: CID, forfait });
    const preInscription = (id: string, etat: string, creeLe: string) =>
      db
        .prepare(
          `INSERT INTO registrations (id, org_id, concours_id, players, club, created_at, etat)
           VALUES (?, ?, ?, '[]', NULL, ?, ?)`,
        )
        .run(id, ORG, CID, creeLe, etat);
    const etat = (id: string) =>
      (db.prepare('SELECT etat FROM registrations WHERE id = ?').get(id) as { etat: string }).etat;
    return { db, liste, envois, entite, concours, equipe, preInscription, etat };
  }

  it('compte les équipes non forfait et les pré-inscriptions à valider', () => {
    const t = monter();
    t.equipe('t1');
    t.equipe('t2', true);
    t.preInscription('r1', 'a_valider', '2026-05-01T10:00:00Z');
    t.preInscription('r2', 'liste_attente', '2026-05-01T10:00:01Z');
    assert.deepEqual(t.liste.capacite(ORG, CID), { occupees: 2, maxEquipes: 2 });
  });

  it('fait monter la première équipe en attente à la suppression d une équipe et la prévient', () => {
    const t = monter();
    t.equipe('t1');
    t.equipe('t2');
    t.preInscription('r2', 'liste_attente', '2026-05-01T10:00:02Z');
    t.preInscription('r1', 'liste_attente', '2026-05-01T10:00:01Z');

    t.liste.actualiser(ORG, CID);
    assert.equal(t.etat('r1'), 'liste_attente');

    t.entite('team', 't1', null, 1); // suppression
    t.liste.actualiser(ORG, CID);
    assert.equal(t.etat('r1'), 'a_valider');
    assert.equal(t.etat('r2'), 'liste_attente');
    assert.equal(t.envois.length, 1);
    assert.equal(t.envois[0]?.id, 'r1');
    assert.match(t.envois[0]?.message.body ?? '', /Doublette du samedi/);

    // Rien de neuf : pas de seconde notification.
    t.liste.actualiser(ORG, CID);
    assert.equal(t.envois.length, 1);
  });

  it('garde la place d une pré-inscription validée tant que son équipe n est pas synchronisée', () => {
    const t = monter();
    t.equipe('t1');
    t.preInscription('r1', 'validee', '2026-05-01T10:00:00Z');
    t.db.prepare("UPDATE registrations SET team_id = 't2' WHERE id = 'r1'").run();
    t.preInscription('r2', 'liste_attente', '2026-05-01T10:00:01Z');

    t.liste.actualiser(ORG, CID);
    assert.equal(t.etat('r2'), 'liste_attente');

    t.equipe('t2'); // l'équipe validée arrive : toujours complet
    t.liste.actualiser(ORG, CID);
    assert.equal(t.etat('r2'), 'liste_attente');

    t.entite('team', 't2', null, 1); // puis se désiste
    t.liste.actualiser(ORG, CID);
    assert.equal(t.etat('r2'), 'a_valider');
  });

  it('ferme la liste au tirage et prévient les équipes restantes', () => {
    const t = monter();
    t.equipe('t1');
    t.equipe('t2');
    t.preInscription('r1', 'liste_attente', '2026-05-01T10:00:01Z');
    t.preInscription('r0', 'a_valider', '2026-05-01T09:00:00Z');

    t.concours('poules', 2);
    t.liste.actualiser(ORG, CID);
    assert.equal(t.etat('r1'), 'close');
    assert.equal(t.etat('r0'), 'a_valider');
    assert.equal(t.envois.length, 1);
    assert.match(t.envois[0]?.message.title ?? '', /close/);
  });

  it('fait monter une équipe à la main, même au-delà du plafond', () => {
    const t = monter();
    t.equipe('t1');
    t.equipe('t2');
    t.preInscription('r1', 'liste_attente', '2026-05-01T10:00:01Z');
    t.preInscription('r2', 'liste_attente', '2026-05-01T10:00:02Z');

    assert.equal(t.liste.promouvoir(ORG, 'r2'), true);
    assert.equal(t.etat('r2'), 'a_valider');
    assert.equal(t.etat('r1'), 'liste_attente');
    assert.equal(t.envois[0]?.id, 'r2');
    assert.equal(t.liste.promouvoir(ORG, 'r2'), false);
  });

  it('fait monter tout le monde quand le plafond est retiré', () => {
    const t = monter();
    t.equipe('t1');
    t.equipe('t2');
    t.preInscription('r1', 'liste_attente', '2026-05-01T10:00:01Z');
    t.preInscription('r2', 'liste_attente', '2026-05-01T10:00:02Z');
    t.concours('inscriptions', undefined);
    t.liste.actualiser(ORG, CID);
    assert.equal(t.etat('r1'), 'a_valider');
    assert.equal(t.etat('r2'), 'a_valider');
  });
});
