import { ModuleType } from 'i18next';

class I18nBackend {
  static type: ModuleType = 'backend';
  static BASE_URL = `${import.meta.env.BASE_URL}locales`;

  read(
    language: string,
    namespace: string,
    callback: (error: unknown, data: unknown) => void,
  ) {
    // The version changes with the file, so an older service worker can't answer with the file it kept for an older app.
    fetch(`${I18nBackend.BASE_URL}/${language}/${namespace}.json?v=${__LOCALE_VERSIONS__[language]}`)
      .then(resp => (resp.ok ? resp.json() : {}))
      .then(json => callback(null, json))
      .catch(error => callback(error, null));
  }
}

export default I18nBackend;
