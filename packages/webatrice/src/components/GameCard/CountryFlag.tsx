import { useTranslation } from 'react-i18next';

import { Images } from '@app/images';
import { toBcp47 } from '@app/utils';

export function countryName(code: string, locale: string | undefined): string {
  try {
    const languages = locale ? [toBcp47(locale), 'en'] : ['en'];
    return new Intl.DisplayNames(languages, { type: 'region' }).of(code.toUpperCase()) ?? code;
  } catch {
    return code;
  }
}

export function CountryFlag({ country }: { country: string | undefined }) {
  const { i18n } = useTranslation();
  const src = country ? Images.Countries[country] : undefined;
  if (!country || !src) {
    return null;
  }
  const name = countryName(country, i18n.language);
  return (
    <img
      src={src}
      alt={name}
      title={name}
      className="h-3 w-4 shrink-0 rounded-[2px] object-cover"
    />
  );
}
