import { describe, expect, it } from "vitest";
import nextConfig from "../../next.config";

describe("security headers", () => {
   it("should forbid displaying every page of the site in an iframe", async () => {
      const headerRules = await nextConfig.headers?.();
      const ruleForEveryPage = headerRules?.find(
         (headerRule) => headerRule.source === "/:path*",
      );

      expect(ruleForEveryPage?.headers).toEqual(
         expect.arrayContaining([
            {
               key: "Content-Security-Policy",
               value: "frame-ancestors 'none'",
            },
            { key: "X-Frame-Options", value: "DENY" },
         ]),
      );
   });
});
