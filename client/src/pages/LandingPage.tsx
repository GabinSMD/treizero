import { Icone } from '../components/Icone';
import {
  ClipboardList,
  Dices,
  FolderOpen,
  GraduationCap,
  Medal,
  PenLine,
  Printer,
  Trophy,
  Tv,
  Users,
  type LucideIcon,
} from 'lucide-react';
import { useEffect, useState, type ComponentType } from 'react';
import { BouleLogo, LogoTreizero } from '../components/BouleLogo';
import {
  DemiPortee,
  DessinAfficher,
  DessinInscrire,
  DessinSaisir,
  DessinTirer,
} from '../components/vitrine/DessinsGestes';
import { PouleAJouer } from '../components/vitrine/PouleAJouer';
import { SchemaHorsLigne } from '../components/vitrine/SchemaHorsLigne';
import { TerrainAccueil } from '../components/vitrine/TerrainAccueil';
import { JOURNAL } from '../help/nouveautes';
import { ROADMAP, lienIssue } from '../help/roadmap';
import '../landing.css';

/**
 * Révélation au défilement.
 *
 * Le masquage initial est porté par une classe sur la racine, décidée **au
 * rendu** : sans JavaScript, ou avec « animations réduites », la classe n'est
 * jamais posée et rien n'est caché. Une page dont le contenu dépend d'un script
 * pour devenir visible est une page qui disparaît au premier incident.
 *
 * On mesure la position à chaque image plutôt que d'écouter des intersections :
 * un `IntersectionObserver` ne signale que ce qui *traverse* la fenêtre, donc il
 * rate ce qu'on saute — et on saute beaucoup, en cliquant une ancre du menu ou
 * en jetant le doigt sur un écran tactile. Ce qui est sauté resterait invisible
 * pour toujours. Ici, tout ce qui est passé sous le bas de la fenêtre se révèle,
 * qu'on l'ait vu arriver ou non.
 */
function useRevelation(anime: boolean): void {
  useEffect(() => {
    if (!anime) return;
    const cibles = Array.from(document.querySelectorAll('[data-revele]'));
    let planifie = false;

    const retirer = () => {
      window.removeEventListener('scroll', planifier);
      window.removeEventListener('resize', planifier);
    };

    const passer = () => {
      planifie = false;
      const limite = window.innerHeight * 0.94;
      for (let i = cibles.length - 1; i >= 0; i--) {
        const cible = cibles[i]!;
        if (cible.getBoundingClientRect().top >= limite) continue;
        cible.classList.add('lp-vu');
        cibles.splice(i, 1);
      }
      if (cibles.length === 0) retirer();
    };

    function planifier(): void {
      if (planifie) return;
      planifie = true;
      requestAnimationFrame(passer);
    }

    window.addEventListener('scroll', planifier, { passive: true });
    window.addEventListener('resize', planifier);
    passer(); // ce qui est déjà à l'écran ne doit pas attendre un geste
    return retirer;
  }, [anime]);
}

function animationsPossibles(): boolean {
  if (typeof window === 'undefined') return false;
  return !window.matchMedia('(prefers-reduced-motion: reduce)').matches;
}

/** Les quatre gestes de la journée : ce qu'un bénévole fait réellement. */
const GESTES: { dessin: ComponentType; titre: string; texte: string }[] = [
  {
    dessin: DessinInscrire,
    titre: 'Inscrire',
    texte: 'À la table, ou en ligne par les équipes elles-mêmes.',
  },
  {
    dessin: DessinTirer,
    titre: 'Tirer',
    texte: 'Un bouton, et les équipes d’un même club sont séparées.',
  },
  {
    dessin: DessinSaisir,
    titre: 'Saisir les scores',
    texte: 'Le numéro de l’équipe, le score, c’est tout.',
  },
  {
    dessin: DessinAfficher,
    titre: 'Afficher',
    texte: 'En direct sur l’écran du club et les téléphones.',
  },
];

/** Ce que voit tout organisateur, puis ce que le mode fédéral ajoute. */
const TOUJOURS = ['Inscriptions', 'Tirage', 'Poules', 'Tableaux', 'Scores', 'Indemnités'];
const FEDERAL = [
  'Contrôle des licences',
  'Catégories fédérales',
  'Championnat des clubs',
  'Feuilles de match',
];

