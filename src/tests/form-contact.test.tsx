import "@testing-library/jest-dom/vitest";
import "vitest-axe/extend-expect";
import { afterEach, describe, expect, it, vi } from "vitest";
import { act, render, screen, waitFor } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { axe } from "vitest-axe";
import FormContact from "@/app/components/form/form-contact";
import { sendContactMessage } from "@/actions/send-contact-message";
import { useLocale } from "@/context/useLocale";
import {
   CONTACT_FORM_LABELS,
   getContactFormErrorMessage,
} from "@/data/contact/contact-form-labels";
import type { Locale } from "@/types/types";

vi.mock("@/context/useLocale", () => ({ useLocale: vi.fn() }));
vi.mock("@/actions/send-contact-message", () => ({
   sendContactMessage: vi.fn(),
}));

/**
 * Le vrai widget charge un script Cloudflare, impossible dans jsdom.
 * Le faux widget ajoute le champ caché comme le ferait Turnstile, et garde
 * ses callbacks pour simuler une vérification réussie ou une panne.
 */
const mockedTurnstile = vi.hoisted(() => ({
   hasToken: true,
   onVerified: undefined as (() => void) | undefined,
   onError: undefined as (() => void) | undefined,
}));

vi.mock("@/app/components/form/turnstile-widget", () => ({
   default: function MockedTurnstileWidget({
      onVerified,
      onError,
   }: {
      onVerified: () => void;
      onError: () => void;
   }) {
      mockedTurnstile.onVerified = onVerified;
      mockedTurnstile.onError = onError;
      return mockedTurnstile.hasToken ? (
         <input
            type="hidden"
            name="cf-turnstile-response"
            value="XXXX.DUMMY.TOKEN.XXXX"
         />
      ) : null;
   },
}));

const frenchLabels = CONTACT_FORM_LABELS.fr;

const renderForm = (locale: Locale = "fr") => {
   vi.mocked(useLocale).mockReturnValue({ locale } as ReturnType<
      typeof useLocale
   >);
   return render(<FormContact />);
};

const getField = (label: string) => screen.getByLabelText(label);

async function fillValidForm(user: ReturnType<typeof userEvent.setup>) {
   await user.type(getField(frenchLabels.fields.lastName), "Dupont");
   await user.type(getField(frenchLabels.fields.firstName), "Jean");
   await user.type(
      getField(frenchLabels.fields.email),
      "jean.dupont@example.com",
   );
   await user.selectOptions(
      getField(frenchLabels.fields.subject),
      "freelanceProject",
   );
   await user.type(
      getField(frenchLabels.fields.message),
      "Bonjour, j'ai un projet à vous proposer.",
   );
}

