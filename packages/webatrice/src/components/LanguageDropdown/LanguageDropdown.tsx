import { useTranslation } from 'react-i18next';

import { useLanguagePreference } from '@app/hooks';
import { Language, LanguageCountry, LanguageNative } from '@app/types';
import { LANGUAGE_NOTE_KEYS, languageNote } from '@app/utils';

import { Flag, FlagPicker } from '../FlagPicker/FlagPicker';

const LanguageDropdown = () => {
  const { t } = useTranslation();
  const { current, choose } = useLanguagePreference();

  const options = Object.values(Language).map((language) => {
    const country = LanguageCountry[language];
    const nativeName = LanguageNative[language];
    const note = languageNote(language);
    const translatedName = t(`Common.languages.${language}`);
    return {
      value: language,
      label: nativeName === translatedName ? nativeName : `${nativeName} (${translatedName})`,
      note: note && t(LANGUAGE_NOTE_KEYS[note]),
      // Toki Pona has no country, so its code stands in for the flag.
      flag: country
        ? <Flag country={country} />
        : <span className="w-[2.1em] shrink-0 text-center text-[0.7em] font-semibold uppercase" aria-hidden>{language}</span>,
    };
  });

  return (
    <FlagPicker
      compact
      label={t('Common.languagePicker')}
      value={current}
      options={options}
      onChange={(language) => void choose(language as Language)}
    />
  );
};

export default LanguageDropdown;
