import { act, render, screen } from '@testing-library/react';
import { createInstance } from 'i18next';
import { I18nextProvider } from 'react-i18next';

import { CountryFlag as GameFlag, countryName as gameCountryName } from '@app/components';
import { CountryFlag as ChatFlag, countryName as chatCountryName } from './CountryFlag';

describe('country flags', () => {
  it('updates both the accessible name and the tooltip when the language changes', async () => {
    const i18n = createInstance();
    await i18n.init({ lng: 'en_US', resources: {} });
    render(
      <I18nextProvider i18n={i18n}>
        <GameFlag country="us" />
        <ChatFlag cc="us" />
      </I18nextProvider>,
    );

    const expectNames = (name: string) => {
      const flags = screen.getAllByRole('img', { name });
      expect(flags).toHaveLength(2);
      for (const flag of flags) {
        expect(flag).toHaveAttribute('alt', name);
        expect(flag).toHaveAttribute('title', name);
      }
    };
    expectNames('United States');
    await act(async () => {
      await i18n.changeLanguage('pt_BR');
    });
    expectNames('Estados Unidos');
    await act(async () => {
      await i18n.changeLanguage('fr');
    });
    expectNames('États-Unis');
  });

  it.each([undefined, '', 'zz'])('omits both images when there is no flag for %s', (code) => {
    render(<><GameFlag country={code} /><ChatFlag cc={code} /></>);
    expect(screen.queryByRole('img')).not.toBeInTheDocument();
  });

  it('keeps the original fallback for each display when the code cannot be formatted', () => {
    expect(gameCountryName('invalid', 'en_US')).toBe('invalid');
    expect(chatCountryName('invalid', 'en_US')).toBe('INVALID');
    expect(gameCountryName('us', undefined)).toBe('United States');
  });
});
