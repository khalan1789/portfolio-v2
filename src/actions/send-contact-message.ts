"use server";

import { headers } from "next/headers";
import { tryRegisterSubmission } from "@/lib/security/rate-limit";
import { verifyTurnstileToken } from "@/lib/security/verify-turnstile-token";
import {
   contactFormSchema,
   getContactFormFieldErrors,
   readContactFormValues,
   TURNSTILE_RESPONSE_FIELD_NAME,
   type ContactFormState,
   type ContactSubject,
} from "@/lib/validation/contact-form-schema";

const RESEND_API_URL = "https://api.resend.com/emails";
// Adresse de test de Resend : elle n'écrit qu'à l'adresse du compte Resend.
// À remplacer par une adresse du domaine une fois celui-ci vérifié dans Resend.
const SENDER = "Portfolio <onboarding@resend.dev>";
const RESEND_TIMEOUT_IN_MILLISECONDS = 10_000;
/** Compteur partagé par toutes les requêtes dont l'adresse IP est inconnue. */
const UNKNOWN_CLIENT_KEY = "unknown";

/**
 * Adresse IP du visiteur. Sur Vercel, l'en-tête x-forwarded-for est fixé par la plateforme :
 * la première adresse de la liste est celle du client, les suivantes celles des intermédiaires.
 */
async function getClientIpAddress(): Promise<string> {
   const requestHeaders = await headers();
   const forwardedForHeader = requestHeaders.get("x-forwarded-for");
   const clientIpAddress = forwardedForHeader?.split(",")[0]?.trim();

   return clientIpAddress || UNKNOWN_CLIENT_KEY;
}

/** Mot-clé placé dans l'objet du mail, pratique pour trier ou filtrer sa boîte. */
const EMAIL_SUBJECT_KEYWORDS: Record<ContactSubject, string> = {
   jobOpportunity: "Emploi",
   freelanceProject: "Freelance",
   otherRequest: "Autre",
};

const EMAIL_SUBJECT_REASONS: Record<ContactSubject, string> = {
   jobOpportunity: "Opportunité d'emploi (CDI / CDD)",
   freelanceProject: "Mission freelance",
   otherRequest: "Autre demande",
};

export async function sendContactMessage(
   _previousState: ContactFormState,
   formData: FormData,
): Promise<ContactFormState> {
   // Honeypot : seuls les bots remplissent ce champ caché. On simule un succès pour ne rien leur révéler.
   if (formData.get("website")) {
      return { status: "success" };
   }

   const submittedValues = readContactFormValues(formData);

   // Chaque envoi qui atteint le serveur compte, même invalide : un script qui
   // enverrait des données incorrectes en boucle est bloqué lui aussi.
   if (!tryRegisterSubmission(await getClientIpAddress())) {
      return { status: "rateLimited", submittedValues };
   }

   const validationResult = contactFormSchema.safeParse(submittedValues);

   if (!validationResult.success) {
      return {
         status: "validationError",
         fieldErrors: getContactFormFieldErrors(validationResult.error),
         submittedValues,
      };
   }

   // Vérifiée après la validation : on n'interroge Cloudflare que pour des données valides.
   const turnstileToken = formData.get(TURNSTILE_RESPONSE_FIELD_NAME);
   const isHumanVerified =
      typeof turnstileToken === "string" &&
      (await verifyTurnstileToken(turnstileToken));

   if (!isHumanVerified) {
      return { status: "verificationError", submittedValues };
   }

   const resendApiKey = process.env.RESEND_API_KEY;
   const contactRecipientEmail = process.env.CONTACT_RECIPIENT_EMAIL;

   if (!resendApiKey || !contactRecipientEmail) {
      console.error(
         "RESEND_API_KEY or CONTACT_RECIPIENT_EMAIL is not defined in the environment variables",
      );
      return { status: "sendingError", submittedValues };
   }

   const { lastName, firstName, email, subject, message } =
      validationResult.data;
   const senderFullName = `${firstName} ${lastName}`;

   try {
      const resendResponse = await fetch(RESEND_API_URL, {
         method: "POST",
         headers: {
            Authorization: `Bearer ${resendApiKey}`,
            "Content-Type": "application/json",
         },
         body: JSON.stringify({
            from: SENDER,
            to: contactRecipientEmail,
            reply_to: email,
            subject: `[${EMAIL_SUBJECT_KEYWORDS[subject]}] Nouveau message de ${senderFullName}`,
            text: [
               `Motif : ${EMAIL_SUBJECT_REASONS[subject]}`,
               `De : ${senderFullName} <${email}>`,
               "",
               message,
            ].join("\n"),
         }),
         signal: AbortSignal.timeout(RESEND_TIMEOUT_IN_MILLISECONDS),
      });

      if (!resendResponse.ok) {
         console.error(
            "Resend refused the contact message:",
            resendResponse.status,
            await resendResponse.text(),
         );
         return { status: "sendingError", submittedValues };
      }
   } catch (unexpectedError) {
      console.error(
         "Unexpected error while sending the contact message:",
         unexpectedError,
      );
      return { status: "sendingError", submittedValues };
   }

   return { status: "success" };
}
