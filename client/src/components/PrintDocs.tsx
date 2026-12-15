/**
 * Documents imprimables du manuel « Gestion Concours » : listes d'inscrits et
 * de capitaines (§3.B.9.A et B), bilan des paiements (§3.B.9.D), résultats
 * pour la presse (§3.D.1.B.4.6), impression des absents (§3.D.1.B.4.7),
 * graphique du tableau (§3.D.1.B.4.4), fiches de jeu (§3.D.1.B.4.2) et bilan
 * de validité des inscriptions avant tirage (§3.B.6).
 *
 * `PrintPage` porte l'enveloppe (en-tête, barre d'outils, lancement de
 * l'impression) ; ici on ne fait que la mise en page de chaque document.
 */
import { Fragment, useMemo } from 'react';
import type { BilanAvantTirage, Concours, Licencie, Match, Poule, Team } from '@shared';
import {
  bilanMises,
  formatEuros,
  miseEquipe,
  syntheseNonPaye,
  dureeMinutes,
  libelleComites,
  etatMise,
  libelleClubs,
  partiesLancees,
  presseSections,
  trierEquipes,
  type BilanCaisse,
  type FicheDeJeu,
  type PresseSection,
  type TriEquipes,
} from '@shared';
import { matchLabel, sideName } from '../lib/matchLabel';
import { ANOMALIE_EQUIPE_LABELS, ANOMALIE_LABELS, ETAT_MISE_LABELS } from '../lib/labels';
import type { LibelleTerrain } from '../lib/terrain';

const maj = (s: string): string => s.toLocaleUpperCase('fr-FR');

/** Une ligne joueur à la manière fédérale : licence, NOM, (club). */
function LigneJoueur({ team, index }: { team: Team; index: number }) {
  const p = team.players[index];
  if (!p) return null;
  return (
    <div className="presse-joueur">
      {p.licence && <span className="presse-licence">{p.licence}</span>}{' '}
      <span className="presse-nom">{maj(p.name)}</span>
      {(p.club ?? team.club) && <span className="presse-club"> ({p.club ?? team.club})</span>}
    </div>
  );
}

function BlocEquipe({ team, perdant }: { team: Team | null; perdant: boolean }) {
  if (!team) return <div className="presse-equipe">—</div>;
  return (
    <div className={perdant ? 'presse-equipe presse-elimine' : 'presse-equipe'}>
      <span className="presse-dossard">n°{team.number}</span>
      {team.players.map((_, i) => (
        <LigneJoueur key={i} team={team} index={i} />
      ))}
    </div>
  );
}

/* ------------------------------------------------------------------ */
/* Listes d'engagés                                                    */
/* ------------------------------------------------------------------ */

export function ListeEngages({
  teams,
  tri,
  capitainesSeulement,
}: {
  teams: Team[];
  tri: TriEquipes;
  /** Liste des capitaines : une ligne par équipe, le premier joueur. */
  capitainesSeulement: boolean;
}) {
  const ordonnees = trierEquipes(teams, tri);
  /**
   * Le manuel groupe sa liste de ligue par comité, mais son écran de tri n'offre
   * que trois options — Numérotation, Nom, Club (p.50). Si la liste de la p.51
   * paraît groupée, c'est que les **dossards** ont été attribués comité par comité.
   * On affiche donc la colonne sans inventer un quatrième tri.
   */
  const avecComites = ordonnees.some((t) => libelleComites(t.players).length > 0);
  return (
    <div className="print-liste">
      <h2>{capitainesSeulement ? 'Liste des capitaines' : 'Liste des équipes engagées'}</h2>
      <table className="print-table">
        <thead>
          <tr>
            <th>N°</th>
            {/* Colonne « CD » de la liste de ligue du manuel (p.51) : `101 CD01`,
                `113 CD38`. N'apparaît que si des comités sont connus — sur un
                concours de club, la colonne serait vide sur toutes les lignes. */}
            {avecComites && <th>CD</th>}
            <th>{capitainesSeulement ? 'Capitaine' : 'Joueurs'}</th>
            <th>Licence{capitainesSeulement ? '' : 's'}</th>
            <th>Club</th>
            <th>Forfait</th>
          </tr>
        </thead>
        <tbody>
          {ordonnees.map((t) => {
            const joueurs = capitainesSeulement ? t.players.slice(0, 1) : t.players;
            return (
              <tr key={t.id}>
                <td className="cell-number">{t.number}</td>
                {avecComites && <td>{libelleComites(t.players)}</td>}
                <td>{joueurs.map((p) => maj(p.name)).join(' / ')}</td>
                <td>{joueurs.map((p) => p.licence ?? '—').join(' / ')}</td>
                <td>{libelleClubs(t.players, t.club)}</td>
                <td>{t.forfait ? 'oui' : ''}</td>
              </tr>
            );
          })}
          {ordonnees.length === 0 && (
            <tr>
              <td colSpan={avecComites ? 6 : 5}>Aucune équipe inscrite.</td>
            </tr>
          )}
        </tbody>
      </table>
      <p className="print-total">
        {ordonnees.length} équipe{ordonnees.length > 1 ? 's' : ''} ·{' '}
        {ordonnees.reduce((n, t) => n + t.players.length, 0)} joueurs
      </p>
    </div>
  );
}

