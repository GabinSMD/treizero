/**
 * Une boule vue du dessus, dessinée comme celle du logo : un disque et sa
 * strie. Centrée sur l'origine, pour être posée par un `transform`.
 */
export function BouleDessin({
  camp,
  numero,
  rayon = 30,
}: {
  camp: 'bleu' | 'gris';
  numero?: number;
  rayon?: number;
}) {
  return (
    <g className={`lp-boule lp-boule-${camp}`} transform={`scale(${rayon / 30})`}>
      <circle r="30" />
      {/* Numérotée, la boule remonte sa strie : le chiffre doit rester lisible. */}
      <path d={numero === undefined ? 'M-31 3 Q-3 -3 12 -29' : 'M-31 -7 Q-10 -12 1 -31'} />
      {numero !== undefined && (
        <text x="2" y="16" textAnchor="middle">
          {numero}
        </text>
      )}
    </g>
  );
}
