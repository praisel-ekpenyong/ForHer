import i18n from "i18next";
import { initReactI18next } from "react-i18next";
import { en } from "./en.ts";

export const resources = { en: { translation: en } } as const;

/** Nigerian English, for dates and numbers. */
export const LOCALE = "en-NG";

void i18n.use(initReactI18next).init({
  lng: "en",
  fallbackLng: "en",
  resources,
  initAsync: false,
  interpolation: { escapeValue: false },
});

export { i18n };
