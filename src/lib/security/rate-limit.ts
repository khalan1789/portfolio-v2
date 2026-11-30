/**
 * Limitation des envois du formulaire de contact, par client (adresse IP).
 *
 * Les heures des envois récents sont gardées en mémoire, sans dépendance.
 * Sur Vercel, chaque instance du serveur a sa propre mémoire : cette protection
 * complète la règle de limitation du pare-feu Vercel, elle ne la remplace pas.
 */

export const RATE_LIMIT_MAX_SUBMISSIONS = 5;
export const RATE_LIMIT_WINDOW_IN_MILLISECONDS = 10 * 60 * 1000;

/** Heures (en millisecondes) des envois acceptés, par client, sur la fenêtre en cours. */
const submissionTimestampsByClient = new Map<string, number[]>();

/** Oublie les envois sortis de la fenêtre, pour que la mémoire ne grossisse pas indéfiniment. */
function removeExpiredSubmissions(windowStart: number) {
   for (const [
      clientKey,
      submissionTimestamps,
   ] of submissionTimestampsByClient) {
      const recentSubmissionTimestamps = submissionTimestamps.filter(
         (submissionTimestamp) => submissionTimestamp > windowStart,
      );

      if (recentSubmissionTimestamps.length === 0) {
         submissionTimestampsByClient.delete(clientKey);
      } else {
         submissionTimestampsByClient.set(
            clientKey,
            recentSubmissionTimestamps,
         );
      }
   }
}

/**
 * Tente d'enregistrer un envoi pour ce client.
 * Renvoie true si l'envoi est accepté (et le compte), false si la limite est atteinte.
 * Un envoi refusé n'est pas compté.
 */
export function tryRegisterSubmission(clientKey: string): boolean {
   const now = Date.now();
   removeExpiredSubmissions(now - RATE_LIMIT_WINDOW_IN_MILLISECONDS);

   const recentSubmissionTimestamps =
      submissionTimestampsByClient.get(clientKey) ?? [];

   if (recentSubmissionTimestamps.length >= RATE_LIMIT_MAX_SUBMISSIONS) {
      return false;
   }

   submissionTimestampsByClient.set(clientKey, [
      ...recentSubmissionTimestamps,
      now,
   ]);
   return true;
}
