import { createInstance } from 'i18next';

// Return validation keys and keep the minimum length visible in password errors.
export const t = await createInstance().init({
  lng: 'en',
  resources: { en: { translation: { 'Common.validation.minChars': 'Common.validation.minChars:{{count}}' } } },
});
