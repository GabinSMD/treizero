import type { FastifyInstance, FastifyRequest } from 'fastify';
import type { DatabaseSync } from 'node:sqlite';
import { createHash, randomBytes, randomUUID } from 'node:crypto';
import type { InviteRow, OrgRow, UserRow } from './db.js';
import { echecsLimiter, rateLimiter } from './limites.js';
import {
  DUREE_JETON_S,
  hashPassword,
  signToken,
  verifyPassword,
  verifyToken,
} from './security.js';

export interface AuthContext {
  userId: string;
  orgId: string;
}

/** Envoie le lien de réinitialisation. Absent : aucun e-mail n'est configuré. */
export type EnvoiReinitialisation = (adresse: string, code: string) => Promise<void>;

const DIX_MINUTES = 10 * 60_000;
const HEURE = 3600_000;
const JOUR = 24 * HEURE;

const ALPHABET = 'ABCDEFGHJKMNPQRSTUVWXYZ23456789';

function codeAleatoire(longueur: number): string {
  let code = '';
  // Au-delà du dernier multiple de la taille de l'alphabet, certaines lettres
  // sortiraient plus souvent que d'autres : on retire ces octets.
  const max = 256 - (256 % ALPHABET.length);
  while (code.length < longueur) {
    for (const b of randomBytes(longueur)) {
      if (b < max && code.length < longueur) code += ALPHABET[b % ALPHABET.length];
    }
  }
  return code;
}

/** Seule l'empreinte est gardée : lire la base ne donne aucun code utilisable. */
function empreinte(code: string): string {
  return createHash('sha256').update(code).digest('hex');
}

function normaliser(code: unknown): string {
  return typeof code === 'string' ? code.toUpperCase().replace(/[^A-Z0-9]/g, '').slice(0, 40) : '';
}

function fieldStr(value: unknown, min: number, max: number): string | null {
  if (typeof value !== 'string') return null;
  const s = value.trim();
  if (s.length < min || s.length > max) return null;
  return s;
}

const motDePasseValide = (v: unknown): v is string =>
  typeof v === 'string' && v.length >= 8 && v.length <= 200;

