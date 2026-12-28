import type { TFunction } from 'i18next';
import IntlMessageFormat, { type PrimitiveType } from 'intl-messageformat';

type Interpolations = Record<string, PrimitiveType>;

export function catalogT(...catalogs: object[]): TFunction {
  const merged = Object.assign({}, ...catalogs) as Record<string, unknown>;
  return ((key: string, params: Interpolations = {}) => {
    const message = key.split('.').reduce<unknown>((node, part) => (node as Record<string, unknown> | undefined)?.[part], merged);
    if (typeof message !== 'string') {
      throw new Error(`No English message for ${key}`);
    }
    return String(new IntlMessageFormat<Interpolations>(message, 'en').format(params));
  }) as unknown as TFunction;
}
