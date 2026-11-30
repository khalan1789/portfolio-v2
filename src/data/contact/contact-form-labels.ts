import {
   CONTACT_FORM_LIMITS,
   type ContactFormErrorCode,
   type ContactFormFieldName,
   type ContactFormStatus,
   type ContactSubject,
} from "@/lib/validation/contact-form-schema";
import type { Locale } from "@/types/types";

export type ContactFormLabels = {
   requiredFieldsNotice: string;
   fields: Record<ContactFormFieldName, string>;
   subjectPlaceholder: string;
   subjectOptions: Record<ContactSubject, string>;
   fieldErrors: Record<
      ContactFormFieldName,
      Partial<Record<ContactFormErrorCode, string>>
   >;
   /** Message de secours si un code d'erreur n'a pas de traduction pour ce champ. */
   defaultFieldError: string;
   submitButton: string;
   submitButtonPending: string;
   statusMessages: Record<Exclude<ContactFormStatus, "idle">, string>;
   verificationMessages: Record<"missing" | "unavailable", string>;
   honeypotLabel: string;
   privacyNotice: PrivacyNoticeLabels;
};

export type PrivacyNoticeLabels = {
   summary: string;
   detailsToggle: string;
   sections: { title: string; text: string }[];
   cnilInformation: string;
   cnilLinkLabel: string;
   cnilUrl: string;
};

const { nameMaxLength, emailMaxLength, messageMinLength, messageMaxLength } =
   CONTACT_FORM_LIMITS;