/* ------------------------------------------------------------------ */
/* Bilan des paiements                                                 */
/* ------------------------------------------------------------------ */

export function BilanPaiements({
  concours,
  teams,
  tri,
}: {
  concours: Concours;
  teams: Team[];
  tri: TriEquipes;
}) {
  const mise = miseEquipe(concours) ?? 0;
  const ordonnees = trierEquipes(teams, tri);
  const bilan = bilanMises(ordonnees, mise);
  const euros = (n: number) => `${n.toLocaleString('fr-FR')} €`;

  return (
    <div className="print-liste">
      <h2>Bilan des paiements</h2>
      <table className="print-table">
        <thead>
          <tr>
            <th>N°</th>
            <th>Équipe</th>
            <th>Club</th>
            <th>Mise</th>
            <th>Montant</th>
            <th>Commentaire</th>
          </tr>
        </thead>
        <tbody>
          {ordonnees.map((t) => (
            <tr key={t.id}>
              <td className="cell-number">{t.number}</td>
              <td>{t.players.map((p) => maj(p.name)).join(' / ')}</td>
              <td>{libelleClubs(t.players, t.club)}</td>
              <td>{ETAT_MISE_LABELS[etatMise(t)]}</td>
              {/* Le montant n'est porté que par les équipes payées : une
                  facturation n'est pas en caisse. */}
              <td>{etatMise(t) === 'paye' && mise > 0 ? euros(mise) : ''}</td>
              <td>{t.commentaireMise ?? ''}</td>
            </tr>
          ))}
        </tbody>
      </table>
      <ul className="print-bilan">
        <li>
          Équipes réglées : {bilan.parEtat.paye} / {ordonnees.length - bilan.forfaits}
          {bilan.forfaits > 0 && ` (+ ${bilan.forfaits} forfait${bilan.forfaits > 1 ? 's' : ''})`}
        </li>
        {bilan.parEtat.facturation > 0 && (
          <li>À facturer : {bilan.parEtat.facturation} équipe{bilan.parEtat.facturation > 1 ? 's' : ''}</li>
        )}
        {mise > 0 && (
          <>
            {/* L'unité est écrite noir sur blanc : c'est la confusion que ce
                lot corrige, et un compte signé doit pouvoir se recalculer. */}
            <li>
              {concours.miseParJoueur !== undefined
                ? `Mise : ${euros(concours.miseParJoueur)} par joueur, soit ${euros(mise)} par équipe`
                : `Mise par équipe : ${euros(mise)}`}
            </li>
            {/* Trois lignes et non une : le trésorier signe un compte de caisse,
                pas une addition qui mélange l'encaissé et le facturé. */}
            <li>
              <strong>Total encaissé : {euros(bilan.encaisse)}</strong>
            </li>
            {bilan.aFacturer > 0 && <li>Total à facturer : {euros(bilan.aFacturer)}</li>}
            <li>Reste à encaisser : {euros(bilan.restantDu)}</li>
          </>
        )}
      </ul>
      {mise === 0 && (
        <p className="hint">
          Aucune mise renseignée sur ce concours : seuls les règlements sont listés.
        </p>
      )}
    </div>
  );
}

/* ------------------------------------------------------------------ */
/* Synthèse Non Payé (§3.B.9.D, planche p.33)                          */
/* ------------------------------------------------------------------ */

