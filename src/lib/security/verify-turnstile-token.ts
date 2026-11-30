/**
 * Vérification côté serveur du jeton Cloudflare Turnstile.
 * À n'appeler que depuis le serveur : la clé secrète ne doit jamais atteindre le navigateur.
 */

const TURNSTILE_VERIFY_URL =
   "https://challenges.cloudflare.com/turnstile/v0/siteverify";
const TURNSTILE_TIMEOUT_IN_MILLISECONDS = 10_000;
// Longueur maximale d'un jeton selon la documentation de Cloudflare
const TURNSTILE_TOKEN_MAX_LENGTH = 2048;

type TurnstileVerificationResponse = {
   success: boolean;
   "error-codes"?: string[];
};

export async function verifyTurnstileToken(token: string): Promise<boolean> {
   const turnstileSecretKey = process.env.TURNSTILE_SECRET_KEY;

   if (!turnstileSecretKey) {
      console.error(
         "TURNSTILE_SECRET_KEY is not defined in the environment variables",
      );
      return false;
   }

   if (token === "" || token.length > TURNSTILE_TOKEN_MAX_LENGTH) {
      return false;
   }

   try {
      const verificationResponse = await fetch(TURNSTILE_VERIFY_URL, {
         method: "POST",
         headers: { "Content-Type": "application/json" },
         body: JSON.stringify({ secret: turnstileSecretKey, response: token }),
         signal: AbortSignal.timeout(TURNSTILE_TIMEOUT_IN_MILLISECONDS),
      });

      if (!verificationResponse.ok) {
         console.error(
            "Turnstile verification request failed:",
            verificationResponse.status,
         );
         return false;
      }

      const verificationResult =
         (await verificationResponse.json()) as TurnstileVerificationResponse;

      if (!verificationResult.success) {
         console.warn(
            "Turnstile rejected the token:",
            verificationResult["error-codes"],
         );
      }

      return verificationResult.success === true;
   } catch (unexpectedError) {
      console.error(
         "Unexpected error while verifying the Turnstile token:",
         unexpectedError,
      );
      return false;
   }
}
