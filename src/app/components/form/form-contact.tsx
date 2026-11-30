"use client";

import {
   useActionState,
   useEffect,
   useRef,
   useState,
   type ChangeEvent,
   type FocusEvent,
   type FormEvent,
} from "react";
import { sendContactMessage } from "@/actions/send-contact-message";
import ContactPrivacyNotice from "@/app/components/form/contact-privacy-notice";
import TurnstileWidget from "@/app/components/form/turnstile-widget";
import { useLocale } from "@/context/useLocale";
import {
   CONTACT_FORM_LABELS,
   getContactFormErrorMessage,
} from "@/data/contact/contact-form-labels";
import {
   CONTACT_FORM_FIELD_NAMES,
   CONTACT_FORM_LIMITS,
   CONTACT_SUBJECTS,
   contactFormSchema,
   getContactFormFieldErrors,
   getFirstInvalidFieldName,
   readContactFormValues,
   TURNSTILE_RESPONSE_FIELD_NAME,
   validateContactFormField,
   type ContactFormErrorCode,
   type ContactFormFieldName,
   type ContactFormState,
} from "@/lib/validation/contact-form-schema";

type FieldElement = HTMLInputElement | HTMLSelectElement | HTMLTextAreaElement;

/**
 * Erreurs gérées côté client, par champ.
 * null signifie que le champ a été corrigé : une erreur renvoyée par le serveur ne doit plus s'afficher.
 */
type ClientFieldErrors = Partial<
   Record<ContactFormFieldName, ContactFormErrorCode | null>
>;

/**
 * missing : envoi tenté avant la fin de la vérification anti-robot.
 * unavailable : le widget Turnstile n'a pas pu se charger ou a échoué.
 */
type VerificationError = "missing" | "unavailable";

const initialFormState: ContactFormState = { status: "idle" };

const FIELD_CLASS_NAME =
   "bg-card border border-tercary rounded p-1 aria-[invalid=true]:border-2 aria-[invalid=true]:border-alert";

function getErrorMessageId(fieldName: ContactFormFieldName) {
   return `${fieldName}-error`;
}

