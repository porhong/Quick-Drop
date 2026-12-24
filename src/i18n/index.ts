import { watchEffect } from "vue";
import { createI18n } from "vue-i18n";
import en from "./en";
import km from "./km";

export type Locale = "en" | "km";
const STORAGE_KEY = "quick-drop-language";

function initialLocale(): Locale {
  const saved = localStorage.getItem(STORAGE_KEY);
  if (saved === "en" || saved === "km") return saved;
  return navigator.language.toLowerCase().startsWith("km") ? "km" : "en";
}

export const i18n = createI18n({
  legacy: false,
  locale: initialLocale(),
  fallbackLocale: "en",
  messages: { en, km },
});

watchEffect(() => {
  document.documentElement.lang = i18n.global.locale.value;
});

export function setLocale(locale: Locale) {
  i18n.global.locale.value = locale;
  localStorage.setItem(STORAGE_KEY, locale);
}