/**
 * Les impayés groupés par club — une feuille qu'on emporte pour relancer.
 *
 * Document distinct du bilan, comme à la fédération : on ne relance pas une
 * équipe mais un club, et six lignes éparpillées dans une liste triée par
 * dossard sont un travail de recoupement.
 */
export function SyntheseNonPayeDoc({
  concours,
  teams,
  licencies,
}: {
  concours: Concours;
  teams: Team[];
  licencies: Licencie[];
}) {
  const mise = miseEquipe(concours) ?? 0;
  const fiches = useMemo(
    () => new Map(licencies.filter((l) => l.licence).map((l) => [l.licence!, l])),
    [licencies],
  );
  const synthese = useMemo(
    () => syntheseNonPaye(teams, fiches, mise),
    [teams, fiches, mise],
  );
  const euros = (n: number) => `${n.toLocaleString('fr-FR')} €`;

  return (
    <div className="print-liste">
      <h2>Synthèse Non Payé</h2>
      {synthese.lignes.length === 0 ? (
        <p className="hint">Toutes les équipes engagées sont réglées.</p>
      ) : (
        <>
          <table className="print-table">
            <thead>
              <tr>
                <th>Club</th>
                <th>Équipes</th>
                <th>Non payé</th>
              </tr>
            </thead>
            <tbody>
              {synthese.lignes.map((l) => (
                <tr key={l.libelle}>
                  <td>{l.libelle}</td>
                  <td>{l.equipes}</td>
                  <td>{mise > 0 ? euros(l.montant) : '—'}</td>
                </tr>
              ))}
            </tbody>
          </table>
          <ul className="print-bilan">
            <li>
              <strong>
                {synthese.equipes} équipe{synthese.equipes > 1 ? 's' : ''} non réglée
                {synthese.equipes > 1 ? 's' : ''}
                {mise > 0 && ` — ${euros(synthese.montant)}`}
              </strong>
            </li>
          </ul>
          {mise === 0 && (
            <p className="hint">
              Aucune mise renseignée sur ce concours : les montants ne peuvent pas être calculés.
            </p>
          )}
        </>
      )}
    </div>
  );
}

/* ------------------------------------------------------------------ */
/* Bilan de caisse                                                     */
/* ------------------------------------------------------------------ */

/**
 * La feuille remise au trésorier le soir du concours : les mises, les
 * indemnités et le solde, signée en bas.
 *
 * Les montants sont écrits au centime, sans arrondi d'affichage : chaque ligne
 * se recalcule à la main. Le seul arrondi — celui des indemnités, à 0,10 € par
 * équipe — est annoncé sur la feuille.
 */
