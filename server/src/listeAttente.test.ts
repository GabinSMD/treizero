import { describe, it } from 'node:test';
import assert from 'node:assert/strict';
import { mkdtempSync, rmSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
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

  it('au tirage, ferme aussi une équipe montée de la liste mais pas validée, et la prévient', () => {
    const t = monter();
    t.equipe('t1');
    t.equipe('t2');
    t.preInscription('r1', 'liste_attente', '2026-05-01T10:00:01Z');
    t.entite('team', 't1', null, 1);
    t.liste.actualiser(ORG, CID); // r1 monte
    assert.equal(t.etat('r1'), 'a_valider');
    t.preInscription('r0', 'a_valider', '2026-05-01T09:00:00Z'); // jamais en attente
    t.envois.length = 0;

    t.concours('poules', 2);
    t.liste.actualiser(ORG, CID);
    assert.equal(t.etat('r1'), 'close');
    assert.equal(t.etat('r0'), 'a_valider');
    assert.deepEqual(t.envois.map((e) => e.id), ['r1']);
    assert.match(t.envois[0]?.message.title ?? '', /close/);
  });

  it('une équipe montée à la main puis non validée est aussi close au tirage', () => {
    const t = monter();
    t.equipe('t1');
    t.equipe('t2');
    t.preInscription('r1', 'liste_attente', '2026-05-01T10:00:01Z');
    t.liste.promouvoir(ORG, 'r1');
    t.concours('tableau', 2);
    t.liste.actualiser(ORG, CID);
    assert.equal(t.etat('r1'), 'close');
  });

  it('refuse une pré-inscription : elle reste lisible comme refusée et l équipe est prévenue', () => {
    const t = monter();
    t.equipe('t1');
    t.preInscription('r1', 'a_valider', '2026-05-01T10:00:00Z');
    t.preInscription('r2', 'liste_attente', '2026-05-01T10:00:01Z');

    assert.equal(t.liste.refuser(ORG, 'r1'), true);
    assert.equal(t.etat('r1'), 'refusee');
    assert.equal(t.envois[0]?.id, 'r1');
    assert.match(t.envois[0]?.message.title ?? '', /refusée/);
    // La place libérée revient à la liste d'attente.
    assert.equal(t.etat('r2'), 'a_valider');
    assert.equal(t.envois[1]?.id, 'r2');

    assert.equal(t.liste.refuser(ORG, 'r1'), false);
    assert.equal(t.liste.refuser(ORG, 'inconnue'), false);
  });

  it('retirer une équipe de la liste d attente la marque refusée', () => {
    const t = monter();
    t.equipe('t1');
    t.equipe('t2');
    t.preInscription('r1', 'liste_attente', '2026-05-01T10:00:01Z');
    assert.equal(t.liste.refuser(ORG, 'r1'), true);
    assert.equal(t.etat('r1'), 'refusee');
    assert.equal(t.liste.capacite(ORG, CID).occupees, 2);
  });

  it('ne valide qu une pré-inscription à valider', () => {
    const t = monter();
    t.preInscription('r1', 'a_valider', '2026-05-01T10:00:00Z');
    t.preInscription('r2', 'liste_attente', '2026-05-01T10:00:01Z');
    t.preInscription('r3', 'close', '2026-05-01T10:00:02Z');

    assert.equal(t.liste.valider(ORG, 'r2', 'tx'), false);
    assert.equal(t.liste.valider(ORG, 'r3', 'tx'), false);
    assert.equal(t.etat('r2'), 'liste_attente');
    assert.equal(t.etat('r3'), 'close');

    assert.equal(t.liste.valider(ORG, 'r1', 't9'), true);
    assert.equal(t.etat('r1'), 'validee');
    // Réponse perdue : la tablette rejoue la même validation.
    assert.equal(t.liste.valider(ORG, 'r1', 't9'), true);
    assert.equal(t.liste.valider(ORG, 'r1', 'autre'), false);
  });

  it('supprime les adresses de notification après le dernier message, pas avant', async () => {
    const t = monter();
    const abonner = (id: string) =>
      t.db
        .prepare("INSERT INTO registration_subs VALUES (?, 'https://push.example/x', 'p', 'a', '2026-05-01')")
        .run(id);
    const abonnes = () =>
      (
        t.db
          .prepare('SELECT registration_id AS id FROM registration_subs ORDER BY id')
          .all() as { id: string }[]
      ).map((r) => r.id);
    t.equipe('t1');
    t.preInscription('r1', 'a_valider', '2026-05-01T10:00:00Z');
    t.preInscription('r2', 'liste_attente', '2026-05-01T10:00:01Z');
    t.preInscription('r3', 'liste_attente', '2026-05-01T10:00:02Z');
    ['r1', 'r2', 'r3'].forEach(abonner);

    // r1 refusée, r2 monte : r2 garde son adresse pour la suite.
    t.liste.refuser(ORG, 'r1');
    assert.deepEqual(abonnes(), ['r1', 'r2', 'r3'], 'gardées tant que l envoi n est pas fini');
    await new Promise((r) => setImmediate(r));
    assert.deepEqual(abonnes(), ['r2', 'r3']);

    t.concours('poules', 2);
    t.liste.actualiser(ORG, CID);
    await new Promise((r) => setImmediate(r));
    assert.deepEqual(t.envois.map((e) => e.id), ['r1', 'r2', 'r2', 'r3']);
    assert.deepEqual(abonnes(), []);
  });

  it('donne le vrai nombre de places prises quand le plafond est dépassé', () => {
    const t = monter();
    t.equipe('t1');
    t.equipe('t2');
    t.preInscription('r1', 'liste_attente', '2026-05-01T10:00:01Z');
    t.liste.promouvoir(ORG, 'r1');
    assert.deepEqual(t.liste.capacite(ORG, CID), { occupees: 3, maxEquipes: 2 });
  });
});

describe('openDb', () => {
  it('supprime au démarrage les adresses des pré-inscriptions déjà traitées', () => {
    const dossier = mkdtempSync(join(tmpdir(), 'treizero-'));
    const chemin = join(dossier, 'test.sqlite');
    try {
      const avant = openDb(chemin);
      avant.prepare("INSERT INTO orgs (id, name, created_at) VALUES ('o', 'Club', '2026-01-01')").run();
      for (const etat of ['a_valider', 'liste_attente', 'validee', 'close', 'refusee']) {
        avant
          .prepare(
            `INSERT INTO registrations (id, org_id, concours_id, players, club, created_at, etat)
             VALUES (?, 'o', 'c', '[]', NULL, '2026-05-01', ?)`,
          )
          .run(etat, etat);
        avant
          .prepare("INSERT INTO registration_subs VALUES (?, 'https://push.example/x', 'p', 'a', '2026-05-01')")
          .run(etat);
      }
      avant.close();

      const apres = openDb(chemin);
      const restantes = apres
        .prepare('SELECT registration_id AS id FROM registration_subs ORDER BY id')
        .all() as { id: string }[];
      apres.close();
      assert.deepEqual(restantes.map((r) => r.id), ['a_valider', 'liste_attente']);
    } finally {
      rmSync(dossier, { recursive: true, force: true });
    }
  });
});
