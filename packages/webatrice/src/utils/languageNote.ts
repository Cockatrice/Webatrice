export const LANGUAGE_NOTE_KEYS = {
  incomplete: 'Common.languageIncomplete',
  ai: 'Common.languageAi',
  incompleteAndAi: 'Common.languageIncompleteAndAi',
} as const;
export type LanguageNote = keyof typeof LANGUAGE_NOTE_KEYS;

/** What a language picker says after a language's name. Both lists come from the shipped files. */
export function languageNote(language: string): LanguageNote | undefined {
  const incomplete = __INCOMPLETE_LANGUAGES__.includes(language);
  if (__AI_LANGUAGES__.includes(language)) {
    return incomplete ? 'incompleteAndAi' : 'ai';
  }
  return incomplete ? 'incomplete' : undefined;
}