export function BilanCaisseDoc({ bilan }: { bilan: BilanCaisse }) {
  const b = bilan;
  const pluriel = (n: number, mot: string) => `${n} ${mot}${n > 1 ? 's' : ''}`;
  const listeEquipes = (equipes: BilanCaisse['nonReglees']) => (
    <table className="print-table">
      <thead>
        <tr>
          <th>N°</th>
          <th>Équipe</th>
          <th>Club</th>
          <th>Montant</th>
        </tr>
      </thead>
      <tbody>
        {equipes.map((t) => (
          <tr key={t.numero}>
            <td className="cell-number">{t.numero}</td>
            <td>{t.joueurs}</td>
            <td>{t.club}</td>
            <td className="cell-montant">{formatEuros(b.miseEquipe ?? 0)}</td>
          </tr>
        ))}
      </tbody>
    </table>
  );
  const versees = b.indemnites.some((l) => l.paye);

  return (
    <div className="print-liste print-caisse">
      <h2>Bilan de caisse</h2>
      {b.miseEquipe === undefined && (
        <p className="hint">
          Aucune mise renseignée sur ce concours : les montants ne peuvent pas être calculés.
          Fixez-la dans l'onglet Résultats, section Indemnités — tant qu'elle est vide, cette
          section affiche un calcul d'exemple à 4 € par joueur, qui n'est pas repris ici.
        </p>
      )}

      <h3>Mises</h3>
      <table className="print-table">
        <tbody>
          <tr>
            <td>
              {b.miseParJoueur !== undefined
                ? `Mise par équipe (${formatEuros(b.miseParJoueur)} par joueur)`
                : 'Mise par équipe'}
            </td>
            <td />
            <td className="cell-montant">{formatEuros(b.miseEquipe ?? 0)}</td>
          </tr>
          <tr>
            <td>
              Mises attendues
              {b.forfaits > 0 && ` (${pluriel(b.forfaits, 'forfait')} non compté${b.forfaits > 1 ? 's' : ''})`}
            </td>
            <td>{pluriel(b.equipesEngagees, 'équipe')}</td>
            <td className="cell-montant">{formatEuros(b.attendues)}</td>
          </tr>
          <tr>
            <td>
              <strong>Mises encaissées</strong>
            </td>
            <td>{pluriel(b.reglees, 'équipe')}</td>
            <td className="cell-montant">
              <strong>{formatEuros(b.encaisse)}</strong>
            </td>
          </tr>
          {b.facturees.length > 0 && (
            <tr>
              <td>Mises à facturer</td>
              <td>{pluriel(b.facturees.length, 'équipe')}</td>
              <td className="cell-montant">{formatEuros(b.aFacturer)}</td>
            </tr>
          )}
          <tr>
            <td>Mises restant dues</td>
            <td>{pluriel(b.nonReglees.length, 'équipe')}</td>
            <td className="cell-montant">{formatEuros(b.restantDu)}</td>
          </tr>
        </tbody>
      </table>

      {b.forfaitsPayes > 0 && (
        <p className="hint">
          {pluriel(b.forfaitsPayes, 'forfait')} marqué{b.forfaitsPayes > 1 ? 's' : ''} payé
          {b.forfaitsPayes > 1 ? 's' : ''}, non compté{b.forfaitsPayes > 1 ? 's' : ''} dans
          l'encaissé : {formatEuros(b.forfaitsPayes * (b.miseEquipe ?? 0))} de plus en caisse s'ils
          n'ont pas été remboursés.
        </p>
      )}

      <h3>Équipes non réglées</h3>
      {b.nonReglees.length === 0 ? (
        <p className="hint">Toutes les équipes engagées sont réglées ou à facturer.</p>
      ) : (
        listeEquipes(b.nonReglees)
      )}

      {b.facturees.length > 0 && (
        <>
          <h3>Équipes à facturer</h3>
          {listeEquipes(b.facturees)}
        </>
      )}

      <h3>Indemnités et prix par place</h3>
      {b.indemnitesEnAttente ? (
        <p className="hint">
          Indemnités pas encore versées : tableau en cours. Elles seront comptées une fois la finale
          jouée ou le concours clôturé.
        </p>
      ) : b.indemnites.length === 0 ? (
        <p className="hint">Aucune indemnité versée par cette formule.</p>
      ) : (
        <table className="print-table">
          <thead>
            <tr>
              <th>Place</th>
              <th>Équipes</th>
              <th>Par équipe</th>
              <th>Sous-total</th>
            </tr>
          </thead>
          <tbody>
            {b.indemnites.map((l) => (
              <tr key={l.rank}>
                <td>{l.label}</td>
                <td>{l.nbEquipes}</td>
                <td className="cell-montant">{l.paye ? formatEuros(l.parEquipe) : 'lots / tickets'}</td>
                <td className="cell-montant">{l.paye ? formatEuros(l.sousTotal) : ''}</td>
              </tr>
            ))}
          </tbody>
        </table>
      )}
      {versees && (
        <p className="hint">
          Mises attendues
          {b.fraisPct > 0 ? ` moins ${b.fraisPct.toLocaleString('fr-FR')} % de frais d'organisation` : ''}
          , réparties par place et arrondies à 0,10 € par équipe.
        </p>
      )}

      <table className="print-table print-caisse-solde">
        <tbody>
          <tr>
            <td>Mises encaissées</td>
            <td className="cell-montant">{formatEuros(b.encaisse)}</td>
          </tr>
          <tr>
            <td>− Indemnités versées</td>
            <td className="cell-montant">{formatEuros(b.indemnitesVersees)}</td>
          </tr>
          <tr>
            <td>
              <strong>Solde de caisse</strong>
            </td>
            <td className="cell-montant">
              <strong>{formatEuros(b.solde)}</strong>
            </td>
          </tr>
        </tbody>
      </table>
      {b.restantDu > 0 && (
        <p className="hint">
          Hors {formatEuros(b.restantDu)} restant dus
          {b.aFacturer > 0 ? ` et ${formatEuros(b.aFacturer)} à facturer` : ''}.
        </p>
      )}
      {b.restantDu === 0 && b.aFacturer > 0 && (
        <p className="hint">Hors {formatEuros(b.aFacturer)} à facturer.</p>
      )}

      <p className="print-caisse-signatures">
        <span>Le responsable de la table de marque</span>
        <span>Le trésorier</span>
      </p>
    </div>
  );
}

