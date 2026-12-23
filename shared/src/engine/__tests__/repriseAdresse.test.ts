import { describe, expect, it } from 'vitest';
import { cheminInterne, decisionReprise, entitesAReprendre } from '../repriseAdresse';

const vide = { orgSession: null, entites: 0 };

describe('decisionReprise', () => {
  it('reprend tout quand la nouvelle adresse est vierge', () => {
    expect(decisionReprise({ orgSession: 'club', entites: 12 }, vide)).toBe('tout');
    expect(decisionReprise({ orgSession: 'invite-local', entites: 3 }, vide)).toBe('tout');
  });

  it('fusionne pour un même compte, ou deux fois le mode invité', () => {
    expect(
      decisionReprise({ orgSession: 'club', entites: 12 }, { orgSession: 'club', entites: 9 }),
    ).toBe('fusionner');
  });

  it('refuse de mélanger deux comptes', () => {
    expect(
      decisionReprise(
        { orgSession: 'invite-local', entites: 3 },
        { orgSession: 'club', entites: 9 },
      ),
    ).toBe('refuser');
  });

  it('refuse d’écraser des données laissées sans session, d’un côté ou de l’autre', () => {
    expect(
      decisionReprise({ orgSession: 'club', entites: 1 }, { orgSession: null, entites: 4 }),
    ).toBe('refuser');
    expect(decisionReprise({ orgSession: null, entites: 4 }, vide)).toBe('refuser');
  });

  it('ne reprend que les préférences d’un simple visiteur', () => {
    expect(decisionReprise(vide, { orgSession: 'club', entites: 9 })).toBe('preferences');
  });
});

describe('entitesAReprendre', () => {
  it('prend ce qui manque et ce qui est plus récent, jamais plus ancien', () => {
    const e = (id: string, updatedAt: string) => ({ type: 'team', id, updatedAt });
    const pris = entitesAReprendre(
      [e('neuve', '2026-01-01'), e('recente', '2026-01-03'), e('vieille', '2026-01-01')],
      [e('recente', '2026-01-02'), e('vieille', '2026-01-02')],
    );
    expect(pris.map((x) => x.id)).toEqual(['neuve', 'recente']);
  });
});

describe('cheminInterne', () => {
  const ici = 'https://exemple.fr';
  it('garde le chemin, ses paramètres et son ancre', () => {
    expect(cheminInterne('/p/abc?equipe=4#poules', ici)).toBe('/p/abc?equipe=4#poules');
  });
  it('refuse tout ce qui mène ailleurs', () => {
    for (const piege of ['//mal.fr', '/\\mal.fr', 'https://mal.fr', 'javascript:alert(1)', '', null]) {
      expect(cheminInterne(piege, ici)).toBeNull();
    }
  });
});
