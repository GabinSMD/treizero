import type { EnvoiReinitialisation } from './comptes.js';

/**
 * Lien de réinitialisation par e-mail (Brevo), actif seulement si le serveur a
 * les trois réglages. L'adresse du lien vient de `APP_URL`, jamais de la
 * requête : un en-tête `Host` forgé enverrait le code ailleurs.
 */
export function envoiParBrevo(env: NodeJS.ProcessEnv): EnvoiReinitialisation | undefined {
  const { BREVO_API_KEY: cle, EMAIL_FROM_ADDRESS: expediteur, APP_URL: site } = env;
  if (!cle || !expediteur || !site) return undefined;
  return async (adresse, code) => {
    // Après le #, le code n'est ni envoyé au serveur ni écrit dans ses journaux.
    const lien = `${site.replace(/\/+$/, '')}/login#code=${code}`;
    const res = await fetch('https://api.brevo.com/v3/smtp/email', {
      method: 'POST',
      headers: { 'api-key': cle, 'content-type': 'application/json' },
      signal: AbortSignal.timeout(10_000),
      body: JSON.stringify({
        sender: { name: 'Treizéro', email: expediteur },
        to: [{ email: adresse }],
        subject: 'Votre nouveau mot de passe Treizéro',
        textContent:
          'Bonjour,\n\n' +
          'Pour choisir un nouveau mot de passe, ouvrez ce lien dans l\'heure :\n' +
          `${lien}\n\n` +
          'Si vous n\'avez rien demandé, ignorez ce message : votre mot de passe ne change pas.\n',
      }),
    });
    if (!res.ok) throw new Error(`Brevo a répondu ${res.status}`);
  };
}
