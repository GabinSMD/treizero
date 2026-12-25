import { Bell, Check, CircleCheck, Clock, Hourglass, Megaphone, PenLine, Target, TriangleAlert, Trophy, Tv } from 'lucide-react';
import { useCallback, useEffect, useMemo, useState, type FormEvent } from 'react';
import { useParams } from 'react-router-dom';
import type { Concours, Match, PhotoConcours, Poule, Team } from '@shared';
import { TAILLE_FORMATION, libelleTerrain, EMPLACEMENTS_PHOTO, photoEntete, evolutionEnTexte, photosPubliables, pouleOutcome, classementRondes, rondesTirees, winnerOf } from '@shared';
import { formateurTerrain } from '../lib/terrain';
import { matchLabel, pendingMatchesForTeam, sideName, teamSideInMatch } from '../lib/matchLabel';
import {
  followedTeams,
  pushSupported,
  subscribeForRegistration,
  subscribeForTeams,
} from '../lib/push';
import { BracketView } from './tabs/BracketTab';
import { SideLabel } from './tabs/RondesTab';
import { StandingsTable } from '../components/StandingsTable';
import { TeamLabel, teamDisplayName } from '../components/TeamLabel';
import { TirRanking } from '../components/TirRanking';
import {
  FORMAT_LABELS,
  MODE_LABELS,
  POULE_SLOT_LABELS,
  formatDateFr,
  isIndividualMode,
  isRondesMode,
  isTirMode,
  statusLabel,
  formatLabel,
  modeLabel,
} from '../lib/labels';

interface PublicDeclaration {
  matchId: string;
  side: 'A' | 'B';
  scoreA: number;
  scoreB: number;
  createdAt: string;
}

interface PublicData {
  concours: Concours;
  teams: Team[];
  poules: Poule[];
  matches: Match[];
  /** Photos du podium (manuel §3.D.1.B.5.5), déjà filtrées par le serveur. */
  photos?: PhotoConcours[];
  declarations: PublicDeclaration[];
  generatedAt: string;
}

type PublicMode = 'choose' | 'play' | 'watch';

/**
 * Page publique (QR code) avec deux parcours :
 *  - « Je joue » : on saisit son numéro d'équipe et on ne voit que ce qui
 *    la concerne (sa partie, sa déclaration de score, ses notifications) ;
 *  - « Je consulte » : l'affichage complet des résultats.
 * Aucune authentification ; rafraîchissement automatique.
 */
