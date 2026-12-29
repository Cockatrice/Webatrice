import { act, render } from '@testing-library/react';

import { withMockColorSchemeMedia, type MockColorSchemeMedia } from '../../__test-utils__';
import { makeSettingsHook } from '../../hooks/__mocks__/useSettings';
import { usePreferences, useSettings } from '../../hooks/useSettings';
import { LoadingState } from '../../hooks/useSharedStore';
import { THEME_MODE_STORAGE_KEY, THEME_NAME_STORAGE_KEY } from '@app/services';
import { PREFERENCE_DEFAULTS, ThemeMode, ThemeName } from '@app/types';
import AppTheme from './AppTheme';

vi.mock('../../hooks/useSettings');

const preferMode = (themeMode: ThemeMode, themeName: ThemeName = PREFERENCE_DEFAULTS.themeName) => {
  vi.mocked(usePreferences).mockReturnValue({ ...PREFERENCE_DEFAULTS, themeMode, themeName });
};

const renderApp = () => render(<AppTheme>app</AppTheme>);
const documentTheme = () => document.documentElement.dataset.theme;
const documentScheme = () => document.documentElement.dataset.scheme;

describe('AppTheme', () => {
  let media: MockColorSchemeMedia;

  beforeEach(() => {
    media = withMockColorSchemeMedia(false);
    vi.mocked(useSettings).mockReturnValue(makeSettingsHook());
  });

  afterEach(() => {
    media.restore();
    localStorage.clear();
    delete document.documentElement.dataset.theme;
    delete document.documentElement.dataset.scheme;
  });

  test('applies a fixed palette', () => {
    preferMode(ThemeMode.Dark);

    renderApp();

    expect(documentTheme()).toBe('dark');
  });

  test('switches live when the preference changes', () => {
    preferMode(ThemeMode.Dark);
    const { rerender } = renderApp();

    preferMode(ThemeMode.Light);
    rerender(<AppTheme>app</AppTheme>);

    expect(documentTheme()).toBe('light');
  });

  test('System follows the operating system, including when it changes', () => {
    preferMode(ThemeMode.System);
    renderApp();
    expect(documentTheme()).toBe('light');

    act(() => media.setPrefersDark(true));

    expect(documentTheme()).toBe('dark');
  });

  test('a fixed palette ignores operating system changes', () => {
    preferMode(ThemeMode.Light);
    renderApp();

    act(() => media.setPrefersDark(true));

    expect(documentTheme()).toBe('light');
  });

  test('mirrors the mode for the next boot once settings have loaded', () => {
    preferMode(ThemeMode.Light);

    renderApp();

    expect(localStorage.getItem(THEME_MODE_STORAGE_KEY)).toBe(ThemeMode.Light);
  });

  test('keeps the boot palette while settings load, rather than the defaults', () => {
    vi.mocked(useSettings).mockReturnValue(makeSettingsHook({ status: LoadingState.LOADING }));
    localStorage.setItem(THEME_MODE_STORAGE_KEY, ThemeMode.Light);
    media.setPrefersDark(true);
    preferMode(PREFERENCE_DEFAULTS.themeMode);

    renderApp();

    expect(documentTheme()).toBe('light');
    expect(localStorage.getItem(THEME_MODE_STORAGE_KEY)).toBe(ThemeMode.Light);
  });

  test('applies the chosen theme in either palette', () => {
    preferMode(ThemeMode.Dark, ThemeName.Carbon);
    const { rerender } = renderApp();

    expect(documentScheme()).toBe(ThemeName.Carbon);

    preferMode(ThemeMode.Light, ThemeName.Carbon);
    rerender(<AppTheme>app</AppTheme>);

    expect(documentScheme()).toBe(ThemeName.Carbon);
  });

  test('falls back to the default theme for an unknown stored name', () => {
    vi.mocked(usePreferences).mockReturnValue({ ...PREFERENCE_DEFAULTS, themeName: 'sepia' as ThemeName });

    renderApp();

    expect(documentScheme()).toBe(PREFERENCE_DEFAULTS.themeName);
  });

  test('mirrors the theme for the next boot once settings have loaded', () => {
    preferMode(ThemeMode.Dark, ThemeName.Midnight);

    renderApp();

    expect(localStorage.getItem(THEME_NAME_STORAGE_KEY)).toBe(ThemeName.Midnight);
  });

  test('keeps the boot theme while settings load', () => {
    vi.mocked(useSettings).mockReturnValue(makeSettingsHook({ status: LoadingState.LOADING }));
    localStorage.setItem(THEME_NAME_STORAGE_KEY, ThemeName.Carbon);
    preferMode(ThemeMode.Dark);

    renderApp();

    expect(documentScheme()).toBe(ThemeName.Carbon);
  });
});
