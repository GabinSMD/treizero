import { useState } from 'react';
import { BouleDessin } from './BouleDessin';

/**
 * Une poule de quatre à jouer soi-même : on touche l'équipe qui gagne, et la
 * suite se remplit. C'est l'enchaînement réel de l'application (1ère partie,
 * gagnants et perdants, barrage), réduit à ce qu'un visiteur peut essayer en
 * cinq gestes. Purement illustratif : rien n'est enregistré.
 */
const EQUIPES: Record<number, string> = {
  1: 'Ferrand',
  2: 'Blanc',
  3: 'Micoulin',
  4: 'Panisse',
};

type Cle = 'a' | 'b' | 'gagnants' | 'perdants' | 'barrage';
type Vainqueurs = Partial<Record<Cle, number>>;

const TITRES: Record<Cle, string> = {
  a: '1ère partie',
  b: '1ère partie',
  gagnants: 'Gagnants',
  perdants: 'Perdants',
  barrage: 'Barrage',
};

/** Score du perdant, partie par partie : le gagnant a toujours 13. */
const SCORE_PERDANT: Record<Cle, number> = {
  a: 7,
  b: 9,
  gagnants: 11,
  perdants: 4,
  barrage: 10,
};

/** Ce qu'un résultat corrigé remet en jeu, comme dans l'application. */
const EN_AVAL: Record<Cle, Cle[]> = {
  a: ['gagnants', 'perdants', 'barrage'],
  b: ['gagnants', 'perdants', 'barrage'],
  gagnants: ['barrage'],
  perdants: ['barrage'],
  barrage: [],
};

const DEPART: Vainqueurs = { a: 4 };

function construire(v: Vainqueurs) {
  const parties: Record<Cle, [number?, number?]> = {
    a: [1, 4],
    b: [2, 3],
    gagnants: [],
    perdants: [],
    barrage: [],
  };
  const perdant = (cle: Cle) =>
    v[cle] === undefined ? undefined : parties[cle].find((n) => n !== v[cle]);
  parties.gagnants = [v.a, v.b];
  parties.perdants = [perdant('a'), perdant('b')];
  parties.barrage = [perdant('gagnants'), v.perdants];
  return { parties, premier: v.gagnants, deuxieme: v.barrage };
}

function Pastille({ numero }: { numero?: number }) {
  if (numero === undefined) return <span className="lp-pastille-vide" aria-hidden />;
  return (
    <svg className="lp-pastille" viewBox="-31 -31 62 62" aria-hidden>
      <BouleDessin camp="bleu" numero={numero} />
    </svg>
  );
}

export function PouleAJouer() {
  const [vainqueurs, setVainqueurs] = useState<Vainqueurs>(DEPART);
  const { parties, premier, deuxieme } = construire(vainqueurs);
  const finie = premier !== undefined && deuxieme !== undefined;

  const designer = (cle: Cle, numero: number) => {
    if (vainqueurs[cle] === numero) return;
    const suite = { ...vainqueurs, [cle]: numero };
    for (const aval of EN_AVAL[cle]) delete suite[aval];
    setVainqueurs(suite);
  };

  const partie = (cle: Cle) => {
    const complete = parties[cle].every((n) => n !== undefined);
    const jouee = vainqueurs[cle] !== undefined;
    return (
      <div
        className={`lp-partie lp-partie-${cle}${complete && !jouee ? ' lp-partie-a-jouer' : ''}`}
        role="group"
        aria-label={`${TITRES[cle]}, qui gagne ?`}
      >
        <span className="lp-partie-titre" aria-hidden>{TITRES[cle]}</span>
        {parties[cle].map((numero, i) =>
          numero === undefined ? (
            <span key={i} className="lp-equipe lp-equipe-vide">
              <Pastille />
              <span className="lp-visuellement-cache">À venir</span>
            </span>
          ) : (
            <button
              key={i}
              type="button"
              className="lp-equipe"
              disabled={!complete}
              aria-pressed={vainqueurs[cle] === numero}
              onClick={() => designer(cle, numero)}
            >
              <Pastille numero={numero} />
              <span className="lp-visuellement-cache">Équipe {numero},</span>
              <span className="lp-equipe-nom">{EQUIPES[numero]}</span>
              {jouee && <b>{vainqueurs[cle] === numero ? 13 : SCORE_PERDANT[cle]}</b>}
            </button>
          ),
        )}
      </div>
    );
  };

  const qualifie = (rang: string, numero?: number) => (
    <div className={`lp-qualifie${numero === undefined ? '' : ' lp-qualifie-connu'}`}>
      <span className="lp-qualifie-rang">{rang}</span>
      <Pastille numero={numero} />
      <span className="lp-equipe-nom">
        {numero === undefined ? 'À venir' : EQUIPES[numero]}
      </span>
    </div>
  );

  return (
    <div className="lp-poule">
      <div className="lp-poule-plan">
        {/* Les fils de la poule. Bleu : la voie des gagnants. Pointillé : la
            seconde chance. Décoratifs, les titres disent la même chose. */}
        <svg className="lp-fils" viewBox="0 0 1000 400" preserveAspectRatio="none" aria-hidden>
          <path d="M220 90 C245 90 235 90 260 90" />
          <path d="M220 310 C250 310 230 110 260 110" />
          <path className="lp-fil-perdant" d="M220 110 C250 110 230 290 260 290" />
          <path className="lp-fil-perdant" d="M220 330 C245 330 235 310 260 310" />
          <path d="M480 80 C620 80 620 90 780 90" />
          <path className="lp-fil-perdant" d="M480 110 C505 110 495 190 520 190" />
          <path className="lp-fil-perdant" d="M480 300 C505 300 495 215 520 215" />
          <path d="M740 200 C765 200 755 310 780 310" />
        </svg>
        {partie('a')}
        {partie('b')}
        {partie('gagnants')}
        {partie('perdants')}
        {partie('barrage')}
        <div className="lp-qualifies">
          {qualifie('1er', premier)}
          {qualifie('2e', deuxieme)}
        </div>
      </div>
      <div className="lp-poule-pied">
        <p aria-live="polite">
          {finie
            ? `${EQUIPES[premier]} et ${EQUIPES[deuxieme]} entrent au tableau. Corrigez un résultat : la suite se refait.`
            : 'À vous : touchez l’équipe qui gagne.'}
        </p>
        <button type="button" className="btn btn-sm" onClick={() => setVainqueurs(DEPART)}>
          Recommencer
        </button>
      </div>
    </div>
  );
}