export function PublicPage() {
  const { token } = useParams<{ token: string }>();
  const [data, setData] = useState<PublicData | null>(null);
  const [error, setError] = useState<string | null>(null);
  /** Le lien n'existe plus. Sinon, l'échec est passager et on réessaie. */
  const [perdu, setPerdu] = useState(false);
  const [updatedAt, setUpdatedAt] = useState<string | null>(null);
  const [mode, setMode] = useState<PublicMode>(
    () => (localStorage.getItem(`petanque.pubmode.${token}`) as PublicMode) || 'choose',
  );
  const [teamNumber, setTeamNumber] = useState(
    () => localStorage.getItem(`petanque.pubteam.${token}`) || '',
  );

  const chooseMode = (m: PublicMode) => {
    setMode(m);
    localStorage.setItem(`petanque.pubmode.${token}`, m);
  };
  const changeTeamNumber = (n: string) => {
    setTeamNumber(n);
    localStorage.setItem(`petanque.pubteam.${token}`, n);
  };

  const load = useCallback(async () => {
    try {
      const res = await fetch(`/api/public/${token}`);
      if (!res.ok) {
        const body = (await res.json().catch(() => null)) as { error?: string } | null;
        setPerdu(res.status === 404 || res.status === 400);
        throw new Error(body?.error ?? `Erreur ${res.status}`);
      }
      setPerdu(false);
      const payload = (await res.json()) as PublicData;
      setData(payload);
      setError(null);
      setUpdatedAt(new Date().toLocaleTimeString('fr-FR'));
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Erreur réseau');
    }
  }, [token]);

  useEffect(() => {
    void load();
    const timer = window.setInterval(
      () => document.visibilityState === 'visible' && void load(),
      15_000,
    );
    const onVisible = () => document.visibilityState === 'visible' && void load();
    document.addEventListener('visibilitychange', onVisible);
    return () => {
      window.clearInterval(timer);
      document.removeEventListener('visibilitychange', onVisible);
    };
  }, [load]);

  const teamsById = useMemo(
    () => new Map((data?.teams ?? []).map((t) => [t.id, t])),
    [data?.teams],
  );

  if (error && !data) {
    return (
      <div className="public-page">
        <p className="empty-state">
          {perdu
            ? 'Ce lien n\'existe plus. Demandez le nouveau à l\'organisateur.'
            : 'Les résultats ne se chargent pas pour l\'instant. Nouvel essai dans quelques secondes…'}
        </p>
      </div>
    );
  }
  if (!data) {
    return (
      <div className="public-page">
        <p className="empty-state">Chargement des résultats…</p>
      </div>
    );
  }

  const { concours, matches } = data;
  const banniere = photoEntete(data.photos ?? []);
  const principal = matches.filter((m) => m.stage === 'principal');
  const maxRound = principal.length ? Math.max(...principal.map((m) => m.round)) : 0;
  const finale = principal.find((m) => m.round === maxRound && m.position === 0);
  const champion = winnerOf(finale);
  const championTeam = champion ? teamsById.get(champion) : undefined;

  return (
    <div className="public-page">
      {/* Bannière en tête de page (manuel, paramétrage FTP : « Photo Haut de
          Page »). Comme les photos du podium, elle ne s'affiche qu'avec un accord
          constaté — `photoEntete` applique les mêmes quatre garde-fous, et un
          serveur d'une autre version pourrait ne pas les appliquer. */}
      {banniere && (
        <img
          className="public-banniere"
          src={banniere.image}
          alt=""
          loading="lazy"
        />
      )}
      <header className="public-head">
        <h1>{concours.name}</h1>
        <p className="concours-meta">
          {formatDateFr(concours.date)}
          {concours.lieu ? ` · ${concours.lieu}` : ''} · {FORMAT_LABELS[concours.format]} ·{' '}
          {modeLabel(concours.mode)}
        </p>
        <p className="public-status">
          <span className={`status-chip status-${concours.status}`}>
            {statusLabel(concours.mode, concours.status)}
          </span>
          {updatedAt && (
            <span className="public-updated">
              Actualisé à {updatedAt}
              {error ? ' (nouvel essai en cours)' : ''}
            </span>
          )}
        </p>
      </header>

      {championTeam && (
        <div className="champion-banner">
          <Trophy className="ic" aria-hidden /> Vainqueur :{' '}
          <strong>
            n°{championTeam.number} {teamDisplayName(championTeam)}
          </strong>
        </div>
      )}

      {token && <MesPreInscriptions token={token} />}

      {concours.status === 'inscriptions' && token && (
        <RegisterCard concours={concours} token={token} />
      )}

      {mode !== 'choose' && (
        <div className="public-modeswitch no-print">
          <button
            className={mode === 'play' ? 'active' : ''}
            onClick={() => chooseMode('play')}
          >
            <Target className="ic" aria-hidden /> Je joue
          </button>
          <button
            className={mode === 'watch' ? 'active' : ''}
            onClick={() => chooseMode('watch')}
          >
            <Tv className="ic" aria-hidden /> Je consulte
          </button>
        </div>
      )}

      {mode === 'choose' && (
        <div className="public-chooser">
          <p>Que souhaitez-vous faire ?</p>
          <button className="public-choice" onClick={() => chooseMode('play')}>
            <span className="public-choice-emoji"><Target className="ic" aria-hidden /></span>
            <span>
              <strong>Je joue</strong>
              <small>Ma partie, déclarer mon score, être prévenu·e</small>
            </span>
          </button>
          <button className="public-choice" onClick={() => chooseMode('watch')}>
            <span className="public-choice-emoji"><Tv className="ic" aria-hidden /></span>
            <span>
              <strong>Je consulte</strong>
              <small>Tous les résultats en direct</small>
            </span>
          </button>
        </div>
      )}

      {mode === 'play' && token && (
        <PlayerPanel
          data={data}
          token={token}
          teamsById={teamsById}
          teamNumber={teamNumber}
          onChangeTeam={changeTeamNumber}
          onDeclared={load}
          onWatch={() => chooseMode('watch')}
        />
      )}

      {mode === 'watch' && <ResultsView data={data} teamsById={teamsById} />}

      <footer className="public-footer">Résultats en direct — Treizéro</footer>
    </div>
  );
}

