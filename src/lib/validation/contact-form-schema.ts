import { z } from "zod";

export const CONTACT_FORM_FIELD_NAMES = [
   "lastName",
   "firstName",
   "email",
   "subject",
   "message",
] as const;

export const CONTACT_SUBJECTS = [
   "jobOpportunity",
   "freelanceProject",
   "otherRequest",
] as const;

export const CONTACT_FORM_ERROR_CODES = [
   "required",
   "tooShort",
   "tooLong",
   "invalidCharacters",
   "invalidEmail",
   "invalidSubject",
   "invalid",
] as const;

/** Champ caché ajouté automatiquement au formulaire par le widget Cloudflare Turnstile. */
export const TURNSTILE_RESPONSE_FIELD_NAME = "cf-turnstile-response";

export const CONTACT_FORM_LIMITS = {
   nameMaxLength: 50,
   emailMaxLength: 254,
   messageMinLength: 10,
   messageMaxLength: 5000,
} as const;

export type ContactFormFieldName = (typeof CONTACT_FORM_FIELD_NAMES)[number];
export type ContactSubject = (typeof CONTACT_SUBJECTS)[number];
export type ContactFormErrorCode = (typeof CONTACT_FORM_ERROR_CODES)[number];

/** Valeurs brutes, telles que saisies dans le formulaire. */
export type ContactFormValues = Record<ContactFormFieldName, string>;
export type ContactFormFieldErrors = Partial<
   Record<ContactFormFieldName, ContactFormErrorCode>
>;

export type ContactFormStatus =
   | "idle"
   | "success"
   | "validationError"
   | "verificationError"
   | "rateLimited"
   | "sendingError";

export type ContactFormState = {
   status: ContactFormStatus;
   fieldErrors?: ContactFormFieldErrors;
   /** Renvoyées en cas d'échec pour que le visiteur ne perde pas sa saisie. */
   submittedValues?: ContactFormValues;
};

/*
 * Listes blanches : on décrit ce qui est autorisé, tout le reste est refusé.
 * Les textes sont normalisés (forme NFC) avant d'être vérifiés : un accent saisi
 * en deux caractères (« e » suivi de l'accent seul) devient une seule lettre « é ».
 */

// Lettres de l'alphabet latin (accents compris), espaces, apostrophes droites et typographiques, points, tirets
const ALLOWED_NAME_CHARACTERS = /^[\p{Script=Latin} '’.-]+$/u;

/*
 * Message : lettres de l'alphabet latin, chiffres, espace, tabulation, retours à la ligne,
 * espaces insécables (insérées automatiquement par Word et les correcteurs français)
 * et ponctuation courante.
 */
const ALLOWED_MESSAGE_CHARACTERS =
   /^[\p{Script=Latin}0-9 \t\n\r\u00A0\u202F.,;:!?'"’‘“”«»\-–—()[\]{}/\\@#&%*+=_<>€$£~^|`°…§•]*$/u;

/*
 * Emojis complets : un pictogramme, éventuellement avec un sélecteur de variante (❤)
 * ou une couleur de peau (👍🏽), éventuellement relié à d'autres par un liant invisible (👨‍💻),
 * mais aussi les drapeaux (🇫🇷) et les touches (#️⃣).
 * Un liant ou un sélecteur isolé ne correspond à aucun emoji et reste donc refusé.
 */
const EMOJI_SEQUENCES =
   /\p{Extended_Pictographic}(?:\uFE0F|\p{Emoji_Modifier})?(?:\u200D\p{Extended_Pictographic}(?:\uFE0F|\p{Emoji_Modifier})?)*|\p{Regional_Indicator}{2}|[#*0-9]\uFE0F\u20E3/gu;

function containsOnlyAllowedMessageCharacters(messageContent: string) {
   const messageWithoutEmojis = messageContent.replace(EMOJI_SEQUENCES, "");
   return ALLOWED_MESSAGE_CHARACTERS.test(messageWithoutEmojis);
}

const nameSchema = z
   .string()
   .trim()
   .normalize("NFC")
   .min(1, "required")
   .max(CONTACT_FORM_LIMITS.nameMaxLength, "tooLong")
   .regex(ALLOWED_NAME_CHARACTERS, "invalidCharacters");

export const contactFormSchema = z.object({
   lastName: nameSchema,
   firstName: nameSchema,
   email: z
      .string()
      .trim()
      .toLowerCase()
      .min(1, "required")
      .max(CONTACT_FORM_LIMITS.emailMaxLength, "tooLong")
      .pipe(z.email("invalidEmail")),
   subject: z
      .string()
      .min(1, "required")
      .pipe(z.enum(CONTACT_SUBJECTS, "invalidSubject")),
   message: z
      .string()
      .trim()
      .normalize("NFC")
      .min(1, "required")
      .min(CONTACT_FORM_LIMITS.messageMinLength, "tooShort")
      .max(CONTACT_FORM_LIMITS.messageMaxLength, "tooLong")
      .refine(containsOnlyAllowedMessageCharacters, "invalidCharacters"),
});

export type ContactFormData = z.infer<typeof contactFormSchema>;

function toContactFormErrorCode(message: string): ContactFormErrorCode {
   const knownErrorCode = CONTACT_FORM_ERROR_CODES.find(
      (errorCode) => errorCode === message,
   );
   return knownErrorCode ?? "invalid";
}

export function readContactFormValues(formData: FormData): ContactFormValues {
   const readFieldValue = (fieldName: ContactFormFieldName) => {
      const fieldValue = formData.get(fieldName);
      return typeof fieldValue === "string" ? fieldValue : "";
   };

   return {
      lastName: readFieldValue("lastName"),
      firstName: readFieldValue("firstName"),
      email: readFieldValue("email"),
      subject: readFieldValue("subject"),
      message: readFieldValue("message"),
   };
}

/** Valide un seul champ, pour le retour immédiat au blur. */
export function validateContactFormField(
   fieldName: ContactFormFieldName,
   fieldValue: string,
): ContactFormErrorCode | undefined {
   const fieldValidationResult =
      contactFormSchema.shape[fieldName].safeParse(fieldValue);

   if (fieldValidationResult.success) {
      return undefined;
   }

   return toContactFormErrorCode(fieldValidationResult.error.issues[0].message);
}

/** Garde la première erreur de chaque champ. */
export function getContactFormFieldErrors(
   validationError: z.ZodError,
): ContactFormFieldErrors {
   const fieldErrors: ContactFormFieldErrors = {};

   for (const issue of validationError.issues) {
      const fieldName = issue.path[0] as ContactFormFieldName;
      fieldErrors[fieldName] ??= toContactFormErrorCode(issue.message);
   }

   return fieldErrors;
}

/** Premier champ en erreur dans l'ordre du formulaire. */
export function getFirstInvalidFieldName(
   fieldErrors: ContactFormFieldErrors,
): ContactFormFieldName | undefined {
   return CONTACT_FORM_FIELD_NAMES.find((fieldName) => fieldErrors[fieldName]);
}