export const CONTACT_FORM_LABELS: Record<Locale, ContactFormLabels> = {
   fr: {
      requiredFieldsNotice: "Tous les champs sont obligatoires.",
      fields: {
         lastName: "Nom",
         firstName: "Prénom",
         email: "E-mail",
         subject: "Motif de votre message",
         message: "Message",
      },
      subjectPlaceholder: "Choisissez un motif",
      subjectOptions: {
         jobOpportunity: "Opportunité d'emploi (CDI / CDD)",
         freelanceProject: "Mission freelance",
         otherRequest: "Autre demande",
      },
      fieldErrors: {
         lastName: {
            required: "Veuillez indiquer votre nom.",
            tooLong: `Le nom ne doit pas dépasser ${nameMaxLength} caractères.`,
            invalidCharacters:
               "Le nom ne peut contenir que des lettres de l'alphabet latin, des espaces, des tirets, des apostrophes et des points.",
         },
         firstName: {
            required: "Veuillez indiquer votre prénom.",
            tooLong: `Le prénom ne doit pas dépasser ${nameMaxLength} caractères.`,
            invalidCharacters:
               "Le prénom ne peut contenir que des lettres de l'alphabet latin, des espaces, des tirets, des apostrophes et des points.",
         },
         email: {
            required: "Veuillez indiquer votre adresse e-mail.",
            tooLong: `L'adresse e-mail ne doit pas dépasser ${emailMaxLength} caractères.`,
            invalidEmail:
               "Veuillez indiquer une adresse e-mail valide, par exemple nom@exemple.fr.",
         },
         subject: {
            required: "Veuillez choisir le motif de votre message.",
            invalidSubject: "Veuillez choisir un motif dans la liste.",
         },
         message: {
            required: "Veuillez écrire votre message.",
            tooShort: `Le message doit contenir au moins ${messageMinLength} caractères.`,
            tooLong: `Le message ne doit pas dépasser ${messageMaxLength} caractères.`,
            invalidCharacters:
               "Le message contient des caractères non autorisés. Utilisez l'alphabet latin, des chiffres, la ponctuation courante ou des emojis.",
         },
      },
      defaultFieldError: "Ce champ n'est pas valide.",
      submitButton: "Envoyer",
      submitButtonPending: "Envoi en cours…",
      statusMessages: {
         success:
            "Merci, votre message a bien été envoyé. Je vous réponds rapidement.",
         validationError:
            "Certains champs ne sont pas valides. Merci de les corriger.",
         verificationError:
            "La vérification anti-robot a échoué. Merci de renvoyer votre message.",
         rateLimited:
            "Vous avez envoyé plusieurs messages en peu de temps. Merci de réessayer dans quelques minutes.",
         sendingError:
            "Votre message n'a pas pu être envoyé. Merci de réessayer dans quelques instants.",
      },
      verificationMessages: {
         missing:
            "La vérification anti-robot n'est pas encore terminée. Merci de patienter quelques secondes avant d'envoyer votre message.",
         unavailable:
            "La vérification anti-robot n'a pas pu se charger. Vérifiez votre connexion ou votre bloqueur de publicités, puis rechargez la page.",
      },
      honeypotLabel: "Ne pas remplir ce champ",
      privacyNotice: {
         summary:
            "Vos informations servent uniquement à répondre à votre message.",
         detailsToggle: "En savoir plus sur l'utilisation de vos données",
         sections: [
            {
               title: "Responsable du traitement",
               text: "Benjamin Ducau, auteur de ce portfolio.",
            },
            {
               title: "Finalité",
               text: "Répondre à votre message et assurer le suivi de notre échange. Vos données ne sont ni revendues, ni utilisées à d'autres fins.",
            },
            {
               title: "Base légale",
               text: "Mon intérêt légitime à répondre aux messages qui me sont adressés (article 6.1.f du RGPD).",
            },
            {
               title: "Données collectées",
               text: "Nom, prénom, adresse e-mail, motif et message. Tous ces champs sont nécessaires pour traiter votre demande : sans eux, votre message ne peut pas être envoyé.",
            },
            {
               title: "Destinataires",
               text: "Moi seul. Pour fonctionner, ce site s'appuie sur des prestataires techniques : Vercel (hébergement), Resend (envoi de votre message par e-mail) et Cloudflare Turnstile (protection contre les robots, qui analyse des informations techniques sur votre navigateur). Certains peuvent traiter des données en dehors de l'Union européenne, notamment aux États-Unis.",
            },
            {
               title: "Durée de conservation",
               text: "Votre message est conservé dans ma messagerie le temps de vous répondre et de suivre notre échange, puis supprimé au plus tard 3 ans après notre dernier contact.",
            },
            {
               title: "Vos droits",
               text: "Vous pouvez accéder à vos données, les rectifier, les effacer, en limiter l'utilisation ou vous opposer à leur traitement. Pour cela, écrivez-moi via ce formulaire en choisissant le motif « Autre demande ». Si vous estimez, après m'avoir contacté, que vos droits ne sont pas respectés, vous pouvez adresser une réclamation à la CNIL.",
            },
         ],
         cnilInformation: "Pour en savoir plus sur vos droits, rendez-vous sur",
         cnilLinkLabel: "le site de la CNIL",
         cnilUrl: "https://www.cnil.fr/fr",
      },
   },
   en: {
      requiredFieldsNotice: "All fields are required.",
      fields: {
         lastName: "Last name",
         firstName: "First name",
         email: "Email",
         subject: "Reason for your message",
         message: "Message",
      },
      subjectPlaceholder: "Choose a reason",
      subjectOptions: {
         jobOpportunity: "Job opportunity (permanent / fixed-term)",
         freelanceProject: "Freelance project",
         otherRequest: "Other request",
      },
      fieldErrors: {
         lastName: {
            required: "Please enter your last name.",
            tooLong: `Your last name must not exceed ${nameMaxLength} characters.`,
            invalidCharacters:
               "Your last name can only contain letters of the Latin alphabet, spaces, hyphens, apostrophes and periods.",
         },
         firstName: {
            required: "Please enter your first name.",
            tooLong: `Your first name must not exceed ${nameMaxLength} characters.`,
            invalidCharacters:
               "Your first name can only contain letters of the Latin alphabet, spaces, hyphens, apostrophes and periods.",
         },
         email: {
            required: "Please enter your email address.",
            tooLong: `Your email address must not exceed ${emailMaxLength} characters.`,
            invalidEmail:
               "Please enter a valid email address, for example name@example.com.",
         },
         subject: {
            required: "Please choose the reason for your message.",
            invalidSubject: "Please choose a reason from the list.",
         },
         message: {
            required: "Please write your message.",
            tooShort: `Your message must contain at least ${messageMinLength} characters.`,
            tooLong: `Your message must not exceed ${messageMaxLength} characters.`,
            invalidCharacters:
               "Your message contains characters that are not allowed. Please use the Latin alphabet, digits, common punctuation or emojis.",
         },
      },
      defaultFieldError: "This field is not valid.",
      submitButton: "Send",
      submitButtonPending: "Sending…",
      statusMessages: {
         success:
            "Thank you, your message has been sent. I'll get back to you shortly.",
         validationError: "Some fields are not valid. Please correct them.",
         verificationError:
            "The anti-bot verification failed. Please send your message again.",
         rateLimited:
            "You have sent several messages in a short time. Please try again in a few minutes.",
         sendingError:
            "Your message could not be sent. Please try again in a few moments.",
      },
      verificationMessages: {
         missing:
            "The anti-bot verification is not finished yet. Please wait a few seconds before sending your message.",
         unavailable:
            "The anti-bot verification could not load. Check your connection or your ad blocker, then reload the page.",
      },
      honeypotLabel: "Do not fill in this field",
      privacyNotice: {
         summary: "Your information is only used to reply to your message.",
         detailsToggle: "Learn more about how your data is used",
         sections: [
            {
               title: "Data controller",
               text: "Benjamin Ducau, author of this portfolio.",
            },
            {
               title: "Purpose",
               text: "Replying to your message and following up on our conversation. Your data is never sold or used for any other purpose.",
            },
            {
               title: "Legal basis",
               text: "My legitimate interest in replying to the messages I receive (Article 6(1)(f) of the GDPR).",
            },
            {
               title: "Data collected",
               text: "Last name, first name, email address, reason and message. All of these fields are needed to handle your request: without them, your message cannot be sent.",
            },
            {
               title: "Recipients",
               text: "Only me. To work, this site relies on technical providers: Vercel (hosting), Resend (sending your message by email) and Cloudflare Turnstile (bot protection, which analyzes technical information about your browser). Some of them may process data outside the European Union, particularly in the United States.",
            },
            {
               title: "Retention period",
               text: "Your message is kept in my mailbox for as long as needed to reply and follow up on our conversation, then deleted no later than 3 years after our last contact.",
            },
            {
               title: "Your rights",
               text: "You can access, correct or delete your data, restrict its use or object to its processing. To do so, write to me through this form and choose the reason “Other request”. If, after contacting me, you believe your rights are not being respected, you can file a complaint with the CNIL, the French data protection authority.",
            },
         ],
         cnilInformation: "To learn more about your rights, visit",
         cnilLinkLabel: "the CNIL website",
         cnilUrl: "https://www.cnil.fr/en",
      },
   },
};

export function getContactFormErrorMessage(
   labels: ContactFormLabels,
   fieldName: ContactFormFieldName,
   errorCode: ContactFormErrorCode,
): string {
   return labels.fieldErrors[fieldName][errorCode] ?? labels.defaultFieldError;
}
