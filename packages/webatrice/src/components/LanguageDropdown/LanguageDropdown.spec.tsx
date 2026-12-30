import { fireEvent, render, screen, within } from '@testing-library/react';

import { Language, LanguageNative } from '@app/types';
import { incompleteLanguages } from '../../../scripts/incomplete-languages.mjs';
import { aiLanguages } from '../../../scripts/shipped-locales.mjs';
import LanguageDropdown from './LanguageDropdown';

const mockChoose = vi.fn();
let mockCurrent = Language.en_US;

vi.mock('@app/hooks', async (importOriginal) => ({
  ...await importOriginal<typeof import('@app/hooks')>(),
  useLanguagePreference: () => ({ current: mockCurrent, choose: mockChoose }),
}));

vi.mock('react-i18next', () => ({
  useTranslation: () => ({ t: (key: string) => key }),
}));

describe('LanguageDropdown', () => {
  const open = () => fireEvent.click(screen.getByRole('combobox', { name: 'Common.languagePicker' }));

  afterEach(() => {
    vi.unstubAllGlobals();
    mockCurrent = Language.en_US;
  });

  test('offers every shipped catalogue under its native name', () => {
    render(<LanguageDropdown />);
    open();

    const options = within(screen.getByRole('listbox')).getAllByRole('option');
    expect(options).toHaveLength(Object.values(Language).length);
    for (const language of Object.values(Language)) {
      expect(screen.getByRole('option', { name: new RegExp(LanguageNative[language]) })).toBeInTheDocument();
    }
  });

  test('persists the picked language', () => {
    render(<LanguageDropdown />);
    open();

    fireEvent.click(screen.getByRole('option', { name: /Polski/ }));

    expect(mockChoose).toHaveBeenCalledWith(Language.pl);
  });

  test('does nothing when the current language is picked again', () => {
    render(<LanguageDropdown />);
    open();

    fireEvent.click(screen.getByRole('option', { name: /English - US/ }));

    expect(mockChoose).not.toHaveBeenCalled();
  });

  test('labels exactly the languages whose shipped files lack a text or include AI ones', () => {
    render(<LanguageDropdown />);
    open();

    const labelled = (note: RegExp) => Object.values(Language).filter((language) =>
      note.test(screen.getByRole('option', { name: new RegExp(LanguageNative[language]) }).textContent ?? '')).sort();
    expect(labelled(/Common\.languageIncomplete/)).toEqual(incompleteLanguages(process.cwd()));
    expect(labelled(/Common\.language(IncompleteAnd)?Ai/)).toEqual(aiLanguages(process.cwd()));
    expect(labelled(/Common\.language(Incomplete|Ai)/)).not.toContain(Language.en_US);
  });

  test('reads the label out with the option and leaves complete languages plain', () => {
    vi.stubGlobal('__INCOMPLETE_LANGUAGES__', [Language.de]);
    vi.stubGlobal('__AI_LANGUAGES__', []);
    render(<LanguageDropdown />);
    open();

    expect(screen.getByRole('option', { name: 'Deutsch (Common.languages.de) Common.languageIncomplete' })).toBeInTheDocument();
    expect(screen.getByText('Common.languageIncomplete')).toBeVisible();
    expect(screen.getByRole('option', { name: 'Polski (Common.languages.pl)' })).toBeInTheDocument();
    expect(screen.getByRole('option', { name: 'English - US (Common.languages.en_US)' })).toBeInTheDocument();
  });

  test('says when a language includes AI translations, complete or not', () => {
    vi.stubGlobal('__INCOMPLETE_LANGUAGES__', [Language.fr]);
    vi.stubGlobal('__AI_LANGUAGES__', [Language.fr, Language.it]);
    render(<LanguageDropdown />);
    open();

    expect(screen.getByRole('option', { name: 'Français (Common.languages.fr) Common.languageIncompleteAndAi' })).toBeInTheDocument();
    expect(screen.getByRole('option', { name: 'Italiano (Common.languages.it) Common.languageAi' })).toBeInTheDocument();
    expect(screen.getByRole('option', { name: 'Polski (Common.languages.pl)' })).toBeInTheDocument();
  });

  test('says when the current language is incomplete while closed, until its file is complete', () => {
    vi.stubGlobal('__INCOMPLETE_LANGUAGES__', [Language.de]);
    vi.stubGlobal('__AI_LANGUAGES__', []);
    mockCurrent = Language.de;
    const { rerender } = render(<LanguageDropdown />);
    const field = screen.getByRole('combobox', { name: 'Common.languagePicker' });
    expect(field).toHaveTextContent('Deutsch (Common.languages.de), Common.languageIncomplete');

    vi.stubGlobal('__INCOMPLETE_LANGUAGES__', []);
    rerender(<LanguageDropdown key="complete" />);
    expect(screen.getByRole('combobox', { name: 'Common.languagePicker' })).toHaveTextContent(/^Deutsch \(Common\.languages\.de\)$/);
  });

  test('still jumps to an incomplete language by its name', () => {
    vi.stubGlobal('__INCOMPLETE_LANGUAGES__', [Language.pl]);
    render(<LanguageDropdown />);
    open();

    const field = screen.getByRole('combobox', { name: 'Common.languagePicker' });
    for (const key of 'pol') {
      fireEvent.keyDown(field, { key });
    }
    fireEvent.keyDown(field, { key: 'Enter' });
    expect(mockChoose).toHaveBeenCalledWith(Language.pl);
  });
});
