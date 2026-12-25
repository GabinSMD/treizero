import { describe, it } from 'node:test';
import assert from 'node:assert/strict';
import Fastify from 'fastify';
import { openDb } from './db.js';
import { creerListeAttente } from './listeAttente.js';
import { registerPublicRoutes } from './public.js';

/** Routes des pré-inscriptions (#196), sur une base en mémoire. */
async function monter() {
  const db = openDb(':memory:');
  db.prepare("INSERT INTO orgs (id, name, created_at) VALUES ('o1', 'Club', '2026-01-01')").run();
  db.prepare(
    `INSERT INTO entities (org_id, type, id, data, updated_at, deleted, device_id, seq)
     VALUES ('o1', 'concours', 'c1', ?, '2026-01-01', 0, 'd', 1)`,
  ).run(JSON.stringify({ id: 'c1', name: 'Doublette', status: 'inscriptions', maxEquipes: 2 }));
  db.prepare(
    "INSERT INTO shares (token, org_id, concours_id, created_at, revoked) VALUES ('tok', 'o1', 'c1', '2026-01-01', 0)",
  ).run();
  const app = Fastify();
  const liste = creerListeAttente(db, async () => {});
  registerPublicRoutes(app, db, () => ({ orgId: 'o1', userId: 'u1' }) as never, liste);
  await app.ready();
  const inscrire = async (nom: string) =>
    (
      await app.inject({
        method: 'POST',
        url: '/api/public/tok/register',
        payload: { players: [{ name: nom }] },
      })
    ).json() as { id: string; etat: string };
  return { app, db, inscrire };
}

describe('routes des pré-inscriptions', () => {
  it('POST accept refuse (409) une pré-inscription qui n est pas à valider', async () => {
    const { app, inscrire } = await monter();
    await inscrire('A');
    await inscrire('B');
    const c = await inscrire('C');
    assert.equal(c.etat, 'liste_attente');

    const refus = await app.inject({
      method: 'POST',
      url: `/api/registrations/${c.id}/accept`,
      payload: { teamId: 't1' },
    });
    assert.equal(refus.statusCode, 409);

    const a = await inscrire('D'); // complet : en attente aussi
    assert.equal(a.etat, 'liste_attente');
  });

  it('POST accept valide une pré-inscription à valider, pour une seule équipe', async () => {
    const { app, inscrire } = await monter();
    const a = await inscrire('A');
    const ok = await app.inject({
      method: 'POST',
      url: `/api/registrations/${a.id}/accept`,
      payload: { teamId: 't1' },
    });
    assert.equal(ok.statusCode, 200);
    const deux = await app.inject({
      method: 'POST',
      url: `/api/registrations/${a.id}/accept`,
      payload: { teamId: 't1' },
    });
    assert.equal(deux.statusCode, 200, 'même équipe : validation rejouée');
    const autre = await app.inject({
      method: 'POST',
      url: `/api/registrations/${a.id}/accept`,
      payload: { teamId: 't2' },
    });
    assert.equal(autre.statusCode, 409);
  });

  it('une pré-inscription refusée se lit « refusee » sur le lien public', async () => {
    const { app, inscrire } = await monter();
    const a = await inscrire('A');
    const del = await app.inject({ method: 'DELETE', url: `/api/registrations/${a.id}` });
    assert.equal(del.statusCode, 200);
    const etat = await app.inject({ method: 'GET', url: `/api/public/tok/registrations/${a.id}` });
    assert.equal(etat.statusCode, 200);
    assert.equal((etat.json() as { etat: string }).etat, 'refusee');

    const table = await app.inject({ method: 'GET', url: '/api/registrations?concoursId=c1' });
    assert.deepEqual((table.json() as { registrations: unknown[] }).registrations, []);
  });
});

