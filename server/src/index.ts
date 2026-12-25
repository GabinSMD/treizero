import Fastify from 'fastify';
import cors from '@fastify/cors';
import fastifyStatic from '@fastify/static';
import { existsSync, readFileSync, writeFileSync } from 'node:fs';
import { randomBytes } from 'node:crypto';
import { dirname, join, resolve } from 'node:path';
import { fileURLToPath } from 'node:url';
import { openDb } from './db.js';
import { registerComptes } from './comptes.js';
import { envoiParBrevo } from './courriel.js';
import { registerSyncRoutes } from './sync.js';
import { registerPublicRoutes } from './public.js';
import { registerPushRoutes } from './push.js';
import { creerListeAttente } from './listeAttente.js';

const __dirname = dirname(fileURLToPath(import.meta.url));

const PORT = Number(process.env.PORT ?? 8787);
const HOST = process.env.HOST ?? '0.0.0.0';
const DATA_DIR = resolve(process.env.DATA_DIR ?? join(__dirname, '..', 'data'));
const DB_PATH = process.env.DB_PATH ?? join(DATA_DIR, 'petanque.sqlite');
const CLIENT_DIST = resolve(__dirname, '..', '..', 'client', 'dist');

const db = openDb(DB_PATH);

/** Secret JWT : variable d'environnement, sinon généré et conservé sur disque. */
function loadSecret(): string {
  if (process.env.JWT_SECRET) return process.env.JWT_SECRET;
  const secretPath = join(DATA_DIR, '.jwt-secret');
  if (existsSync(secretPath)) return readFileSync(secretPath, 'utf8').trim();
  const secret = randomBytes(32).toString('hex');
  writeFileSync(secretPath, secret, { mode: 0o600 });
  return secret;
}
const JWT_SECRET = loadSecret();

// L'adresse du visiteur n'est lue dans X-Forwarded-For que si la requête vient
// d'un proxy local ou du réseau privé (Caddy, Docker). Sinon n'importe qui
// inventerait son adresse et passerait à travers les limites de tentatives.
const app = Fastify({ logger: true, trustProxy: 'loopback, linklocal, uniquelocal' });

await app.register(cors, { origin: true });

const authenticate = registerComptes(app, db, JWT_SECRET, envoiParBrevo(process.env));

app.get('/api/health', async () => ({ ok: true, ts: new Date().toISOString() }));

/* ------------------------------------------------------------------ */
/* Synchronisation                                                     */
/* ------------------------------------------------------------------ */

const push = registerPushRoutes(app, db, DATA_DIR, authenticate);
const listeAttente = creerListeAttente(db, push.notifierPreInscription);
registerSyncRoutes(app, db, authenticate, listeAttente);
registerPublicRoutes(app, db, authenticate, listeAttente);

/* ------------------------------------------------------------------ */
/* Client statique (PWA) — production                                  */
/* ------------------------------------------------------------------ */

if (existsSync(CLIENT_DIST)) {
  // wildcard:true résout les fichiers à la requête : un nouveau build du
  // client est servi sans redémarrage du serveur.
  await app.register(fastifyStatic, { root: CLIENT_DIST, wildcard: true });

  app.setNotFoundHandler((req, reply) => {
    if (req.url.startsWith('/api/') || req.method !== 'GET') {
      return reply.code(404).send({ error: 'Introuvable' });
    }
    // Seule la page d'accueil (« / ») est à référencer : un lien public de
    // concours n'a d'intérêt que le jour où il se joue.
    return reply.header('x-robots-tag', 'noindex, nofollow').sendFile('index.html');
  });
} else {
  app.log.warn(`Client non construit (${CLIENT_DIST} absent) — API seule.`);
}

app
  .listen({ port: PORT, host: HOST })
  .then(() => app.log.info(`Treizéro prêt sur le port ${PORT}`))
  .catch((err) => {
    app.log.error(err);
    process.exit(1);
  });