/* ------------------------------------------------------------------ */
/* Absents                                                             */
/* ------------------------------------------------------------------ */

/**
 * Bilan de validité des inscriptions (manuel §3.B.6) : « Cliquer sur "Imprimer
 * Bilan" pour rectifier les anomalies ». On part corriger avec cette feuille,
 * dossard par dossard, donc les équipes en règle n'y figurent pas.
 */
export function BilanLicences({ bilan }: { bilan: BilanAvantTirage }) {
  return (
    <div className="print-liste">
      <h2>Contrôle des inscriptions avant tirage</h2>
      <p>
        {bilan.conformes} équipe{bilan.conformes > 1 ? 's' : ''} en règle sur {bilan.total}.
        {bilan.inconnues > 0
          ? ` ${bilan.inconnues} licence${bilan.inconnues > 1 ? 's' : ''} introuvable${
              bilan.inconnues > 1 ? 's' : ''
            } dans le fichier des licenciés.`
          : ''}
      </p>
      {bilan.lignes.length === 0 ? (
        <p>Aucune anomalie : toutes les équipes répondent aux critères du concours.</p>
      ) : (
        <table className="print-table">
          <thead>
            <tr>
              <th>N°</th>
              <th>Joueur</th>
              <th>À rectifier</th>
            </tr>
          </thead>
          <tbody>
            {bilan.lignes.map((ligne) => (
              <Fragment key={ligne.number}>
                {ligne.anomaliesEquipe.length > 0 && (
                  <tr>
                    <td className="cell-number">{ligne.number}</td>
                    <td>— équipe —</td>
                    <td>{ligne.anomaliesEquipe.map((a) => ANOMALIE_EQUIPE_LABELS[a]).join(', ')}</td>
                  </tr>
                )}
                {ligne.joueurs.map((j) => (
                  <tr key={`${ligne.number}-${j.name}`}>
                    <td className="cell-number">{ligne.number}</td>
                    <td>{maj(j.name)}</td>
                    <td>
                      {j.inconnu && j.anomalies.length === 0
                        ? 'licence introuvable dans le fichier'
                        : j.anomalies.map((a) => ANOMALIE_LABELS[a]).join(', ')}
                    </td>
                  </tr>
                ))}
              </Fragment>
            ))}
          </tbody>
        </table>
      )}
    </div>
  );
}

export function ListeAbsents({ teams }: { teams: Team[] }) {
  const absents = trierEquipes(
    teams.filter((t) => t.forfait),
    'numero',
  );
  return (
    <div className="print-liste">
      <h2>Équipes absentes</h2>
      {absents.length === 0 ? (
        <p>Aucune équipe absente : toutes les équipes inscrites sont présentes.</p>
      ) : (
        <>
          <table className="print-table">
            <thead>
              <tr>
                <th>N°</th>
                <th>Joueurs</th>
                <th>Licences</th>
                <th>Club</th>
              </tr>
            </thead>
            <tbody>
              {absents.map((t) => (
                <tr key={t.id}>
                  <td className="cell-number">{t.number}</td>
                  <td>{t.players.map((p) => maj(p.name)).join(' / ')}</td>
                  <td>{t.players.map((p) => p.licence ?? '—').join(' / ')}</td>
                  <td>{libelleClubs(t.players, t.club)}</td>
                </tr>
              ))}
            </tbody>
          </table>
          <p className="print-total">
            {absents.length} équipe{absents.length > 1 ? 's' : ''} absente
            {absents.length > 1 ? 's' : ''}
          </p>
        </>
      )}
    </div>
  );
}

/* ------------------------------------------------------------------ */
/* Résultats pour la presse                                            */
/* ------------------------------------------------------------------ */