/** Une famille de fonctionnalités : un pictogramme, un titre, ce qu'elle couvre. */
interface Famille {
  icone: LucideIcon;
  titre: string;
  points: string[];
}

/**
 * L'inventaire, groupé par famille.
 *
 * Il doit rester le miroir de la section « Fonctionnalités » du README : c'est
 * là qu'on tient le compte, et une vitrine qui en montre le tiers laisse croire
 * à un logiciel trois fois plus petit qu'il n'est.
 */
const FAMILLES: Famille[] = [
  {
    icone: Dices,
    titre: 'Formules et tirages',
    points: [
      'Poules puis élimination, élimination directe, formules fédérales A-B-C, formule par groupes',
      'Mêlée tournante, système suisse, championnat toutes rondes',
      'Tête-à-tête, doublette, triplette — parties en 13 points',
      'Têtes de série réparties dans des poules ou des moitiés de tableau différentes',
      'Protection de club : deux équipes du même club séparées au tirage',
      'Cadrage automatique quand l’effectif n’est pas une puissance de 2, exempts prioritaires',
    ],
  },
  {
    icone: Trophy,
    titre: 'Poules, tableaux, classements',
    points: [
      'Poules de 4 complétées par des poules de 3, gagnants / perdants / barrage',
      'Qualifiés entrant au tableau au fil des poules, sans attendre la dernière',
      '1er et 2e d’une même poule séparés dans le tableau',
      'Consolante : repêchage des éliminés de poules ou des perdants du 1er tour',
      'Classement en rondes : victoires, puis goal-average, puis points',
      'Phases finales après les rondes (manuel §3.D.15)',
      'Classement final : vainqueur, finaliste, demi-finalistes, éliminés par tour',
    ],
  },
  {
    icone: PenLine,
    titre: 'La table de marque',
    points: [
      'Saisie contrôlée : 13 points, pas de match nul',
      'Saisie rapide au numéro d’équipe, sans chercher la partie',
      'Correction en cascade : reprendre une partie amont réinitialise proprement ce qui en dépendait',
      'Terrains affectés automatiquement aux premières parties, modifiables ensuite',
      'Plan des terrains : plateau libre ou occupé, en direct',
      'Statistiques des poules (manuel §3.D.1.G) : repérer d’un coup d’œil la poule qui retarde tout le monde',
      'Chronomètre de tour et signalement des retards',
    ],
  },
  {
    icone: ClipboardList,
    titre: 'Inscriptions',
    points: [
      'Équipes numérotées, joueurs avec numéro de licence facultatif',
      'Import d’une liste d’inscrits en CSV (manuel §3.B.10.B)',
      'Pré-inscriptions en ligne : les équipes s’inscrivent elles-mêmes, à valider d’un clic',
      'Fichier des licenciés importé en CSV, autocomplétion à la saisie',
      'Forfaits déclarés sans casser un tirage déjà fait',
      'Composition modifiable après le tirage — sauf ce sur quoi le tirage repose (manuel §3.B.8)',
    ],
  },
  {
    icone: Tv,
    titre: 'Suivre et partager',
    points: [
      'Affichage TV ou vidéoprojecteur : page en lecture seule, grandes polices, en direct',
      'Lien public par concours, révocable, avec QR code à afficher au boulodrome',
      '« Je joue » ne montre que sa partie et sa convocation ; « je consulte » montre tout',
      'Notifications push de convocation, même application fermée',
      'Auto-déclaration des scores : une équipe déclare, l’adversaire confirme',
    ],
  },
  {
    icone: Printer,
    titre: 'Tout ce qui s’imprime',
    points: [
      'Feuilles de poules officielles, tickets de parties à distribuer',
      'Liste des inscrits, liste des capitaines',
      'Tableaux et résultats',
      'Répartition des indemnités',
    ],
  },
  {
    icone: Medal,
    titre: 'Concours fédéraux',
    points: [
      'Contrôle des licences, dépôt équipe par équipe',
      'Critères d’âge, de sexe et de classification, catégories fédérales',
      'Championnat des clubs : les cinq compétitions, contrôle des mutés et des joueurs hors Union européenne (manuel §3.E)',
      'Feuille de match remplie dans l’application, signée au doigt par les deux capitaines, avec empreinte du contenu signé',
      'Échange des compositions entre les deux clubs par QR code',
      'Retour au comité : courriel préparé, feuille exportable en fichier autonome',
    ],
  },
  {
    icone: FolderOpen,
    titre: 'La saison du club',
    points: [
      'Palmarès du club et classement des clubs',
      'Catégories et vue « journée » : plusieurs concours le même jour, rangés',
      'Archivage (manuel §3.F.3) : un concours rangé sort de la liste courante sans être perdu',
      'Fractionnement multisite (manuel §3.B.10.D) : un concours réparti sur plusieurs boulodromes',
      'Tir de précision : séries de 20 boules, 100 points maximum, classement à la volée',
      'Sauvegarde et réimport d’un concours en fichier (manuel §3.F.2)',
    ],
  },
  {
    icone: Users,
    titre: 'À plusieurs, sur plusieurs appareils',
    points: [
      'Codes d’invitation (7 jours) pour rejoindre le club',
      'Même compte sur l’ordinateur de la table de marque et la tablette du terrain',
      'Synchronisation dans les deux sens, avec compteur de ce qui reste en attente',
      'Chaque organisation a ses concours, ses utilisateurs et son journal de modifications',
    ],
  },
  {
    icone: GraduationCap,
    titre: 'Prise en main',
    points: [
      'Création guidée en trois étapes, formules décrites en langage de joueur',
      'Bandeau « prochaine étape » : chaque concours dit où il en est et ce qui vient',
      'Assistant intégré : une vingtaine de guides pas-à-pas, qui accompagne au lieu de cataloguer',
      'Parcours guidés interactifs : l’application fait faire, elle ne raconte pas',
      'Concours d’exemple pour s’entraîner sans risque',
      'Pop-up « Nouveautés » après une mise à jour, version affichée en pied de page',
    ],
  },
];

