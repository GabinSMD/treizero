import type { ConcoursMode, ConcoursStatus } from '@shared';
import { isRondesMode, isTirMode } from '../lib/labels';

/** Les étapes que ce concours traverse, selon sa formule. */
function etapes(mode: ConcoursMode, status: ConcoursStatus): ConcoursStatus[] {
  if (mode === 'poules') return ['inscriptions', 'poules', 'tableau', 'termine'];
  if (isRondesMode(mode) || isTirMode(mode)) {
    // Les phases finales après les rondes sont facultatives : on ne les annonce
    // que lorsqu'elles se jouent.
    return status === 'tableau'
      ? ['inscriptions', 'rondes', 'tableau', 'termine']
      : ['inscriptions', 'rondes', 'termine'];
  }
  return ['inscriptions', 'tableau', 'termine'];
}

/**
 * Où en est le concours, dessiné comme sur la page d'accueil : la boule avance
 * vers le but. Décoratif, car l'étape est écrite à côté (`status-chip`).
 */
export function Avancement({ mode, status }: { mode: ConcoursMode; status: ConcoursStatus }) {
  const liste = etapes(mode, status);
  const ici = liste.indexOf(status);
  if (ici < 0) return null;
  return (
    <span className="avancement" aria-hidden>
      {liste.map((etape, i) => (
        <i
          key={etape}
          className={i < ici ? 'avancement-fait' : i === ici ? 'avancement-ici' : undefined}
        />
      ))}
    </span>
  );
}
