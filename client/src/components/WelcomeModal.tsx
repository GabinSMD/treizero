import { Dices, GraduationCap, MessageCircle, Target, Trophy, WifiOff } from 'lucide-react';
import { useState } from 'react';
import { useNavigate } from 'react-router-dom';
import { createDemoConcours } from '../db/actions';
import { demarrerParcours } from '../help/parcoursState';
import { parcoursDecouverte } from '@shared';
import { BouleLogo } from './BouleLogo';

const WELCOME_KEY = 'petanque.welcomeDone';

export function isWelcomeDone(): boolean {
  return localStorage.getItem(WELCOME_KEY) === '1';
}

export function markWelcomeDone(): void {
  localStorage.setItem(WELCOME_KEY, '1');
}

/** Écran de bienvenue à la première utilisation. */
export function WelcomeModal({ onClose }: { onClose: () => void }) {
  const navigate = useNavigate();
  const [busy, setBusy] = useState(false);

  const close = () => {
    markWelcomeDone();
    onClose();
  };

  const visit = () => {
    markWelcomeDone();
    onClose();
    demarrerParcours(parcoursDecouverte);
  };

  const demo = async () => {
    setBusy(true);
    markWelcomeDone();
    const id = await createDemoConcours();
    onClose();
    navigate(`/concours/${id}`);
  };

  return (
    <div className="modal-backdrop" onClick={close}>
      <div className="modal welcome-modal" onClick={(e) => e.stopPropagation()}>
        <div className="welcome-brand">
          <BouleLogo />
          <h2>Bienvenue sur Treizéro !</h2>
        </div>
        <p>Organisez vos concours de bout en bout, même sans connexion :</p>
        <ul className="welcome-list">
          <li><Dices className="ic" aria-hidden /> <strong>Poules à la FFPJP</strong> — tirage, barrage, qualifications automatiques.</li>
          <li><Trophy className="ic" aria-hidden /> <strong>Tableaux</strong> — cadrage, consolante, correction en cascade.</li>
          <li><WifiOff className="ic" aria-hidden /> <strong>Hors ligne</strong> — tout fonctionne au boulodrome, la synchronisation reprend au retour du réseau.</li>
        </ul>
        <div className="welcome-actions">
          <button className="btn btn-primary" onClick={visit}>
            <GraduationCap className="ic" aria-hidden /> Commencer la visite guidée
          </button>
          <button className="btn" onClick={() => void demo()} disabled={busy}>
            {busy ? 'Création…' : <><Target className="ic" aria-hidden /> {'Créer un concours d\'exemple'}</>}
          </button>
          <button className="btn btn-ghost" onClick={close}>
            Plus tard
          </button>
        </div>
        <p className="welcome-hint">
          Vous retrouverez la visite guidée et tous les guides pas à pas dans
          l'assistant <MessageCircle className="ic" aria-hidden /> (en bas à droite).
        </p>
      </div>
    </div>
  );
}
