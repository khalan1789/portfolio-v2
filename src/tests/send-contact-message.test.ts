import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { headers } from "next/headers";
import { sendContactMessage } from "@/actions/send-contact-message";
import { verifyTurnstileToken } from "@/lib/security/verify-turnstile-token";
import {
   TURNSTILE_RESPONSE_FIELD_NAME,
   type ContactFormState,
   type ContactFormValues,
} from "@/lib/validation/contact-form-schema";

// La vérification Turnstile a ses propres tests : ici, on contrôle simplement son résultat.
vi.mock("@/lib/security/verify-turnstile-token", () => ({
   verifyTurnstileToken: vi.fn(),
}));

// En dehors d'une vraie requête Next.js, headers() n'existe pas : on le simule.
vi.mock("next/headers", () => ({ headers: vi.fn() }));

// Une adresse IP différente par test, pour que la limitation des envois
// d'un test n'influence pas les autres (plage réservée à la documentation).
let testIpCounter = 0;

const RESEND_API_URL = "https://api.resend.com/emails";
const TURNSTILE_TOKEN = "XXXX.DUMMY.TOKEN.XXXX";
const initialFormState: ContactFormState = { status: "idle" };

const validValues: ContactFormValues = {
   lastName: "Dupont",
   firstName: "Jean",
   email: "Jean.Dupont@Example.com",
   subject: "freelanceProject",
   message: "Bonjour, j'ai un projet à vous proposer.",
};

function createFormData(
   values: Partial<ContactFormValues> & {
      website?: string;
      [TURNSTILE_RESPONSE_FIELD_NAME]?: string;
   } = {},
) {
   const formData = new FormData();

   for (const [fieldName, fieldValue] of Object.entries({
      ...validValues,
      [TURNSTILE_RESPONSE_FIELD_NAME]: TURNSTILE_TOKEN,
      ...values,
   })) {
      formData.set(fieldName, fieldValue);
   }

   return formData;
}

describe("sendContactMessage", () => {
   const fetchMock = vi.fn();

   beforeEach(() => {
      testIpCounter += 1;
      vi.mocked(headers).mockResolvedValue(
         new Headers({
            "x-forwarded-for": `192.0.2.${testIpCounter}`,
         }) as unknown as Awaited<ReturnType<typeof headers>>,
      );
      vi.stubGlobal("fetch", fetchMock);
      vi.stubEnv("RESEND_API_KEY", "re_test_key");
      vi.stubEnv("CONTACT_RECIPIENT_EMAIL", "contact@example.com");
      vi.spyOn(console, "error").mockImplementation(() => {});
      fetchMock.mockResolvedValue(new Response("{}", { status: 200 }));
      vi.mocked(verifyTurnstileToken).mockResolvedValue(true);
   });

   afterEach(() => {
      fetchMock.mockReset();
      vi.mocked(verifyTurnstileToken).mockReset();
      vi.mocked(headers).mockReset();
      vi.unstubAllGlobals();
      vi.unstubAllEnvs();
      vi.restoreAllMocks();
   });

   it("should pretend to succeed without sending anything when the honeypot is filled", async () => {
      const formState = await sendContactMessage(
         initialFormState,
         createFormData({ website: "https://spam.example" }),
      );

      expect(formState).toEqual({ status: "success" });
      expect(fetchMock).not.toHaveBeenCalled();
   });

   it("should return the error codes and the submitted values when the data is invalid", async () => {
      const formState = await sendContactMessage(
         initialFormState,
         createFormData({ email: "not-an-email", subject: "" }),
      );

      expect(formState.status).toBe("validationError");
      expect(formState.fieldErrors).toEqual({
         email: "invalidEmail",
         subject: "required",
      });
      expect(formState.submittedValues).toMatchObject({
         email: "not-an-email",
         lastName: "Dupont",
      });
      expect(verifyTurnstileToken).not.toHaveBeenCalled();
      expect(fetchMock).not.toHaveBeenCalled();
   });

   it("should verify the Turnstile token sent with the form", async () => {
      await sendContactMessage(initialFormState, createFormData());

      expect(verifyTurnstileToken).toHaveBeenCalledWith(TURNSTILE_TOKEN);
   });

   it("should return a verification error and keep the values without calling Resend when the token is rejected", async () => {
      vi.mocked(verifyTurnstileToken).mockResolvedValue(false);

      const formState = await sendContactMessage(
         initialFormState,
         createFormData(),
      );

      expect(formState).toEqual({
         status: "verificationError",
         submittedValues: validValues,
      });
      expect(fetchMock).not.toHaveBeenCalled();
   });

   it("should return a verification error when the token is missing", async () => {
      const formData = createFormData();
      formData.delete(TURNSTILE_RESPONSE_FIELD_NAME);

      const formState = await sendContactMessage(initialFormState, formData);

      expect(formState.status).toBe("verificationError");
      expect(verifyTurnstileToken).not.toHaveBeenCalled();
      expect(fetchMock).not.toHaveBeenCalled();
   });

   it("should send the message to Resend and return a success", async () => {
      const formState = await sendContactMessage(
         initialFormState,
         createFormData(),
      );

      expect(formState).toEqual({ status: "success" });
      expect(fetchMock).toHaveBeenCalledOnce();

      const [requestUrl, requestOptions] = fetchMock.mock.calls[0];
      expect(requestUrl).toBe(RESEND_API_URL);
      expect(requestOptions.method).toBe("POST");
      expect(requestOptions.headers).toMatchObject({
         Authorization: "Bearer re_test_key",
         "Content-Type": "application/json",
      });

      const requestBody = JSON.parse(requestOptions.body);
      expect(requestBody).toMatchObject({
         to: "contact@example.com",
         reply_to: "jean.dupont@example.com",
         subject: "[Freelance] Nouveau message de Jean Dupont",
      });
      expect(requestBody.text).toContain("Motif : Mission freelance");
      expect(requestBody.text).toContain(
         "De : Jean Dupont <jean.dupont@example.com>",
      );
      expect(requestBody.text).toContain(validValues.message);
   });

   it("should return a sending error and keep the values when Resend refuses the message", async () => {
      fetchMock.mockResolvedValue(
         new Response("Invalid API key", { status: 401 }),
      );

      const formState = await sendContactMessage(
         initialFormState,
         createFormData(),
      );

      expect(formState.status).toBe("sendingError");
      expect(formState.submittedValues).toEqual(validValues);
      expect(console.error).toHaveBeenCalled();
   });

   it("should return a sending error when the request to Resend fails", async () => {
      fetchMock.mockRejectedValue(new Error("Network error"));

      const formState = await sendContactMessage(
         initialFormState,
         createFormData(),
      );

      expect(formState.status).toBe("sendingError");
      expect(formState.submittedValues).toEqual(validValues);
   });

   it("should return a sending error without calling Resend when an environment variable is missing", async () => {
      vi.stubEnv("RESEND_API_KEY", "");

      const formState = await sendContactMessage(
         initialFormState,
         createFormData(),
      );

      expect(formState.status).toBe("sendingError");
      expect(fetchMock).not.toHaveBeenCalled();
   });
});
