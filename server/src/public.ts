import type { FastifyInstance, FastifyRequest } from 'fastify';
import type { DatabaseSync } from 'node:sqlite';
import { randomBytes, randomUUID } from 'node:crypto';
import type { AuthContext } from './index.js';
import type { DeclarationRow, EntityRow, RegistrationRow, ShareRow } from './db.js';
import { concoursPublic, equipePublique } from './publicData.js';
import {
  etatNouvellePreInscription,
  rangListeAttente,
  type ListeAttente,
} from './listeAttente.js';

/**
 * Limiteur de débit minimaliste en mémoire (par IP) — suffisant pour un
 * déploiement mono-instance, sans dépendance.
 */
export function rateLimiter(max: number, windowMs: number): (key: string) => boolean {
  const hits = new Map<string, { n: number; reset: number }>();
  setInterval(() => {
    const now = Date.now();
    for (const [k, v] of hits) if (v.reset < now) hits.delete(k);
  }, windowMs).unref?.();
  return (key: string) => {
    const now = Date.now();
    const h = hits.get(key);
    if (!h || h.reset < now) {
      hits.set(key, { n: 1, reset: now + windowMs });
      return true;
    }
    h.n += 1;
    return h.n <= max;
  };
}

interface PhotoPubliee {
  id: string;
  concoursId: string;
  emplacement: string;
  consentement: string;
  updatedAt: string;
}

/**
 * Partage public : l'organisateur crée un lien en lecture seule pour un
 * concours ; spectateurs et joueurs le consultent sans compte, avec
 * rafraîchissement côté client.
 */
