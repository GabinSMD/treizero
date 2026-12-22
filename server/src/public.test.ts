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
  return { app, inscrire };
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
