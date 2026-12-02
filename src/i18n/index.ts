import i18n, { type TFunction } from "i18next";
import { initReactI18next } from "react-i18next";
import en from "./locales/en.json";
import zhCN from "./locales/zh-CN.json";
import { readSetting, writeSetting } from "../utils/legacyStorage";

export const defaultLanguage = "zh-CN" as const;
type SupportedLanguage = typeof defaultLanguage | "en";

const isSupportedLanguage = (language: string | null): language is SupportedLanguage =>
  language === defaultLanguage || language === "en";

const getInitialLanguage = (): SupportedLanguage => {
  if (typeof window === "undefined") return defaultLanguage;
  try {
    const storedLanguage = readSetting("aionite_language");
    return isSupportedLanguage(storedLanguage) ? storedLanguage : defaultLanguage;
  } catch {
    return defaultLanguage;
  }
};

const resources = {
  en: { translation: en },
  "zh-CN": { translation: zhCN }
} as const;

i18n.use(initReactI18next).init({
  resources,
  lng: getInitialLanguage(),
  fallbackLng: "en",
  supportedLngs: Object.keys(resources),
  interpolation: {
    escapeValue: false
  },
  initAsync: false
});

if (typeof window !== "undefined") {
  i18n.on("languageChanged", (language) => {
    if (isSupportedLanguage(language)) {
      try {
        writeSetting("aionite_language", language);
      } catch {}
    }
  });
}

if (typeof document !== "undefined") {
  document.documentElement.lang = i18n.resolvedLanguage ?? defaultLanguage;
  i18n.on("languageChanged", (language) => {
    document.documentElement.lang = language;
  });
}

export function getSourceDisplayName(source: string, t: TFunction): string {
  if (source === "Manual") return t("app.sources.manual");
  if (source === "Emulation") return t("app.sources.emulation");
  return source;
}

export default i18n;