/** Questions qu’un club se pose avant d’essayer. */
const FAQ: { q: string; a: string }[] = [
  {
    q: 'Faut-il créer un compte pour essayer ?',
    a: 'Non. Vos concours restent alors sur l’appareil, et vous pourrez les rattacher à un compte plus tard.',
  },
  {
    q: 'Où sont mes données ?',
    a: 'Sur l’appareil, ce qui permet de travailler sans réseau. Avec un compte club, elles sont aussi copiées sur le serveur : perdre une tablette ne perd pas le concours.',
  },
  {
    q: 'Faut-il installer un logiciel ?',
    a: 'Non, un navigateur suffit. Sur téléphone et tablette, vous pouvez l’ajouter à l’écran d’accueil.',
  },
  {
    q: 'Peut-on tenir la table à plusieurs ?',
    a: 'Oui. Un code d’invitation fait rejoindre le club, et chaque appareil voit les mêmes concours.',
  },
  {
    q: 'Et si une équipe se désiste après le tirage ?',
    a: 'Vous déclarez le forfait, et le tirage ne bouge pas.',
  },
  {
    q: 'Est-ce un logiciel officiel de la FFPJP ?',
    a: 'Non. Il applique les règles du manuel de l’arbitrage et des concours, mais il est indépendant de la fédération.',
  },
];

/** « 2026-07-29 » → « 29 juillet 2026 », et la date brute si elle est illisible. */
function dateLongue(iso: string): string {
  const d = new Date(iso);
  if (Number.isNaN(d.getTime())) return iso;
  return d.toLocaleDateString('fr-FR', { day: 'numeric', month: 'long', year: 'numeric' });
}

/** Capture d'écran : version ordinateur, et version mobile sous 780 px. */
function Capture({
  nom,
  largeur,
  hauteur,
  largeurMobile,
  hauteurMobile,
  alt,
}: {
  nom: string;
  largeur: number;
  hauteur: number;
  largeurMobile: number;
  hauteurMobile: number;
  alt: string;
}) {
  return (
    <picture>
      <source
        media="(max-width: 780px)"
        srcSet={`/vitrine/${nom}-mobile.webp`}
        width={largeurMobile}
        height={hauteurMobile}
      />
      <img
        src={`/vitrine/${nom}.webp`}
        width={largeur}
        height={hauteur}
        loading="lazy"
        decoding="async"
        alt={alt}
      />
    </picture>
  );
}