describe("FormContact", () => {
   afterEach(() => {
      vi.mocked(sendContactMessage).mockReset();
      mockedTurnstile.hasToken = true;
   });

   describe("accessibility", () => {
      it.each(["fr", "en"] as const)(
         "should have no accessibility violations with the %s locale",
         async (locale) => {
            const { container } = renderForm(locale);
            const results = await axe(container);
            expect(results).toHaveNoViolations();
         },
      );

      it("should have no accessibility violations when errors are displayed", async () => {
         const { container } = renderForm();
         const user = userEvent.setup();

         await user.click(
            screen.getByRole("button", { name: frenchLabels.submitButton }),
         );

         const results = await axe(container);
         expect(results).toHaveNoViolations();
      });

      it.each(["fr", "en"] as const)(
         "should label every field in the %s locale",
         (locale) => {
            renderForm(locale);
            const labels = CONTACT_FORM_LABELS[locale];

            for (const fieldLabel of Object.values(labels.fields)) {
               expect(getField(fieldLabel)).toBeInTheDocument();
            }
            expect(
               screen.getByRole("button", { name: labels.submitButton }),
            ).toBeInTheDocument();
         },
      );

      it("should keep the honeypot out of the keyboard navigation", () => {
         renderForm();
         expect(getField(frenchLabels.honeypotLabel)).toHaveAttribute(
            "tabindex",
            "-1",
         );
      });

      describe("submission messages at the top of the form", () => {
         async function submitFilledForm(
            user: ReturnType<typeof userEvent.setup>,
         ) {
            await fillValidForm(user);
            await user.click(
               screen.getByRole("button", { name: frenchLabels.submitButton }),
            );
         }

         it("should display the result above the form fields", async () => {
            vi.mocked(sendContactMessage).mockResolvedValue({
               status: "success",
            });
            renderForm();
            const user = userEvent.setup();

            await submitFilledForm(user);
            const statusMessage = await screen.findByText(
               frenchLabels.statusMessages.success,
            );

            // Le premier champ du formulaire se trouve après le message dans la page.
            expect(
               statusMessage.compareDocumentPosition(
                  getField(frenchLabels.fields.lastName),
               ) & Node.DOCUMENT_POSITION_FOLLOWING,
            ).toBeTruthy();
         });

         it("should move the focus to the message once the server has answered", async () => {
            vi.mocked(sendContactMessage).mockResolvedValue({
               status: "success",
            });
            renderForm();
            const user = userEvent.setup();

            await submitFilledForm(user);

            expect(
               await screen.findByText(frenchLabels.statusMessages.success),
            ).toHaveFocus();
         });

         it("should display the rate limit message and move the focus to it", async () => {
            vi.mocked(sendContactMessage).mockResolvedValue({
               status: "rateLimited",
               submittedValues: {
                  lastName: "Dupont",
                  firstName: "Jean",
                  email: "jean.dupont@example.com",
                  subject: "freelanceProject",
                  message: "Bonjour, j'ai un projet à vous proposer.",
               },
            });
            renderForm();
            const user = userEvent.setup();
            const rateLimitedMessage = frenchLabels.statusMessages.rateLimited;

            // Échoue tant que le texte du message de limitation n'existe pas.
            expect(rateLimitedMessage).toBeDefined();

            await submitFilledForm(user);

            expect(await screen.findByText(rateLimitedMessage)).toHaveFocus();
         });
      });
   });

   describe("validation on blur", () => {
      it("should display the error under the field and link it to the field", async () => {
         renderForm();
         const user = userEvent.setup();
         const emailField = getField(frenchLabels.fields.email);
         const expectedErrorMessage = getContactFormErrorMessage(
            frenchLabels,
            "email",
            "invalidEmail",
         );

         await user.type(emailField, "jean@");
         await user.tab();

         expect(screen.getByText(expectedErrorMessage)).toBeInTheDocument();
         expect(emailField).toHaveAttribute("aria-invalid", "true");
         expect(emailField).toHaveAccessibleDescription(expectedErrorMessage);
      });

      it("should not display an error when an empty field is left", async () => {
         renderForm();
         const user = userEvent.setup();

         await user.click(getField(frenchLabels.fields.lastName));
         await user.tab();

         expect(getField(frenchLabels.fields.lastName)).toHaveAttribute(
            "aria-invalid",
            "false",
         );
      });

      it("should remove the error as soon as the user types in the field", async () => {
         renderForm();
         const user = userEvent.setup();
         const emailField = getField(frenchLabels.fields.email);
         const errorMessage = getContactFormErrorMessage(
            frenchLabels,
            "email",
            "invalidEmail",
         );

         await user.type(emailField, "jean@");
         await user.tab();
         expect(screen.getByText(errorMessage)).toBeInTheDocument();

         await user.type(emailField, "e");

         expect(screen.queryByText(errorMessage)).not.toBeInTheDocument();
         expect(emailField).toHaveAttribute("aria-invalid", "false");
         expect(emailField).not.toHaveAttribute("aria-describedby");
      });

      it("should display the errors in english when the locale is en", async () => {
         renderForm("en");
         const user = userEvent.setup();
         const englishLabels = CONTACT_FORM_LABELS.en;

         await user.type(getField(englishLabels.fields.message), "Too short");
         await user.tab();

         expect(
            screen.getByText(
               getContactFormErrorMessage(englishLabels, "message", "tooShort"),
            ),
         ).toBeInTheDocument();
      });
   });

   describe("submission", () => {
      it("should block an invalid form, display every error and focus the first invalid field", async () => {
         renderForm();
         const user = userEvent.setup();

         await user.type(getField(frenchLabels.fields.email), "jean@");
         await user.click(
            screen.getByRole("button", { name: frenchLabels.submitButton }),
         );

         expect(sendContactMessage).not.toHaveBeenCalled();
         expect(getField(frenchLabels.fields.lastName)).toHaveFocus();
         expect(
            screen.getByText(frenchLabels.fieldErrors.lastName.required!),
         ).toBeInTheDocument();
         expect(
            screen.getByText(frenchLabels.fieldErrors.firstName.required!),
         ).toBeInTheDocument();
         expect(
            screen.getByText(frenchLabels.fieldErrors.email.invalidEmail!),
         ).toBeInTheDocument();
         expect(
            screen.getByText(frenchLabels.fieldErrors.subject.required!),
         ).toBeInTheDocument();
         expect(
            screen.getByText(frenchLabels.fieldErrors.message.required!),
         ).toBeInTheDocument();
      });

      it("should send a valid form and announce the success", async () => {
         vi.mocked(sendContactMessage).mockResolvedValue({ status: "success" });
         renderForm();
         const user = userEvent.setup();

         await fillValidForm(user);
         await user.click(
            screen.getByRole("button", { name: frenchLabels.submitButton }),
         );

         expect(sendContactMessage).toHaveBeenCalledOnce();
         const submittedFormData =
            vi.mocked(sendContactMessage).mock.calls[0][1];
         expect(submittedFormData.get("lastName")).toBe("Dupont");
         expect(submittedFormData.get("subject")).toBe("freelanceProject");

         expect(await screen.findByRole("status")).toHaveTextContent(
            frenchLabels.statusMessages.success,
         );
         expect(getField(frenchLabels.fields.lastName)).toHaveValue("");
      });

      it("should announce a sending error and keep the user's input", async () => {
         renderForm();
         const user = userEvent.setup();
         vi.mocked(sendContactMessage).mockImplementation(
            async (_previousState, formData) => ({
               status: "sendingError",
               submittedValues: {
                  lastName: String(formData.get("lastName")),
                  firstName: String(formData.get("firstName")),
                  email: String(formData.get("email")),
                  subject: String(formData.get("subject")),
                  message: String(formData.get("message")),
               },
            }),
         );

         await fillValidForm(user);
         await user.click(
            screen.getByRole("button", { name: frenchLabels.submitButton }),
         );

         expect(await screen.findByRole("status")).toHaveTextContent(
            frenchLabels.statusMessages.sendingError,
         );
         expect(getField(frenchLabels.fields.lastName)).toHaveValue("Dupont");
         expect(getField(frenchLabels.fields.subject)).toHaveValue(
            "freelanceProject",
         );
         expect(getField(frenchLabels.fields.message)).toHaveValue(
            "Bonjour, j'ai un projet à vous proposer.",
         );
      });

      it("should display the field errors returned by the server", async () => {
         vi.mocked(sendContactMessage).mockResolvedValue({
            status: "validationError",
            fieldErrors: { email: "invalidEmail" },
         });
         renderForm();
         const user = userEvent.setup();

         await fillValidForm(user);
         await user.click(
            screen.getByRole("button", { name: frenchLabels.submitButton }),
         );

         expect(
            await screen.findByText(
               frenchLabels.fieldErrors.email.invalidEmail!,
            ),
         ).toBeInTheDocument();
         expect(getField(frenchLabels.fields.email)).toHaveAttribute(
            "aria-invalid",
            "true",
         );
      });

      it("should announce a failed anti-bot verification returned by the server", async () => {
         vi.mocked(sendContactMessage).mockResolvedValue({
            status: "verificationError",
         });
         renderForm();
         const user = userEvent.setup();

         await fillValidForm(user);
         await user.click(
            screen.getByRole("button", { name: frenchLabels.submitButton }),
         );

         expect(await screen.findByRole("status")).toHaveTextContent(
            frenchLabels.statusMessages.verificationError,
         );
      });
   });

   describe("anti-bot verification", () => {
      it("should block the submission and announce it while the verification is not finished", async () => {
         mockedTurnstile.hasToken = false;
         renderForm();
         const user = userEvent.setup();

         await fillValidForm(user);
         await user.click(
            screen.getByRole("button", { name: frenchLabels.submitButton }),
         );

         expect(sendContactMessage).not.toHaveBeenCalled();
         expect(screen.getByRole("alert")).toHaveTextContent(
            frenchLabels.verificationMessages.missing,
         );
      });

      it("should remove the message once the visitor is verified", async () => {
         mockedTurnstile.hasToken = false;
         renderForm();
         const user = userEvent.setup();

         await fillValidForm(user);
         await user.click(
            screen.getByRole("button", { name: frenchLabels.submitButton }),
         );
         act(() => mockedTurnstile.onVerified?.());

         expect(screen.getByRole("alert")).toBeEmptyDOMElement();
      });

      it("should announce when the verification cannot load", () => {
         renderForm();

         act(() => mockedTurnstile.onError?.());

         expect(screen.getByRole("alert")).toHaveTextContent(
            frenchLabels.verificationMessages.unavailable,
         );
      });
   });

   describe("privacy notice", () => {
      it.each(["fr", "en"] as const)(
         "should display the data protection information in the %s locale",
         async (locale) => {
            renderForm(locale);
            const user = userEvent.setup();
            const privacyNotice = CONTACT_FORM_LABELS[locale].privacyNotice;

            expect(screen.getByText(privacyNotice.summary)).toBeVisible();

            await user.click(screen.getByText(privacyNotice.detailsToggle));

            for (const section of privacyNotice.sections) {
               expect(screen.getByText(section.title)).toBeVisible();
            }
            expect(
               screen.getByRole("link", { name: privacyNotice.cnilLinkLabel }),
            ).toHaveAttribute("href", privacyNotice.cnilUrl);
         },
      );
   });

   describe("send button while sending", () => {
      it("should disable the send button and show the pending label until the server answers", async () => {
         // L'action reste en attente tant qu'on n'appelle pas finishSending.
         let finishSending: (formState: {
            status: "success";
         }) => void = () => {};
         vi.mocked(sendContactMessage).mockImplementation(
            () =>
               new Promise((resolve) => {
                  finishSending = resolve;
               }),
         );
         renderForm();
         const user = userEvent.setup();

         await fillValidForm(user);
         await user.click(
            screen.getByRole("button", { name: frenchLabels.submitButton }),
         );

         expect(
            await screen.findByRole("button", {
               name: frenchLabels.submitButtonPending,
            }),
         ).toBeDisabled();

         await act(async () => finishSending({ status: "success" }));

         expect(
            screen.getByRole("button", { name: frenchLabels.submitButton }),
         ).toBeEnabled();
      });
   });

   describe("status message after a submission", () => {
      async function submitValidForm(user: ReturnType<typeof userEvent.setup>) {
         await fillValidForm(user);
         await user.click(
            screen.getByRole("button", { name: frenchLabels.submitButton }),
         );
      }

      it("should hide the success message as soon as the visitor types in a field", async () => {
         vi.mocked(sendContactMessage).mockResolvedValue({ status: "success" });
         renderForm();
         const user = userEvent.setup();

         await submitValidForm(user);
         expect(await screen.findByRole("status")).toHaveTextContent(
            frenchLabels.statusMessages.success,
         );

         await user.type(getField(frenchLabels.fields.lastName), "M");

         expect(screen.getByRole("status")).toBeEmptyDOMElement();
      });

      it("should hide the sending error message as soon as the visitor changes the subject", async () => {
         vi.mocked(sendContactMessage).mockResolvedValue({
            status: "sendingError",
            submittedValues: {
               lastName: "Dupont",
               firstName: "Jean",
               email: "jean.dupont@example.com",
               subject: "freelanceProject",
               message: "Bonjour, j'ai un projet à vous proposer.",
            },
         });
         renderForm();
         const user = userEvent.setup();

         await submitValidForm(user);
         expect(await screen.findByRole("status")).toHaveTextContent(
            frenchLabels.statusMessages.sendingError,
         );

         await user.selectOptions(
            getField(frenchLabels.fields.subject),
            "otherRequest",
         );

         expect(screen.getByRole("status")).toBeEmptyDOMElement();
      });

      it("should keep the success message when the visitor only moves through the fields without typing", async () => {
         vi.mocked(sendContactMessage).mockResolvedValue({ status: "success" });
         renderForm();
         const user = userEvent.setup();

         await submitValidForm(user);
         await screen.findByText(frenchLabels.statusMessages.success);

         await user.click(getField(frenchLabels.fields.lastName));
         await user.tab();

         expect(screen.getByRole("status")).toHaveTextContent(
            frenchLabels.statusMessages.success,
         );
      });

      it("should display the result of a second submission after the first message was hidden", async () => {
         // Un nouvel objet à chaque appel, comme le renvoie une vraie Server Action.
         vi.mocked(sendContactMessage).mockImplementation(async () => ({
            status: "success",
         }));
         renderForm();
         const user = userEvent.setup();

         await submitValidForm(user);
         await screen.findByText(frenchLabels.statusMessages.success);

         // As a real user do, we wait fields are empty
         await user.clear(getField(frenchLabels.fields.lastName));
         await user.clear(getField(frenchLabels.fields.firstName));
         await user.clear(getField(frenchLabels.fields.email));
         await user.clear(getField(frenchLabels.fields.message));

         await user.type(getField(frenchLabels.fields.lastName), "Michel");
         await user.type(getField(frenchLabels.fields.firstName), "Jean");
         await user.type(
            getField(frenchLabels.fields.email),
            "jean.michel@exampled.com",
         );
         await user.selectOptions(
            getField(frenchLabels.fields.subject),
            "freelanceProject",
         );
         await user.type(
            getField(frenchLabels.fields.message),
            "Bonjour, j'ai un projet à vous proposer.",
         );
         await user.click(
            screen.getByRole("button", { name: frenchLabels.submitButton }),
         );

         expect(
            await screen.findByText(frenchLabels.statusMessages.success),
         ).toBeInTheDocument();
         expect(sendContactMessage).toHaveBeenCalledTimes(2);
      });
   });
});
