import React from 'react';
import ReactDOM from 'react-dom/client';
import { registerSW } from 'virtual:pwa-register';
import { App } from './App';
import { FrontiereErreur } from './components/FrontiereErreur';
import { cheminInterne } from '@shared';
import { startSyncLoop } from './sync/engine';
import { demenager } from './lib/demenagement';
import { getSession, subscribeSession } from './lib/session';
import { ensurePersistentStorage } from './lib/storage';
import { demarrerTheme } from './lib/theme';
import '@fontsource-variable/inter';
import '@fontsource-variable/bricolage-grotesque/opsz.css';
import './styles.css';
import './boulodrome.css';

demarrerTheme();
registerSW({ immediate: true });

/**
 * Chemin transmis par l'ancienne adresse (`/?aller=…`) : on le remet dans la
 * barre d'adresse avant que le routeur ne la lise.
 */
const aller = cheminInterne(
  new URLSearchParams(window.location.search).get('aller'),
  window.location.origin,
);
if (aller) window.history.replaceState(null, '', aller);

/** Un visiteur de la page d'accueil n'a encore rien à protéger. */
function protegerDonnees(): void {
  if (getSession()) void ensurePersistentStorage();
}

// À l'ancienne adresse, on part vers la nouvelle avant d'afficher quoi que ce
// soit ; si ce n'est pas possible, l'application s'ouvre ici comme avant.
void demenager().then((parti) => {
  if (!parti) demarrer();
});

function demarrer(): void {
  startSyncLoop();
  protegerDonnees();
  subscribeSession(protegerDonnees);

  ReactDOM.createRoot(document.getElementById('root')!).render(
    <React.StrictMode>
      <FrontiereErreur portee="application">
        <App />
      </FrontiereErreur>
    </React.StrictMode>,
  );
}
