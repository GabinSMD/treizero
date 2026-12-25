import { DatabaseSync } from 'node:sqlite';
import { mkdirSync } from 'node:fs';
import { dirname } from 'node:path';

export interface OrgRow {
  id: string;
  name: string;
  seq: number;
  created_at: string;
}

export interface UserRow {
  id: string;
  org_id: string;
  email: string;
  name: string;
  pass_hash: string;
  created_at: string;
  /** Dernier changement de mot de passe (secondes) : les sessions d'avant ne valent plus. */
  pass_at: number;
}

export interface EntityRow {
  org_id: string;
  type: string;
  id: string;
  data: string | null;
  updated_at: string;
  deleted: number;
  device_id: string;
  seq: number;
}

export function openDb(path: string): DatabaseSync {
  if (path !== ':memory:') mkdirSync(dirname(path), { recursive: true });
  const db = new DatabaseSync(path);
  db.exec(`
    PRAGMA journal_mode = WAL;
    PRAGMA foreign_keys = ON;

    CREATE TABLE IF NOT EXISTS orgs (
      id TEXT PRIMARY KEY,
      name TEXT NOT NULL,
      seq INTEGER NOT NULL DEFAULT 0,
      created_at TEXT NOT NULL
    );

    CREATE TABLE IF NOT EXISTS users (
      id TEXT PRIMARY KEY,
      org_id TEXT NOT NULL REFERENCES orgs(id),
      email TEXT NOT NULL UNIQUE,
      name TEXT NOT NULL,
      pass_hash TEXT NOT NULL,
      created_at TEXT NOT NULL
    );

    CREATE TABLE IF NOT EXISTS entities (
      org_id TEXT NOT NULL REFERENCES orgs(id),
      type TEXT NOT NULL,
      id TEXT NOT NULL,
      data TEXT,
      updated_at TEXT NOT NULL,
      deleted INTEGER NOT NULL DEFAULT 0,
      device_id TEXT NOT NULL DEFAULT '',
      seq INTEGER NOT NULL,
      PRIMARY KEY (org_id, type, id)
    );

    CREATE INDEX IF NOT EXISTS idx_entities_org_seq ON entities(org_id, seq);

    CREATE TABLE IF NOT EXISTS shares (
      token TEXT PRIMARY KEY,
      org_id TEXT NOT NULL REFERENCES orgs(id),
      concours_id TEXT NOT NULL,
      created_at TEXT NOT NULL,
      revoked INTEGER NOT NULL DEFAULT 0
    );

    CREATE INDEX IF NOT EXISTS idx_shares_concours ON shares(org_id, concours_id);

    CREATE TABLE IF NOT EXISTS invites (
      code TEXT PRIMARY KEY,
      org_id TEXT NOT NULL REFERENCES orgs(id),
      created_at TEXT NOT NULL,
      expires_at TEXT NOT NULL
    );

    CREATE TABLE IF NOT EXISTS declarations (
      id TEXT PRIMARY KEY,
      org_id TEXT NOT NULL,
      concours_id TEXT NOT NULL,
      match_id TEXT NOT NULL,
      side TEXT NOT NULL,
      score_a INTEGER NOT NULL,
      score_b INTEGER NOT NULL,
      created_at TEXT NOT NULL,
      applied INTEGER NOT NULL DEFAULT 0
    );

    CREATE INDEX IF NOT EXISTS idx_decl_org ON declarations(org_id, applied);
    CREATE INDEX IF NOT EXISTS idx_decl_match ON declarations(match_id, side);

    CREATE TABLE IF NOT EXISTS push_subs (
      id TEXT PRIMARY KEY,
      org_id TEXT NOT NULL,
      concours_id TEXT NOT NULL,
      team_number INTEGER NOT NULL,
      endpoint TEXT NOT NULL,
      p256dh TEXT NOT NULL,
      auth TEXT NOT NULL,
      created_at TEXT NOT NULL,
      UNIQUE (concours_id, team_number, endpoint)
    );

    CREATE INDEX IF NOT EXISTS idx_push_lookup ON push_subs(concours_id, team_number);

    CREATE TABLE IF NOT EXISTS notified_calls (
      concours_id TEXT NOT NULL,
      match_id TEXT NOT NULL,
      created_at TEXT NOT NULL,
      PRIMARY KEY (concours_id, match_id)
    );

    CREATE TABLE IF NOT EXISTS registrations (
      id TEXT PRIMARY KEY,
      org_id TEXT NOT NULL,
      concours_id TEXT NOT NULL,
      players TEXT NOT NULL,
      club TEXT,
      created_at TEXT NOT NULL
    );

    CREATE INDEX IF NOT EXISTS idx_reg_concours ON registrations(org_id, concours_id);

    -- Téléphones à prévenir quand une équipe en liste d'attente monte, ou
    -- quand la liste est close au tirage (#196).
    CREATE TABLE IF NOT EXISTS registration_subs (
      registration_id TEXT NOT NULL,
      endpoint TEXT NOT NULL,
      p256dh TEXT NOT NULL,
      auth TEXT NOT NULL,
      created_at TEXT NOT NULL,
      PRIMARY KEY (registration_id, endpoint)
    );

    -- Codes pour choisir un nouveau mot de passe. Seule l'empreinte est gardée.
    CREATE TABLE IF NOT EXISTS password_codes (
      hash TEXT PRIMARY KEY,
      user_id TEXT NOT NULL,
      usage TEXT NOT NULL,
      created_at TEXT NOT NULL,
      expires_at TEXT
    );
  `);

  const userCols = db.prepare('PRAGMA table_info(users)').all() as { name: string }[];
  if (!userCols.some((c) => c.name === 'pass_at')) {
    db.exec('ALTER TABLE users ADD COLUMN pass_at INTEGER NOT NULL DEFAULT 0');
  }

  // Liste d'attente (#196) : colonnes ajoutées après coup aux bases existantes.
  const regCols = (db.prepare('PRAGMA table_info(registrations)').all() as { name: string }[]).map(
    (c) => c.name,
  );
  if (!regCols.includes('etat')) {
    db.exec("ALTER TABLE registrations ADD COLUMN etat TEXT NOT NULL DEFAULT 'a_valider'");
  }
  if (!regCols.includes('team_id')) {
    db.exec('ALTER TABLE registrations ADD COLUMN team_id TEXT');
  }
  if (!regCols.includes('montee')) {
    db.exec('ALTER TABLE registrations ADD COLUMN montee INTEGER NOT NULL DEFAULT 0');
  }
  // Adresses de notification devenues inutiles (#210) : celles d'avant la
  // suppression automatique, ou d'un envoi interrompu par un redémarrage.
  db.exec(`
    DELETE FROM registration_subs WHERE registration_id IN (
      SELECT id FROM registrations WHERE etat IN ('validee', 'close', 'refusee')
    )
  `);
  return db;
}

