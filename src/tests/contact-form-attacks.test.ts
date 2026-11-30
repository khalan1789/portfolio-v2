import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { headers } from "next/headers";
import { sendContactMessage } from "@/actions/send-contact-message";
import { verifyTurnstileToken } from "@/lib/security/verify-turnstile-token";
import {
   TURNSTILE_RESPONSE_FIELD_NAME,
   validateContactFormField,
   type ContactFormState,
   type ContactFormValues,
} from "@/lib/validation/contact-form-schema";

vi.mock("next/headers", () => ({ headers: vi.fn() }));
vi.mock("@/lib/security/verify-turnstile-token", () => ({
   verifyTurnstileToken: vi.fn(),
}));

const RECIPIENT_EMAIL = "contact@example.com";
const RESEND_API_KEY = "re_test_key";
const TURNSTILE_TOKEN = "XXXX.DUMMY.TOKEN.XXXX";
const RATE_LIMIT_MAX_SUBMISSIONS = 5;
const RATE_LIMIT_WINDOW_IN_MILLISECONDS = 10 * 60 * 1000;
const initialFormState: ContactFormState = { status: "idle" };

const validValues: ContactFormValues = {
   lastName: "Dupont",
   firstName: "Jean",
   email: "jean.dupont@example.com",
   subject: "freelanceProject",
   message: "Bonjour, j'ai un projet à vous proposer.",
};

/** Insère la donnée testée dans un message par ailleurs valide : seule elle peut expliquer un refus. */
function buildMessageContaining(payload: string) {
   return `Bonjour, ${payload} merci.`;
}

function createFormData(values: Partial<Record<string, string | File>> = {}) {
   const formData = new FormData();

   for (const [fieldName, fieldValue] of Object.entries({
      ...validValues,
      [TURNSTILE_RESPONSE_FIELD_NAME]: TURNSTILE_TOKEN,
      ...values,
   })) {
      if (fieldValue !== undefined) {
         formData.set(fieldName, fieldValue);
      }
   }

   return formData;
}

function mockClientIpAddress(ipAddress: string) {
   vi.mocked(headers).mockResolvedValue(
      new Headers({ "x-forwarded-for": ipAddress }) as unknown as Awaited<
         ReturnType<typeof headers>
      >,
   );
}

function getSentRequestBody(fetchMock: ReturnType<typeof vi.fn>) {
   const [, requestOptions] = fetchMock.mock.calls[0];
   return JSON.parse(requestOptions.body);
}

// Une adresse IP différente par test, pour que la limitation des envois
// d'un test n'influence pas les autres (plage réservée à la documentation).
let testIpCounter = 0;

