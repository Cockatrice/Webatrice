import { xmlText } from '../../services/cardDatabase/CockatriceXmlParser';
import type { CardProperties, Token, XmlSiblings } from '@app/services';
import type { TFunction } from 'i18next';
import { z } from 'zod';

export const TOKEN_FIELD_MAX_LENGTH = 255;

export const TOKEN_COLORS = ['w', 'u', 'b', 'r', 'g', 'm', 'c'] as const;
export type TokenColor = (typeof TOKEN_COLORS)[number];

export interface TokenData {
  color: TokenColor;
  pt: string;
  annotation: string;
}

export function createCustomToken(name: string): Token {
  return {
    name: { value: name },
    text: { value: '' },
    prop: { value: { type: { value: 'Token' }, maintype: { value: 'Token' } } },
    set: { value: 'TK' },
    token: { value: '1' },
  };
}

// Like the desktop XML reader, use the last occurrence of a repeated field.
function lastNode<T>(nodes: XmlSiblings<T> | undefined): T | undefined {
  return Array.isArray(nodes) ? nodes.at(-1) : nodes;
}

export function readTokenData(token: Token): TokenData {
  const props = lastNode(token.prop)?.value ?? {};
  const color = (xmlText(lastNode(props.colors)) ?? '').charAt(0).toLowerCase();
  return {
    color: TOKEN_COLORS.find((code) => code === color) ?? 'c',
    pt: xmlText(lastNode(props.pt)) ?? '',
    annotation: xmlText(lastNode(token.text)) ?? '',
  };
}

function setProperty(props: CardProperties['value'], key: 'colors' | 'pt', value: string) {
  const node = lastNode(props[key]);
  // Removing the last of several siblings would reveal the previous value.
  if (!value && !Array.isArray(props[key]) && !node?.$previous) {
    delete props[key];
  } else if (node) {
    node.value = value;
    delete node.$markup;
  } else {
    props[key] = { value };
  }
}

export function applyTokenData(token: Token, data: TokenData): Token | null {
  // The form's defaults can hide nested XML, missing fields or extra colors.
  const current = readTokenData(token);
  const propertiesChanged = data.color !== current.color || data.pt !== current.pt;
  if (!propertiesChanged && data.annotation === current.annotation) {
    return token;
  }

  const edited = structuredClone(token);
  if (data.annotation !== current.annotation) {
    const text = lastNode(edited.text) ?? (edited.text = { value: '' });
    text.value = data.annotation;
    delete text.$markup;
  }
  if (propertiesChanged) {
    const prop = lastNode(edited.prop) ?? (edited.prop = { value: {} });
    if (xmlText(prop)?.trim()) {
      return null; // A text-only <prop> cannot also store child fields without losing its text.
    }
    if (typeof prop.value === 'string') {
      prop.value = {};
    }
    if (data.color !== current.color) {
      setProperty(prop.value, 'colors', data.color === 'c' ? '' : data.color.toUpperCase());
    }
    if (data.pt !== current.pt) {
      setProperty(prop.value, 'pt', data.pt);
    }
  }

  // The XML writer follows key order. In v4 even newly added fields precede printings.
  const { name, text, prop, ...rest } = edited;
  return { name, ...(text && { text }), ...(prop && { prop }), ...rest };
}

export const buildAddTokenSchema = (t: TFunction) => z.object({
  name: z.string().trim()
    .min(1, t('Common.validation.required'))
    .max(TOKEN_FIELD_MAX_LENGTH, t('EditTokens.validation.tooLong', { max: TOKEN_FIELD_MAX_LENGTH })),
});

export type AddTokenValues = z.infer<ReturnType<typeof buildAddTokenSchema>>;

export const buildTokenDataSchema = (t: TFunction, original?: TokenData) => {
  // Keep longer imported values intact when editing a different field.
  const field = (stored?: string) => z.string().refine(
    value => value === stored || value.length <= TOKEN_FIELD_MAX_LENGTH,
    t('EditTokens.validation.tooLong', { max: TOKEN_FIELD_MAX_LENGTH }),
  );
  return z.object({
    color: z.enum(TOKEN_COLORS),
    pt: field(original?.pt),
    annotation: field(original?.annotation),
  });
};
