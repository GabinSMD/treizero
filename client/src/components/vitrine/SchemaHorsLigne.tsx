import { useState, type CSSProperties } from 'react';

/** Trois scores saisis au boulodrome, inventés pour le schéma. */
const SAISIES = [
  { terrain: 1, score: '13 - 7' },
  { terrain: 2, score: '9 - 13' },
  { terrain: 3, score: '13 - 11' },
];

/**
 * Le hors-ligne en un geste : à gauche, la tablette garde tout, réseau ou pas ;
 * l'interrupteur rétablit la connexion et les saisies passent aux autres
 * appareils. Les libellés sont ceux du témoin de l'application.
 */
export function SchemaHorsLigne() {
  const [reseau, setReseau] = useState(false);

  return (
    <div className={reseau ? 'lp-reseau lp-reseau-ok' : 'lp-reseau'}>
      <div className="lp-appareil">
        <h3>La table de marque</h3>
        <ul>
          {SAISIES.map((s) => (
            <li key={s.terrain}>
              Terrain {s.terrain} <b>{s.score}</b>
            </li>
          ))}
        </ul>
        <p className="lp-temoin" aria-live="polite">
          <span aria-hidden />
          {reseau ? 'Synchronisé' : 'Hors ligne, 3 en attente'}
        </p>
      </div>

      <div className="lp-liaison">
        <div className="lp-liaison-fil" aria-hidden>
          {SAISIES.map((s, i) => (
            <i key={s.terrain} style={{ '--rang': i } as CSSProperties} />
          ))}
        </div>
        <button
          type="button"
          role="switch"
          aria-checked={reseau}
          className="lp-interrupteur"
          onClick={() => setReseau(!reseau)}
        >
          <span aria-hidden />
          Réseau
        </button>
      </div>

      <div className="lp-appareil lp-appareil-distant">
        <h3>Les autres appareils</h3>
        <ul>
          {SAISIES.map((s, i) => (
            <li key={s.terrain} style={{ '--rang': i } as CSSProperties}>
              Terrain {s.terrain} <b>{reseau ? s.score : '…'}</b>
            </li>
          ))}
        </ul>
        <p className="lp-temoin">
          <span aria-hidden />
          {reseau ? 'À jour' : 'En attente du réseau'}
        </p>
      </div>
    </div>
  );
}
