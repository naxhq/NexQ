import { useTranslation } from "react-i18next";
import type { Namespace } from "./namespaces";

/**
 * The translate function for a component, bound to its area's namespace:
 *   const t = useT("settings");  t("audio.title");  t("common:on");
 * The component re-renders when the language changes.
 */
export function useT(ns?: Namespace | readonly Namespace[]) {
  return useTranslation(ns as Namespace | Namespace[] | undefined).t;
}

/** The current UI language code ("en", "de", "en-XA"). */
export function useLanguage(): string {
  return useTranslation().i18n.language;
}
