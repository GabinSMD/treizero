import { Rocket } from 'lucide-react';
import { useEffect, useRef, useState, type FormEvent } from 'react';
import { useLocation, useNavigate, useSearchParams } from 'react-router-dom';
import { LogoTreizero } from '../components/BouleLogo';
import {
  adoptLocalDataForNewOrg,
  compterEnAttente,
  getMeta,
  hasLocalConcours,
  setMeta,
  wipeLocalData,
} from '../db/local';
import { decisionChangementOrg } from '@shared';
import { MotDePasseOublie } from '../components/MotDePasseOublie';
import { isWelcomeDone, markWelcomeDone } from '../components/WelcomeModal';
import { annoncerNouveautes } from '../help/nouveautesState';
import { ouvrirDemoConcours } from '../db/actions';
import { postJson } from '../lib/api';
import {
  GUEST_ORG_ID,
  getSession,
  setSession,
  startGuestSession,
  type Session,
} from '../lib/session';
import { versionCourte, versionDetaillee } from '../lib/version';
import { syncNow } from '../sync/engine';

type Mode = 'login' | 'register' | 'oubli';

interface AuthResponse {
  token: string;
  user: Session['user'];
  org: Session['org'];
}

export function LoginPage() {
  const navigate = useNavigate();
  const existing = getSession();
  const [params] = useSearchParams();
  // La vitrine amène ici avec l'intention déjà exprimée (« créer un compte »).
  const { pathname, hash } = useLocation();
  // Lien reçu par e-mail : « /login#code=… ».
  const codeRecu = /^#code=([\w-]+)$/.exec(hash)?.[1] ?? '';
  const [mode, setMode] = useState<Mode>(
    codeRecu ? 'oubli' : params.get('mode') === 'inscription' ? 'register' : 'login',
  );
  const [orgName, setOrgName] = useState('');
  const [userName, setUserName] = useState('');
  const [email, setEmail] = useState('');
  const [password, setPassword] = useState('');
  const [inviteCode, setInviteCode] = useState('');
  // `/login?demo=1` : ancien lien de la démo, déjà partagé.
  const demo = pathname === '/demo' || params.get('demo') === '1';
  const [error, setError] = useState<string | null>(
    demo && existing && !existing.guest
      ? 'Vous êtes connecté à votre compte. Pour essayer la démo sans y toucher, ouvrez ce lien dans une fenêtre de navigation privée.'
      : null,
  );
  const [busy, setBusy] = useState(false);

  /**
   * « Essayer sans compte » depuis la vitrine ouvre directement le mode invité :
   * l'intention est déjà exprimée, la redemander ici serait un clic de trop.
   *
   * Seulement en l'absence de session : arriver ainsi alors qu'un compte est
   * ouvert ne doit pas effacer ses données sur un simple paramètre d'adresse —
   * dans ce cas le bouton reste là, avec sa demande de confirmation.
   *
   * « Essayer la démo » fait de même puis ouvre le concours d'exemple ; un
   * invité qui revient par ce lien garde ses données et retrouve le sien.
   */
  const [ouvertureInvite, setOuvertureInvite] = useState(
    demo ? !existing || existing.guest === true : params.get('invite') === '1' && !existing,
  );
  const inviteLance = useRef(false);

  useEffect(() => {
    if (!ouvertureInvite || inviteLance.current) return;
    inviteLance.current = true;
    const ouvrir = demo && existing?.guest ? ouvrirDemo() : startGuest();
    // En cas d'échec, l'écran de connexion plutôt qu'une attente sans fin.
    void ouvrir
      .catch(() => setError('Impossible d\'ouvrir la démo sur cet appareil.'))
      .finally(() => setOuvertureInvite(false));
  }, [ouvertureInvite]);

  const submit = async (e: FormEvent) => {
    e.preventDefault();
    setError(null);
    setBusy(true);
    try {
      const res =
        mode === 'login'
          ? await postJson<AuthResponse>('/api/auth/login', { email, password })
          : await postJson<AuthResponse>('/api/auth/register', {
              orgName,
              userName,
              email,
              password,
              inviteCode: inviteCode.trim() || undefined,
            });
      await entrer(res);
    } catch (err) {
      const offline = typeof navigator !== 'undefined' && !navigator.onLine;
      setError(
        offline
          ? 'Impossible de joindre le serveur (hors ligne).'
          : err instanceof Error
            ? err.message
            : 'Erreur inattendue',
      );
    } finally {
      setBusy(false);
    }
  };

  /** Ouvre la session reçue, sans perdre ce qui n'existe que sur cet appareil. */
  const entrer = async (res: AuthResponse) => {
    if (getSession()?.guest === true) {
      // Données créées en mode invité : proposer de les rattacher au compte.
      if (
        (await hasLocalConcours()) &&
        window.confirm(
          'Conserver les concours créés en mode invité et les rattacher à ce ' +
            'compte ? Ils seront alors sauvegardés en ligne.',
        )
      ) {
        await adoptLocalDataForNewOrg();
      } else {
        await wipeLocalData();
      }
    } else {
      // Les données locales appartiennent à une organisation : on purge ce qui
      // est récupérable — tout est sur le serveur de l'autre compte — et on ne
      // touche pas au reste. Ce qui n'a jamais été envoyé n'existe que sur cet
      // appareil : la synchronisation suspend alors et laisse le choix, plutôt
      // que d'effacer pendant que l'écran de connexion défile.
      const decision = decisionChangementOrg({
        orgLocale: await getMeta<string>('orgId'),
        orgSession: res.org.id,
        enAttente: await compterEnAttente(),
      });
      if (decision.action === 'purger') {
        await wipeLocalData();
      }
    }
    setSession({ token: res.token, user: res.user, org: res.org });
    void syncNow();
    navigate('/', { replace: true });
  };

  if (ouvertureInvite) {
    return (
      <div className="login-page">
        <div className="login-card login-card-attente">
          <div className="login-brand">
            <h1>
              <LogoTreizero />
            </h1>
          </div>
          <p className="login-tagline">
            {demo ? 'Ouverture de la démo…' : 'Ouverture du mode invité…'}
          </p>
        </div>
      </div>
    );
  }

  return (
    <div className="login-page">
      <div className="login-card">
        <div className="login-brand">
          <h1>
            <LogoTreizero />
          </h1>
        </div>
        <p className="login-tagline">
          Gestion de concours en ligne — poules, tableaux, consolante.
          <br />
          Fonctionne aussi <strong>sans connexion</strong> au boulodrome.
        </p>

        {mode === 'oubli' ? (
          <MotDePasseOublie<AuthResponse>
            codeInitial={codeRecu}
            onSession={entrer}
            onRetour={() => {
              // Le code reste dans l'adresse tant qu'on ne l'en retire pas.
              if (codeRecu) navigate('/login', { replace: true });
              setMode('login');
            }}
          />
        ) : (
          <>
            <div className="login-tabs">
              <button
                className={mode === 'login' ? 'active' : ''}
                onClick={() => setMode('login')}
                type="button"
              >
                Connexion
              </button>
              <button
                className={mode === 'register' ? 'active' : ''}
                onClick={() => setMode('register')}
                type="button"
              >
                Créer un compte club
              </button>
            </div>

            <form onSubmit={(e) => void submit(e)}>
              {mode === 'register' && (
                <>
                  {!inviteCode.trim() && (
                    <label>
                      Nom du club / de l'organisation
                      <input
                        value={orgName}
                        onChange={(e) => setOrgName(e.target.value)}
                        placeholder="La Boule Joyeuse"
                        autoComplete="organization"
                        required
                        minLength={2}
                      />
                    </label>
                  )}
                  <label>
                    Code d'invitation{' '}
                    <span className="label-hint">(facultatif — pour rejoindre un club existant)</span>
                    <input
                      value={inviteCode}
                      onChange={(e) => setInviteCode(e.target.value.toUpperCase())}
                      placeholder="Ex. K7MT2WQD"
                      maxLength={20}
                    />
                  </label>
                  <label>
                    Votre nom
                    <input
                      value={userName}
                      onChange={(e) => setUserName(e.target.value)}
                      placeholder="Prénom Nom"
                      autoComplete="name"
                      required
                      minLength={2}
                    />
                  </label>
          </>
            )}
            <label>
              E-mail
              <input
                type="email"
                value={email}
                onChange={(e) => setEmail(e.target.value)}
                placeholder="club@example.fr"
                autoComplete="email"
                inputMode="email"
                required
              />
            </label>
            <label>
              Mot de passe
              <input
                type="password"
                value={password}
                onChange={(e) => setPassword(e.target.value)}
                required
                minLength={8}
                placeholder="8 caractères minimum"
                autoComplete={mode === 'login' ? 'current-password' : 'new-password'}
              />
            </label>
            {error && <p className="form-error">{error}</p>}
            <button className="btn btn-primary btn-block" disabled={busy}>
              {busy ? '…' : mode === 'login' ? 'Se connecter' : 'Créer le compte'}
            </button>
            {mode === 'login' ? (
              <button type="button" className="btn-lien login-oubli" onClick={() => setMode('oubli')}>
                Mot de passe oublié ?
              </button>
            ) : (
              <p className="login-guest-hint">
                Votre nom et votre e-mail servent à vous connecter et à identifier les organisateurs
                du club. <a href="/confidentialite">En savoir plus</a>
              </p>
            )}
          </form>
          </>
        )}

        {existing && (
          <button
            className="btn btn-ghost btn-block"
            onClick={() => navigate('/', { replace: true })}
            type="button"
          >
            Continuer hors ligne — {existing.org.name}
          </button>
        )}

        {!existing?.guest && (
          <>
            <div className="login-divider">ou</div>
            <button
              className="btn btn-block"
              type="button"
              onClick={() => void startGuest()}
            >
              <Rocket className="ic" aria-hidden /> Essayer sans compte (mode invité)
            </button>
            <p className="login-guest-hint">
              Tout fonctionne, mais uniquement sur cet appareil. Créez un compte plus
              tard : vos concours invité pourront y être rattachés et sauvegardés en
              ligne.
            </p>
          </>
        )}

        <a className="login-retour" href="/">
          ← Découvrir l’application
        </a>

        <p className="login-version" title={versionDetaillee()}>
          {versionCourte()}
        </p>
      </div>
    </div>
  );

  async function startGuest(): Promise<void> {
    // Même règle qu'à la connexion : ce qui est déjà sur le serveur du compte
    // s'efface sans cérémonie, ce qui ne l'est pas mérite d'être annoncé.
    const enAttente = await compterEnAttente();
    const decision = decisionChangementOrg({
      orgLocale: await getMeta<string>('orgId'),
      orgSession: GUEST_ORG_ID,
      enAttente,
    });
    if (decision.action === 'proteger') {
      if (
        !window.confirm(
          `Des données d'un autre compte n'ont pas encore été envoyées au serveur : ` +
            `${enAttente} modification${enAttente > 1 ? 's' : ''} n'${enAttente > 1 ? 'existent' : 'existe'} que sur cet appareil ` +
            'et seront définitivement perdues. Continuer quand même ?',
        )
      ) {
        return;
      }
      await wipeLocalData();
    } else if (decision.action === 'purger') {
      await wipeLocalData();
    }
    await setMeta('orgId', GUEST_ORG_ID);
    startGuestSession();
    void syncNow(); // met immédiatement le badge en « Mode invité »
    if (demo) return ouvrirDemo();
    navigate('/', { replace: true });
  }

  async function ouvrirDemo(): Promise<void> {
    const id = await ouvrirDemoConcours();
    // La démo tient lieu d'accueil : à un nouveau venu, le journal des versions
    // passées n'apprend rien. Celui qui revient, lui, garde ses nouveautés.
    if (!isWelcomeDone()) annoncerNouveautes(true);
    markWelcomeDone();
    navigate(`/concours/${id}`, { replace: true });
  }
}