/* ------------------------------------------------------------------ */
/* Pré-inscription en ligne                                            */
/* ------------------------------------------------------------------ */

/** Pré-inscription envoyée depuis ce téléphone, suivie sur la page publique. */
interface PreInscriptionSuivie {
  id: string;
  nom: string;
  /** Notifications demandées pour cette pré-inscription. */
  notif?: boolean;
}

const cleSuivi = (token: string) => `petanque.preinscriptions.${token}`;

function preInscriptionsSuivies(token: string): PreInscriptionSuivie[] {
  try {
    const raw = localStorage.getItem(cleSuivi(token));
    return raw ? (JSON.parse(raw) as PreInscriptionSuivie[]) : [];
  } catch {
    return [];
  }
}

function enregistrerSuivi(token: string, liste: PreInscriptionSuivie[]): void {
  try {
    localStorage.setItem(cleSuivi(token), JSON.stringify(liste));
    window.dispatchEvent(new Event('petanque-preinscriptions'));
  } catch {
    // stockage indisponible (navigation privée) : pas de suivi
  }
}

function suivrePreInscription(token: string, p: PreInscriptionSuivie): void {
  enregistrerSuivi(token, [...preInscriptionsSuivies(token).filter((x) => x.id !== p.id), p]);
}

interface EtatSuivi {
  etat: 'a_valider' | 'liste_attente' | 'validee' | 'close' | 'refusee';
  rang?: number;
  /** Dossard, une fois l'équipe créée. */
  numero?: number;
}

/**
 * Où en sont les pré-inscriptions envoyées depuis ce téléphone (#196) : à
 * valider, en liste d'attente avec leur rang, validées, ou liste close au
 * tirage.
 */
function MesPreInscriptions({ token }: { token: string }) {
  const [suivies, setSuivies] = useState<PreInscriptionSuivie[]>(() =>
    preInscriptionsSuivies(token),
  );
  const [etats, setEtats] = useState<Record<string, EtatSuivi>>({});

  const refresh = useCallback(async () => {
    const liste = preInscriptionsSuivies(token);
    setSuivies(liste);
    const suivantes: Record<string, EtatSuivi> = {};
    const disparues: string[] = [];
    for (const p of liste) {
      try {
        const res = await fetch(`/api/public/${token}/registrations/${p.id}`);
        if (res.status === 404) disparues.push(p.id);
        else if (res.ok) suivantes[p.id] = (await res.json()) as EtatSuivi;
      } catch {
        // hors ligne : on réessaiera
      }
    }
    // Inconnue du serveur (concours supprimé, ancienne demande) : plus rien à suivre.
    if (disparues.length > 0) {
      enregistrerSuivi(token, liste.filter((p) => !disparues.includes(p.id)));
    }
    setEtats(suivantes);
  }, [token]);

  useEffect(() => {
    void refresh();
    const timer = window.setInterval(() => void refresh(), 30_000);
    const onChange = () => void refresh();
    window.addEventListener('petanque-preinscriptions', onChange);
    return () => {
      window.clearInterval(timer);
      window.removeEventListener('petanque-preinscriptions', onChange);
    };
  }, [refresh]);

  const visibles = suivies.flatMap((p) => {
    const e = etats[p.id];
    return e ? [{ p, e }] : [];
  });
  if (visibles.length === 0) return null;

  return (
    <section className="result-section declare-card">
      <h2>
        <Hourglass className="ic" aria-hidden /> Mes pré-inscriptions
      </h2>
      <ul className="mes-preinscriptions">
        {visibles.map(({ p, e }) => {
          return (
            <li key={p.id}>
              <strong>{p.nom}</strong>
              {e.etat === 'a_valider' && (
                <span className="hint"> — en attente de validation par l'organisateur.</span>
              )}
              {e.etat === 'validee' && (
                <span className="notify-on">
                  {' '}
                  — inscription validée
                  {e.numero !== undefined && (
                    <>
                      , vous êtes l'<strong>équipe n°{e.numero}</strong>
                    </>
                  )}
                  .
                </span>
              )}
              {e.etat === 'refusee' && (
                <span className="hint"> — pré-inscription refusée par l'organisateur.</span>
              )}
              {e.etat === 'close' && (
                <span className="hint">
                  {' '}
                  — liste d'attente close : le tirage a eu lieu et aucune place ne vous a été
                  attribuée.
                </span>
              )}
              {e.etat === 'liste_attente' && (
                <>
                  <span>
                    {' '}
                    — concours complet, <strong>liste d'attente n°{e.rang}</strong>.
                  </span>
                  <NotifyWaitlistButton
                    token={token}
                    suivie={p}
                    onDone={() => suivrePreInscription(token, { ...p, notif: true })}
                  />
                </>
              )}
            </li>
          );
        })}
      </ul>
    </section>
  );
}

