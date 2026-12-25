import { describe, expect, it } from 'vitest';
import { corrigerDossardsEnDouble, dossardsEnDouble } from '../dossardsEnDouble';

const e = (id: string, number: number) => ({ id, number });

describe('dossards en double', () => {
  it('ne signale rien quand chaque numéro est unique', () => {
    expect(dossardsEnDouble([e('a', 1), e('b', 2)])).toEqual([]);
    expect(corrigerDossardsEnDouble([e('a', 1), e('b', 2)])).toEqual([]);
  });

  it('garde une équipe par numéro et passe les autres à la suite', () => {
    const teams = [e('a', 1), e('c', 3), e('b', 3), e('d', 3), e('f', 5), e('e', 5)];
    expect(dossardsEnDouble(teams)).toEqual([3, 5]);
    expect(corrigerDossardsEnDouble(teams)).toEqual([
      e('c', 6),
      e('d', 7),
      e('f', 8),
    ]);
  });

  it('donne le même résultat quel que soit l’ordre de lecture', () => {
    const teams = [e('a', 3), e('b', 3), e('c', 7), e('d', 7)];
    expect(corrigerDossardsEnDouble([...teams].reverse())).toEqual(corrigerDossardsEnDouble(teams));
  });
});
