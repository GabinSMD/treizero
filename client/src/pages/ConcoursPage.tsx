import { Icone } from '../components/Icone';
import { Crosshair, Dices, Ellipsis, Flag, IdCard, LayoutGrid, Link2, ListOrdered, PartyPopper, PenLine, Printer, RefreshCw, Settings, Target, Timer, TriangleAlert, Trophy, Tv, Users, type LucideIcon } from 'lucide-react';
import { useState } from 'react';
import { Link, useNavigate, useParams } from 'react-router-dom';
import type { Concours, ConcoursStatus, Match, Poule, Team } from '@shared';
import {
  aDesCriteresLicence,
  designationCategorie,
  pouleOutcome,
  pouleSizes,
  rondesTirees,
  seriesTirees,
  winnerOf,
} from '@shared';
import { updateConcours } from '../db/actions';
import { useConcours, useMatches, usePoules, useTeams } from '../db/hooks';
import { ConcoursForm } from '../components/ConcoursForm';
import { LienMultisite } from '../components/LienMultisite';
import { DossardsEnDouble } from '../components/DossardsEnDouble';
import { PretPourDemain } from '../components/PretPourDemain';
import { AvertissementPreInscriptions } from '../components/RegistrationsPanel';
import { DeclarationsWatch } from '../components/DeclarationsWatch';
import { Modal } from '../components/Modal';
import { QuickScore } from '../components/QuickScore';
import { RoundTimer } from '../components/RoundTimer';
import { ShareModal } from '../components/ShareModal';
import { MenuPlus, MenuPlusItem } from '../components/MenuPlus';
import { useTelephone } from '../lib/ecran';
import { useCallNotifier } from '../lib/notifier';
import {
  DISCIPLINE_LABELS,
  FORMAT_LABELS,
  MODE_LABELS,
  entrantWord,
  formatDateFr,
  isIndividualMode,
  isRondesMode,
  isTirMode,
  statusLabel,
  formatLabel,
  modeLabel,
} from '../lib/labels';
import { FrontiereErreur } from '../components/FrontiereErreur';
import { TeamsTab } from './tabs/TeamsTab';
import { LicencesTab } from './tabs/LicencesTab';
import { PoulesTab } from './tabs/PoulesTab';
import { BracketTab } from './tabs/BracketTab';
import { RondesTab } from './tabs/RondesTab';
import { TirTab } from './tabs/TirTab';
import { TerrainsTab } from './tabs/TerrainsTab';
import { ResultsTab } from './tabs/ResultsTab';

const DEFAULT_TAB: Record<ConcoursStatus, string> = {
  inscriptions: 'equipes',
  poules: 'poules',
  tableau: 'tableau',
  rondes: 'rondes',
  termine: 'resultats',
};

/** Ramène l'onglet actif dans la partie visible de la barre d'onglets. */
function garderOngletVisible(el: HTMLButtonElement | null) {
  const barre = el?.parentElement;
  if (!el || !barre) return;
  const gauche = el.offsetLeft - barre.offsetLeft;
  const droite = gauche + el.offsetWidth;
  if (gauche < barre.scrollLeft) barre.scrollLeft = gauche - 8;
  else if (droite > barre.scrollLeft + barre.clientWidth) {
    barre.scrollLeft = droite - barre.clientWidth + 8;
  }
}