export function ResultatsPresse({
  sections,
  toursMasques,
}: {
  sections: PresseSection[];
  toursMasques: Set<number>;
}) {
  const visibles = sections.filter((s) => !toursMasques.has(s.round));
  return (
    <div className="print-presse">
      <h2>Résultats pour la presse</h2>
      {visibles.length === 0 && <p>Aucun tour sélectionné, ou aucune partie jouée.</p>}
      {visibles.map((section) => (
        <section key={section.round} className="presse-section">
          <h3>{section.label}</h3>
          {section.matches.map((m) => (
            <div key={m.id} className="presse-partie">
              <BlocEquipe team={m.teamA} perdant={m.gagnant === 'B'} />
              <div className="presse-score">
                {m.scoreA} – {m.scoreB}
              </div>
              <BlocEquipe team={m.teamB} perdant={m.gagnant === 'A'} />
            </div>
          ))}
        </section>
      ))}
      <p className="hint print-presse-legende">
        Les équipes éliminées sont en grisé barré.
      </p>
    </div>
  );
}

/* ------------------------------------------------------------------ */
/* Graphique du tableau                                               */
/* ------------------------------------------------------------------ */

export function GraphiqueTableau({
  teams,
  matches,
  titre,
  stage,
  terrain,
}: {
  teams: Team[];
  matches: Match[];
  titre: string;
  stage: 'principal' | 'consolante' | 'complementaire';
  /** Désigne un terrain comme le concours le demande — « 5 » ou « D ». */
  terrain: LibelleTerrain;
}) {
  const sections = presseSections(teams, matches, stage);
  const parTour = new Map(sections.map((s) => [s.round, s]));
  const tours = [...new Set(matches.filter((m) => m.stage === stage).map((m) => m.round))].sort(
    (a, b) => a - b,
  );
  if (tours.length === 0) return null;

  const nom = (t: Team | null) => (t ? `n°${t.number} ${maj(t.players[0]?.name ?? '')}` : '…');

  return (
    <div className="print-graphique">
      <h2>{titre}</h2>
      {tours.map((round) => {
        const section = parTour.get(round);
        return (
          <section key={round} className="print-graphique-tour">
            <h3>{section?.label ?? `Tour ${round + 1}`}</h3>
            <table className="print-table">
              <tbody>
                {(section?.matches ?? []).map((m) => (
                  <tr key={m.id}>
                    <td className={m.gagnant === 'A' ? 'presse-gagnant' : ''}>{nom(m.teamA)}</td>
                    <td className="print-score-cell">
                      {m.scoreA} – {m.scoreB}
                    </td>
                    <td className={m.gagnant === 'B' ? 'presse-gagnant' : ''}>{nom(m.teamB)}</td>
                    <td>{m.terrain ? `Terrain ${terrain(m.terrain)}` : ''}</td>
                  </tr>
                ))}
                {(section?.matches ?? []).length === 0 && (
                  <tr>
                    <td colSpan={4}>Tour non joué.</td>
                  </tr>
                )}
              </tbody>
            </table>
          </section>
        );
      })}
    </div>
  );
}

/* ------------------------------------------------------------------ */
/* Parties lancées et retards                                          */
/* ------------------------------------------------------------------ */

/**
 * Relevé des heures d'annonce (manuel §3.D.1.B.3) : l'arbitre s'en sert pour
 * les pénalités de retard. Les parties signalées en retard sont mises en
 * évidence, et la durée est comptée jusqu'à maintenant pour celles qui
 * tournent encore.
 */
