import { ArrowDownUp, Check, Maximize, Trophy } from 'lucide-react';
import { useMemo, useState } from 'react';
import { Link, useParams } from 'react-router-dom';
import type { Concours, Match, Poule, Team } from '@shared';
import { pouleOutcome, classementRondes, rondesTirees, winnerOf } from '@shared';
import { useConcours, useMatches, usePoules, useTeams } from '../db/hooks';
import { useDefilementAuto } from '../lib/defilement';
import { formateurTerrain, type LibelleTerrain } from '../lib/terrain';
import { BracketView } from './tabs/BracketTab';
import { SideLabel } from './tabs/RondesTab';
import { StandingsTable } from '../components/StandingsTable';
import { AnnoncesParties } from '../components/AnnoncesParties';
import { teamDisplayName } from '../components/TeamLabel';
import { TirRanking } from '../components/TirRanking';
import {
  POULE_SLOT_LABELS,
  formatDateFr,
  isRondesMode,
  isTirMode,
  statusLabel,
} from '../lib/labels';

/**
 * Mode affichage public (TV / vidéoprojecteur) : lecture seule,
 * grandes polices, mise à jour automatique via la base locale.
 */
export function DisplayPage() {
  const { id } = useParams<{ id: string }>();
  const concours = useConcours(id);
  const teams = useTeams(id) ?? [];
  const poules = usePoules(id) ?? [];
  const matches = useMatches(id) ?? [];
  const teamsById = useMemo(() => new Map(teams.map((t) => [t.id, t])), [teams]);
  // Un seul formateur pour tout l'écran : les jeux se désignent comme le
  // concours le demande, par numéro ou par lettre peinte au sol.
  const terrain = formateurTerrain(concours ?? {});
  // Éteint d'office pour qui a demandé moins de mouvement ; le bouton reste.
  const [defile, setDefile] = useState(
    () => !window.matchMedia('(prefers-reduced-motion: reduce)').matches,
  );
  const depasse = useDefilementAuto(defile);

  if (!concours) {
    return (
      <div className="display-page">
        <p>
          Concours introuvable. <Link to="/">Retour</Link>
        </p>
      </div>
    );
  }

  const principal = matches.filter((m) => m.stage === 'principal');
  const consolante = matches.filter((m) => m.stage === 'consolante');
  const maxRound = principal.length
    ? Math.max(...principal.map((m) => m.round))
    : 0;
  const finale = principal.find((m) => m.round === maxRound && m.position === 0);
  const champion = winnerOf(finale);
  const championTeam = champion ? teamsById.get(champion) : undefined;

  return (
    <div className="display-page">
      <header className="display-head">
        <h1>{concours.name}</h1>
        <p>
          {formatDateFr(concours.date)}
          {concours.lieu ? ` · ${concours.lieu}` : ''} ·{' '}
          {statusLabel(concours.mode, concours.status)}
        </p>
        <div className="display-controls no-print">
          <button
            className="btn btn-ghost btn-sm"
            onClick={() => {
              void document.documentElement.requestFullscreen?.();
            }}
          >
            <Maximize className="ic" aria-hidden /> Plein écran
          </button>
          {depasse && (
            <button
              className="btn btn-ghost btn-sm"
              aria-pressed={defile}
              onClick={() => setDefile(!defile)}
            >
              <ArrowDownUp className="ic" aria-hidden />{' '}
              {defile ? 'Arrêter le défilement' : 'Défiler tout seul'}
            </button>
          )}
          <Link className="btn btn-ghost btn-sm" to={`/concours/${concours.id}`}>
            ← Gestion
          </Link>
        </div>
        <AnnoncesParties concours={concours} teams={teams} poules={poules} matches={matches} />
      </header>

      {championTeam && (
        <div className="champion-banner display-champion">
          <Trophy className="ic" aria-hidden /> Vainqueur : n°{championTeam.number} {teamDisplayName(championTeam)}
        </div>
      )}

      {concours.status === 'inscriptions' && (
        <section>
          <h2 className="display-section-title">
            Équipes inscrites ({teams.length})
          </h2>
          <div className="display-teams">
            {teams.map((t) => (
              <div key={t.id} className="display-team">
                <span className="team-number">{t.number}</span> {teamDisplayName(t)}
                {t.club && <span className="team-club"> {t.club}</span>}
              </div>
            ))}
          </div>
        </section>
      )}

      {concours.status === 'poules' && (
        <DisplayPoules poules={poules} matches={matches} teamsById={teamsById} terrain={terrain} />
      )}

      {isRondesMode(concours.mode) &&
        (concours.status === 'rondes' || concours.status === 'termine') && (
          <DisplayRondes concours={concours} matches={matches} teams={teams} teamsById={teamsById} />
        )}

      {isTirMode(concours.mode) &&
        (concours.status === 'rondes' || concours.status === 'termine') && (
          <section>
            <h2 className="display-section-title">Classement du tir</h2>
            <TirRanking teams={teams} matches={matches} teamsById={teamsById} limit={15} />
          </section>
        )}

      {!isRondesMode(concours.mode) && (concours.status === 'tableau' || concours.status === 'termine') && (
        <>
          <section>
            <h2 className="display-section-title">Concours principal</h2>
            <BracketView
              concours={concours}
              stageMatches={principal}
              allMatches={matches}
              teamsById={teamsById}
              locked
              compact
            />
          </section>
          {consolante.length > 0 && (
            <section>
              <h2 className="display-section-title">Consolante</h2>
              <BracketView
                concours={concours}
                stageMatches={consolante}
                allMatches={matches}
                teamsById={teamsById}
                locked
                compact
              />
            </section>
          )}
        </>
      )}
    </div>
  );
}

