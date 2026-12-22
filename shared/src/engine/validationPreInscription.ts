/**
 * Validation d'une pré-inscription en ligne à la table de marque (#210).
 *
 * Deux écritures se suivent : l'équipe sur la tablette, puis l'accord du
 * serveur. La seconde peut échouer (réseau coupé, pré-inscription refusée
 * entre-temps par une autre tablette). L'équipe porte l'identifiant de la
 * pré-inscription : un second clic, ou une autre tablette, retrouve la même
 * équipe au lieu d'en créer une en double.
 */

export interface EtapesValidation {
  /** Crée l'équipe si elle n'existe pas encore. `true` si elle vient d'être créée. */
  creerEquipe: () => Promise<boolean>;
  /** Demande l'accord du serveur. Une réponse d'erreur porte son `status` HTTP. */
  accepter: () => Promise<unknown>;
  /** Retire l'équipe créée. */
  retirerEquipe: () => Promise<unknown>;
}

export type ResultatValidation = { ok: true } | { ok: false; message: string };

/** Le serveur a répondu que cette pré-inscription ne peut plus être validée. */
function refusDefinitif(err: unknown): boolean {
  const status = (err as { status?: unknown } | null | undefined)?.status;
  return status === 404 || status === 409;
}

export async function validerPreInscription(
  etapes: EtapesValidation,
): Promise<ResultatValidation> {
  const creee = await etapes.creerEquipe();
  try {
    await etapes.accepter();
    return { ok: true };
  } catch (err) {
    if (!refusDefinitif(err)) {
      return {
        ok: false,
        message:
          'L\'équipe est inscrite, mais le serveur n\'a pas confirmé la validation. Si la pré-inscription est encore à valider, cliquez de nouveau sur « Valider » : l\'équipe ne sera pas créée une seconde fois.',
      };
    }
    // On ne retire que l'équipe créée par ce clic : une équipe plus ancienne a
    // pu être synchronisée, et même entrer dans un tirage fait ailleurs.
    if (creee) {
      await etapes.retirerEquipe();
      return {
        ok: false,
        message:
          'Cette pré-inscription n\'est plus à valider : elle a été traitée sur un autre appareil, ou le tirage a eu lieu. Aucune équipe n\'a été ajoutée.',
      };
    }
    return {
      ok: false,
      message:
        'Cette pré-inscription n\'est plus à valider, mais son équipe figure déjà parmi les équipes inscrites. Supprimez-la si elle ne doit pas jouer.',
    };
  }
}