/**
 * Page vitrine servie aux visiteurs.
 *
 * Elle vit hors du `Layout` applicatif (pas d’en-tête de synchronisation, pas
 * d’assistant) et porte sa propre en-tête.
 */
export function LandingPage() {
  const [anime] = useState(animationsPossibles);
  useRevelation(anime);

  return (
    <div className={anime ? 'lp lp-anime' : 'lp'}>
      <header className="lp-header">
        <div className="lp-header-inner">
          <span className="lp-brand">
            <LogoTreizero />
            <BouleLogo />
          </span>
          <nav className="lp-nav" aria-label="Sections de la page">
            <a href="#fonctionnalites">Fonctionnalités</a>
            <a href="#hors-ligne">Hors ligne</a>
            <a href="#questions">Questions</a>
            <a href="#evolution">Nouveautés</a>
          </nav>
          <div className="lp-header-cta">
            <a className="btn btn-sm" href="/login">
              Se connecter
            </a>
            <a className="btn btn-primary btn-sm" href="/login?mode=inscription">
              Créer un compte
            </a>
          </div>
        </div>
      </header>

      <main>
        <section className="lp-hero">
          <div className="lp-container lp-hero-inner">
            <div className="lp-hero-texte">
              <h1>Vos concours de pétanque, même sans réseau.</h1>
              <p className="lp-lead">De l’inscription au palmarès, au boulodrome.</p>
              <div className="lp-cta">
                {/* L'essai d'abord : la démonstration convainc mieux qu'un formulaire,
                    et les concours créés en invité se rattachent ensuite au compte. */}
                <a className="btn btn-primary lp-btn-lg lp-btn-but" href="/demo">
                  Essayer la démo
                </a>
                <a className="btn lp-btn-lg" href="/login?mode=inscription">
                  Créer un compte club
                </a>
              </div>
              <p className="lp-cta-note">La démo s’ouvre sans compte ni installation.</p>
            </div>
            <TerrainAccueil />
          </div>
        </section>

        <section className="lp-section" id="poule">
          <div className="lp-container">
            <h2>Vous donnez le gagnant, la poule se construit</h2>
            <PouleAJouer />
          </div>
        </section>

        <section className="lp-section lp-section-blanche" id="fonctionnalites">
          <div className="lp-container">
            <h2>Quatre gestes, du matin au palmarès</h2>
            <ol className="lp-gestes" data-revele>
              {GESTES.map((g, i) => (
                <li key={g.titre} className="lp-geste">
                  <g.dessin />
                  <div>
                    <h3>{g.titre}</h3>
                    <p>{g.texte}</p>
                  </div>
                  {i < GESTES.length - 1 && <DemiPortee />}
                </li>
              ))}
            </ol>

            {/* L'inventaire reste complet — une vitrine qui en montre le tiers
                laisse croire à un logiciel trois fois plus petit — mais il ne
                s'impose plus à qui veut seulement savoir si c'est simple. */}
            <details className="lp-inventaire">
              <summary>
                <span>
                  Tout ce que l’application sait faire
                  <small>
                    {FAMILLES.reduce((n, f) => n + f.points.length, 0)} fonctions, avec les
                    références au manuel de l’arbitrage
                  </small>
                </span>
              </summary>
              <ul className="lp-familles">
                {FAMILLES.map((f) => (
                  <li key={f.titre} className="lp-famille">
                    <f.icone className="lp-famille-icone" aria-hidden strokeWidth={1.75} />
                    <h3>{f.titre}</h3>
                    <ul>
                      {f.points.map((point) => (
                        <li key={point}>{point}</li>
                      ))}
                    </ul>
                  </li>
                ))}
              </ul>
            </details>
          </div>
        </section>

        <section className="lp-section" id="hors-ligne">
          <div className="lp-container">
            <h2>Pas de réseau au boulodrome ? Continuez.</h2>
            <p className="lp-section-lead">
              Tout s’enregistre sur l’appareil, et part tout seul au retour du réseau.
            </p>
            <SchemaHorsLigne />
          </div>
        </section>

        <section className="lp-section lp-section-blanche" id="ecrans">
          <div className="lp-container">
            <h2>La table saisit, les joueurs regardent</h2>
            <div className="lp-ecrans">
              <figure>
                <div className="lp-shot">
                  <Capture
                    nom="tableau"
                    largeur={1280}
                    hauteur={760}
                    largeurMobile={390}
                    hauteurMobile={844}
                    alt="Le tableau final d’un concours en doublettes : demi-finales et
                      finale avec les scores, et le vainqueur annoncé en tête."
                  />
                </div>
                <figcaption>À la table de marque</figcaption>
              </figure>
              <figure>
                <div className="lp-shot lp-shot-nuit">
                  <Capture
                    nom="affichage"
                    largeur={1200}
                    hauteur={659}
                    largeurMobile={390}
                    hauteurMobile={844}
                    alt="La page d’affichage sur fond sombre : le vainqueur, puis les
                      tableaux du concours principal et de la consolante, en grand."
                  />
                </div>
                <figcaption>Sur l’écran du club</figcaption>
              </figure>
            </div>
          </div>
        </section>

        <section className="lp-section" id="usages">
          <div className="lp-container lp-usages">
            <div>
              <h2>Amical ou officiel, un seul réglage</h2>
              <p className="lp-section-lead">
                Le mode fédéral ajoute ce qu’un concours officiel demande. Sans lui, ces
                écrans disparaissent.
              </p>
            </div>
            <div className="lp-cercles">
              <div className="lp-cercle">
                <h3>Concours amical</h3>
                <ul>
                  {TOUJOURS.map((t) => (
                    <li key={t}>{t}</li>
                  ))}
                </ul>
              </div>
              <h3>Concours officiel</h3>
              <ul>
                {FEDERAL.map((t) => (
                  <li key={t}>{t}</li>
                ))}
              </ul>
            </div>
          </div>
        </section>

        <section className="lp-section lp-section-blanche" id="questions">
          <div className="lp-container lp-reponses">
            <div>
              <h2>Questions</h2>
              <div className="lp-plis">
                {FAQ.map((item) => (
                  <details key={item.q}>
                    <summary>{item.q}</summary>
                    <p>{item.a}</p>
                  </details>
                ))}
              </div>
            </div>

            <div id="evolution">
              <h2>Nouveautés</h2>
              <div className="lp-plis">
                {/* Le journal est celui de l'application, qui en garde l'historique
                    complet : ici, les trois dernières versions suffisent. */}
                {JOURNAL.slice(0, 3).map((entree) => (
                  <details key={entree.version}>
                    <summary>
                      <span>
                        Version {entree.version}
                        <small>{dateLongue(entree.date)}</small>
                      </span>
                    </summary>
                    <ul>
                      {entree.items.map((item) => (
                        <li key={item.titre}>
                          <strong>{item.titre}</strong>
                          <p>{item.texte}</p>
                        </li>
                      ))}
                    </ul>
                  </details>
                ))}
              </div>
              <h3 className="lp-chantier-titre">En chantier</h3>
              <ul className="lp-chantier">
                {ROADMAP.map((c) => (
                  <li key={c.titre}>
                    <Icone de={c.icone} />
                    <a href={lienIssue(c.issue)} target="_blank" rel="noreferrer noopener">
                      {c.titre}
                    </a>
                  </li>
                ))}
              </ul>
            </div>
          </div>
        </section>

        <section className="lp-final">
          <div className="lp-container">
            <h2>À vous de lancer</h2>
            <div className="lp-cta">
              <a className="btn btn-primary lp-btn-lg lp-btn-but" href="/demo">
                Essayer la démo
              </a>
              <a className="btn lp-btn-lg" href="/login?mode=inscription">
                Créer un compte club
              </a>
            </div>
          </div>
        </section>
      </main>

      <footer className="lp-footer">
        <div className="lp-container lp-footer-inner">
          <span className="lp-brand lp-brand-footer">
            <LogoTreizero />
          </span>
          <p className="lp-footer-note">
            Application indépendante, ni éditée ni validée par la FFPJP. Les marques et
            logos fédéraux appartiennent à leurs titulaires.
          </p>
          <nav className="lp-footer-links" aria-label="Liens">
            <a href="/login">Se connecter</a>
            <a href="/login?mode=inscription">Créer un compte club</a>
            <a href="/demo">Essayer la démo</a>
            <a href="/confidentialite">Confidentialité</a>
            <a href="/mentions-legales">Mentions légales</a>
          </nav>
        </div>
      </footer>
    </div>
  );
}