function NotifyWaitlistButton({
  token,
  suivie,
  onDone,
}: {
  token: string;
  suivie: PreInscriptionSuivie;
  onDone: () => void;
}) {
  const [busy, setBusy] = useState(false);
  const [msg, setMsg] = useState<string | null>(null);

  if (suivie.notif) {
    return (
      <p className="notify-on">
        <Bell className="ic" aria-hidden /> Vous serez prévenu·e si une place se libère.
      </p>
    );
  }
  if (!pushSupported()) {
    return (
      <p className="hint">
        <Bell className="ic" aria-hidden /> Ce navigateur ne gère pas les notifications : revenez sur
        cette page pour suivre votre rang.
      </p>
    );
  }

  return (
    <div className="notify-box">
      <button
        className="btn btn-primary btn-sm"
        disabled={busy}
        onClick={async () => {
          setBusy(true);
          setMsg(null);
          const res = await subscribeForRegistration(token, suivie.id);
          setBusy(false);
          if (res.ok) onDone();
          else setMsg(res.reason);
        }}
      >
        <Bell className="ic" aria-hidden /> Être prévenu·e si une place se libère
      </button>
      {msg && <p className="hint">{msg}</p>}
    </div>
  );
}

function RegisterCard({ concours, token }: { concours: Concours; token: string }) {
  const individual = isIndividualMode(concours.mode);
  const nbPlayers = individual ? 1 : TAILLE_FORMATION[concours.format];
  const [names, setNames] = useState<string[]>(Array(nbPlayers).fill(''));
  const [licences, setLicences] = useState<string[]>(Array(nbPlayers).fill(''));
  const [club, setClub] = useState('');
  const [done, setDone] = useState<{ etat: string; rang?: number } | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [busy, setBusy] = useState(false);

  const submit = async (e: FormEvent) => {
    e.preventDefault();
    const players = names
      .map((n, i) => ({ name: n.trim(), licence: licences[i]?.trim() || undefined }))
      .filter((p) => p.name.length > 0);
    if (players.length === 0) return;
    setBusy(true);
    setError(null);
    try {
      const res = await fetch(`/api/public/${token}/register`, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ players, club: club.trim() || undefined }),
      });
      if (!res.ok) {
        const body = (await res.json().catch(() => null)) as { error?: string } | null;
        throw new Error(body?.error ?? `Erreur ${res.status}`);
      }
      const body = (await res.json()) as { id?: string; etat?: string; rang?: number };
      if (body.id) {
        suivrePreInscription(token, { id: body.id, nom: players.map((p) => p.name).join(' – ') });
      }
      setDone({ etat: body.etat ?? 'a_valider', rang: body.rang });
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Envoi impossible');
    } finally {
      setBusy(false);
    }
  };

  if (done) {
    return (
      <section className="result-section declare-card">
        <h2><CircleCheck className="ic" aria-hidden /> Pré-inscription envoyée</h2>
        {done.etat === 'liste_attente' ? (
          <p className="hint">
            Le concours est complet : votre {individual ? 'inscription' : 'équipe'} est{' '}
            <strong>en liste d'attente{done.rang ? `, n°${done.rang}` : ''}</strong>. Votre rang
            s'affiche en haut de cette page
            {pushSupported() && ' ; vous pouvez demander à être prévenu·e si une place se libère'}.
          </p>
        ) : (
          <p className="hint">
            Votre demande est en attente de validation par l'organisateur. Merci !
          </p>
        )}
        <button
          className="btn btn-ghost btn-sm"
          onClick={() => {
            setDone(null);
            setNames(Array(nbPlayers).fill(''));
            setLicences(Array(nbPlayers).fill(''));
            setClub('');
          }}
        >
          Inscrire une autre {individual ? 'personne' : 'équipe'}
        </button>
      </section>
    );
  }

  return (
    <section className="result-section declare-card">
      <h2><PenLine className="ic" aria-hidden /> Je m'inscris au concours</h2>
      <p className="hint">
        {individual ? 'Inscrivez-vous' : `Formez votre ${formatLabel(concours.format).toLowerCase()}`}{' '}
        — l'organisateur validera votre demande.
      </p>
      <form className="declare-form" onSubmit={(e) => void submit(e)}>
        {Array.from({ length: nbPlayers }, (_, i) => (
          <div key={i} className="register-player">
            <input
              value={names[i] ?? ''}
              onChange={(e) => setNames(names.map((n, j) => (j === i ? e.target.value : n)))}
              placeholder={
                individual
                  ? 'Votre nom'
                  : i === 0
                    ? 'Joueur 1'
                    : `Joueur ${i + 1} (facultatif pour l\'instant)`
              }
              required={i === 0}
            />
            <input
              value={licences[i] ?? ''}
              onChange={(e) => setLicences(licences.map((l, j) => (j === i ? e.target.value : l)))}
              placeholder="N° licence (facultatif)"
            />
          </div>
        ))}
        <input value={club} onChange={(e) => setClub(e.target.value)} placeholder="Club" />
        <p className="hint">
          Ces informations sont transmises à l'organisateur.{' '}
          <a href="/confidentialite">Confidentialité</a>
        </p>
        {error && <p className="form-error">{error}</p>}
        <button className="btn btn-primary" disabled={busy}>
          Envoyer ma pré-inscription
        </button>
      </form>
    </section>
  );
}

