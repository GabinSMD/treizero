import { describe, it } from 'node:test';
import assert from 'node:assert/strict';
import Fastify from 'fastify';
import { openDb } from './db.js';
import { registerComptes } from './comptes.js';

async function monter(avecEmail = false) {
  const db = openDb(':memory:');
  const app = Fastify();
  const envoyes: { adresse: string; code: string }[] = [];
  registerComptes(
    app,
    db,
    'secret',
    avecEmail ? async (adresse, code) => void envoyes.push({ adresse, code }) : undefined,
  );
  await app.ready();
  const appel = async (method: 'GET' | 'POST' | 'DELETE', url: string, payload?: object, token?: string) => {
    const res = await app.inject({
      method,
      url,
      ...(payload ? { payload } : {}),
      headers: token ? { authorization: `Bearer ${token}` } : {},
    });
    return { statut: res.statusCode, corps: res.json() as Record<string, any> };
  };
  const inscrire = async (nom: string, inviteCode?: string) =>
    (
      await appel('POST', '/api/auth/register', {
        orgName: 'Club',
        userName: nom,
        email: `${nom}@example.org`,
        password: 'motdepasse1',
        inviteCode,
      })
    ).corps as unknown as { token: string; user: { id: string } };
  const connecter = (nom: string, password: string) =>
    appel('POST', '/api/auth/login', { email: `${nom}@example.org`, password });
  return { app, db, envoyes, appel, inscrire, connecter };
}

/** Un club : jean l'a créé, lea l'a rejoint. */
async function club() {
  const t = await monter();
  const jean = await t.inscrire('jean');
  const { corps } = await t.appel('POST', '/api/org/invites', {}, jean.token);
  const lea = await t.inscrire('lea', corps.code);
  // Les deux comptes peuvent naître dans la même milliseconde.
  t.db.prepare("UPDATE users SET created_at = '2026-01-01' WHERE id = ?").run(jean.user.id);
  return { ...t, jean, lea };
}

describe('mot de passe oublié', () => {
  it('le code de secours sert une seule fois', async () => {
    const t = await monter();
    const jean = await t.inscrire('jean');
    assert.equal((await t.appel('POST', '/api/me/recovery-code', { password: 'faux' }, jean.token)).statut, 403);
    const { corps } = await t.appel('POST', '/api/me/recovery-code', { password: 'motdepasse1' }, jean.token);
    const code = String(corps.code).toLowerCase(); // recopié à la main
    assert.equal((await t.appel('POST', '/api/auth/reset', { code, password: 'court' })).statut, 400);
    assert.equal((await t.appel('POST', '/api/auth/reset', { code, password: 'nouveau-passe' })).statut, 200);
    assert.equal((await t.appel('POST', '/api/auth/reset', { code, password: 'encore-autre' })).statut, 400);
    assert.equal((await t.connecter('jean', 'motdepasse1')).statut, 401);
    assert.equal((await t.connecter('jean', 'nouveau-passe')).statut, 200);
    assert.ok(!JSON.stringify(t.db.prepare('SELECT * FROM password_codes').all()).includes(code));
  });

  it('refuse un code vide ou périmé', async () => {
    const { appel, jean, lea, db } = await club();
    assert.equal((await appel('POST', '/api/auth/reset', { password: 'nouveau-passe' })).statut, 400);
    const { corps } = await appel('POST', `/api/org/members/${lea.user.id}/reset-code`, {}, jean.token);
    db.exec("UPDATE password_codes SET expires_at = '2020-01-01'");
    assert.equal((await appel('POST', '/api/auth/reset', { code: corps.code, password: 'nouveau-passe' })).statut, 400);
  });

  it('coupe les anciennes sessions quand le mot de passe change', async () => {
    const { appel, jean, db } = await club();
    const res = await appel('POST', '/api/me/password', { password: 'motdepasse1', next: 'nouveau-passe' }, jean.token);
    assert.equal(res.statut, 200);
    db.prepare('UPDATE users SET pass_at = pass_at + 1 WHERE id = ?').run(jean.user.id);
    assert.equal((await appel('GET', '/api/me', undefined, jean.token)).statut, 401);
  });

  it('par e-mail, ne dit pas si le compte existe', async () => {
    const t = await monter(true);
    await t.inscrire('jean');
    const oui = await t.appel('POST', '/api/auth/forgot', { email: 'jean@example.org' });
    const non = await t.appel('POST', '/api/auth/forgot', { email: 'inconnu@example.org' });
    assert.deepEqual(oui, non);
    assert.equal(t.envoyes.length, 1);
    const reset = await t.appel('POST', '/api/auth/reset', { code: t.envoyes[0]!.code, password: 'nouveau-passe' });
    assert.equal(reset.statut, 200);
  });

  it('sans e-mail configuré, le dit', async () => {
    const t = await monter();
    assert.deepEqual((await t.appel('GET', '/api/auth/options')).corps, { email: false });
    assert.equal((await t.appel('POST', '/api/auth/forgot', { email: 'a@b.fr' })).statut, 404);
  });
});

