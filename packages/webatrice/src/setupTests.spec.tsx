import { render, screen } from '@testing-library/react';
import { createInstance } from 'i18next';
import { I18nextProvider, Trans, useTranslation } from 'react-i18next';

function Labels() {
  const { t } = useTranslation();
  return (
    <>
      <p>{t('Greeting.title')}</p>
      <p>{t('Greeting.country', { defaultValue: 'nz' })}</p>
      <p><Trans i18nKey="Greeting.body" /></p>
    </>
  );
}

const labels = () => screen.getAllByText(/./, { selector: 'p' }).map((label) => label.textContent);

describe('the default translations in unit tests', () => {
  it('shows keys and default values without a provider or a missing instance warning', () => {
    const warn = vi.spyOn(console, 'warn');
    render(<Labels />);
    expect(labels()).toEqual(['Greeting.title', 'nz', 'Greeting.body']);
    expect(warn).not.toHaveBeenCalled();
  });

  it('gives way to a provider and its fallback language', async () => {
    const i18n = createInstance();
    await i18n.init({
      lng: 'fr',
      fallbackLng: 'en-US',
      resources: {
        'fr': { translation: { Greeting: { title: 'Bonjour' } } },
        'en-US': { translation: { Greeting: { title: 'Hello', country: 'New Zealand', body: 'Welcome' } } },
      },
    });
    render(<I18nextProvider i18n={i18n}><Labels /></I18nextProvider>);
    expect(labels()).toEqual(['Bonjour', 'New Zealand', 'Welcome']);
  });
});