/* ------------------------------------------------------------------ */
/* Parcours « Je joue »                                                */
/* ------------------------------------------------------------------ */

function PlayerPanel({
  data,
  token,
  teamsById,
  teamNumber,
  onChangeTeam,
  onDeclared,
  onWatch,
}: {
  data: PublicData;
  token: string;
  teamsById: Map<string, Team>;
  teamNumber: string;
  onChangeTeam: (n: string) => void;
  onDeclared: () => void | Promise<void>;
  onWatch: () => void;
}) {
  const [input, setInput] = useState(teamNumber);
  const byNumber = useMemo(() => new Map(data.teams.map((t) => [t.number, t])), [data.teams]);

  const num = teamNumber.trim() === '' ? null : Number(teamNumber);
  const team = num !== null && Number.isInteger(num) ? byNumber.get(num) : undefined;

  // Étape 1 : saisir son numéro d'équipe.
  if (!team) {
    return (
      <section className="result-section player-ask">
        <h2><Target className="ic" aria-hidden /> Votre numéro d'équipe</h2>
        <p className="hint">Il figure sur votre ticket / dossard.</p>
        <form
          className="player-ask-form"
          onSubmit={(e) => {
            e.preventDefault();
            onChangeTeam(input.trim());
          }}
        >
          <input
            type="number"
            inputMode="numeric"
            min={1}
            value={input}
            onChange={(e) => setInput(e.target.value)}
            placeholder="ex. 47"
            autoFocus
          />
          <button className="btn btn-primary">Valider</button>
        </form>
        {teamNumber && !team && <p className="form-error">Aucune équipe n°{teamNumber}.</p>}
        <button className="btn btn-ghost btn-block" onClick={onWatch}>
          <Tv className="ic" aria-hidden /> ou consulter tous les résultats
        </button>
      </section>
    );
  }

  const pending = pendingMatchesForTeam(team.id, data.matches);

  return (
    <>
      <section className="result-section player-me">
        <div className="player-me-head">
          <div>
            <span className="team-number">{team.number}</span>{' '}
            <strong>{teamDisplayName(team)}</strong>
            {team.club && <span className="team-club"> {team.club}</span>}
          </div>
          <button className="btn btn-ghost btn-sm" onClick={() => onChangeTeam('')}>
            Changer
          </button>
        </div>
        <NotifyButton token={token} teamNumber={team.number} />
      </section>

      {pending.length === 0 ? (
        <section className="result-section">
          <p className="player-idle">
            <Clock className="ic" aria-hidden /> Aucune partie à jouer pour l'instant.
            <br />
            {pushSupported()
              ? 'Activez les notifications ci-dessus : vous serez prévenu·e dès votre prochaine convocation (barrage, tour suivant…).'
              : 'Revenez consulter régulièrement votre prochaine convocation.'}
          </p>
        </section>
      ) : (
        pending.map((m) => (
          <MyMatchDeclare
            key={m.id}
            data={data}
            token={token}
            match={m}
            team={team}
            teamsById={teamsById}
            onDeclared={onDeclared}
          />
        ))
      )}

      <button className="btn btn-ghost btn-block no-print" onClick={onWatch}>
        <Tv className="ic" aria-hidden /> Voir tous les résultats
      </button>
    </>
  );
}

