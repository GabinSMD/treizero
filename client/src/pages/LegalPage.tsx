import type { ReactNode } from 'react';
import { LogoTreizero } from '../components/BouleLogo';
import { EDITEUR } from '../help/editeur';

const contact = EDITEUR.contact ? (
  <a href={`mailto:${EDITEUR.contact}`}>{EDITEUR.contact}</a>
) : (
  'une adresse de contact qui sera publiée ici'
);

function Page({ titre, children }: { titre: string; children: ReactNode }) {
  return (
    <div className="legal-page">
      <a className="legal-marque" href="/">
        <LogoTreizero />
      </a>
      <main className="legal-texte">
        <h1>{titre}</h1>
        {children}
      </main>
      <nav className="legal-liens" aria-label="Informations légales">
        <a href="/confidentialite">Confidentialité</a>
        <a href="/mentions-legales">Mentions légales</a>
        <a href="/">Retour à l'application</a>
      </nav>
    </div>
  );
}

export function MentionsLegalesPage() {
  const { nom, hebergeur } = EDITEUR;
  return (
    <Page titre="Mentions légales">
      <h2>Éditeur du site</h2>
      <p>{nom ?? 'Le nom de l\'éditeur sera publié ici.'}</p>
      <p>Pour écrire : {contact}.</p>
      <h2>Hébergeur</h2>
      {hebergeur ? (
        <p>
          {hebergeur.nom}, {hebergeur.adresse}, {hebergeur.telephone}
        </p>
      ) : (
        <p>Les coordonnées de l'hébergeur seront publiées ici.</p>
      )}
      <h2>Fédération</h2>
      <p>
        Treizéro est une application indépendante, ni éditée ni validée par la FFPJP. Les marques
        et logos fédéraux appartiennent à leurs titulaires.
      </p>
    </Page>
  );
}

export function ConfidentialitePage() {
  return (
    <Page titre="Confidentialité">
      <p>
        Treizéro sert à organiser des concours de pétanque. Cette page dit quelles informations
        sont enregistrées, pourquoi, et comment les faire corriger ou effacer.
      </p>

      <h2>Vous jouez un concours</h2>
      <p>
        L'organisateur enregistre votre nom et, s'il le souhaite, votre club, votre numéro de
        licence, vos résultats et le règlement de votre inscription. C'est lui qui décide de ces
        informations : adressez-vous d'abord à lui pour les consulter, les corriger ou les faire
        retirer. Treizéro les conserve pour son compte.
      </p>
      <p>
        S'il partage le lien public du concours, toute personne qui a ce lien voit les noms, les
        clubs, les équipes et les résultats. Les numéros de licence et les paiements n'y figurent
        pas. Une photo n'y apparaît que si l'organisateur a confirmé l'accord des personnes.
      </p>
      <p>
        Si vous vous pré-inscrivez en ligne, votre demande (noms, club, licences) est transmise à
        l'organisateur. Si vous demandez à être prévenu sur votre téléphone, l'adresse technique
        de notification fournie par votre navigateur est enregistrée. L'envoi passe par le service
        de notifications de ce navigateur.
      </p>

      <h2>Vous organisez, avec un compte</h2>
      <p>
        Votre nom, votre e-mail et le nom du club servent à vous connecter et à partager les
        concours entre organisateurs du même club. Votre mot de passe n'est jamais enregistré en
        clair. Vos concours sont gardés sur votre appareil et sur le serveur.
      </p>

      <h2>Vous essayez sans compte</h2>
      <p>
        En mode invité et dans la démo, vos concours restent sur votre appareil. Rien n'est envoyé
        au serveur.
      </p>

      <h2>Ni publicité, ni mesure d'audience</h2>
      <p>
        Le site ne dépose aucun cookie publicitaire ou de suivi, et les données ne sont ni vendues
        ni louées. Le navigateur garde sur votre appareil ce qui est nécessaire au fonctionnement :
        votre session, vos réglages et vos concours. Le serveur note l'adresse IP des
        connexions dans son journal technique, pour la sécurité et le dépannage.
      </p>

      <h2>Durée</h2>
      <p>
        Les concours et le compte sont gardés tant que le club les conserve. Un organisateur peut
        supprimer son compte dans « Mon club ». Quand le dernier membre d'un club supprime le
        sien, tous les concours du club sont effacés du serveur. Une copie de sauvegarde peut
        subsister quelque temps après.
      </p>

      <h2>Vos droits</h2>
      <p>
        Vous pouvez demander à consulter, corriger, effacer ou récupérer vos informations, ou vous
        opposer à leur utilisation. Le traitement repose sur le service demandé par l'organisateur
        et, pour les photos et les notifications, sur l'accord des personnes. Écrivez à
        l'organisateur du concours ou, pour un compte, à {contact}. Vous pouvez aussi saisir
        la <a href="https://www.cnil.fr/fr/plaintes">CNIL</a>.
      </p>
    </Page>
  );
}
