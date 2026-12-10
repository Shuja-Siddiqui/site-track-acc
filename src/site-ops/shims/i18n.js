/**
 * Passthrough i18n shim — returns keys as display text.
 * Aliased as both `react-i18next` and (via named export) usable with useTranslation.
 */

export const t = (key, _opts) => {
  if (key == null) return "";
  return String(key);
};

export function useTranslation(_ns) {
  return {
    t,
    i18n: {
      language: "en",
      changeLanguage: async () => undefined,
      exists: () => false,
    },
    ready: true,
  };
}

export function Trans({ children, defaults, i18nKey }) {
  if (children != null) return children;
  if (defaults != null) return defaults;
  return t(i18nKey);
}

export function withTranslation() {
  return (Component) => Component;
}

export function I18nextProvider({ children }) {
  return children;
}

export default {
  t,
  useTranslation,
  Trans,
  withTranslation,
  I18nextProvider,
};