describe('ce que le lien public laisse sortir', () => {
  it('n envoie ni licence, ni paiement, ni réglage interne', async () => {
    const { app, db } = await monter();
    const ecrire = (type: string, id: string, data: object) =>
      db
        .prepare(
          `INSERT OR REPLACE INTO entities (org_id, type, id, data, updated_at, deleted, device_id, seq)
           VALUES ('o1', ?, ?, ?, '2026-01-02', 0, 'd', 2)`,
        )
        .run(type, id, JSON.stringify(data));
    ecrire('concours', 'c1', {
      id: 'c1',
      name: 'Doublette',
      status: 'poules',
      libelleTerrains: 'lettre',
      certificatsValides: ['SECRET-certificat'],
      note: 'SECRET-note',
    });
    ecrire('team', 't1', {
      id: 't1',
      concoursId: 'c1',
      number: 4,
      club: 'Club A',
      forfait: false,
      paid: true,
      mise: 'paye',
      commentaireMise: 'SECRET-cheque',
      licencesDeposees: '2026-01-02',
      players: [
        { name: 'Marius', club: 'Club A', licence: 'SECRET-licence', licenceEtrangere: 'BE', comite: '038' },
      ],
      remplacements: [{ sortant: 'SECRET-remplacement' }],
    });

    const res = await app.inject({ method: 'GET', url: '/api/public/tok' });
    assert.equal(res.statusCode, 200);
    assert.ok(!res.body.includes('SECRET'), res.body);
    const lu = res.json() as { concours: object; teams: object[] };
    assert.deepEqual(lu.concours, {
      id: 'c1',
      name: 'Doublette',
      status: 'poules',
      libelleTerrains: 'lettre',
    });
    assert.deepEqual(lu.teams, [
      {
        id: 't1',
        concoursId: 'c1',
        number: 4,
        club: 'Club A',
        forfait: false,
        players: [{ name: 'Marius', club: 'Club A' }],
      },
    ]);
  });
});

describe('photos sur le lien public', () => {
  const image = Buffer.from('fausse-image').toString('base64');
  async function avecPhotos() {
    const { app, db } = await monter();
    const photo = (id: string, data: object, deleted = 0) =>
      db
        .prepare(
          `INSERT OR REPLACE INTO entities (org_id, type, id, data, updated_at, deleted, device_id, seq)
           VALUES ('o1', 'photo', ?, ?, '2026-01-02T10:00:00.000Z', ?, 'd', 2)`,
        )
        .run(id, JSON.stringify({ id, concoursId: 'c1', emplacement: 'vainqueur', ...data }), deleted);
    return { app, photo };
  }

  it('publie une photo dont l accord est constaté, à part des résultats', async () => {
    const { app, photo } = await avecPhotos();
    photo('p1', { consentement: '2026-01-02', image: `data:image/jpeg;base64,${image}` });
    const res = await app.inject({ method: 'GET', url: '/api/public/tok' });
    assert.ok(!res.body.includes(image), 'l image ne voyage pas toutes les 15 secondes');
    const [p] = (res.json() as { photos: { image: string }[] }).photos;
    const vue = await app.inject({ method: 'GET', url: p!.image });
    assert.equal(vue.statusCode, 200);
    assert.equal(vue.headers['content-type'], 'image/jpeg');
    assert.equal(vue.body, 'fausse-image');
  });

  it('ne publie ni sans accord, ni une photo retirée, ni d un autre concours, ni un autre format', async () => {
    const { app, photo } = await avecPhotos();
    photo('sans', { image: `data:image/jpeg;base64,${image}` });
    photo('retiree', { consentement: 'x', image: `data:image/jpeg;base64,${image}` }, 1);
    photo('ailleurs', { concoursId: 'c2', consentement: 'x', image: `data:image/jpeg;base64,${image}` });
    photo('svg', { consentement: 'x', image: `data:image/svg+xml;base64,${image}` });
    for (const id of ['sans', 'retiree', 'ailleurs', 'svg']) {
      const res = await app.inject({ method: 'GET', url: `/api/public/tok/photos/${id}` });
      assert.equal(res.statusCode, 404, id);
    }
  });
});

describe('suivi d une pré-inscription validée', () => {
  it('donne le numéro de l équipe', async () => {
    const { app, db, inscrire } = await monter();
    const a = await inscrire('A');
    await app.inject({ method: 'POST', url: `/api/registrations/${a.id}/accept`, payload: { teamId: 't1' } });
    db.prepare(
      `INSERT INTO entities (org_id, type, id, data, updated_at, deleted, device_id, seq)
       VALUES ('o1', 'team', 't1', ?, '2026-01-02', 0, 'd', 2)`,
    ).run(JSON.stringify({ id: 't1', concoursId: 'c1', number: 12 }));
    const res = await app.inject({ method: 'GET', url: `/api/public/tok/registrations/${a.id}` });
    assert.deepEqual(res.json(), { etat: 'validee', numero: 12 });
  });
});