describe("contact form attacks", () => {
   const fetchMock = vi.fn();

   beforeEach(() => {
      testIpCounter += 1;
      mockClientIpAddress(`203.0.113.${testIpCounter}`);
      vi.stubGlobal("fetch", fetchMock);
      vi.stubEnv("RESEND_API_KEY", RESEND_API_KEY);
      vi.stubEnv("CONTACT_RECIPIENT_EMAIL", RECIPIENT_EMAIL);
      vi.spyOn(console, "error").mockImplementation(() => {});
      vi.spyOn(console, "warn").mockImplementation(() => {});
      fetchMock.mockImplementation(
         async () => new Response("{}", { status: 200 }),
      );
      vi.mocked(verifyTurnstileToken).mockResolvedValue(true);
   });

   afterEach(() => {
      fetchMock.mockReset();
      vi.mocked(verifyTurnstileToken).mockReset();
      vi.mocked(headers).mockReset();
      vi.unstubAllGlobals();
      vi.unstubAllEnvs();
      vi.restoreAllMocks();
      vi.useRealTimers();
   });

   describe("cross-site scripting (XSS)", () => {
      const xssPayloads = [
         "<script>alert(1)</script>",
         "<img src=x onerror=alert(1)>",
         '"><svg onload=alert(1)>',
         "javascript:alert(1)",
      ];

      it.each(xssPayloads)(
         "should reject the XSS payload %s in the last name",
         (payload) => {
            expect(validateContactFormField("lastName", payload)).toBe(
               "invalidCharacters",
            );
         },
      );

      it("should send a message containing HTML as plain text only, never as HTML", async () => {
         const message = buildMessageContaining(
            "<script>alert(document.cookie)</script>",
         );

         await sendContactMessage(
            initialFormState,
            createFormData({ message }),
         );

         const requestBody = getSentRequestBody(fetchMock);
         expect(requestBody).not.toHaveProperty("html");
         expect(requestBody.text).toContain(message);
      });
   });

   describe("email header injection", () => {
      it("should reject a line break followed by a header in the last name", () => {
         expect(
            validateContactFormField(
               "lastName",
               "Dupont\r\nBcc: victim@example.com",
            ),
         ).toBe("invalidCharacters");
      });

      const injectedEmails = [
         "jean@example.com\r\nBcc: victim@example.com",
         "jean@example.com\nCc: victim@example.com",
         "jean@example.com, victim@example.com",
         "jean@example.com;victim@example.com",
         "jean@example.com%0ABcc:victim@example.com",
      ];

      it.each(injectedEmails)(
         "should reject the injected email address %j",
         (email) => {
            expect(validateContactFormField("email", email)).toBe(
               "invalidEmail",
            );
         },
      );

      it("should refuse a subject carrying an injected header without sending anything", async () => {
         const formState = await sendContactMessage(
            initialFormState,
            createFormData({
               subject: "freelanceProject\r\nBcc: victim@example.com",
            }),
         );

         expect(formState.status).toBe("validationError");
         expect(formState.fieldErrors?.subject).toBe("invalidSubject");
         expect(fetchMock).not.toHaveBeenCalled();
      });
   });

   describe("JSON injection", () => {
      const jsonInjectionMessage = buildMessageContaining(
         '"}],"to":"attacker@example.com","bcc":"attacker@example.com","x":"',
      );

      it("should keep the recipient unchanged and send the message as is", async () => {
         await sendContactMessage(
            initialFormState,
            createFormData({ message: jsonInjectionMessage }),
         );

         const requestBody = getSentRequestBody(fetchMock);
         expect(requestBody.to).toBe(RECIPIENT_EMAIL);
         expect(requestBody).not.toHaveProperty("bcc");
         expect(requestBody.text).toContain(jsonInjectionMessage);
      });
   });

   describe("legitimate French and English messages", () => {
      const legitimateMessages = [
         "Bonjour, je suis recruteuse chez Éclair & Cie. Êtes-vous disponible à partir d'août ?",
         "Hello, we're looking for a React developer. Could we talk on Monday?",
         "Budget : 5 000 € (HT), délai < 2 mois ; voir https://exemple.fr/projet?id=1&lang=fr",
         'Ponctuation : « guillemets », "droits", “quotes”, l’apostrophe, … et [crochets] {accolades} #1 @équipe 100% ~ ^ | ` ° $ £ + = _ / \\',
         "Première ligne,\nseconde ligne\r\n\tavec une tabulation.",
         "Merci pour votre retour 👍 😊 🚀 ❤️ 👨‍💻 👍🏽 🇫🇷 #️⃣",
         "Message saisi en Unicode décomposé : Cafe\u0301 cre\u0300me bru\u0302le\u0301e.",
      ];

      it.each(legitimateMessages)(
         "should accept the legitimate message %j",
         (message) => {
            expect(
               validateContactFormField("message", message),
            ).toBeUndefined();
         },
      );
   });

   describe("deceptive Unicode characters in the message", () => {
      const deceptivePayloads = [
         ["right-to-left override", "facture\u202Efdp.exe"],
         ["left-to-right override", "texte\u202Dinversé"],
         ["directional isolate", "texte\u2066isolé\u2069"],
         ["zero-width space", "Bon\u200Bjour"],
         ["zero-width non-joiner", "Bon\u200Cjour"],
         ["zero-width joiner outside an emoji", "Bon\u200Djour"],
         ["zero-width joiner left after an emoji", "Merci 👍\u200D"],
         ["word joiner", "Bon\u2060jour"],
         ["byte order mark", "Bon\uFEFFjour"],
         ["soft hyphen", "Bon\u00ADjour"],
         ["variation selector outside an emoji", "Bonjour a\uFE0F"],
         ["invisible tag character", "Bonjour\u{E0041}"],
         ["Hangul filler, an invisible letter", "Bon\u3164jour"],
         ["blank braille pattern", "Bon\u2800jour"],
         [
            "stacked combining marks (Zalgo text)",
            "Z\u0335\u0321a\u0334\u0322l\u0338g\u0337o\u0336",
         ],
      ];

      it.each(deceptivePayloads)(
         "should reject a %s",
         (_attackName, payload) => {
            expect(
               validateContactFormField(
                  "message",
                  buildMessageContaining(payload),
               ),
            ).toBe("invalidCharacters");
         },
      );

      const nonLatinPayloads = [
         ["Cyrillic", "Привет"],
         ["Greek", "Γειά σου"],
         ["Chinese", "你好"],
         ["Arabic", "مرحبا"],
         ["Hebrew", "שלום"],
         ["Latin look-alike made of a Cyrillic letter", "pаypal.com"],
      ];

      it.each(nonLatinPayloads)(
         "should reject %s characters",
         (_scriptName, payload) => {
            expect(
               validateContactFormField(
                  "message",
                  buildMessageContaining(payload),
               ),
            ).toBe("invalidCharacters");
         },
      );
   });

   describe("non-Latin characters in names", () => {
      const nonLatinNames = [
         ["Cyrillic", "Иван"],
         ["Chinese", "李"],
         ["Greek", "Γιώργος"],
         ["Latin look-alike made of a Cyrillic letter", "Dup\u043Ent"],
         [
            "stacked combining marks (Zalgo text)",
            "Z\u0335a\u0334l\u0338g\u0337o",
         ],
      ];

      // "Chloe\u0301" : accent saisi en deux caractères, recombiné par la normalisation
      const latinNames = [
         "Zoë",
         "O’Connor",
         "Jean-Éric",
         "Lætitia",
         "Chloe\u0301",
      ];

      describe.each(["lastName", "firstName"] as const)(
         "in the %s",
         (fieldName) => {
            it.each(nonLatinNames)(
               "should reject %s characters",
               (_scriptName, name) => {
                  expect(validateContactFormField(fieldName, name)).toBe(
                     "invalidCharacters",
                  );
               },
            );

            it.each(latinNames)("should accept the Latin name %s", (name) => {
               expect(
                  validateContactFormField(fieldName, name),
               ).toBeUndefined();
            });
         },
      );
   });

   describe("oversized payloads (denial of service)", () => {
      const oversizedValues = [
         ["message", "a".repeat(1_000_000)],
         ["lastName", "a".repeat(10_000)],
         ["firstName", "a".repeat(10_000)],
         ["email", `${"a".repeat(10_000)}@example.com`],
      ] as const;

      it.each(oversizedValues)(
         "should refuse an oversized %s without calling any external service",
         async (fieldName, oversizedValue) => {
            const formState = await sendContactMessage(
               initialFormState,
               createFormData({ [fieldName]: oversizedValue }),
            );

            expect(formState.status).toBe("validationError");
            expect(formState.fieldErrors?.[fieldName]).toBe("tooLong");
            expect(verifyTurnstileToken).not.toHaveBeenCalled();
            expect(fetchMock).not.toHaveBeenCalled();
         },
      );
   });

   describe("unexpected fields and types", () => {
      const unexpectedFields = {
         "__proto__[polluted]": "yes",
         "constructor[prototype][polluted]": "yes",
         isAdmin: "true",
         to: "attacker@example.com",
         from: "attacker@example.com",
         reply_to: "attacker@example.com",
      };

      it("should ignore unexpected fields and never pollute JavaScript objects", async () => {
         await sendContactMessage(
            initialFormState,
            createFormData(unexpectedFields),
         );

         const requestBody = getSentRequestBody(fetchMock);
         expect(requestBody.to).toBe(RECIPIENT_EMAIL);
         expect(requestBody.reply_to).toBe(validValues.email);
         expect(requestBody.from).not.toContain("attacker@example.com");
         expect(({} as Record<string, unknown>).polluted).toBeUndefined();
      });

      const tamperedSubjects = [
         "__proto__",
         "constructor",
         "toString",
         "hasOwnProperty",
      ];

      it.each(tamperedSubjects)(
         "should reject the subject %s that targets JavaScript object properties",
         (subject) => {
            expect(validateContactFormField("subject", subject)).toBe(
               "invalidSubject",
            );
         },
      );

      it("should refuse a file sent instead of the email without crashing", async () => {
         const formState = await sendContactMessage(
            initialFormState,
            createFormData({
               email: new File(["<script>alert(1)</script>"], "payload.html"),
            }),
         );

         expect(formState.status).toBe("validationError");
         expect(formState.fieldErrors?.email).toBe("required");
         expect(fetchMock).not.toHaveBeenCalled();
      });

      it("should refuse a file sent instead of the Turnstile token", async () => {
         const formState = await sendContactMessage(
            initialFormState,
            createFormData({
               [TURNSTILE_RESPONSE_FIELD_NAME]: new File(
                  ["token"],
                  "token.txt",
               ),
            }),
         );

         expect(formState.status).toBe("verificationError");
         expect(verifyTurnstileToken).not.toHaveBeenCalled();
         expect(fetchMock).not.toHaveBeenCalled();
      });
   });

   describe("information leakage", () => {
      const resendErrorDetails = "Internal error: invalid API key re_test_key";

      beforeEach(() => {
         fetchMock.mockImplementation(
            async () => new Response(resendErrorDetails, { status: 500 }),
         );
      });

      it("should never return technical details or secrets to the visitor", async () => {
         const formState = await sendContactMessage(
            initialFormState,
            createFormData(),
         );
         const serializedFormState = JSON.stringify(formState);

         expect(formState.status).toBe("sendingError");
         expect(serializedFormState).not.toContain(RESEND_API_KEY);
         expect(serializedFormState).not.toContain(resendErrorDetails);
      });

      it("should never write the visitor's personal data in the logs", async () => {
         await sendContactMessage(initialFormState, createFormData());

         const serializedLogs = JSON.stringify([
            vi.mocked(console.error).mock.calls,
            vi.mocked(console.warn).mock.calls,
         ]);
         expect(serializedLogs).not.toContain(validValues.email);
         expect(serializedLogs).not.toContain(validValues.message);
      });
   });

   describe("rate limiting", () => {
      async function submitValidFormSeveralTimes(numberOfSubmissions: number) {
         const formStates: ContactFormState[] = [];

         for (
            let submissionIndex = 0;
            submissionIndex < numberOfSubmissions;
            submissionIndex++
         ) {
            formStates.push(
               await sendContactMessage(initialFormState, createFormData()),
            );
         }

         return formStates;
      }

      it("should accept 5 submissions from the same IP address within 10 minutes", async () => {
         mockClientIpAddress("198.51.100.1");

         const formStates = await submitValidFormSeveralTimes(
            RATE_LIMIT_MAX_SUBMISSIONS,
         );

         expect(formStates.map((formState) => formState.status)).toEqual(
            Array(RATE_LIMIT_MAX_SUBMISSIONS).fill("success"),
         );
      });

      it("should block the 6th submission from the same IP address, keep the input and send nothing", async () => {
         mockClientIpAddress("198.51.100.3");
         await submitValidFormSeveralTimes(RATE_LIMIT_MAX_SUBMISSIONS);
         fetchMock.mockClear();

         const formState = await sendContactMessage(
            initialFormState,
            createFormData(),
         );

         expect(formState).toEqual({
            status: "rateLimited",
            submittedValues: validValues,
         });
         expect(fetchMock).not.toHaveBeenCalled();
      });

      it("should not block another IP address when one is blocked", async () => {
         mockClientIpAddress("198.51.100.5");
         await submitValidFormSeveralTimes(RATE_LIMIT_MAX_SUBMISSIONS + 1);

         mockClientIpAddress("198.51.100.6");
         const formState = await sendContactMessage(
            initialFormState,
            createFormData(),
         );

         expect(formState.status).toBe("success");
      });

      it("should accept the same IP address again once the 10 minutes have passed", async () => {
         // Seule l'horloge (Date) est simulée, pour ne pas bloquer les autres minuteries.
         vi.useFakeTimers({ toFake: ["Date"] });
         vi.setSystemTime(new Date("2026-01-01T10:00:00Z"));
         mockClientIpAddress("198.51.100.9");
         await submitValidFormSeveralTimes(RATE_LIMIT_MAX_SUBMISSIONS + 1);

         vi.setSystemTime(
            new Date(
               new Date("2026-01-01T10:00:00Z").getTime() +
                  RATE_LIMIT_WINDOW_IN_MILLISECONDS +
                  1000,
            ),
         );
         const formState = await sendContactMessage(
            initialFormState,
            createFormData(),
         );

         expect(formState.status).toBe("success");
      });

      // Chaque envoi qui atteint le serveur compte, même refusé par la validation.
      it("should count invalid submissions in the limit", async () => {
         mockClientIpAddress("198.51.100.20");

         for (
            let submissionIndex = 0;
            submissionIndex < RATE_LIMIT_MAX_SUBMISSIONS;
            submissionIndex++
         ) {
            await sendContactMessage(
               initialFormState,
               createFormData({ message: "Court" }),
            );
         }

         const formState = await sendContactMessage(
            initialFormState,
            createFormData(),
         );

         expect(formState.status).toBe("rateLimited");
      });

      it("should identify the visitor by the first address of x-forwarded-for", async () => {
         // La première adresse est celle du client, les suivantes celles des intermédiaires.
         mockClientIpAddress("198.51.100.22, 10.0.0.1");
         await submitValidFormSeveralTimes(RATE_LIMIT_MAX_SUBMISSIONS);

         mockClientIpAddress("198.51.100.22, 10.0.0.2");
         const formState = await sendContactMessage(
            initialFormState,
            createFormData(),
         );

         expect(formState.status).toBe("rateLimited");
      });
      /*
       * Les requêtes sans adresse IP partagent un même compteur "unknown", commun à tout le
       * fichier. Chaque test se place à une date différente pour que les envois du précédent
       * soient déjà sortis de la fenêtre de 10 minutes.
       */
      it("should share a single counter between requests without an IP address", async () => {
         vi.useFakeTimers({ toFake: ["Date"] });
         vi.setSystemTime(new Date("2026-02-01T10:00:00Z"));
         vi.mocked(headers).mockResolvedValue(
            new Headers() as unknown as Awaited<ReturnType<typeof headers>>,
         );

         const formStates = await submitValidFormSeveralTimes(
            RATE_LIMIT_MAX_SUBMISSIONS + 1,
         );

         expect(formStates.at(-1)?.status).toBe("rateLimited");
      });
   });
});
