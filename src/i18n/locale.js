import { applyI18n } from "./apply-i18n.js";
import { en } from "./locales/en.js";
import { it } from "./locales/it.js";

const DEFAULT_LOCALE = "en";
const STORAGE_KEY = "portfolio-locale";
const LOCALES = { en, it };

function normalizeLocale(locale) {
  const language = locale?.toLowerCase().split("-")[0];
  return Object.prototype.hasOwnProperty.call(LOCALES, language) ? language : null;
}

function safeReadStorage(windowRef) {
  try {
    return windowRef.localStorage.getItem(STORAGE_KEY);
  } catch {
    return null;
  }
}

function safeWriteStorage(windowRef, locale) {
  try {
    windowRef.localStorage.setItem(STORAGE_KEY, locale);
  } catch {
    // Storage can be unavailable in private contexts; the language still updates for the session.
  }
}

function resolveInitialLocale(windowRef) {
  const urlLocale = normalizeLocale(new URLSearchParams(windowRef.location.search).get("lang"));
  if (urlLocale) return urlLocale;

  const storedLocale = normalizeLocale(safeReadStorage(windowRef));
  if (storedLocale) return storedLocale;

  const browserLocale = normalizeLocale(windowRef.navigator.language);
  return browserLocale ?? DEFAULT_LOCALE;
}

function syncLocaleToggle(documentRef, locale) {
  documentRef.querySelectorAll("[data-locale]").forEach((button) => {
    const isActive = button.dataset.locale === locale;
    button.classList.toggle("is-active", isActive);
    button.setAttribute("aria-pressed", String(isActive));
  });
}

export function setupLocale({ documentRef = document, windowRef = window } = {}) {
  let currentLocale = resolveInitialLocale(windowRef);

  function setLocale(locale, { persist = true } = {}) {
    const nextLocale = normalizeLocale(locale) ?? DEFAULT_LOCALE;
    currentLocale = nextLocale;

    applyI18n(LOCALES[nextLocale], { documentRef, locale: nextLocale });
    syncLocaleToggle(documentRef, nextLocale);

    if (persist) {
      safeWriteStorage(windowRef, nextLocale);
    }

    windowRef.dispatchEvent(
      new CustomEvent("portfolio:localechange", {
        detail: { locale: nextLocale, messages: LOCALES[nextLocale] },
      }),
    );
  }

  documentRef.querySelectorAll("[data-locale]").forEach((button) => {
    button.addEventListener("click", () => {
      setLocale(button.dataset.locale);
    });
  });

  setLocale(currentLocale, { persist: false });

  return {
    get locale() {
      return currentLocale;
    },
    setLocale,
  };
}