export function registerPublicRoutes(
  app: FastifyInstance,
  db: DatabaseSync,
  authenticate: (req: FastifyRequest) => AuthContext | null,
  listeAttente: ListeAttente,
): void {
  // Tout un boulodrome peut arriver par la même adresse IP (wifi du club) : ces
  // plafonds comptent des centaines de téléphones, pas un seul visiteur.
  const publicLimit = rateLimiter(2000, 60_000);

  const selectShare = db.prepare(
    'SELECT * FROM shares WHERE org_id = ? AND concours_id = ? AND revoked = 0',
  );
  const selectByToken = db.prepare('SELECT * FROM shares WHERE token = ? AND revoked = 0');
  const insertShare = db.prepare(
    'INSERT INTO shares (token, org_id, concours_id, created_at, revoked) VALUES (?, ?, ?, ?, 0)',
  );
  const revokeShares = db.prepare(
    'UPDATE shares SET revoked = 1 WHERE org_id = ? AND concours_id = ?',
  );
  const selectConcours = db.prepare(
    "SELECT * FROM entities WHERE org_id = ? AND type = 'concours' AND id = ? AND deleted = 0",
  );
  const selectChildren = db.prepare(`
    SELECT * FROM entities
    WHERE org_id = ? AND deleted = 0
      AND type IN ('team', 'poule', 'match')
      AND json_extract(data, '$.concoursId') = ?
  `);

  /** Photos dont l'accord est constaté, sans l'image. */
  const selectPhotos = db.prepare(`
    SELECT id,
           json_extract(data, '$.concoursId') AS concoursId,
           json_extract(data, '$.emplacement') AS emplacement,
           json_extract(data, '$.consentement') AS consentement,
           updated_at AS updatedAt
    FROM entities
    WHERE org_id = ? AND deleted = 0 AND type = 'photo'
      AND json_extract(data, '$.concoursId') = ?
      AND COALESCE(json_extract(data, '$.consentement'), '') <> ''
      AND COALESCE(json_extract(data, '$.image'), '') <> ''
  `);
  const selectPhoto = db.prepare(`
    SELECT json_extract(data, '$.image') AS image
    FROM entities
    WHERE org_id = ? AND deleted = 0 AND type = 'photo' AND id = ?
      AND json_extract(data, '$.concoursId') = ?
      AND COALESCE(json_extract(data, '$.consentement'), '') <> ''
  `);

  /** Crée (ou renvoie) le lien public d'un concours. */
  app.post('/api/share', async (req, reply) => {
    const auth = authenticate(req);
    if (!auth) return reply.code(401).send({ error: 'Non authentifié' });
    const body = (req.body ?? {}) as Record<string, unknown>;
    const concoursId = typeof body.concoursId === 'string' ? body.concoursId : '';
    if (!concoursId || concoursId.length > 64) {
      return reply.code(400).send({ error: 'concoursId invalide' });
    }
    const concours = selectConcours.get(auth.orgId, concoursId);
    if (!concours) return reply.code(404).send({ error: 'Concours introuvable' });

    const existing = selectShare.get(auth.orgId, concoursId) as unknown as
      | ShareRow
      | undefined;
    if (existing) return { token: existing.token };

    const token = randomBytes(9).toString('base64url');
    insertShare.run(token, auth.orgId, concoursId, new Date().toISOString());
    return { token };
  });

  /** Lien public actuel d'un concours (null si aucun). */
  app.get('/api/share/:concoursId', async (req, reply) => {
    const auth = authenticate(req);
    if (!auth) return reply.code(401).send({ error: 'Non authentifié' });
    const { concoursId } = req.params as { concoursId: string };
    const existing = selectShare.get(auth.orgId, concoursId) as unknown as
      | ShareRow
      | undefined;
    return { token: existing?.token ?? null };
  });

  /** Révoque le lien public d'un concours. */
  app.delete('/api/share/:concoursId', async (req, reply) => {
    const auth = authenticate(req);
    if (!auth) return reply.code(401).send({ error: 'Non authentifié' });
    const { concoursId } = req.params as { concoursId: string };
    revokeShares.run(auth.orgId, concoursId);
    return { ok: true };
  });

  /** Données publiques d'un concours partagé (lecture seule, sans compte). */
  app.get('/api/public/:token', async (req, reply) => {
    if (!publicLimit(req.ip)) {
      return reply.code(429).send({ error: 'Trop de requêtes' });
    }
    const { token } = req.params as { token: string };
    if (!token || token.length > 32) return reply.code(400).send({ error: 'Jeton invalide' });
    const share = selectByToken.get(token) as unknown as ShareRow | undefined;
    if (!share) return reply.code(404).send({ error: 'Lien inconnu ou révoqué' });

    const concoursRow = selectConcours.get(share.org_id, share.concours_id) as unknown as
      | EntityRow
      | undefined;
    if (!concoursRow?.data) {
      return reply.code(404).send({ error: 'Concours supprimé' });
    }
    const children = selectChildren.all(share.org_id, share.concours_id) as unknown as EntityRow[];

    const byType = (t: string) =>
      children.filter((r) => r.type === t && r.data).map((r) => JSON.parse(r.data!));

    const declarations = selectDeclarations
      .all(share.org_id, share.concours_id)
      .map((r) => {
        const row = r as unknown as DeclarationRow;
        return {
          matchId: row.match_id,
          side: row.side,
          scoreA: row.score_a,
          scoreB: row.score_b,
          createdAt: row.created_at,
        };
      });

    /**
     * Photos du podium (manuel §3.D.1.B.5.5) : une photo d'équipe est une
     * donnée personnelle et cette page est publique. Le serveur ne diffuse donc
     * que celles dont l'organisateur a constaté l'accord — le client applique
     * déjà la règle, elle est répétée ici parce qu'un client d'une autre
     * version pourrait ne pas la connaître.
     */
    const photos = (
      selectPhotos.all(share.org_id, share.concours_id) as unknown as PhotoPubliee[]
    ).map((p) => ({
      ...p,
      // L'image a sa propre adresse : la page se rafraîchit toutes les 15 s.
      image: `/api/public/${token}/photos/${p.id}?v=${encodeURIComponent(p.updatedAt.replace(/\W/g, ''))}`,
    }));

    return {
      concours: concoursPublic(JSON.parse(concoursRow.data)),
      teams: byType('team').map(equipePublique),
      poules: byType('poule'),
      matches: byType('match'),
      photos,
      declarations,
      generatedAt: new Date().toISOString(),
    };
  });

  /** Image d'une photo publiée, tant que l'organisateur ne l'a pas retirée. */
  app.get('/api/public/:token/photos/:id', async (req, reply) => {
    if (!publicLimit(req.ip)) return reply.code(429).send({ error: 'Trop de requêtes' });
    const { token, id } = req.params as { token: string; id: string };
    const share = selectByToken.get(token) as unknown as ShareRow | undefined;
    if (!share) return reply.code(404).send({ error: 'Lien inconnu ou révoqué' });
    const row = selectPhoto.get(share.org_id, id, share.concours_id) as
      | { image: unknown }
      | undefined;
    const lue =
      typeof row?.image === 'string'
        ? /^data:image\/(jpeg|jpg|png|webp|gif);base64,([A-Za-z0-9+/=]+)$/i.exec(row.image)
        : null;
    if (!lue) return reply.code(404).send({ error: 'Photo introuvable' });
    const format = lue[1]!.toLowerCase();
    return reply
      .header('content-type', `image/${format === 'jpg' ? 'jpeg' : format}`)
      .header('x-content-type-options', 'nosniff')
      .header('x-robots-tag', 'noindex')
      .header('cache-control', 'private, max-age=3600')
      .send(Buffer.from(lue[2]!, 'base64'));
  });

  /* ---------------------------------------------------------------- */
  /* Auto-déclaration des scores (auto-arbitrage)                      */
  /* ---------------------------------------------------------------- */

  const declareLimit = rateLimiter(300, 60_000);
  const selectDeclarations = db.prepare(
    'SELECT * FROM declarations WHERE org_id = ? AND concours_id = ? AND applied = 0',
  );
  const deleteSideDeclaration = db.prepare(
    'DELETE FROM declarations WHERE match_id = ? AND side = ? AND applied = 0',
  );
  const insertDeclaration = db.prepare(`
    INSERT INTO declarations (id, org_id, concours_id, match_id, side, score_a, score_b, created_at, applied)
    VALUES (?, ?, ?, ?, ?, ?, ?, ?, 0)
  `);
  const selectMatchEntity = db.prepare(
    "SELECT data FROM entities WHERE org_id = ? AND type = 'match' AND id = ? AND deleted = 0",
  );
  const selectOtherSide = db.prepare(
    'SELECT * FROM declarations WHERE match_id = ? AND side = ? AND applied = 0',
  );

  /**
   * Une équipe déclare le score de sa partie depuis le lien public.
   * Quand les deux camps déclarent le même score, la déclaration est
   * « concordante » — la table de marque n'a plus qu'à l'appliquer.
   */
  app.post('/api/public/:token/declarations', async (req, reply) => {
    if (!declareLimit(req.ip)) {
      return reply.code(429).send({ error: 'Trop de déclarations, patientez' });
    }
    const { token } = req.params as { token: string };
    const share = selectByToken.get(token) as unknown as ShareRow | undefined;
    if (!share) return reply.code(404).send({ error: 'Lien inconnu ou révoqué' });

    const body = (req.body ?? {}) as Record<string, unknown>;
    const matchId = typeof body.matchId === 'string' ? body.matchId : '';
    const side = body.side === 'A' || body.side === 'B' ? body.side : null;
    const scoreA = Number(body.scoreA);
    const scoreB = Number(body.scoreB);
    if (
      !matchId ||
      matchId.length > 64 ||
      !side ||
      !Number.isInteger(scoreA) ||
      !Number.isInteger(scoreB) ||
      scoreA < 0 ||
      scoreB < 0 ||
      scoreA > 30 ||
      scoreB > 30 ||
      scoreA === scoreB
    ) {
      return reply.code(400).send({ error: 'Déclaration invalide' });
    }
    const matchRow = selectMatchEntity.get(share.org_id, matchId) as unknown as
      | { data: string }
      | undefined;
    if (!matchRow) return reply.code(404).send({ error: 'Partie introuvable' });
    const match = JSON.parse(matchRow.data) as { concoursId?: string; done?: boolean };
    if (match.concoursId !== share.concours_id) {
      return reply.code(404).send({ error: 'Partie introuvable' });
    }
    if (match.done) {
      return reply.code(409).send({ error: 'Le score de cette partie est déjà validé' });
    }

    // Une déclaration par camp : la plus récente remplace la précédente.
    deleteSideDeclaration.run(matchId, side);
    insertDeclaration.run(
      randomUUID(),
      share.org_id,
      share.concours_id,
      matchId,
      side,
      scoreA,
      scoreB,
      new Date().toISOString(),
    );

    const other = selectOtherSide.get(matchId, side === 'A' ? 'B' : 'A') as unknown as
      | DeclarationRow
      | undefined;
    const agreement = Boolean(other && other.score_a === scoreA && other.score_b === scoreB);
    return { ok: true, agreement };
  });

  /** Déclarations en attente pour la table de marque (authentifié). */
  app.get('/api/declarations', async (req, reply) => {
    const auth = authenticate(req);
    if (!auth) return reply.code(401).send({ error: 'Non authentifié' });
    const { concoursId } = req.query as { concoursId?: string };
    const rows = (
      concoursId
        ? selectDeclarations.all(auth.orgId, concoursId)
        : db
            .prepare('SELECT * FROM declarations WHERE org_id = ? AND applied = 0')
            .all(auth.orgId)
    ) as unknown as DeclarationRow[];
    return {
      declarations: rows.map((r) => ({
        id: r.id,
        concoursId: r.concours_id,
        matchId: r.match_id,
        side: r.side,
        scoreA: r.score_a,
        scoreB: r.score_b,
        createdAt: r.created_at,
      })),
    };
  });

  /** La table de marque solde les déclarations d'une partie. */
  app.delete('/api/declarations/match/:matchId', async (req, reply) => {
    const auth = authenticate(req);
    if (!auth) return reply.code(401).send({ error: 'Non authentifié' });
    const { matchId } = req.params as { matchId: string };
    db.prepare(
      'UPDATE declarations SET applied = 1 WHERE org_id = ? AND match_id = ?',
    ).run(auth.orgId, matchId);
    return { ok: true };
  });

  /* ---------------------------------------------------------------- */
  /* Pré-inscriptions en ligne                                        */
  /* ---------------------------------------------------------------- */

  const registerLimit = rateLimiter(100, 60_000);
  const insertRegistration = db.prepare(
    'INSERT INTO registrations (id, org_id, concours_id, players, club, created_at, etat) VALUES (?, ?, ?, ?, ?, ?, ?)',
  );
  const selectRegistrations = db.prepare(
    'SELECT * FROM registrations WHERE org_id = ? AND concours_id = ? ORDER BY created_at',
  );
  const selectRegistration = db.prepare('SELECT * FROM registrations WHERE id = ? AND org_id = ?');
  const selectNumero = db.prepare(`
    SELECT json_extract(data, '$.number') AS numero
    FROM entities
    WHERE org_id = ? AND type = 'team' AND id = ? AND deleted = 0
  `);

  /**
   * Une équipe se pré-inscrit depuis le lien public (avant le concours). Si le
   * concours est complet, elle passe en liste d'attente (#196) : la réponse
   * donne son identifiant, pour suivre son rang, et ce rang.
   */
  app.post('/api/public/:token/register', async (req, reply) => {
    if (!registerLimit(req.ip)) return reply.code(429).send({ error: 'Trop de requêtes' });
    const { token } = req.params as { token: string };
    const share = selectByToken.get(token) as unknown as ShareRow | undefined;
    if (!share) return reply.code(404).send({ error: 'Lien inconnu ou révoqué' });
    const concoursRow = selectConcours.get(share.org_id, share.concours_id) as unknown as
      | EntityRow
      | undefined;
    const concours = concoursRow?.data
      ? (JSON.parse(concoursRow.data) as { status?: string })
      : undefined;
    if (!concours) return reply.code(404).send({ error: 'Concours supprimé' });
    if (concours.status !== 'inscriptions') {
      return reply.code(409).send({ error: 'Les inscriptions à ce concours sont closes' });
    }

    const body = (req.body ?? {}) as { players?: unknown; club?: unknown };
    const players = Array.isArray(body.players)
      ? body.players
          .map((p) => {
            const o = (p ?? {}) as { name?: unknown; licence?: unknown };
            const name = typeof o.name === 'string' ? o.name.trim().slice(0, 80) : '';
            const licence = typeof o.licence === 'string' ? o.licence.trim().slice(0, 30) : '';
            return name ? { name, licence: licence || undefined } : null;
          })
          .filter((p): p is NonNullable<typeof p> => p !== null)
          .slice(0, 3)
      : [];
    if (players.length === 0) return reply.code(400).send({ error: 'Nom(s) requis' });
    const club = typeof body.club === 'string' ? body.club.trim().slice(0, 80) : '';

    // Une place libérée entre-temps revient d'abord à la liste d'attente.
    listeAttente.actualiser(share.org_id, share.concours_id);
    const { occupees, maxEquipes } = listeAttente.capacite(share.org_id, share.concours_id);
    const etat = etatNouvellePreInscription(maxEquipes, occupees);
    const id = randomUUID();
    insertRegistration.run(
      id,
      share.org_id,
      share.concours_id,
      JSON.stringify(players),
      club || null,
      new Date().toISOString(),
      etat,
    );
    const rang =
      etat === 'liste_attente'
        ? rangListeAttente(listeAttente.preInscriptions(share.org_id, share.concours_id), id)
        : undefined;
    return { ok: true, id, etat, rang };
  });

  /** Où en est une pré-inscription (lien public) : état et rang en liste d'attente. */
  app.get('/api/public/:token/registrations/:id', async (req, reply) => {
    if (!publicLimit(req.ip)) return reply.code(429).send({ error: 'Trop de requêtes' });
    const { token, id } = req.params as { token: string; id: string };
    const share = selectByToken.get(token) as unknown as ShareRow | undefined;
    if (!share) return reply.code(404).send({ error: 'Lien inconnu ou révoqué' });
    const row = selectRegistration.get(id, share.org_id) as unknown as
      | RegistrationRow
      | undefined;
    if (!row || row.concours_id !== share.concours_id) {
      return reply.code(404).send({ error: 'Pré-inscription introuvable' });
    }
    listeAttente.actualiser(share.org_id, share.concours_id);
    const pre = listeAttente.preInscriptions(share.org_id, share.concours_id);
    const etat = pre.find((p) => p.id === id)?.etat ?? row.etat;
    // Une fois validée, le dossard : c'est lui que le micro appellera.
    const equipe =
      etat === 'validee' && row.team_id
        ? (selectNumero.get(share.org_id, row.team_id) as { numero: number } | undefined)
        : undefined;
    return { etat, rang: rangListeAttente(pre, id), numero: equipe?.numero };
  });

  /** Pré-inscriptions à valider et liste d'attente (table de marque). */
  app.get('/api/registrations', async (req, reply) => {
    const auth = authenticate(req);
    if (!auth) return reply.code(401).send({ error: 'Non authentifié' });
    const { concoursId } = req.query as { concoursId?: string };
    if (!concoursId) return reply.code(400).send({ error: 'concoursId requis' });
    listeAttente.actualiser(auth.orgId, concoursId);
    const rows = selectRegistrations.all(auth.orgId, concoursId) as unknown as RegistrationRow[];
    const pre = rows.map((r) => ({ id: r.id, etat: r.etat, creeLe: r.created_at }));
    const { occupees, maxEquipes } = listeAttente.capacite(auth.orgId, concoursId);
    return {
      maxEquipes: maxEquipes ?? null,
      occupees,
      registrations: rows
        .filter((r) => r.etat === 'a_valider' || r.etat === 'liste_attente')
        .map((r) => ({
          id: r.id,
          players: JSON.parse(r.players),
          club: r.club ?? undefined,
          createdAt: r.created_at,
          etat: r.etat,
          rang: rangListeAttente(pre, r.id),
        })),
    };
  });

  /**
   * La table de marque a validé une pré-inscription : l'équipe `teamId` est
   * créée sur la tablette. La ligne est gardée jusqu'à ce que l'équipe arrive
   * au serveur, pour que la place ne paraisse pas libre entre-temps.
   */
  app.post('/api/registrations/:id/accept', async (req, reply) => {
    const auth = authenticate(req);
    if (!auth) return reply.code(401).send({ error: 'Non authentifié' });
    const { id } = req.params as { id: string };
    const body = (req.body ?? {}) as { teamId?: unknown };
    const teamId = typeof body.teamId === 'string' ? body.teamId : '';
    if (!teamId || teamId.length > 64) return reply.code(400).send({ error: 'teamId invalide' });
    const row = selectRegistration.get(id, auth.orgId) as unknown as RegistrationRow | undefined;
    if (!row) return reply.code(404).send({ error: 'Pré-inscription introuvable' });
    if (!listeAttente.valider(auth.orgId, id, teamId)) {
      return reply.code(409).send({ error: 'Cette pré-inscription n\'est pas à valider' });
    }
    return { ok: true };
  });

  /** La table de marque fait monter à la main une équipe de la liste d'attente. */
  app.post('/api/registrations/:id/promote', async (req, reply) => {
    const auth = authenticate(req);
    if (!auth) return reply.code(401).send({ error: 'Non authentifié' });
    const { id } = req.params as { id: string };
    if (!listeAttente.promouvoir(auth.orgId, id)) {
      return reply.code(409).send({ error: 'Cette équipe n\'est pas en liste d\'attente' });
    }
    return { ok: true };
  });

  /**
   * La table de marque refuse une pré-inscription, ou la retire de la liste
   * d'attente. La ligne est gardée, marquée refusée, pour que l'équipe le lise
   * sur le lien public ; la place revient à la liste d'attente.
   */
  app.delete('/api/registrations/:id', async (req, reply) => {
    const auth = authenticate(req);
    if (!auth) return reply.code(401).send({ error: 'Non authentifié' });
    const { id } = req.params as { id: string };
    listeAttente.refuser(auth.orgId, id);
    return { ok: true };
  });
}
