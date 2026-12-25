import { TriangleAlert } from 'lucide-react';
import { useState } from 'react';
import { dossardsEnDouble, type Concours, type Team } from '@shared';
import { reparerDossards } from '../db/actions';

/**
 * Deux équipes portent le même numéro : cela arrive quand deux appareils
 * inscrivent sans réseau. Visible depuis tous les onglets tant que le tirage
 * n'est pas fait, parce qu'ensuite les numéros ne changent plus.
 */
export function DossardsEnDouble({ concours, teams }: { concours: Concours; teams: Team[] }) {
  const [erreur, setErreur] = useState<string | null>(null);
  const doubles = dossardsEnDouble(teams);
  if (concours.status !== 'inscriptions' || doubles.length === 0) return null;
  const liste = doubles.map((n) => `n°${n}`).join(', ');
  return (
    <div className="banner-warn dossards-doubles no-print" role="alert">
      <span>
        <TriangleAlert className="ic" aria-hidden />{' '}
        <strong>
          {doubles.length > 1 ? 'Numéros portés' : 'Numéro porté'} par plusieurs équipes : {liste}.
        </strong>{' '}
        Deux appareils ont sans doute inscrit des équipes sans réseau.
      </span>
      <button
        className="btn btn-primary btn-sm"
        onClick={() => {
          setErreur(null);
          void reparerDossards(concours.id).catch(() =>
            setErreur('Les numéros n\'ont pas pu être corrigés. Réessayez.'),
          );
        }}
      >
        Donner un nouveau numéro aux équipes en double
      </button>
      {erreur && <p className="form-error">{erreur}</p>}
    </div>
  );
}
