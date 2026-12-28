import { createInstance } from 'i18next';
import ICU from 'i18next-icu';

import reports from '../Reports.i18n.json';
import { listStatusText } from './reportUi';

it('uses the active translation and falls back to English report counts', async () => {
  const i18n = createInstance().use(ICU);
  await i18n.init({
    lng: 'de',
    fallbackLng: 'en',
    resources: {
      de: { translation: { Reports: { loading: 'Laden...' } } },
      en: { translation: reports },
    },
  });

  expect(listStatusText(i18n.t, 'loading', 0)).toBe('Laden...');
  expect(listStatusText(i18n.t, 'failed', 0)).toBe('Failed to load reports.');
  expect(listStatusText(i18n.t, 'ready', 0)).toBe('0 reports');
  expect(listStatusText(i18n.t, 'ready', 1)).toBe('1 report');
  expect(listStatusText(i18n.t, 'ready', 2)).toBe('2 reports');
});
