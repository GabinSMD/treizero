import type { CSSProperties } from 'react';
import { BouleDessin } from './BouleDessin';

/**
 * La mène de l'accueil : un terrain vu du dessus, où l'équipe bleue marque les
 * trois points qui la mènent à treize à zéro.
 *
 * Le dessin est juste : les trois boules bleues sont plus près du but que la
 * première grise, donc la mène vaut trois points. Tout est à sa place finale
 * dans le SVG ; l'animation ne fait qu'amener les boules. Avec « animations
 * réduites », on voit simplement la mène terminée.
 */
const BUT = { x: 310, y: 262 };

interface Lancer {
  camp: 'bleu' | 'gris';
  x: number;
  y: number;
  /** Position de départ, relative à l'arrivée. */
  dx: number;
  dy: number;
  debut: number;
  duree: number;
}

const LANCERS: Lancer[] = [
  { camp: 'bleu', x: 260, y: 234, dx: -80, dy: 470, debut: 0.7, duree: 1 },
  { camp: 'gris', x: 160, y: 172, dx: 40, dy: 520, debut: 2.5, duree: 1 },
  { camp: 'gris', x: 424, y: 392, dx: -150, dy: 330, debut: 3.1, duree: 0.9 },
  { camp: 'bleu', x: 345, y: 324, dx: -130, dy: 400, debut: 3.7, duree: 1 },
];

/** La boule qui tenait le point, et celle qui la chasse en prenant sa place. */
const TIR = { x: 332, y: 215 };

function trajet(l: Pick<Lancer, 'dx' | 'dy' | 'debut' | 'duree'>): CSSProperties {
  return {
    '--dx': `${l.dx}px`,
    '--dy': `${l.dy}px`,
    animationDelay: `${l.debut}s`,
    animationDuration: `${l.duree}s`,
  } as CSSProperties;
}

export function TerrainAccueil() {
  return (
    <div
      className="lp-mene"
      role="img"
      aria-label="Une mène vue du dessus : trois boules bleues plus près du but que les
        boules grises. Le marqueur passe de dix à treize, contre zéro."
    >
      <div className="lp-marqueur" aria-hidden>
        <span className="lp-marqueur-carte lp-marqueur-bleu">
          <span className="lp-marqueur-rouleau">
            <b>10</b>
            <b>11</b>
            <b>12</b>
            <b>13</b>
          </span>
        </span>
        <span className="lp-marqueur-carte">
          <b>0</b>
        </span>
      </div>
      <svg viewBox="60 60 460 400" aria-hidden>
        <circle className="lp-mesure" cx={BUT.x} cy={BUT.y} r="106" pathLength="100" />
        <g transform={`translate(${BUT.x} ${BUT.y})`}>
          <g
            className="lp-lancer"
            style={trajet({ dx: -60, dy: 420, debut: 0, duree: 0.9 })}
          >
            <circle className="lp-but" r="12" />
          </g>
        </g>
        <g transform="translate(466 118)">
          <g className="lp-chassee">
            <g
              className="lp-lancer"
              style={trajet({ dx: -120, dy: 460, debut: 1.2, duree: 0.9 })}
            >
              <BouleDessin camp="gris" />
            </g>
          </g>
        </g>
        <g transform={`translate(${TIR.x} ${TIR.y})`}>
          <g
            className="lp-lancer lp-tir"
            style={trajet({ dx: -170, dy: 480, debut: 2.05, duree: 0.45 })}
          >
            <BouleDessin camp="bleu" />
          </g>
        </g>
        {LANCERS.map((l) => (
          <g key={`${l.x}-${l.y}`} transform={`translate(${l.x} ${l.y})`}>
            <g className="lp-lancer" style={trajet(l)}>
              <BouleDessin camp={l.camp} />
            </g>
          </g>
        ))}
      </svg>
    </div>
  );
}