export function PartiesLancees({
  teams,
  poules,
  matches,
  maintenant,
  terrain,
}: {
  teams: Team[];
  poules: Poule[];
  matches: Match[];
  maintenant: string;
  /** Désigne un terrain comme le concours le demande — « 5 » ou « D ». */
  terrain: LibelleTerrain;
}) {
  const teamsById = new Map(teams.map((t) => [t.id, t]));
  const lancees = partiesLancees(matches);
  const heure = (iso: string) =>
    new Date(iso).toLocaleTimeString('fr-FR', { hour: '2-digit', minute: '2-digit' });

  return (
    <div className="print-liste">
      <h2>Parties lancées</h2>
      <p className="hint">
        Heure d'annonce de chaque partie, justificatif des pénalités de retard.
      </p>
      {lancees.length === 0 ? (
        <p>Aucune partie annoncée pour le moment.</p>
      ) : (
        <table className="print-table">
          <thead>
            <tr>
              <th>Heure</th>
              <th>Partie</th>
              <th>Équipes</th>
              <th>Terrain</th>
              <th>Durée</th>
              <th>État</th>
            </tr>
          </thead>
          <tbody>
            {lancees.map((m) => (
              <tr key={m.id} className={m.retard && !m.done ? 'print-retard' : ''}>
                <td>{heure(m.lanceeA!)}</td>
                <td>{matchLabel(m, poules, matches)}</td>
                <td>
                  {sideName(m, 'A', teamsById)} – {sideName(m, 'B', teamsById)}
                </td>
                <td>{m.terrain ? terrain(m.terrain) : ''}</td>
                <td>{dureeMinutes(m.lanceeA!, maintenant)} min</td>
                <td>
                  {m.done
                    ? `terminée ${m.scoreA}-${m.scoreB}`
                    : m.retard
                      ? 'RETARD SIGNALÉ'
                      : 'en cours'}
                </td>
              </tr>
            ))}
          </tbody>
        </table>
      )}
      <p className="print-total">
        {lancees.length} partie{lancees.length > 1 ? 's' : ''} annoncée
        {lancees.length > 1 ? 's' : ''} ·{' '}
        {lancees.filter((m) => m.retard && !m.done).length} en retard
      </p>
    </div>
  );
}

/* ------------------------------------------------------------------ */
/* Fiches de jeu                                                       */
/* ------------------------------------------------------------------ */

/**
 * Fiches de jeu (§3.D.1.B.4.2) : une par équipe, plusieurs par page A4, à remettre
 * aux joueurs pour que le concours continue à la main si l'ordinateur tombe.
 * Les colonnes sont celles de la planche p.51 : Partie, Terrain, Pts,
 * Adversaire (N°, Pts), Horaire. Ce qui est déjà connu est pré-rempli.
 */
export function FichesDeJeu({
  fiches,
  terrain,
}: {
  fiches: FicheDeJeu[];
  terrain: LibelleTerrain;
}) {
  if (fiches.length === 0) return <p>Aucune fiche à imprimer pour cette sélection.</p>;
  const nombre = (n: number | null) => (n === null ? '' : n);
  return (
    <div className="fiches-jeu">
      {fiches.map((f) => (
        <section key={f.teamId} className="fiche-jeu">
          <p className="fiche-jeu-concours">{f.concours}</p>
          <div className="fiche-jeu-equipe">
            <span className="fiche-jeu-dossard">N° {f.numero}</span>
            <div>
              {f.joueurs.map((j, i) => (
                <div key={i} className="fiche-jeu-joueur">
                  {maj(j)}
                </div>
              ))}
              {f.club && <div className="fiche-jeu-club">Club : {f.club}</div>}
            </div>
          </div>
          {f.poule && (
            <p className="fiche-jeu-poule">
              <strong>Poule {f.poule.index}</strong>
              {f.poule.terrain !== null && <> · Terrain {terrain(f.poule.terrain)}</>}
              {f.poule.adversaires.length > 0 && (
                <>
                  {' '}
                  · Adversaires :{' '}
                  {f.poule.adversaires.map((a, i) => (
                    <Fragment key={a.numero}>
                      {i > 0 && ', '}
                      n°{a.numero} {a.joueurs.join(' / ')}
                    </Fragment>
                  ))}
                </>
              )}
            </p>
          )}
          <table className="fiche-jeu-table">
            <thead>
              <tr>
                <th rowSpan={2}>Partie</th>
                <th rowSpan={2}>Terrain</th>
                <th rowSpan={2}>Pts</th>
                <th colSpan={2}>Adversaire</th>
                <th rowSpan={2}>Horaire</th>
              </tr>
              <tr>
                <th>N°</th>
                <th>Pts</th>
              </tr>
            </thead>
            <tbody>
              {f.lignes.map((l) => (
                <tr key={l.libelle}>
                  <th scope="row">{l.libelle}</th>
                  <td>{l.terrain !== null ? terrain(l.terrain) : ''}</td>
                  <td className="fiche-jeu-score">{nombre(l.pour)}</td>
                  <td>{l.exempt ? 'Exempt' : nombre(l.adversaire)}</td>
                  <td className="fiche-jeu-score">{nombre(l.contre)}</td>
                  <td />
                </tr>
              ))}
            </tbody>
          </table>
        </section>
      ))}
    </div>
  );
}
