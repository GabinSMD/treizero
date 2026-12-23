/**
 * Le déménagement, côté ancienne adresse.
 *
 * Les données locales d'un navigateur appartiennent à une adresse. Plutôt que
 * de demander à chacun d'exporter ses concours, l'ancienne adresse ouvre une
 * page invisible de la nouvelle (`reprise.html`), lui confie ce qu'elle garde,
 * et n'y envoie l'utilisateur qu'une fois la réponse reçue. Rien n'est effacé
 * ici : si quoi que ce soit échoue, l'application s'ouvre comme avant.
 */
import { db } from '../db/local';
import { aAncienneAdresse, adresseActuelle, SITE_ORIGIN } from './appUrl';

/** Tout ce que l'application écrit dans `localStorage` porte ce préfixe. */
export const PREFIXE = 'petanque.';
const FAIT_KEY = 'petanque.demenage';
const DELAI_MS = 6000;

export interface Bagages {
  genre: 'bagages';
  preferences: Record<string, string>;
  entites: unknown[];
  meta: unknown[];
}

export type MessageReprise = { genre: 'pret' } | { genre: 'reponse'; ok: boolean };

function preferencesLocales(): Record<string, string> {
  const out: Record<string, string> = {};
  for (let i = 0; i < localStorage.length; i++) {
    const cle = localStorage.key(i);
    if (cle?.startsWith(PREFIXE)) out[cle] = localStorage.getItem(cle) ?? '';
  }
  return out;
}

/**
 * Sur iPhone et iPad, une application posée sur l'écran d'accueil a son propre
 * rangement, séparé de Safari : les données y resteraient coincées. Elle
 * continue donc de tourner ici, et `AncienneAdresse` explique la marche à suivre.
 */
export function installeeSurIOS(): boolean {
  return (window.navigator as unknown as { standalone?: boolean }).standalone === true;
}

/** Vrai si la page est en train de partir vers la nouvelle adresse. */
export async function demenager(): Promise<boolean> {
  if (!aAncienneAdresse() || installeeSurIOS()) return false;
  const { pathname, search, hash } = window.location;
  const partir = () => {
    window.location.replace(adresseActuelle(pathname + search + hash));
    return true;
  };
  try {
    // Déjà parti : revenir travailler ici ferait diverger deux copies.
    if (localStorage.getItem(FAIT_KEY) === '1') return partir();
    if (!navigator.onLine) return false;

    const bagages: Bagages = {
      genre: 'bagages',
      preferences: preferencesLocales(),
      entites: await db.entities.toArray(),
      meta: await db.meta.toArray(),
    };
    const vide = Object.keys(bagages.preferences).length === 0 && bagages.entites.length === 0;
    if (!vide) {
      if (!(await confier(bagages))) return false;
      localStorage.setItem(FAIT_KEY, '1');
    }
    return partir();
  } catch {
    return false;
  }
}

function confier(bagages: Bagages): Promise<boolean> {
  return new Promise((resolve) => {
    const cadre = document.createElement('iframe');
    cadre.hidden = true;
    cadre.src = `${SITE_ORIGIN}/reprise.html`;

    const finir = (ok: boolean) => {
      window.clearTimeout(minuterie);
      window.removeEventListener('message', recevoir);
      cadre.remove();
      resolve(ok);
    };
    const recevoir = (event: MessageEvent<MessageReprise>) => {
      if (event.origin !== SITE_ORIGIN || event.source !== cadre.contentWindow) return;
      if (event.data?.genre === 'pret') {
        cadre.contentWindow?.postMessage(bagages, SITE_ORIGIN);
        // Le délai ne mesure que l'attente du réseau : une fois les données
        // parties, on laisse à la nouvelle adresse le temps de les ranger.
        window.clearTimeout(minuterie);
        minuterie = window.setTimeout(() => finir(false), 30_000);
      } else if (event.data?.genre === 'reponse') {
        finir(event.data.ok);
      }
    };
    let minuterie = window.setTimeout(() => finir(false), DELAI_MS);
    window.addEventListener('message', recevoir);
    document.body.appendChild(cadre);
  });
}