export default function FormContact() {
   const locale = useLocale();
   const labels = CONTACT_FORM_LABELS[locale?.locale ?? "fr"];
   const [formState, submitAction, isPending] = useActionState(
      sendContactMessage,
      initialFormState,
   );
   const [clientFieldErrors, setClientFieldErrors] =
      useState<ClientFieldErrors>({});
   const [verificationError, setVerificationError] = useState<
      VerificationError | undefined
   >(undefined);
   /**
    * Réponse du serveur dont l'utilisateur a « congédié » le message en recommençant à saisir.
    * Chaque nouvel envoi produit une nouvelle réponse, dont le message s'affiche donc à nouveau.
    */
   const [dismissedFormState, setDismissedFormState] =
      useState<ContactFormState | null>(null);
   const statusMessageRef = useRef<HTMLParagraphElement>(null);

   // Après chaque réponse du serveur, le focus va sur le message en haut du formulaire :
   // la page y défile et les lecteurs d'écran le lisent, même si le bouton est loin en bas.
   useEffect(() => {
      if (formState.status !== "idle") {
         statusMessageRef.current?.focus();
      }
   }, [formState]);

   function getFieldErrorCode(
      fieldName: ContactFormFieldName,
   ): ContactFormErrorCode | undefined {
      const clientErrorCode = clientFieldErrors[fieldName];

      if (clientErrorCode !== undefined) {
         return clientErrorCode ?? undefined;
      }

      return formState.fieldErrors?.[fieldName];
   }

   function getFieldAccessibilityProps(fieldName: ContactFormFieldName) {
      const hasError = getFieldErrorCode(fieldName) !== undefined;

      return {
         "aria-invalid": hasError,
         "aria-describedby": hasError
            ? getErrorMessageId(fieldName)
            : undefined,
      };
   }

   function renderFieldError(fieldName: ContactFormFieldName) {
      const errorCode = getFieldErrorCode(fieldName);

      if (!errorCode) {
         return null;
      }

      return (
         <span
            id={getErrorMessageId(fieldName)}
            className="mt-1 text-alert font-semibold"
         >
            {getContactFormErrorMessage(labels, fieldName, errorCode)}
         </span>
      );
   }

   function handleFieldBlur(event: FocusEvent<FieldElement>) {
      const fieldName = event.target.name as ContactFormFieldName;
      const fieldValue = event.target.value;

      // Un champ vide n'est signalé qu'à l'envoi : on évite d'afficher des erreurs
      // à quelqu'un qui parcourt simplement le formulaire au clavier.
      if (fieldValue.trim() === "") {
         return;
      }

      const fieldErrorCode = validateContactFormField(fieldName, fieldValue);
      setClientFieldErrors((previousFieldErrors) => ({
         ...previousFieldErrors,
         [fieldName]: fieldErrorCode ?? null,
      }));
   }

   function handleFieldChange(event: ChangeEvent<FieldElement>) {
      const fieldName = event.target.name as ContactFormFieldName;

      // Dès que l'utilisateur modifie le formulaire, le message du dernier envoi ne s'applique plus.
      setDismissedFormState(formState);

      // Dès que l'utilisateur modifie un champ en erreur, on retire son erreur.
      if (getFieldErrorCode(fieldName) === undefined) {
         return;
      }

      setClientFieldErrors((previousFieldErrors) => ({
         ...previousFieldErrors,
         [fieldName]: null,
      }));
   }

   function handleSubmit(event: FormEvent<HTMLFormElement>) {
      const formElement = event.currentTarget;
      const formData = new FormData(formElement);
      const validationResult = contactFormSchema.safeParse(
         readContactFormValues(formData),
      );
      const hasVerificationToken = Boolean(
         formData.get(TURNSTILE_RESPONSE_FIELD_NAME),
      );

      if (validationResult.success && hasVerificationToken) {
         setClientFieldErrors({});
         return; // La Server Action prend le relais.
      }

      // Formulaire invalide ou vérification anti-robot pas terminée : on bloque l'envoi.
      event.preventDefault();

      if (!hasVerificationToken) {
         setVerificationError(
            (currentVerificationError) => currentVerificationError ?? "missing",
         );
      }

      if (validationResult.success) {
         return;
      }

      const fieldErrors = getContactFormFieldErrors(validationResult.error);
      const nextClientFieldErrors: ClientFieldErrors = {};

      for (const fieldName of CONTACT_FORM_FIELD_NAMES) {
         nextClientFieldErrors[fieldName] = fieldErrors[fieldName] ?? null;
      }

      setClientFieldErrors(nextClientFieldErrors);

      const firstInvalidFieldName = getFirstInvalidFieldName(fieldErrors);

      if (firstInvalidFieldName) {
         const firstInvalidField = formElement.elements.namedItem(
            firstInvalidFieldName,
         );

         if (firstInvalidField instanceof HTMLElement) {
            firstInvalidField.focus();
         }
      }
   }

   const fieldEventHandlers = {
      onBlur: handleFieldBlur,
      onChange: handleFieldChange,
   };
   const isStatusMessageDismissed = dismissedFormState === formState;
   const statusMessage =
      formState.status === "idle" || isStatusMessageDismissed
         ? ""
         : labels.statusMessages[formState.status];

   return (
      <form
         action={submitAction}
         onSubmit={handleSubmit}
         noValidate
         className="mt-10 lg:mt-2"
      >
         {/*
            Résultat du dernier envoi, en haut du formulaire. tabIndex={-1} permet d'y placer
            le focus par le code, sans l'ajouter au parcours au clavier.
         */}
         <p
            ref={statusMessageRef}
            role="status"
            tabIndex={-1}
            className={`mb-6 empty:mb-0 font-semibold ${formState.status === "success" ? "text-checked" : "text-alert"}`}
         >
            {statusMessage}
         </p>

         <p className="mb-6">{labels.requiredFieldsNotice}</p>

         <div className="flex flex-col sm:flex-row sm:justify-between">
            <div className="flex flex-col mb-6 sm:w-[45%]">
               <label className="mb-1" htmlFor="lastName">
                  {labels.fields.lastName}
               </label>
               <input
                  id="lastName"
                  name="lastName"
                  type="text"
                  required
                  maxLength={CONTACT_FORM_LIMITS.nameMaxLength}
                  autoComplete="family-name"
                  defaultValue={formState.submittedValues?.lastName ?? ""}
                  className={`${FIELD_CLASS_NAME} h-8`}
                  {...fieldEventHandlers}
                  {...getFieldAccessibilityProps("lastName")}
               />
               {renderFieldError("lastName")}
            </div>
            <div className="flex flex-col mb-6 sm:w-[45%]">
               <label className="mb-1" htmlFor="firstName">
                  {labels.fields.firstName}
               </label>
               <input
                  id="firstName"
                  name="firstName"
                  type="text"
                  required
                  maxLength={CONTACT_FORM_LIMITS.nameMaxLength}
                  autoComplete="given-name"
                  defaultValue={formState.submittedValues?.firstName ?? ""}
                  className={`${FIELD_CLASS_NAME} h-8`}
                  {...fieldEventHandlers}
                  {...getFieldAccessibilityProps("firstName")}
               />
               {renderFieldError("firstName")}
            </div>
         </div>

         <div className="flex flex-col mb-6">
            <label className="mb-1" htmlFor="email">
               {labels.fields.email}
            </label>
            <input
               id="email"
               name="email"
               type="email"
               required
               maxLength={CONTACT_FORM_LIMITS.emailMaxLength}
               autoComplete="email"
               defaultValue={formState.submittedValues?.email ?? ""}
               className={`${FIELD_CLASS_NAME} h-8`}
               {...fieldEventHandlers}
               {...getFieldAccessibilityProps("email")}
            />
            {renderFieldError("email")}
         </div>

         <div className="flex flex-col mb-6">
            <label className="mb-1" htmlFor="subject">
               {labels.fields.subject}
            </label>
            {/*
               React n'applique defaultValue à un select qu'au montage. La key force un nouveau
               montage quand le serveur renvoie un autre motif, pour que la réinitialisation
               automatique du formulaire après l'action restaure le motif choisi.
            */}
            <select
               key={formState.submittedValues?.subject ?? ""}
               id="subject"
               name="subject"
               required
               defaultValue={formState.submittedValues?.subject ?? ""}
               className={`${FIELD_CLASS_NAME} h-8`}
               {...fieldEventHandlers}
               {...getFieldAccessibilityProps("subject")}
            >
               <option value="" disabled>
                  {labels.subjectPlaceholder}
               </option>
               {CONTACT_SUBJECTS.map((subject) => (
                  <option key={subject} value={subject}>
                     {labels.subjectOptions[subject]}
                  </option>
               ))}
            </select>
            {renderFieldError("subject")}
         </div>

         <div className="flex flex-col">
            <label className="mb-1" htmlFor="message">
               {labels.fields.message}
            </label>
            <textarea
               id="message"
               name="message"
               required
               maxLength={CONTACT_FORM_LIMITS.messageMaxLength}
               rows={8}
               defaultValue={formState.submittedValues?.message ?? ""}
               className={`${FIELD_CLASS_NAME} h-18 md:h-22 lg:h-30`}
               {...fieldEventHandlers}
               {...getFieldAccessibilityProps("message")}
            />
            {renderFieldError("message")}
         </div>

         <div className="mt-6">
            <TurnstileWidget
               resetTrigger={formState}
               onVerified={() => setVerificationError(undefined)}
               onError={() => setVerificationError("unavailable")}
            />
            {/* role="alert" : le message est annoncé dès qu'il apparaît, même sans déplacement du focus */}
            <div role="alert" className="mt-1 text-alert font-semibold">
               {verificationError &&
                  labels.verificationMessages[verificationError]}
            </div>
         </div>

         {/* Honeypot : hors écran et ignoré par les lecteurs d'écran */}
         <div aria-hidden="true" className="absolute -left-[9999px]">
            <label htmlFor="website">{labels.honeypotLabel}</label>
            <input
               id="website"
               name="website"
               type="text"
               tabIndex={-1}
               autoComplete="off"
            />
         </div>

         <ContactPrivacyNotice privacyNotice={labels.privacyNotice} />

         <button
            type="submit"
            disabled={isPending}
            className="p-1 flex justify-center items-center w-40 h-10 mt-10 border border-primary bg-light text-primary hover:font-bold cursor-pointer disabled:cursor-not-allowed disabled:opacity-60 disabled:hover:font-normal"
         >
            {isPending ? labels.submitButtonPending : labels.submitButton}
         </button>
      </form>
   );
}
