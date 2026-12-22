import { describe, expect, it } from 'vitest';
import { validerPreInscription } from '../validationPreInscription';

/** Tablette et serveur simulés ; `reponses` : issue de chaque appel au serveur. */
function scene(reponses: ('ok' | 'reseau' | number)[]) {
  const equipes: string[] = [];
  const valider = () =>
    validerPreInscription({
      creerEquipe: async () => {
        if (equipes.includes('r1')) return false;
        equipes.push('r1');
        return true;
      },
      accepter: async () => {
        const r = reponses.shift();
        if (r === 'reseau') throw new TypeError('Failed to fetch');
        if (typeof r === 'number') throw Object.assign(new Error('refus'), { status: r });
      },
      retirerEquipe: async () => {
        equipes.splice(equipes.indexOf('r1'), 1);
      },
    });
  return { equipes, valider };
}

describe('validerPreInscription', () => {
  it('crée l équipe et valide', async () => {
    const s = scene(['ok']);
    expect(await s.valider()).toEqual({ ok: true });
    expect(s.equipes).toEqual(['r1']);
  });

  it.each(['reseau', 500] as const)(
    'échec passager (%s) : message, et le second clic ne crée pas de doublon',
    async (panne) => {
      const s = scene([panne, 'ok']);
      const premier = await s.valider();
      expect(premier).toMatchObject({ ok: false });
      expect(s.equipes).toEqual(['r1']);
      expect(await s.valider()).toEqual({ ok: true });
      expect(s.equipes).toEqual(['r1']);
    },
  );

  it.each([409, 404])('refus du serveur (%i) : l équipe tout juste créée est retirée', async (code) => {
    const s = scene([code]);
    const res = await s.valider();
    expect(res).toMatchObject({ ok: false });
    expect(!res.ok && res.message).toMatch(/Aucune équipe/);
    expect(s.equipes).toEqual([]);
  });

  it('refus au second clic : l équipe déjà inscrite est gardée et signalée', async () => {
    const s = scene(['reseau', 409]);
    await s.valider();
    const res = await s.valider();
    expect(!res.ok && res.message).toMatch(/figure déjà/);
    expect(s.equipes).toEqual(['r1']);
  });
});
