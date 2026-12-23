import { Package, Save } from 'lucide-react';
import { useState } from 'react';
import { useSession } from '../db/hooks';
import { aAncienneAdresse, adresseActuelle } from '../lib/appUrl';
import { installeeSurIOS } from '../lib/demenagement';
import { Modal } from './Modal';

const VU_KEY = 'petanque.demenagementVu';

function dejaVu(): boolean {
  try {
    return localStorage.getItem(VU_KEY) === '1';
  } catch {
    return false;
  }
}

function memoriser(): void {
  try {
    localStorage.setItem(VU_KEY, '1');
  } catch {
    // Stockage refusé : la fenêtre reviendra. C'est le bon sens de l'erreur.
  }
}

/**
 * Avertissement affiché à l'ancienne adresse quand les données n'ont pas pu
 * suivre toutes seules (voir `lib/demenagement.ts`) : application posée sur
 * l'écran d'accueil d'un iPhone, autre compte déjà ouvert à la nouvelle
 * adresse, réseau trop faible.
 *
 * Une fenêtre explique la première fois ; le bandeau, lui, ne s'en va pas : un
 * avertissement qu'on renvoie définitivement d'un clic ne déménage personne.
 */
export function AncienneAdresse() {
  const session = useSession();
  const [vu, setVu] = useState(dejaVu);
  const [fenetre, setFenetre] = useState(() => !dejaVu());

  if (!aAncienneAdresse() || !session) return null;

  const invite = session.guest === true;
  const destination = adresseActuelle(invite ? '/' : '/login');

  const fermer = () => {
    memoriser();
    setVu(true);
    setFenetre(false);
  };

  return (
    <>
      <div className="demenagement-bandeau no-print">
        <span aria-hidden><Package className="ic" aria-hidden /></span>
        <p>
          L’application a une nouvelle adresse :{' '}
          <strong>{hote(destination)}</strong>.
        </p>
        <a className="btn btn-sm" href={destination}>
          Y aller
        </a>
        {vu && !fenetre && (
          <button className="btn btn-ghost btn-sm" onClick={() => setFenetre(true)}>
            Pourquoi ?
          </button>
        )}
      </div>

      {fenetre && (
        <Modal title="L’application a déménagé" onClose={fermer}>
          <p>
            Elle vit désormais sur <strong>{hote(destination)}</strong>. Tout continue
            de fonctionner ici, rien n’est perdu : il reste à changer d’adresse.
          </p>
          {installeeSurIOS() && (
            <p>
              Sur iPhone et iPad, ouvrez la nouvelle adresse dans Safari, puis{' '}
              <strong>Partager</strong> et <strong>Sur l’écran d’accueil</strong>.
              L’ancienne icône peut ensuite être supprimée.
            </p>
          )}

          {invite ? (
            <>
              <p>
                <strong>Vous êtes en mode invité</strong> : vos concours n’ont jamais été
                envoyés au serveur, ils n’existent que dans ce navigateur, et à cette
                adresse. Ils ne suivront pas tout seuls.
              </p>
              <p>
                Avant de partir, exportez chacun d’eux — onglet <strong>Résultats</strong>{' '}
                du concours, bouton <strong><Save className="ic" aria-hidden /> Sauvegarde (JSON)</strong> — puis
                réimportez-les à la nouvelle adresse depuis{' '}
                <strong>Importer une sauvegarde</strong>. Un concours en cours de journée
                peut attendre la fin du concours : rien ne presse.
              </p>
            </>
          ) : (
            <p>
              Vos concours <strong>synchronisés</strong> vous attendent à la nouvelle
              adresse : connectez-vous avec le même compte et ils redescendront. Si le
              compteur de synchronisation affiche encore des modifications en attente,
              laissez-les partir avant de changer d’adresse.
            </p>
          )}

          <div className="form-actions">
            <a className="btn btn-primary" href={destination}>
              Aller à la nouvelle adresse
            </a>
            <button className="btn" onClick={fermer}>
              Plus tard
            </button>
          </div>
        </Modal>
      )}
    </>
  );
}

/** « https://app.exemple.fr/login » → « app.exemple.fr ». */
function hote(url: string): string {
  try {
    return new URL(url).host;
  } catch {
    return url;
  }
}
