import { BouleDessin } from './BouleDessin';

/**
 * Les quatre gestes de la journée, dessinés. Même cadre et même trait pour les
 * quatre, calé à gauche sur le texte ; les phrases à côté disent la même chose, donc tout est décoratif.
 */
const cadre = (gauche: number) =>
  ({ viewBox: `${gauche} 0 200 140`, 'aria-hidden': true }) as const;

export function DessinInscrire() {
  return (
    <svg {...cadre(36)}>
      <rect className="lp-d-papier" x="38" y="10" width="124" height="120" rx="8" />
      {[1, 2, 3].map((n) => (
        <g key={n} transform={`translate(62 ${n * 34 + 2})`}>
          <BouleDessin camp="bleu" numero={n} rayon={12} />
          <path className="lp-d-trait" d={`M24 0 H${[78, 62, 72][n - 1]}`} />
        </g>
      ))}
    </svg>
  );
}

/** Deux poules : les deux boules grises, d'un même club, y sont séparées. */
export function DessinTirer() {
  const place = [
    [-19, -19],
    [19, -19],
    [-19, 19],
    [19, 19],
  ] as const;
  return (
    <svg {...cadre(4)}>
      {[52, 148].map((cx, poule) => (
        <g key={cx} transform={`translate(${cx} 70)`}>
          <circle className="lp-d-papier" r="46" />
          {place.map(([x, y], i) => (
            <g key={i} transform={`translate(${x} ${y})`}>
              <BouleDessin camp={i === (poule === 0 ? 1 : 2) ? 'gris' : 'bleu'} rayon={14} />
            </g>
          ))}
        </g>
      ))}
    </svg>
  );
}

export function DessinSaisir() {
  return (
    <svg {...cadre(24)}>
      <rect className="lp-d-plein" x="26" y="26" width="68" height="88" rx="8" />
      <rect className="lp-d-papier" x="106" y="26" width="68" height="88" rx="8" />
      <text className="lp-d-chiffre lp-d-chiffre-clair" x="60" y="86" textAnchor="middle">
        13
      </text>
      <text className="lp-d-chiffre" x="140" y="86" textAnchor="middle">
        8
      </text>
      <circle className="lp-but" cx="100" cy="122" r="8" />
    </svg>
  );
}

export function DessinAfficher() {
  return (
    <svg {...cadre(14)}>
      <rect className="lp-d-ecran" x="16" y="14" width="138" height="92" rx="8" />
      <path className="lp-d-trait" d="M64 124 H106" />
      <path
        className="lp-d-tableau"
        d="M34 34 H62 V52 M34 70 H62 V52 M62 52 H92 M34 88 H92 V52 M92 60 H112"
      />
      <circle className="lp-but" cx="124" cy="60" r="9" />
      <rect className="lp-d-papier" x="142" y="56" width="42" height="74" rx="8" />
      <path className="lp-d-trait" d="M152 76 H174 M152 90 H168" />
    </svg>
  );
}

/** La demi-portée qui mène d'un geste au suivant. */
export function DemiPortee() {
  return (
    <svg className="lp-portee" viewBox="0 0 60 26" aria-hidden>
      <path d="M4 22 Q30 -12 56 22" />
    </svg>
  );
}