function NotifyButton({ token, teamNumber }: { token: string; teamNumber: number }) {
  const [state, setState] = useState<'idle' | 'busy' | 'done' | 'error'>(
    followedTeams(token).includes(teamNumber) ? 'done' : 'idle',
  );
  const [msg, setMsg] = useState<string | null>(null);

  if (!pushSupported()) {
    return (
      <p className="hint">
        <Bell className="ic" aria-hidden /> Les notifications ne sont pas gérées par ce navigateur (essayez Chrome, ou
        installez l'application).
      </p>
    );
  }

  if (state === 'done') {
    return <p className="notify-on"><Bell className="ic" aria-hidden /> Notifications activées pour cette équipe.</p>;
  }

  return (
    <div className="notify-box">
      <button
        className="btn btn-primary btn-sm"
        disabled={state === 'busy'}
        onClick={async () => {
          setState('busy');
          setMsg(null);
          const res = await subscribeForTeams(token, [teamNumber]);
          if (res.ok) {
            setState('done');
          } else {
            setState('error');
            setMsg(res.reason);
          }
        }}
      >
        {state === 'busy' ? '…' : <><Bell className="ic" aria-hidden /> {'Être prévenu·e quand je suis appelé·e'}</>}
      </button>
      {msg && <p className="hint">{msg}</p>}
    </div>
  );
}

function MyMatchDeclare({
  data,
  token,
  match,
  team,
  teamsById,
  onDeclared,
}: {
  data: PublicData;
  token: string;
  match: Match;
  team: Team;
  teamsById: Map<string, Team>;
  onDeclared: () => void | Promise<void>;
}) {
  const terrain = formateurTerrain(data.concours);
  const side = teamSideInMatch(match, team.id)!;
  const [sa, setSa] = useState('');
  const [sb, setSb] = useState('');
  const [busy, setBusy] = useState(false);
  const [message, setMessage] = useState<string | null>(null);
  const [error, setError] = useState<string | null>(null);

  const decls = data.declarations.filter((d) => d.matchId === match.id);
  const mine = decls.find((d) => d.side === side);
  const other = decls.find((d) => d.side !== side);
  const agreement = mine && other && mine.scoreA === other.scoreA && mine.scoreB === other.scoreB;

  const submit = async (e: FormEvent) => {
    e.preventDefault();
    setBusy(true);
    setError(null);
    setMessage(null);
    try {
      const res = await fetch(`/api/public/${token}/declarations`, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ matchId: match.id, side, scoreA: Number(sa), scoreB: Number(sb) }),
      });
      const body = (await res.json()) as { error?: string; agreement?: boolean };
      if (!res.ok) throw new Error(body.error ?? `Erreur ${res.status}`);
      setMessage(
        body.agreement
          ? 'Score confirmé par les deux équipes — la table de marque va le valider.'
          : 'Déclaration envoyée — en attente de la confirmation de l\'équipe adverse.',
      );
      await onDeclared();
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Envoi impossible');
    } finally {
      setBusy(false);
    }
  };

  return (
    <section className="result-section declare-card">
      <h2><Megaphone className="ic" aria-hidden /> Votre partie</h2>
      <p className="declare-picked">
        <strong>{matchLabel(match, data.poules, data.matches)}</strong>
        {match.terrain ? ` · Terrain ${terrain(match.terrain)}` : ''}
        <br />
        {sideName(match, 'A', teamsById)} <em>contre</em> {sideName(match, 'B', teamsById)}
      </p>
      <form className="declare-form" onSubmit={(e) => void submit(e)}>
        <p className="hint">Votre partie est finie ? Déclarez le score :</p>
        <div className="declare-scores">
          <label className={side === 'A' ? 'declare-mine' : ''}>
            {sideName(match, 'A', teamsById)}
            {side === 'A' && ' (vous)'}
            <input
              type="number"
              inputMode="numeric"
              min={0}
              max={30}
              value={sa}
              onChange={(e) => setSa(e.target.value)}
              required
            />
          </label>
          <span className="score-sep">–</span>
          <label className={side === 'B' ? 'declare-mine' : ''}>
            {sideName(match, 'B', teamsById)}
            {side === 'B' && ' (vous)'}
            <input
              type="number"
              inputMode="numeric"
              min={0}
              max={30}
              value={sb}
              onChange={(e) => setSb(e.target.value)}
              required
            />
          </label>
        </div>
        <button className="btn btn-primary" disabled={busy}>
          Envoyer la déclaration
        </button>
      </form>
      {message && <p className="import-message">{message}</p>}
      {error && <p className="form-error">{error}</p>}
      {(mine || other) && (
        <p className="declare-state">
          {mine ? `Vous : ${mine.scoreA}–${mine.scoreB}` : 'Vous : pas encore'} ·{' '}
          {other ? `Adverse : ${other.scoreA}–${other.scoreB}` : 'Adverse : en attente'} —{' '}
          {agreement ? (
            <span className="tag tag-ok"><Check className="ic" aria-hidden /> concordant</span>
          ) : mine && other ? (
            <span className="tag tag-danger"><TriangleAlert className="ic" aria-hidden /> divergent</span>
          ) : (
            <span className="tag tag-info"><Hourglass className="ic" aria-hidden /> en attente</span>
          )}
        </p>
      )}
    </section>
  );
}

