import { describe, expect, it } from "vitest";
import {
   CONTACT_FORM_LIMITS,
   contactFormSchema,
   getContactFormFieldErrors,
   getFirstInvalidFieldName,
   readContactFormValues,
   validateContactFormField,
   type ContactFormValues,
} from "@/lib/validation/contact-form-schema";

const validValues: ContactFormValues = {
   lastName: "Dupont",
   firstName: "Jean",
   email: "jean.dupont@example.com",
   subject: "freelanceProject",
   message: "Bonjour, j'ai un projet à vous proposer.",
};

function getFieldErrorsFor(values: Partial<ContactFormValues>) {
   const validationResult = contactFormSchema.safeParse({
      ...validValues,
      ...values,
   });

   if (validationResult.success) {
      return {};
   }

   return getContactFormFieldErrors(validationResult.error);
}

describe("contact form schema", () => {
   describe("valid data", () => {
      it("should accept a complete and valid form", () => {
         expect(contactFormSchema.safeParse(validValues).success).toBe(true);
      });

      it("should trim the values and lowercase the email", () => {
         const validationResult = contactFormSchema.safeParse({
            ...validValues,
            lastName: "  Dupont  ",
            email: "  Jean.Dupont@Example.COM ",
            message: "  Bonjour, j'ai un projet.  ",
         });

         expect(validationResult.success).toBe(true);
         expect(validationResult.data).toMatchObject({
            lastName: "Dupont",
            email: "jean.dupont@example.com",
            message: "Bonjour, j'ai un projet.",
         });
      });
   });

   describe("last name and first name", () => {
      it.each(["lastName", "firstName"] as const)(
         "should require the %s",
         (fieldName) => {
            expect(getFieldErrorsFor({ [fieldName]: "   " })[fieldName]).toBe(
               "required",
            );
         },
      );

      it.each([
         "Zoë",
         "O'Brien",
         "O’Connor",
         "Jean-Éric",
         "Mª José",
         "St. Clair",
      ])("should accept the name %s", (name) => {
         expect(validateContactFormField("lastName", name)).toBeUndefined();
      });

      it.each(["Jean2", "<script>", "Dupont;", "name@mail"])(
         "should reject the name %s",
         (name) => {
            expect(validateContactFormField("lastName", name)).toBe(
               "invalidCharacters",
            );
         },
      );

      it("should accept a name at the maximum length and reject one character more", () => {
         const maximumLengthName = "a".repeat(
            CONTACT_FORM_LIMITS.nameMaxLength,
         );

         expect(
            validateContactFormField("firstName", maximumLengthName),
         ).toBeUndefined();
         expect(
            validateContactFormField("firstName", `${maximumLengthName}a`),
         ).toBe("tooLong");
      });
   });

   describe("email", () => {
      it("should require the email", () => {
         expect(validateContactFormField("email", "")).toBe("required");
      });

      it.each(["jean", "jean@", "jean@example", "jean dupont@example.com"])(
         "should reject the invalid email %s",
         (email) => {
            expect(validateContactFormField("email", email)).toBe(
               "invalidEmail",
            );
         },
      );

      it("should reject an email longer than the maximum length", () => {
         const tooLongEmail = `${"a".repeat(CONTACT_FORM_LIMITS.emailMaxLength)}@example.com`;
         expect(validateContactFormField("email", tooLongEmail)).toBe(
            "tooLong",
         );
      });
   });

   describe("subject", () => {
      it("should require a subject", () => {
         expect(validateContactFormField("subject", "")).toBe("required");
      });

      it("should reject a subject that is not in the list", () => {
         expect(validateContactFormField("subject", "spam")).toBe(
            "invalidSubject",
         );
      });

      it.each(["jobOpportunity", "freelanceProject", "otherRequest"])(
         "should accept the subject %s",
         (subject) => {
            expect(
               validateContactFormField("subject", subject),
            ).toBeUndefined();
         },
      );
   });

   describe("message", () => {
      it("should require the message", () => {
         expect(validateContactFormField("message", "   ")).toBe("required");
      });

      it("should accept a message at the minimum length and reject one character less", () => {
         const minimumLengthMessage = "a".repeat(
            CONTACT_FORM_LIMITS.messageMinLength,
         );

         expect(
            validateContactFormField("message", minimumLengthMessage),
         ).toBeUndefined();
         expect(
            validateContactFormField("message", minimumLengthMessage.slice(1)),
         ).toBe("tooShort");
      });

      it("should reject a message longer than the maximum length", () => {
         const tooLongMessage = "a".repeat(
            CONTACT_FORM_LIMITS.messageMaxLength + 1,
         );
         expect(validateContactFormField("message", tooLongMessage)).toBe(
            "tooLong",
         );
      });

      it("should accept line breaks, tabs and special characters such as < and >", () => {
         const message = "Bonjour,\n\tBudget < 5 000 € et délai > 1 mois <3";
         expect(validateContactFormField("message", message)).toBeUndefined();
      });

      it("should reject invisible control characters", () => {
         expect(
            validateContactFormField("message", "Bonjour\u0007, un projet"),
         ).toBe("invalidCharacters");
      });
   });

   describe("helpers", () => {
      it("should keep only the first error of each field", () => {
         expect(getFieldErrorsFor({ lastName: "" })).toEqual({
            lastName: "required",
         });
      });

      it("should return the first invalid field in the form order", () => {
         expect(
            getFirstInvalidFieldName({
               message: "tooShort",
               email: "invalidEmail",
            }),
         ).toBe("email");
         expect(getFirstInvalidFieldName({})).toBeUndefined();
      });

      it("should read the form values and replace missing or non-text values with an empty string", () => {
         const formData = new FormData();
         formData.set("lastName", "Dupont");
         formData.set("email", new File(["content"], "file.txt"));

         expect(readContactFormValues(formData)).toEqual({
            lastName: "Dupont",
            firstName: "",
            email: "",
            subject: "",
            message: "",
         });
      });
   });
});