export function ConcoursPage() {
  const { id, tab } = useParams<{ id: string; tab?: string }>();
  const navigate = useNavigate();
  const concours = useConcours(id);
  const teams = useTeams(id);
  const poules = usePoules(id);
  const matches = useMatches(id);
  const [editing, setEditing] = useState(false);
  const [sharing, setSharing] = useState(false);
  const telephone = useTelephone();
  useCallNotifier(concours, teams ?? [], poules ?? [], matches ?? []);

  if (!concours) {
    return (
      <div className="page">
        <p className="empty-state">
          Concours introuvable (ou pas encore synchronisé). <Link to="/">← Retour</Link>
        </p>
      </div>
    );
  }

  const rondesMode = isRondesMode(concours.mode);
  const tirMode = isTirMode(concours.mode);
  const controleLicences = aDesCriteresLicence(concours);
  const tabs: {
    key: string;
    icon: LucideIcon;
    label: string;
    /** Libellé de la barre du bas, sur téléphone : un seul mot. */
    court?: string;
    compte?: number;
  }[] = [
    {
      key: 'equipes',
      icon: Users,
      label: `${
        tirMode ? 'Tireurs' : isIndividualMode(concours.mode) ? 'Participants' : 'Équipes'
      } (${teams?.length ?? 0})`,
      court: tirMode ? 'Tireurs' : isIndividualMode(concours.mode) ? 'Joueurs' : 'Équipes',
      compte: teams?.length ?? 0,
    },
    ...(concours.mode === 'poules' ? [{ key: 'poules', icon: Dices, label: 'Poules' }] : []),
    ...(tirMode
      ? [{ key: 'series', icon: Target, label: 'Séries' }]
      : rondesMode
        ? [
            { key: 'rondes', icon: RefreshCw, label: 'Rondes' },
            // Les phases finales d'un concours en rondes (manuel §3.D.15) :
            // l'onglet n'apparaît que quand le tableau existe.
            ...((matches ?? []).some((m) => m.stage !== 'ronde')
              ? [{ key: 'tableau', icon: Trophy, label: 'Phases finales', court: 'Finales' }]
              : []),
          ]
        : [{ key: 'tableau', icon: Trophy, label: 'Tableau' }]),
    // Le dépôt des licences n'a de sens qu'avec des critères fédéraux : un
    // concours de club n'a rien à contrôler.
    ...(controleLicences ? [{ key: 'licences', icon: IdCard, label: 'Licences' }] : []),
    ...(!tirMode && concours.status !== 'inscriptions' && concours.planTerrains !== false
      ? [{ key: 'terrains', icon: LayoutGrid, label: 'Terrains' }]
      : []),
    { key: 'resultats', icon: ListOrdered, label: 'Résultats' },
  ];
  const fallbackTab =
    tirMode && concours.status === 'rondes' ? 'series' : DEFAULT_TAB[concours.status];
  const active = tabs.some((t) => t.key === tab) ? tab! : fallbackTab;

  return (
    <div className="page">
      <div className="concours-head no-print">
        <div>
          <h1>{concours.name}</h1>
          <p className="concours-meta">
            {formatDateFr(concours.date)}
            {concours.lieu ? ` · ${concours.lieu}` : ''}
            {concours.discipline === 'jeu_provencal'
              ? ` · ${DISCIPLINE_LABELS.jeu_provencal}`
              : ''}
            {designationCategorie(concours) ? ` · ${designationCategorie(concours)}` : ''}
            {!tirMode && ` · ${formatLabel(concours.format)}`} · {modeLabel(concours.mode)}
            {concours.consolante ? ' · Consolante' : ''}
            {!tirMode && ` · Parties en ${concours.scoreMax} pts`}
            {concours.tempsLimite ? ` · Temps limité ${concours.tempsLimite} min` : ''}
          </p>
          <LienMultisite concours={concours} />
        </div>
        <div className="concours-actions">
          <span className={`status-chip status-${concours.status}`}>
            {statusLabel(concours.mode, concours.status)}
          </span>
          {telephone ? (
            // Sur téléphone, quatre boutons prenaient deux lignes avant même la
            // première partie : on les range dans un seul menu.
            <MenuPlus
              libelle="Actions"
              icone={<Ellipsis className="ic" aria-hidden />}
              ariaLabel="Actions du concours"
              className="concours-menu"
            >
              <MenuPlusItem
                tour="params"
                icone={<Settings className="ic" aria-hidden />}
                titre="Paramètres"
                detail="Nom, date, terrains, points, consolante."
                onClick={() => setEditing(true)}
              />
              <MenuPlusItem
                tour="affichage"
                icone={<Tv className="ic" aria-hidden />}
                titre="Affichage public"
                detail="Pour une TV ou un vidéoprojecteur, dans un nouvel onglet."
                onClick={() =>
                  window.open(`/concours/${concours.id}/affichage`, '_blank', 'noopener')
                }
              />
              <MenuPlusItem
                tour="share"
                icone={<Link2 className="ic" aria-hidden />}
                titre="Partager"
                detail="Lien et QR code pour que les joueurs suivent le concours."
                onClick={() => setSharing(true)}
              />
              <MenuPlusItem
                tour="imprimer"
                icone={<Printer className="ic" aria-hidden />}
                titre="Imprimer"
                detail="L'écran affiché, mis en page pour le papier."
                onClick={() => window.print()}
              />
            </MenuPlus>
          ) : (
            <>
              <button
                className="btn btn-ghost btn-sm"
                data-tour="params"
                onClick={() => setEditing(true)}
              >
                <Settings className="ic" aria-hidden /> Paramètres
              </button>
              <a
                className="btn btn-ghost btn-sm"
                data-tour="affichage"
                href={`/concours/${concours.id}/affichage`}
                target="_blank"
                rel="noreferrer"
                title="Affichage public (TV / vidéoprojecteur)"
              >
                <Tv className="ic" aria-hidden /> Affichage
              </a>
              <button
                className="btn btn-ghost btn-sm"
                data-tour="share"
                onClick={() => setSharing(true)}
              >
                <Link2 className="ic" aria-hidden /> Partager
              </button>
              <button
                className="btn btn-ghost btn-sm"
                data-tour="imprimer"
                onClick={() => window.print()}
              >
                <Printer className="ic" aria-hidden /> Imprimer
              </button>
            </>
          )}
        </div>
      </div>

      {concours.tempsLimite && concours.status !== 'inscriptions' && concours.status !== 'termine' && (
        <RoundTimer concoursId={concours.id} minutes={concours.tempsLimite} />
      )}

      <NextStepBanner
        concours={concours}
        teams={teams ?? []}
        poules={poules ?? []}
        matches={matches ?? []}
        activeTab={active}
        onGo={(tab) => navigate(`/concours/${concours.id}/${tab}`, { replace: true })}
      />

      <DossardsEnDouble concours={concours} teams={teams ?? []} />

      <PretPourDemain
        concours={concours}
        teams={teams ?? []}
        onParametres={() => setEditing(true)}
      />

      {active !== 'equipes' && (
        <AvertissementPreInscriptions
          concours={concours}
          onGo={() => navigate(`/concours/${concours.id}/equipes`, { replace: true })}
        />
      )}

      <DeclarationsWatch
        concours={concours}
        teams={teams ?? []}
        poules={poules ?? []}
        matches={matches ?? []}
      />

      {concours.status !== 'termine' && !tirMode && (
        <QuickScore
          concours={concours}
          teams={teams ?? []}
          poules={poules ?? []}
          matches={matches ?? []}
        />
      )}

      {/* Sur téléphone, la barre d'onglets se fixe en bas de l'écran : tous les
          onglets restent visibles et à portée du pouce, quel que soit le
          défilement. Ailleurs, elle reste sous l'en-tête. */}
      <nav
        className={telephone ? 'tabs tabs-concours tabs-bas no-print' : 'tabs tabs-concours no-print'}
        data-tour="tabs"
        aria-label="Étapes du concours"
      >
        {tabs.map((t) => (
          <button
            key={t.key}
            className={active === t.key ? 'tab active' : 'tab'}
            aria-current={active === t.key ? 'page' : undefined}
            aria-label={telephone && t.court ? t.label : undefined}
            // La barre du haut défile : l'onglet ouvert doit rester en vue,
            // sinon on ne sait plus où l'on est. On ne touche qu'au défilement
            // horizontal de la barre — jamais à celui de la page.
            ref={active === t.key && !telephone ? garderOngletVisible : undefined}
            data-tour={`tab-${t.key}`}
            onClick={() => navigate(`/concours/${concours.id}/${t.key}`, { replace: true })}
          >
            <t.icon className="tab-icon" aria-hidden strokeWidth={2} />
            {telephone ? (
              <span className="tab-court">
                {t.court ?? t.label}
                {t.compte !== undefined && (
                  <span className="tab-compte" aria-hidden>
                    {t.compte}
                  </span>
                )}
              </span>
            ) : (
              t.label
            )}
          </button>
        ))}
      </nav>

      <div className="print-title print-only">
        <h1>{concours.name}</h1>
        <p>
          {formatDateFr(concours.date)}
          {concours.lieu ? ` · ${concours.lieu}` : ''} · {formatLabel(concours.format)}
        </p>
      </div>

      {/* Un onglet en échec ne doit pas emporter la barre d'onglets : la clé
          remet la frontière à zéro quand on change d'onglet, donc en changer
          suffit à continuer le concours. */}
      <FrontiereErreur key={active} portee="onglet">
        {active === 'equipes' && (
          <TeamsTab concours={concours} teams={teams ?? []} poules={poules ?? []} />
        )}
        {active === 'licences' && <LicencesTab concours={concours} teams={teams ?? []} />}
        {active === 'poules' && (
          <PoulesTab concours={concours} teams={teams ?? []} poules={poules ?? []} matches={matches ?? []} />
        )}
        {active === 'rondes' && (
          <RondesTab concours={concours} teams={teams ?? []} matches={matches ?? []} />
        )}
        {active === 'series' && (
          <TirTab concours={concours} teams={teams ?? []} matches={matches ?? []} />
        )}
        {active === 'terrains' && (
          <TerrainsTab
            concours={concours}
            teams={teams ?? []}
            poules={poules ?? []}
            matches={matches ?? []}
          />
        )}
        {active === 'tableau' && (
          <BracketTab concours={concours} teams={teams ?? []} matches={matches ?? []} poules={poules ?? []} />
        )}
        {active === 'resultats' && (
          <ResultsTab concours={concours} teams={teams ?? []} poules={poules ?? []} matches={matches ?? []} />
        )}
      </FrontiereErreur>

      {sharing && <ShareModal concours={concours} onClose={() => setSharing(false)} />}

      {editing && (
        <Modal title="Paramètres du concours" onClose={() => setEditing(false)}>
          <ConcoursForm
            initial={concours}
            lockStructure={concours.status !== 'inscriptions'}
            onCancel={() => setEditing(false)}
            onSubmit={async (input) => {
              await updateConcours({ ...concours, ...input });
              setEditing(false);
            }}
          />
        </Modal>
      )}
    </div>
  );
}