function DisplayRondes({
  concours,
  matches,
  teams,
  teamsById,
}: {
  concours: Concours;
  matches: Match[];
  teams: Team[];
  teamsById: Map<string, Team>;
}) {
  const rondeMs = matches.filter((m) => m.stage === 'ronde');
  const tirees = rondesTirees(rondeMs);
  if (tirees === 0) return null;
  // Un championnat a tout son calendrier dès le départ : on montre la ronde qui
  // se joue, pas la dernière.
  const aJouer =
    concours.mode === 'championnat'
      ? Math.min(...rondeMs.filter((m) => !m.done).map((m) => m.round), tirees - 1)
      : tirees - 1;
  const current = rondeMs
    .filter((m) => m.round === aJouer)
    .sort((a, b) => a.position - b.position);
  const standings = classementRondes(concours, teams, rondeMs);
  const terrain = formateurTerrain(concours);

  return (
    <div className="display-rondes">
      <section>
        <h2 className="display-section-title">
          Ronde {aJouer + 1}
          {concours.mode === 'championnat'
            ? ` / ${tirees}`
            : concours.nbRondes
              ? ` / ${concours.nbRondes}`
              : ''}
        </h2>
        <div className="display-poule">
          <ul>
            {current.map((m) => (
              <li key={m.id}>
                <span className="display-slot">
                  {m.terrain ? `Terrain ${terrain(m.terrain)}` : `Partie ${m.position + 1}`}
                </span>
                <span className="display-match">
                  <span className={m.done && (m.scoreA ?? 0) > (m.scoreB ?? 0) ? 'winner' : ''}>
                    <SideLabel match={m} side="A" teamsById={teamsById} />
                  </span>
                  <span className="display-score">
                    {m.done ? `${m.scoreA} – ${m.scoreB}` : 'vs'}
                  </span>
                  <span className={m.done && (m.scoreB ?? 0) > (m.scoreA ?? 0) ? 'winner' : ''}>
                    <SideLabel match={m} side="B" teamsById={teamsById} />
                  </span>
                </span>
              </li>
            ))}
          </ul>
        </div>
      </section>
      <section>
        <h2 className="display-section-title">Classement</h2>
        <StandingsTable standings={standings} teamsById={teamsById} limit={12} compact />
      </section>
    </div>
  );
}

function DisplayPoules({
  poules,
  matches,
  teamsById,
  terrain,
}: {
  poules: Poule[];
  matches: Match[];
  teamsById: Map<string, Team>;
  /** Désigne un terrain comme le concours le demande — « 5 » ou « D ». */
  terrain: LibelleTerrain;
}) {
  return (
    <div className="display-poules">
      {poules.map((poule) => {
        const pm = matches
          .filter((m) => m.pouleId === poule.id)
          .sort((a, b) => a.position - b.position);
        const outcome = pouleOutcome(poule, pm);
        return (
          <section key={poule.id} className="display-poule">
            <h3>
              Poule {poule.index}
              {poule.terrain ? ` — T${terrain(poule.terrain)}` : ''}
              {outcome.complete && <>{''} <Check className="ic" aria-hidden /></>}
            </h3>
            <ul>
              {pm.map((m) => {
                const a = m.teamAId ? teamsById.get(m.teamAId) : undefined;
                const b = m.teamBId ? teamsById.get(m.teamBId) : undefined;
                return (
                  <li key={m.id}>
                    <span className="display-slot">
                      {POULE_SLOT_LABELS[m.pouleSlot ?? ''] ?? ''}
                      {m.terrain ? ` · T${terrain(m.terrain)}` : ''}
                    </span>
                    <span className="display-match">
                      <span className={m.done && winnerOf(m) === m.teamAId ? 'winner' : ''}>
                        {a ? `${a.number} ${teamDisplayName(a)}` : m.teamBId ? '…' : '…'}
                      </span>
                      <span className="display-score">
                        {m.done ? `${m.scoreA} – ${m.scoreB}` : 'vs'}
                      </span>
                      <span className={m.done && winnerOf(m) === m.teamBId ? 'winner' : ''}>
                        {b ? `${b.number} ${teamDisplayName(b)}` : '…'}
                      </span>
                    </span>
                  </li>
                );
              })}
            </ul>
          </section>
        );
      })}
    </div>
  );
}