/* ------------------------------------------------------------------ */
/* Parcours « Je consulte » — affichage complet                        */
/* ------------------------------------------------------------------ */

function ResultsView({
  data,
  teamsById,
}: {
  data: PublicData;
  teamsById: Map<string, Team>;
}) {
  const { concours, poules, matches } = data;
  const principal = matches.filter((m) => m.stage === 'principal');
  const consolante = matches.filter((m) => m.stage === 'consolante');
  const rondes = isRondesMode(concours.mode);
  const terrain = formateurTerrain(concours);

  /**
   * Photos du podium : le serveur ne renvoie que celles dont l'accord est
   * constaté, et `photosPubliables` reprend le tri et le plafond de poids — un
   * serveur d'une autre version pourrait ne pas les appliquer.
   */
  const photos = photosPubliables(data.photos ?? []);

  return (
    <>
      {photos.length > 0 && (
        <section className="result-section">
          <h2>Podium</h2>
          <ul className="public-photos">
            {photos.map((p) => (
              <li key={p.id}>
                <img
                  src={p.image}
                  alt={EMPLACEMENTS_PHOTO.find((e) => e.id === p.emplacement)?.label ?? 'Podium'}
                  loading="lazy"
                />
                <span>{EMPLACEMENTS_PHOTO.find((e) => e.id === p.emplacement)?.label}</span>
              </li>
            ))}
          </ul>
        </section>
      )}
      {concours.status === 'inscriptions' && (
        <section className="result-section">
          <h2>Équipes inscrites ({data.teams.length})</h2>
          <ul className="public-teams">
            {[...data.teams]
              .sort((a, b) => a.number - b.number)
              .map((t) => (
                <li key={t.id}>
                  <TeamLabel team={t} />
                </li>
              ))}
          </ul>
        </section>
      )}

      {poules.length > 0 && (
        <section className="result-section">
          <h2>Poules</h2>
          <div className="public-poules">
            {[...poules]
              .sort((a, b) => a.index - b.index)
              .map((poule) => {
                const pm = matches
                  .filter((m) => m.pouleId === poule.id)
                  .sort((a, b) => a.position - b.position);
                const outcome = pouleOutcome(poule, pm);
                return (
                  <div key={poule.id} className="public-poule">
                    <h3>
                      Poule {poule.index}
                      {poule.terrain ? ` · T${terrain(poule.terrain)}` : ''}
                      {outcome.complete && <>{''} <Check className="ic" aria-hidden /></>}
                    </h3>
                    <ul>
                      {pm.map((m) => (
                        <li key={m.id}>
                          <span className="public-slot">
                            {POULE_SLOT_LABELS[m.pouleSlot ?? ''] ?? ''}
                          </span>
                          <span className="public-match">
                            <TeamLabel
                              team={m.teamAId ? teamsById.get(m.teamAId) : null}
                              compact
                            />
                            <strong className="public-score">
                              {m.done ? `${m.scoreA}–${m.scoreB}` : '·'}
                            </strong>
                            {/* « Evolution du Score » : la page publiée du manuel
                                la porte, et c'est ce qui permet de suivre une
                                partie qui n'est pas finie. */}
                            {m.menes && m.menes.length > 0 && (
                              <span className="public-evolution" title="Evolution du score">
                                {evolutionEnTexte(m.menes)}
                              </span>
                            )}
                            <TeamLabel
                              team={m.teamBId ? teamsById.get(m.teamBId) : null}
                              compact
                            />
                          </span>
                        </li>
                      ))}
                    </ul>
                  </div>
                );
              })}
          </div>
        </section>
      )}

      {principal.length > 0 && (
        <section className="result-section">
          <h2>Concours principal</h2>
          <BracketView
            concours={concours}
            stageMatches={principal}
            allMatches={matches}
            teamsById={teamsById}
            locked
            compact
          />
        </section>
      )}

      {consolante.length > 0 && (
        <section className="result-section">
          <h2>Consolante</h2>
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

      {isTirMode(concours.mode) && matches.some((m) => m.stage === 'ronde') && (
        <section className="result-section">
          <h2>Classement du tir de précision</h2>
          <TirRanking teams={data.teams} matches={matches} teamsById={teamsById} />
        </section>
      )}

      {rondes && matches.some((m) => m.stage === 'ronde') && (
        <>
          <section className="result-section">
            <h2>Ronde {rondesTirees(matches.filter((m) => m.stage === 'ronde'))}</h2>
            <ul className="public-ronde">
              {matches
                .filter(
                  (m) =>
                    m.stage === 'ronde' &&
                    m.round === rondesTirees(matches.filter((x) => x.stage === 'ronde')) - 1,
                )
                .sort((a, b) => a.position - b.position)
                .map((m) => (
                  <li key={m.id}>
                    <span className="public-match">
                      <SideLabel match={m} side="A" teamsById={teamsById} avecEcart />
                      <strong className="public-score">
                        {m.done ? `${m.scoreA}–${m.scoreB}` : 'vs'}
                      </strong>
                      <SideLabel match={m} side="B" teamsById={teamsById} avecEcart />
                    </span>
                    {m.terrain && (
                      <span className="public-slot">
                        T{libelleTerrain(m.terrain, concours.libelleTerrains, concours.decalageTerrain)}
                      </span>
                    )}
                  </li>
                ))}
            </ul>
          </section>
          <section className="result-section">
            <h2>Classement</h2>
            <StandingsTable
              standings={classementRondes(data.concours, data.teams, matches)}
              teamsById={teamsById}
              compact
            />
          </section>
        </>
      )}
    </>
  );
}