interface NextStep {
  icon: LucideIcon;
  text: string;
  /** Onglet où se joue la prochaine action. */
  tab?: string;
}

function nextStepOf(
  concours: Concours,
  teams: Team[],
  poules: Poule[],
  matches: Match[],
): NextStep {
  const active = teams.filter((t) => !t.forfait).length;

  if (isTirMode(concours.mode)) {
    if (concours.status === 'inscriptions') {
      return active < 1
        ? { icon: PenLine, text: 'Inscrivez vos tireurs.', tab: 'equipes' }
        : {
            icon: Crosshair,
            text: `${active} tireur${active > 1 ? 's' : ''} prêt${active > 1 ? 's' : ''} : ouvrez la série 1 !`,
            tab: 'series',
          };
    }
    if (concours.status === 'rondes') {
      const serieMs = matches.filter((m) => m.stage === 'ronde');
      const pending = serieMs.filter((m) => !m.done).length;
      const series = seriesTirees(serieMs);
      const planned = concours.nbRondes ?? 2;
      if (pending > 0) {
        return {
          icon: Timer,
          text: `Saisissez les scores : ${pending} feuille${pending > 1 ? 's' : ''} de tir restante${pending > 1 ? 's' : ''} (série ${series}).`,
          tab: 'series',
        };
      }
      if (series < planned) {
        return {
          icon: Crosshair,
          text: `Série ${series} complète : ouvrez la série ${series + 1}.`,
          tab: 'series',
        };
      }
      return {
        icon: Flag,
        text: 'Toutes les séries sont tirées : clôturez le concours.',
        tab: 'series',
      };
    }
  }

  if (isRondesMode(concours.mode)) {
    const word = entrantWord(concours.mode, active > 1);
    if (concours.status === 'inscriptions') {
      if (active < 2) {
        return {
          icon: PenLine,
          text: `Inscrivez vos ${entrantWord(concours.mode, true)} (2 minimum).`,
          tab: 'equipes',
        };
      }
      return {
        icon: Dices,
        text:
          concours.mode === 'championnat'
            ? `${active} ${word} : générez le calendrier !`
            : `${active} ${word} prêt${isIndividualMode(concours.mode) ? 's' : 'es'} : tirez la ronde 1 !`,
        tab: 'rondes',
      };
    }
    if (concours.status === 'rondes') {
      const rondeMs = matches.filter((m) => m.stage === 'ronde');
      const tirees = rondesTirees(rondeMs);
      const pending = rondeMs.filter((m) => !m.done).length;
      const planned =
        concours.mode === 'championnat' ? tirees : (concours.nbRondes ?? 4);
      if (pending > 0) {
        return {
          icon: Timer,
          text: `Saisissez les scores : ${pending} partie${pending > 1 ? 's' : ''} restante${pending > 1 ? 's' : ''}.`,
          tab: 'rondes',
        };
      }
      if (tirees < planned) {
        return {
          icon: Dices,
          text: `Ronde ${tirees} terminée : tirez la ronde ${tirees + 1}.`,
          tab: 'rondes',
        };
      }
      return {
        icon: Flag,
        text: 'Toutes les rondes sont jouées : clôturez le concours (onglet Rondes).',
        tab: 'rondes',
      };
    }
  }

  if (concours.status === 'inscriptions') {
    if (concours.mode === 'poules') {
      if (active < 4) {
        return {
          icon: PenLine,
          text: `Inscrivez vos équipes (${active}/4 minimum pour des poules).`,
          tab: 'equipes',
        };
      }
      if (!pouleSizes(active)) {
        return {
          icon: TriangleAlert,
          text: `${active} équipes ne se répartissent pas en poules — inscrivez-en une de plus (ou retirez-en une).`,
          tab: 'equipes',
        };
      }
      return {
        icon: Dices,
        text: `${active} équipes prêtes : place au tirage des poules !`,
        tab: 'poules',
      };
    }
    return active < 2
      ? { icon: PenLine, text: 'Inscrivez au moins 2 équipes.', tab: 'equipes' }
      : { icon: Dices, text: `${active} équipes prêtes : tirez le tableau !`, tab: 'tableau' };
  }

  if (concours.status === 'poules') {
    const pouleMatches = matches.filter((m) => m.stage === 'poule');
    const remaining = pouleMatches.filter((m) => !m.done).length;
    if (remaining > 0) {
      return {
        icon: Timer,
        text: `Saisissez les scores : ${remaining} partie${remaining > 1 ? 's' : ''} de poule restante${remaining > 1 ? 's' : ''}.`,
        tab: 'poules',
      };
    }
    const complete = poules.every((p) =>
      pouleOutcome(p, pouleMatches.filter((m) => m.pouleId === p.id)).complete,
    );
    if (complete) {
      // Le tableau se remplit au fil des poules : il peut être fini avant elles.
      const principal = matches.filter((m) => m.stage === 'principal');
      const dernier = Math.max(0, ...principal.map((m) => m.round));
      if (winnerOf(principal.find((m) => m.round === dernier && m.position === 0))) {
        return {
          icon: Trophy,
          text: 'La finale est jouée ! Clôturez le concours pour figer le palmarès.',
          tab: 'tableau',
        };
      }
      return {
        icon: Flag,
        text: 'Toutes les poules sont terminées : générez le tableau final.',
        tab: 'poules',
      };
    }
  }

  if (concours.status === 'tableau') {
    const bracket = matches.filter((m) => m.stage !== 'poule');
    const playable = bracket.filter((m) => !m.done && m.teamAId && m.teamBId).length;
    const maxRound = bracket.length
      ? Math.max(...bracket.filter((m) => m.stage === 'principal').map((m) => m.round))
      : 0;
    const finale = bracket.find(
      (m) => m.stage === 'principal' && m.round === maxRound && m.position === 0,
    );
    if (winnerOf(finale)) {
      return {
        icon: Trophy,
        text: 'La finale est jouée ! Clôturez le concours pour figer le palmarès.',
        tab: 'tableau',
      };
    }
    return {
      icon: Timer,
      text: `Tableau en cours : ${playable} partie${playable > 1 ? 's' : ''} à saisir.`,
      tab: 'tableau',
    };
  }

  return {
    icon: PartyPopper,
    text: 'Concours terminé — consultez le palmarès ou imprimez les résultats.',
    tab: 'resultats',
  };
}

const TAB_NAMES: Record<string, string> = {
  equipes: 'Équipes',
  poules: 'Poules',
  tableau: 'Tableau',
  rondes: 'Rondes',
  series: 'Séries',
  terrains: 'Terrains',
  licences: 'Licences',
  resultats: 'Résultats',
};

function NextStepBanner({
  concours,
  teams,
  poules,
  matches,
  activeTab,
  onGo,
}: {
  concours: Concours;
  teams: Team[];
  poules: Poule[];
  matches: Match[];
  activeTab: string;
  onGo: (tab: string) => void;
}) {
  const step = nextStepOf(concours, teams, poules, matches);
  return (
    <div className="next-step no-print" data-tour="next-step">
      <span className="next-step-icon">
        <Icone de={step.icon} />
      </span>
      <span className="next-step-text">{step.text}</span>
      {step.tab && step.tab !== activeTab && (
        <button className="btn btn-sm next-step-go" onClick={() => onGo(step.tab!)}>
          <span className="masque-telephone">Aller à l'onglet </span>
          {TAB_NAMES[step.tab] ?? step.tab} →
        </button>
      )}
    </div>
  );
}