describe('membres du club', () => {
  it('seul le responsable retire un membre ou lui donne un code', async () => {
    const { appel, jean, lea } = await club();
    for (const [methode, suite] of [['POST', '/reset-code'], ['DELETE', '']] as const) {
      const url = `/api/org/members/${jean.user.id}${suite}`;
      assert.equal((await appel(methode, url, undefined, lea.token)).statut, 403);
    }
    assert.equal((await appel('DELETE', `/api/org/members/${lea.user.id}`, undefined, jean.token)).statut, 200);
    assert.equal((await appel('GET', '/api/me', undefined, lea.token)).statut, 401);
  });

  it('n atteint pas un membre d un autre club', async () => {
    const t = await monter();
    const jean = await t.inscrire('jean');
    const autre = await t.inscrire('autre');
    assert.equal((await t.appel('DELETE', `/api/org/members/${autre.user.id}`, undefined, jean.token)).statut, 403);
  });
});

describe('suppression de compte', () => {
  it('garde le club tant qu il reste un membre, puis efface tout', async () => {
    const { appel, jean, lea, db } = await club();
    const org = (db.prepare('SELECT id FROM orgs').get() as { id: string }).id;
    const ajouter = (o: string) =>
      db.prepare(
        "INSERT INTO entities (org_id, type, id, data, updated_at, deleted, device_id, seq) VALUES (?, 'concours', 'c1', '{}', '2026-01-01', 0, 'd', 1)",
      ).run(o);
    ajouter(org);
    db.exec("INSERT INTO orgs (id, name, created_at) VALUES ('voisin', 'Voisin', '2026-01-01')");
    ajouter('voisin');

    assert.equal((await appel('POST', '/api/me/delete', { password: 'faux' }, jean.token)).statut, 403);
    assert.equal((await appel('POST', '/api/me/delete', { password: 'motdepasse1' }, jean.token)).statut, 200);
    assert.equal((await appel('GET', '/api/org/members', undefined, lea.token)).corps.responsable, lea.user.id);
    assert.equal((db.prepare('SELECT COUNT(*) AS n FROM entities').get() as { n: number }).n, 2);

    assert.equal((await appel('POST', '/api/me/delete', { password: 'motdepasse1' }, lea.token)).statut, 200);
    assert.deepEqual(
      db.prepare('SELECT org_id FROM entities').all().map((r) => (r as { org_id: string }).org_id),
      ['voisin'],
    );
    assert.equal(db.prepare('SELECT id FROM orgs WHERE id = ?').get(org), undefined);
  });
});

describe('essais de mots de passe', () => {
  it('bloque un compte après dix échecs, même en changeant d adresse', async () => {
    const t = await monter();
    await t.inscrire('jean');
    for (let i = 0; i < 10; i++) assert.equal((await t.connecter('jean', 'faux')).statut, 401);
    assert.equal((await t.connecter('jean', 'motdepasse1')).statut, 429);
  });
});
