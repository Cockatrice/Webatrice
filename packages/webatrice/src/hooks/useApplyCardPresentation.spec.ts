import { act, cleanup, renderHook } from '@testing-library/react';

import { useApplyCardPresentation } from './useApplyCardPresentation';
import { getSettings, settingsStore, updateSettings } from './useSettings';

const rootVar = (name: string) => document.documentElement.style.getPropertyValue(name);

describe('useApplyCardPresentation', () => {
  afterEach(() => {
    cleanup();
    settingsStore.reset();
    document.documentElement.removeAttribute('style');
  });

  it('applies desktop\'s card rendering defaults to the document', () => {
    renderHook(() => useApplyCardPresentation());
    expect(rootVar('--card-corner-radius')).toBe('7.5%');
    expect(rootVar('--card-hover-scale')).toBe('1.1');
    expect(rootVar('--card-info-font-size')).toBe('12px');
  });

  it('follows the options as they change', async () => {
    const settings = await getSettings();
    renderHook(() => useApplyCardPresentation());
    await act(async () => {
      settingsStore.setValue(Object.assign(settings, { roundCardCorners: false, scaleCards: false, maxFontSizeForCards: 20 }));
    });
    expect(rootVar('--card-corner-radius')).toBe('0px');
    expect(rootVar('--card-hover-scale')).toBe('1');
    expect(rootVar('--card-info-font-size')).toBe('20px');

    await act(async () => {
      settingsStore.setValue(Object.assign(settings, { maxFontSizeForCards: 4 }));
    });
    expect(rootVar('--card-info-font-size')).toBe('9px');
  });

  it('uses black text on all six desktop counter colours', () => {
    renderHook(() => useApplyCardPresentation());
    ['FF6969', 'FFFF69', '69FF69', '69FFFF', '6969FF', 'FF69FF'].forEach((hex, id) => {
      expect(rootVar(`--card-counter-${id}`)).toBe(`#${hex}`);
      expect(rootVar(`--card-counter-text-${id}`)).toBe('#000000');
    });
  });

  it('updates the counter and its higher-contrast text together, including either side of the grey crossover', async () => {
    await getSettings();
    renderHook(() => useApplyCardPresentation());
    for (const [color, ink] of [
      ['000000', '#FFFFFF'], ['081020', '#FFFFFF'], ['757575', '#FFFFFF'],
      ['767676', '#000000'], ['808080', '#000000'], ['FFFFFF', '#000000'],
    ]) {
      await act(() => updateSettings({ cardCounterColorC: color }));
      expect(rootVar('--card-counter-2')).toBe(`#${color}`);
      expect(rootVar('--card-counter-text-2')).toBe(ink);
    }
    await act(() => updateSettings({ cardCounterColorC: 'invalid' }));
    expect(rootVar('--card-counter-2')).toBe('#69FF69');
    expect(rootVar('--card-counter-text-2')).toBe('#000000');
  });
});
