/**
 * Minimal `i18next` package shim for `import { t } from "i18next"`.
 */
export const t = (key) => (key == null ? "" : String(key));

const i18n = {
  t,
  language: "en",
  changeLanguage: async () => undefined,
  use() {
    return this;
  },
  init() {
    return this;
  },
  on() {},
  off() {},
};

export default i18n;
