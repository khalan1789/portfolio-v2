"use client";

import Script from "next/script";
import { useEffect, useEffectEvent, useRef, useState } from "react";
import { useLocale } from "@/context/useLocale";
import { useTheme } from "@/context/useTheme";
import type { Theme } from "@/types/types";

/**
 * Widget anti-robot Cloudflare Turnstile, chargé sans dépendance npm.
 * Une fois la vérification réussie, il ajoute au formulaire parent un champ caché
 * "cf-turnstile-response" contenant le jeton, vérifié ensuite par la Server Action.
 */

// Rendu explicite : c'est notre code qui décide quand afficher et retirer le widget.
const TURNSTILE_SCRIPT_URL =
   "https://challenges.cloudflare.com/turnstile/v0/api.js?render=explicit";

type TurnstileTheme = "light" | "dark";

type TurnstileRenderOptions = {
   sitekey: string;
   theme: TurnstileTheme;
   language: string;
   size: "flexible";
   callback: () => void;
   "error-callback": () => void;
};

type TurnstileApi = {
   render: (
      container: HTMLElement,
      options: TurnstileRenderOptions,
   ) => string | undefined;
   reset: (widgetId: string) => void;
   remove: (widgetId: string) => void;
};

declare global {
   interface Window {
      turnstile?: TurnstileApi;
   }
}

/** Turnstile ne propose qu'un thème clair et un thème sombre : on choisit le plus proche du thème du site. */
const TURNSTILE_THEME_BY_SITE_THEME: Record<Theme, TurnstileTheme> = {
   light: "light",
   whiteAndBlack: "light",
   dark: "dark",
   blackAndWhite: "dark",
   yellowOnBlue: "dark",
};

type TurnstileWidgetProps = {
   /** Change à chaque réponse du serveur : le jeton est à usage unique et doit être renouvelé. */
   resetTrigger: unknown;
   onVerified: () => void;
   onError: () => void;
};

export default function TurnstileWidget({
   resetTrigger,
   onVerified,
   onError,
}: TurnstileWidgetProps) {
   const locale = useLocale()?.locale ?? "fr";
   const siteTheme = useTheme()?.theme ?? "light";
   const turnstileTheme = TURNSTILE_THEME_BY_SITE_THEME[siteTheme];
   const containerRef = useRef<HTMLDivElement>(null);
   const widgetIdRef = useRef<string | undefined>(undefined);
   const [isScriptReady, setIsScriptReady] = useState(false);

   // Toujours la dernière version des fonctions du parent, sans relancer l'effet de rendu du widget.
   const handleVerified = useEffectEvent(() => onVerified());
   const handleError = useEffectEvent(() => onError());

   useEffect(() => {
      const turnstile = window.turnstile;
      const container = containerRef.current;
      const siteKey = process.env.NEXT_PUBLIC_TURNSTILE_SITE_KEY;

      if (!isScriptReady || !turnstile || !container) {
         return;
      }

      if (!siteKey) {
         console.error(
            "NEXT_PUBLIC_TURNSTILE_SITE_KEY is not defined in the environment variables",
         );
         return;
      }

      const widgetId = turnstile.render(container, {
         sitekey: siteKey,
         theme: turnstileTheme,
         language: locale,
         size: "flexible",
         callback: () => handleVerified(),
         "error-callback": () => handleError(),
      });
      widgetIdRef.current = widgetId;

      // Retire le widget au démontage, ou avant de l'afficher à nouveau
      // dans une autre langue ou un autre thème.
      return () => {
         if (widgetId) {
            turnstile.remove(widgetId);
         }
         widgetIdRef.current = undefined;
      };
   }, [isScriptReady, locale, turnstileTheme]);

   useEffect(() => {
      const widgetId = widgetIdRef.current;

      if (widgetId) {
         window.turnstile?.reset(widgetId);
      }
   }, [resetTrigger]);

   return (
      <>
         <Script
            src={TURNSTILE_SCRIPT_URL}
            onReady={() => setIsScriptReady(true)}
            onError={onError}
         />
         <div ref={containerRef} />
      </>
   );
}
