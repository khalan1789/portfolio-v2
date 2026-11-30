import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { verifyTurnstileToken } from "@/lib/security/verify-turnstile-token";

const TURNSTILE_VERIFY_URL =
   "https://challenges.cloudflare.com/turnstile/v0/siteverify";
// Clé secrète de test fournie par Cloudflare : elle valide toujours le jeton de test.
const TEST_SECRET_KEY = "1x0000000000000000000000000000000AA";
const TEST_TOKEN = "XXXX.DUMMY.TOKEN.XXXX";

function createJsonResponse(body: object, status = 200) {
   return new Response(JSON.stringify(body), {
      status,
      headers: { "Content-Type": "application/json" },
   });
}

describe("verifyTurnstileToken", () => {
   const fetchMock = vi.fn();

   beforeEach(() => {
      vi.stubGlobal("fetch", fetchMock);
      vi.stubEnv("TURNSTILE_SECRET_KEY", TEST_SECRET_KEY);
      vi.spyOn(console, "error").mockImplementation(() => {});
      vi.spyOn(console, "warn").mockImplementation(() => {});
   });

   afterEach(() => {
      fetchMock.mockReset();
      vi.unstubAllGlobals();
      vi.unstubAllEnvs();
      vi.restoreAllMocks();
   });

   it("should send the secret key and the token to Cloudflare and accept a valid token", async () => {
      fetchMock.mockResolvedValue(createJsonResponse({ success: true }));

      await expect(verifyTurnstileToken(TEST_TOKEN)).resolves.toBe(true);

      const [requestUrl, requestOptions] = fetchMock.mock.calls[0];
      expect(requestUrl).toBe(TURNSTILE_VERIFY_URL);
      expect(requestOptions.method).toBe("POST");
      expect(JSON.parse(requestOptions.body)).toEqual({
         secret: TEST_SECRET_KEY,
         response: TEST_TOKEN,
      });
   });

   it("should reject a token refused by Cloudflare", async () => {
      fetchMock.mockResolvedValue(
         createJsonResponse({
            success: false,
            "error-codes": ["timeout-or-duplicate"],
         }),
      );

      await expect(verifyTurnstileToken(TEST_TOKEN)).resolves.toBe(false);
      expect(console.warn).toHaveBeenCalled();
   });

   it("should reject the token when Cloudflare answers with an HTTP error", async () => {
      fetchMock.mockResolvedValue(createJsonResponse({}, 500));

      await expect(verifyTurnstileToken(TEST_TOKEN)).resolves.toBe(false);
   });

   it("should reject the token when the request to Cloudflare fails", async () => {
      fetchMock.mockRejectedValue(new Error("Network error"));

      await expect(verifyTurnstileToken(TEST_TOKEN)).resolves.toBe(false);
   });

   it("should reject the token without calling Cloudflare when the secret key is missing", async () => {
      vi.stubEnv("TURNSTILE_SECRET_KEY", "");

      await expect(verifyTurnstileToken(TEST_TOKEN)).resolves.toBe(false);
      expect(fetchMock).not.toHaveBeenCalled();
   });

   it.each([
      ["an empty token", ""],
      ["a token longer than 2048 characters", "a".repeat(2049)],
   ])("should reject %s without calling Cloudflare", async (_case, token) => {
      await expect(verifyTurnstileToken(token)).resolves.toBe(false);
      expect(fetchMock).not.toHaveBeenCalled();
   });
});
