import { describe, expect, it } from 'vitest';
import { premierPaquet } from '../paquets';

const poids = (n: number) => n;

describe('premierPaquet', () => {
  it('prend tout ce qui tient sous le plafond', () => {
    expect(premierPaquet([1, 2, 3], poids, 10)).toEqual([1, 2, 3]);
    expect(premierPaquet([4, 4, 4], poids, 10)).toEqual([4, 4]);
    expect(premierPaquet([], poids, 10)).toEqual([]);
  });

  it('envoie seul un élément plus lourd que le plafond', () => {
    expect(premierPaquet([50, 1], poids, 10)).toEqual([50]);
  });
});