/** Comptes, membres du club et mots de passe. */
export function registerComptes(
  app: FastifyInstance,
  db: DatabaseSync,
  secret: string,
  envoyerLien?: EnvoiReinitialisation,
): (req: FastifyRequest) => AuthContext | null {
  // Plafond par adresse IP : large, tout un club peut partager la même. Ce sont
  // les échecs par compte qui arrêtent celui qui essaie des mots de passe.
  const authLimit = rateLimiter(100, DIX_MINUTES);
  const echecs = echecsLimiter(10, DIX_MINUTES);
  const demandes = rateLimiter(3, HEURE);

  const selectUser = db.prepare('SELECT * FROM users WHERE id = ?');
  const selectUserByEmail = db.prepare('SELECT * FROM users WHERE email = ?');
  const selectOrg = db.prepare('SELECT * FROM orgs WHERE id = ?');

  /** Un compte supprimé, ou un mot de passe changé, coupe les anciennes sessions. */
  function authenticate(req: FastifyRequest): AuthContext | null {
    const header = req.headers.authorization;
    if (!header?.startsWith('Bearer ')) return null;
    const payload = verifyToken(header.slice(7), secret);
    if (!payload) return null;
    const user = selectUser.get(payload.sub) as unknown as UserRow | undefined;
    if (!user || user.org_id !== payload.org) return null;
    if (payload.exp - DUREE_JETON_S < user.pass_at) return null;
    return { userId: user.id, orgId: user.org_id };
  }

  function session(user: UserRow) {
    const org = selectOrg.get(user.org_id) as unknown as OrgRow;
    return {
      token: signToken({ sub: user.id, org: user.org_id, name: user.name }, secret),
      user: { id: user.id, email: user.email, name: user.name },
      org: { id: org.id, name: org.name },
    };
  }

  /** Le compte qui a créé le club : à défaut, le plus ancien qui reste. */
  function responsable(orgId: string): string {
    return (
      db
        .prepare('SELECT id FROM users WHERE org_id = ? ORDER BY created_at, id LIMIT 1')
        .get(orgId) as { id: string }
    ).id;
  }

  function changerMotDePasse(userId: string, password: string): UserRow {
    db.exec('BEGIN');
    try {
      db.prepare('UPDATE users SET pass_hash = ?, pass_at = ? WHERE id = ?').run(
        hashPassword(password),
        Math.floor(Date.now() / 1000),
        userId,
      );
      db.prepare('DELETE FROM password_codes WHERE user_id = ?').run(userId);
      db.exec('COMMIT');
    } catch (err) {
      db.exec('ROLLBACK');
      throw err;
    }
    return selectUser.get(userId) as unknown as UserRow;
  }

  /** Un seul code valable par compte et par usage : le nouveau remplace l'ancien. */
  function creerCode(userId: string, usage: 'email' | 'club' | 'secours', dureeMs?: number): string {
    const code = codeAleatoire(16);
    const now = Date.now();
    db.prepare('DELETE FROM password_codes WHERE user_id = ? AND usage = ?').run(userId, usage);
    db.prepare(
      'INSERT INTO password_codes (hash, user_id, usage, created_at, expires_at) VALUES (?, ?, ?, ?, ?)',
    ).run(
      empreinte(code),
      userId,
      usage,
      new Date(now).toISOString(),
      dureeMs ? new Date(now + dureeMs).toISOString() : null,
    );
    return code;
  }

  const lisible = (code: string) => code.replace(/(.{4})(?=.)/g, '$1-');

  /* ---------------------------------------------------------------- */
  /* Création de compte et connexion                                   */
  /* ---------------------------------------------------------------- */

  app.post('/api/auth/register', async (req, reply) => {
    if (!authLimit(req.ip)) {
      return reply.code(429).send({ error: 'Trop de tentatives, réessayez plus tard' });
    }
    const body = (req.body ?? {}) as Record<string, unknown>;
    const orgName = fieldStr(body.orgName, 2, 80);
    const userName = fieldStr(body.userName, 2, 80);
    const email = fieldStr(body.email, 5, 120)?.toLowerCase() ?? null;
    const inviteCode = fieldStr(body.inviteCode, 4, 20)?.toUpperCase() ?? null;

    if (!userName || !email || !email.includes('@')) {
      return reply.code(400).send({ error: 'Champs invalides' });
    }
    if (!inviteCode && !orgName) {
      return reply.code(400).send({ error: 'Nom du club requis (ou code d\'invitation)' });
    }
    if (!motDePasseValide(body.password)) {
      return reply.code(400).send({ error: 'Mot de passe : 8 caractères minimum' });
    }
    if (selectUserByEmail.get(email)) {
      return reply.code(409).send({ error: 'Un compte existe déjà avec cet e-mail' });
    }

    // Rejoindre un club existant via un code d'invitation.
    let joinOrg: OrgRow | null = null;
    if (inviteCode) {
      const invite = db
        .prepare('SELECT * FROM invites WHERE code = ? AND expires_at > ?')
        .get(inviteCode, new Date().toISOString()) as unknown as InviteRow | undefined;
      if (!invite) {
        return reply.code(400).send({ error: 'Code d\'invitation invalide ou expiré' });
      }
      joinOrg = selectOrg.get(invite.org_id) as unknown as OrgRow;
    }

    const now = new Date().toISOString();
    const orgId = joinOrg?.id ?? randomUUID();
    const userId = randomUUID();
    db.exec('BEGIN');
    try {
      if (!joinOrg) {
        db.prepare('INSERT INTO orgs (id, name, seq, created_at) VALUES (?, ?, 0, ?)').run(
          orgId,
          orgName!,
          now,
        );
      }
      db.prepare(
        'INSERT INTO users (id, org_id, email, name, pass_hash, created_at) VALUES (?, ?, ?, ?, ?, ?)',
      ).run(userId, orgId, email, userName, hashPassword(body.password), now);
      db.exec('COMMIT');
    } catch (err) {
      db.exec('ROLLBACK');
      throw err;
    }
    return session(selectUser.get(userId) as unknown as UserRow);
  });

  app.post('/api/auth/login', async (req, reply) => {
    const body = (req.body ?? {}) as Record<string, unknown>;
    const email = fieldStr(body.email, 5, 120)?.toLowerCase() ?? null;
    const password = typeof body.password === 'string' ? body.password : null;
    if (!email || !password) return reply.code(400).send({ error: 'Champs invalides' });
    if (!authLimit(req.ip) || echecs.bloque(email)) {
      return reply
        .code(429)
        .send({ error: 'Trop de tentatives. Réessayez dans dix minutes.' });
    }

    const user = selectUserByEmail.get(email) as unknown as UserRow | undefined;
    if (!user || !verifyPassword(password, user.pass_hash)) {
      echecs.noter(email);
      return reply.code(401).send({ error: 'Identifiants incorrects' });
    }
    echecs.oublier(email);
    return session(user);
  });

  app.get('/api/me', async (req, reply) => {
    const auth = authenticate(req);
    if (!auth) return reply.code(401).send({ error: 'Non authentifié' });
    const { user, org } = session(selectUser.get(auth.userId) as unknown as UserRow);
    return { user, org };
  });

  /* ---------------------------------------------------------------- */
  /* Mot de passe oublié                                               */
  /* ---------------------------------------------------------------- */

  app.get('/api/auth/options', async () => ({ email: Boolean(envoyerLien) }));

  app.post('/api/auth/forgot', async (req, reply) => {
    if (!envoyerLien) return reply.code(404).send({ error: 'Envoi d\'e-mail non configuré' });
    const email =
      fieldStr((req.body as Record<string, unknown> | null)?.email, 5, 120)?.toLowerCase() ?? null;
    if (!email) return reply.code(400).send({ error: 'E-mail requis' });
    if (!authLimit(req.ip)) {
      return reply.code(429).send({ error: 'Trop de tentatives, réessayez plus tard' });
    }
    const user = selectUserByEmail.get(email) as unknown as UserRow | undefined;
    // Même réponse qu'un compte existe ou non, et sans attendre l'envoi : la
    // page ne doit pas permettre de savoir qui est inscrit.
    if (user && demandes(email)) {
      void envoyerLien(user.email, creerCode(user.id, 'email', HEURE)).catch((err) =>
        app.log.error({ err }, 'E-mail de réinitialisation non envoyé'),
      );
    }
    return { ok: true };
  });

  /** Choisir un nouveau mot de passe avec un code (e-mail, club ou secours). */
  app.post('/api/auth/reset', async (req, reply) => {
    if (!authLimit(req.ip)) {
      return reply.code(429).send({ error: 'Trop de tentatives, réessayez plus tard' });
    }
    const body = (req.body ?? {}) as Record<string, unknown>;
    if (!motDePasseValide(body.password)) {
      return reply.code(400).send({ error: 'Mot de passe : 8 caractères minimum' });
    }
    const row = db
      .prepare(
        'SELECT user_id FROM password_codes WHERE hash = ? AND (expires_at IS NULL OR expires_at > ?)',
      )
      .get(empreinte(normaliser(body.code)), new Date().toISOString()) as
      | { user_id: string }
      | undefined;
    if (!row) return reply.code(400).send({ error: 'Code invalide ou expiré' });
    const user = changerMotDePasse(row.user_id, body.password);
    echecs.oublier(user.email);
    return session(user);
  });

  /** Vérifie le mot de passe du compte connecté avant une action sensible. */
  function confirmer(auth: AuthContext, password: unknown): UserRow | 'bloque' | null {
    const user = selectUser.get(auth.userId) as unknown as UserRow;
    if (echecs.bloque(user.email)) return 'bloque';
    if (typeof password !== 'string' || !verifyPassword(password, user.pass_hash)) {
      echecs.noter(user.email);
      return null;
    }
    return user;
  }

  /** Code de secours, à garder sur papier : il sert une fois. */
  app.post('/api/me/recovery-code', async (req, reply) => {
    const auth = authenticate(req);
    if (!auth) return reply.code(401).send({ error: 'Non authentifié' });
    const user = confirmer(auth, (req.body as Record<string, unknown> | null)?.password);
    if (user === 'bloque') return reply.code(429).send({ error: 'Trop de tentatives. Réessayez dans dix minutes.' });
    if (!user) return reply.code(403).send({ error: 'Mot de passe incorrect' });
    return { code: lisible(creerCode(user.id, 'secours')) };
  });

  app.post('/api/me/password', async (req, reply) => {
    const auth = authenticate(req);
    if (!auth) return reply.code(401).send({ error: 'Non authentifié' });
    const body = (req.body ?? {}) as Record<string, unknown>;
    if (!motDePasseValide(body.next)) {
      return reply.code(400).send({ error: 'Nouveau mot de passe : 8 caractères minimum' });
    }
    const user = confirmer(auth, body.password);
    if (user === 'bloque') return reply.code(429).send({ error: 'Trop de tentatives. Réessayez dans dix minutes.' });
    if (!user) return reply.code(403).send({ error: 'Mot de passe actuel incorrect' });
    return session(changerMotDePasse(user.id, body.next));
  });

  /* ---------------------------------------------------------------- */
  /* Club : membres et invitations                                     */
  /* ---------------------------------------------------------------- */

  app.post('/api/org/invites', async (req, reply) => {
    const auth = authenticate(req);
    if (!auth) return reply.code(401).send({ error: 'Non authentifié' });
    const code = codeAleatoire(8);
    const now = new Date();
    const expiresAt = new Date(now.getTime() + 7 * JOUR).toISOString();
    db.prepare(
      'INSERT INTO invites (code, org_id, created_at, expires_at) VALUES (?, ?, ?, ?)',
    ).run(code, auth.orgId, now.toISOString(), expiresAt);
    return { code, expiresAt };
  });

  app.get('/api/org/members', async (req, reply) => {
    const auth = authenticate(req);
    if (!auth) return reply.code(401).send({ error: 'Non authentifié' });
    const members = db
      .prepare(
        'SELECT id, name, email, created_at FROM users WHERE org_id = ? ORDER BY created_at, id',
      )
      .all(auth.orgId);
    return { members, responsable: responsable(auth.orgId) };
  });

  /** Seul le responsable agit sur le compte d'un autre membre. */
  function membreGere(auth: AuthContext, id: string): UserRow | null {
    if (id === auth.userId || responsable(auth.orgId) !== auth.userId) return null;
    const user = selectUser.get(id) as unknown as UserRow | undefined;
    return user && user.org_id === auth.orgId ? user : null;
  }

  app.post('/api/org/members/:id/reset-code', async (req, reply) => {
    const auth = authenticate(req);
    if (!auth) return reply.code(401).send({ error: 'Non authentifié' });
    const user = membreGere(auth, (req.params as { id: string }).id);
    if (!user) return reply.code(403).send({ error: 'Réservé au responsable du club' });
    return { code: lisible(creerCode(user.id, 'club', JOUR)) };
  });

  app.delete('/api/org/members/:id', async (req, reply) => {
    const auth = authenticate(req);
    if (!auth) return reply.code(401).send({ error: 'Non authentifié' });
    const user = membreGere(auth, (req.params as { id: string }).id);
    if (!user) return reply.code(403).send({ error: 'Réservé au responsable du club' });
    db.prepare('DELETE FROM password_codes WHERE user_id = ?').run(user.id);
    // Un code d'invitation encore valable lui permettrait de revenir aussitôt.
    db.prepare('DELETE FROM invites WHERE org_id = ?').run(auth.orgId);
    db.prepare('DELETE FROM users WHERE id = ?').run(user.id);
    return { ok: true };
  });

  /**
   * Suppression de son propre compte. Le dernier membre emporte le club et tout
   * ce qu'il a enregistré : plus personne ne pourrait y accéder.
   */
  app.post('/api/me/delete', async (req, reply) => {
    const auth = authenticate(req);
    if (!auth) return reply.code(401).send({ error: 'Non authentifié' });
    const user = confirmer(auth, (req.body as Record<string, unknown> | null)?.password);
    if (user === 'bloque') return reply.code(429).send({ error: 'Trop de tentatives. Réessayez dans dix minutes.' });
    if (!user) return reply.code(403).send({ error: 'Mot de passe incorrect' });
    db.exec('BEGIN');
    try {
      db.prepare('DELETE FROM password_codes WHERE user_id = ?').run(user.id);
      db.prepare('DELETE FROM users WHERE id = ?').run(user.id);
      const { n } = db
        .prepare('SELECT COUNT(*) AS n FROM users WHERE org_id = ?')
        .get(user.org_id) as { n: number };
      if (n === 0) {
        db.prepare(
          "DELETE FROM notified_calls WHERE concours_id IN (SELECT id FROM entities WHERE org_id = ? AND type = 'concours')",
        ).run(user.org_id);
        db.prepare(
          'DELETE FROM registration_subs WHERE registration_id IN (SELECT id FROM registrations WHERE org_id = ?)',
        ).run(user.org_id);
        for (const table of [
          'registrations',
          'push_subs',
          'declarations',
          'shares',
          'invites',
          'entities',
        ]) {
          db.prepare(`DELETE FROM ${table} WHERE org_id = ?`).run(user.org_id);
        }
        db.prepare('DELETE FROM orgs WHERE id = ?').run(user.org_id);
      }
      db.exec('COMMIT');
    } catch (err) {
      db.exec('ROLLBACK');
      throw err;
    }
    return { ok: true };
  });

  return authenticate;
}
