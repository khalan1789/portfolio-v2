import "@testing-library/jest-dom/vitest";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { render } from "@testing-library/react";
import { useEffect } from "react";
import TurnstileWidget from "@/app/components/form/turnstile-widget";
import { useLocale } from "@/context/useLocale";
import { useTheme } from "@/context/useTheme";
import type { Locale, Theme } from "@/types/types";

vi.mock("@/context/useLocale", () => ({ useLocale: vi.fn() }));
vi.mock("@/context/useTheme", () => ({ useTheme: vi.fn() }));

// next/script ne charge rien dans jsdom : on simule un script chargé immédiatement.
vi.mock("next/script", () => ({
   default: function MockedScript({ onReady }: { onReady?: () => void }) {
      useEffect(() => {
         onReady?.();
      }, [onReady]);
      return null;
   },
}));

const TEST_SITE_KEY = "1x00000000000000000000AA";
const WIDGET_ID = "turnstile-widget-id";

const turnstileMock = {
   render: vi.fn<(container: HTMLElement, options: object) => string>(
      () => WIDGET_ID,
   ),
   reset: vi.fn(),
   remove: vi.fn(),
};

type RenderOptions = {
   locale?: Locale;
   theme?: Theme;
   resetTrigger?: unknown;
};

function renderWidget({
   locale = "fr",
   theme = "light",
   resetTrigger = "initial",
}: RenderOptions = {}) {
   vi.mocked(useLocale).mockReturnValue({ locale } as ReturnType<
      typeof useLocale
   >);
   vi.mocked(useTheme).mockReturnValue({ theme } as ReturnType<
      typeof useTheme
   >);
   const onVerified = vi.fn();
   const onError = vi.fn();
   const renderResult = render(
      <TurnstileWidget
         resetTrigger={resetTrigger}
         onVerified={onVerified}
         onError={onError}
      />,
   );
   return { ...renderResult, onVerified, onError };
}

function getRenderOptions() {
   return turnstileMock.render.mock.calls[0][1] as unknown as {
      sitekey: string;
      theme: string;
      language: string;
      callback: () => void;
      "error-callback": () => void;
   };
}

describe("TurnstileWidget", () => {
   beforeEach(() => {
      vi.stubEnv("NEXT_PUBLIC_TURNSTILE_SITE_KEY", TEST_SITE_KEY);
      window.turnstile = turnstileMock;
   });

   afterEach(() => {
      vi.unstubAllEnvs();
      vi.clearAllMocks();
      delete window.turnstile;
   });

   it("should render the widget with the site key, the current language and a matching theme", () => {
      renderWidget({ locale: "en", theme: "dark" });

      expect(turnstileMock.render).toHaveBeenCalledOnce();
      expect(getRenderOptions()).toMatchObject({
         sitekey: TEST_SITE_KEY,
         language: "en",
         theme: "dark",
      });
   });

   it.each([
      ["light", "light"],
      ["whiteAndBlack", "light"],
      ["dark", "dark"],
      ["blackAndWhite", "dark"],
      ["yellowOnBlue", "dark"],
   ] as const)(
      "should use the %s site theme to pick the %s widget theme",
      (siteTheme, expectedWidgetTheme) => {
         renderWidget({ theme: siteTheme });
         expect(getRenderOptions().theme).toBe(expectedWidgetTheme);
      },
   );

   it("should notify the form when the visitor is verified or when the widget fails", () => {
      const { onVerified, onError } = renderWidget();

      getRenderOptions().callback();
      expect(onVerified).toHaveBeenCalledOnce();

      getRenderOptions()["error-callback"]();
      expect(onError).toHaveBeenCalledOnce();
   });

   it("should reset the widget when the server answers, to get a new single-use token", () => {
      const { rerender, onVerified, onError } = renderWidget();
      expect(turnstileMock.reset).not.toHaveBeenCalled();

      rerender(
         <TurnstileWidget
            resetTrigger="server-response"
            onVerified={onVerified}
            onError={onError}
         />,
      );

      expect(turnstileMock.reset).toHaveBeenCalledWith(WIDGET_ID);
   });

   it("should remove the widget when the component is unmounted", () => {
      const { unmount } = renderWidget();

      unmount();

      expect(turnstileMock.remove).toHaveBeenCalledWith(WIDGET_ID);
   });

   it("should not render the widget when the site key is missing", () => {
      vi.stubEnv("NEXT_PUBLIC_TURNSTILE_SITE_KEY", "");
      vi.spyOn(console, "error").mockImplementation(() => {});

      renderWidget();

      expect(turnstileMock.render).not.toHaveBeenCalled();
      expect(console.error).toHaveBeenCalled();
   });
});
