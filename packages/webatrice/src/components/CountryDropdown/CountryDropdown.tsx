import { useCallback } from 'react';
import { useTranslation } from 'react-i18next';

import { useLocaleSort } from '@app/hooks';
import { countryCodes } from '@app/types';

import { Flag, FlagPicker, type FlagOption } from '../FlagPicker/FlagPicker';

interface CountryDropdownProps {
  value: string;
  onChange: (country: string) => void;
  onBlur?: () => void;
}

const CountryDropdown = ({ value, onChange, onBlur }: CountryDropdownProps) => {
  const { t } = useTranslation();
  const countryName = useCallback((country: string) => t(`Common.countries.${country}`), [t]);
  const countries = useLocaleSort(countryCodes, countryName);

  const options: FlagOption[] = [
    { value: '', label: t('Common.label.none') },
    ...countries.map((country) => ({ value: country, label: countryName(country), flag: <Flag country={country} /> })),
  ];
  // A profile can hold a code this list doesn't have. It stays until the player picks something else.
  if (value && !countries.includes(value)) {
    options.splice(1, 0, { value, label: value });
  }

  return <FlagPicker label={t('Common.label.country')} value={value} options={options} onChange={onChange} onBlur={onBlur} />;
};

export default CountryDropdown;
