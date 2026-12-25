import { useEffect, useState } from 'react';

const PAUSE_MS = 6000;
/** Quelqu'un parcourt l'écran à la main : on lui laisse le temps de lire. */
const REPRISE_MS = 30_000;
const PIXELS_PAR_SECONDE = 45;

/**
 * Fait défiler l'écran du club quand tout ne tient pas : pause en haut, descente
 * lente, pause en bas, retour en haut. Personne n'est devant la télévision pour
 * tourner la page. Rend `true` si la page dépasse, pour ne proposer le réglage
 * que dans ce cas.
 */
export function useDefilementAuto(actif: boolean): boolean {
  const [depasse, setDepasse] = useState(false);

  useEffect(() => {
    let position = window.scrollY;
    let attendreJusqua = performance.now() + PAUSE_MS;
    let avant = performance.now();
    let image = 0;
    let enBas = false;

    const course = () => document.documentElement.scrollHeight - window.innerHeight;

    const avancer = (maintenant: number) => {
      // Un onglet resté en arrière-plan ne doit pas faire un bond au retour.
      const ecoule = Math.min(maintenant - avant, 100);
      avant = maintenant;
      const max = course();
      if (max > 40 && maintenant >= attendreJusqua) {
        if (enBas) {
          enBas = false;
          position = 0;
          attendreJusqua = maintenant + PAUSE_MS;
        } else {
          position = Math.min(max, position + (PIXELS_PAR_SECONDE * ecoule) / 1000);
          if (position >= max) {
            enBas = true;
            attendreJusqua = maintenant + PAUSE_MS;
          }
        }
        window.scrollTo({ top: position, behavior: 'instant' });
      }
      image = requestAnimationFrame(avancer);
    };

    const mesurer = () => setDepasse(course() > 40);
    mesurer();
    const observateur = new ResizeObserver(mesurer);
    observateur.observe(document.body);
    window.addEventListener('resize', mesurer);

    const laMain = () => {
      attendreJusqua = performance.now() + REPRISE_MS;
    };
    const reprendreIci = () => {
      // La position ne suit la page que pendant la pause : sinon l'arrondi du
      // navigateur ralentirait le défilement.
      if (performance.now() < attendreJusqua) {
        position = window.scrollY;
        enBas = position >= course() - 1;
      }
    };
    const gestes = ['wheel', 'touchstart', 'pointerdown', 'keydown'] as const;
    if (actif) {
      for (const g of gestes) window.addEventListener(g, laMain, { passive: true });
      window.addEventListener('scroll', reprendreIci, { passive: true });
      image = requestAnimationFrame(avancer);
    }
    return () => {
      cancelAnimationFrame(image);
      observateur.disconnect();
      window.removeEventListener('resize', mesurer);
      for (const g of gestes) window.removeEventListener(g, laMain);
      window.removeEventListener('scroll', reprendreIci);
    };
  }, [actif]);

  return depasse;
}
