/**
 * Le déménagement, côté nouvelle adresse : page invisible ouverte par
 * l'ancienne (voir `lib/demenagement.ts`). Elle n'écoute que cette adresse-là.
 */
import { decisionReprise, entitesAReprendre } from '@shared';
import { db, type EntityRecord, type MetaRecord } from './db/local';
import { ANCIENNE_ORIGINE } from './lib/appUrl';
import type { Bagages, MessageReprise } from './lib/demenagement';
import type { Session } from './lib/session';

const SESSION_KEY = 'petanque.session';

function orgDe(brut: string | null | undefined): string | null {
  try {
    return (JSON.parse(brut ?? 'null') as Session | null)?.org?.id ?? null;
  } catch {
    return null;
  }
}

async function ranger(bagages: Bagages): Promise<boolean> {
  const entites = bagages.entites as EntityRecord[];
  const decision = decisionReprise(
    { orgSession: orgDe(bagages.preferences[SESSION_KEY]), entites: entites.length },
    { orgSession: orgDe(localStorage.getItem(SESSION_KEY)), entites: await db.entities.count() },
  );
  if (decision === 'refuser') return false;

  if (decision === 'tout') {
    await db.transaction('rw', db.entities, db.meta, async () => {
      await db.entities.bulkPut(entites);
      await db.meta.bulkPut(bagages.meta as MetaRecord[]);
    });
  } else if (decision === 'fusionner') {
    await db.transaction('rw', db.entities, async () => {
      await db.entities.bulkPut(entitesAReprendre(entites, await db.entities.toArray()));
    });
  }

  // La session en dernier : tant qu'elle manque, rien ne s'affiche à moitié.
  const { [SESSION_KEY]: session, ...preferences } = bagages.preferences;
  for (const [cle, valeur] of Object.entries(preferences)) {
    if (localStorage.getItem(cle) === null) localStorage.setItem(cle, valeur);
  }
  if (decision === 'tout' && session) localStorage.setItem(SESSION_KEY, session);
  return true;
}

if (ANCIENNE_ORIGINE && window.parent !== window) {
  const repondre = (message: MessageReprise) =>
    window.parent.postMessage(message, ANCIENNE_ORIGINE);
  window.addEventListener('message', (event: MessageEvent<Bagages>) => {
    if (event.origin !== ANCIENNE_ORIGINE || event.data?.genre !== 'bagages') return;
    ranger(event.data).then(
      (ok) => repondre({ genre: 'reponse', ok }),
      () => repondre({ genre: 'reponse', ok: false }),
    );
  });
  repondre({ genre: 'pret' });
}