export interface RegistrationRow {
  id: string;
  org_id: string;
  concours_id: string;
  players: string;
  club: string | null;
  created_at: string;
  /** Voir `EtatPreInscription` (listeAttente.ts). */
  etat: 'a_valider' | 'liste_attente' | 'validee' | 'close' | 'refusee';
  /** Équipe créée à la validation. */
  team_id: string | null;
  /** 1 si elle est sortie de la liste d'attente : elle sera close au tirage si elle n'est pas validée. */
  montee: number;
}

export interface RegistrationSubRow {
  registration_id: string;
  endpoint: string;
  p256dh: string;
  auth: string;
  created_at: string;
}

export interface PushSubRow {
  id: string;
  org_id: string;
  concours_id: string;
  team_number: number;
  endpoint: string;
  p256dh: string;
  auth: string;
  created_at: string;
}

export interface DeclarationRow {
  id: string;
  org_id: string;
  concours_id: string;
  match_id: string;
  side: string;
  score_a: number;
  score_b: number;
  created_at: string;
  applied: number;
}

export interface ShareRow {
  token: string;
  org_id: string;
  concours_id: string;
  created_at: string;
  revoked: number;
}

export interface InviteRow {
  code: string;
  org_id: string;
  created_at: string;
  expires_at: string;
}

/** Numéro de séquence suivant pour l'oplog d'une organisation. */
export function nextSeq(db: DatabaseSync, orgId: string): number {
  db.prepare('UPDATE orgs SET seq = seq + 1 WHERE id = ?').run(orgId);
  const row = db.prepare('SELECT seq FROM orgs WHERE id = ?').get(orgId) as
    | { seq: number }
    | undefined;
  if (!row) throw new Error(`Organisation inconnue : ${orgId}`);
  return row.seq;
}
