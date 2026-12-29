import { languageNote } from './languageNote';

describe('languageNote', () => {
  afterEach(() => {
    vi.unstubAllGlobals();
  });

  it('says what applies to each language, and nothing for the rest', () => {
    vi.stubGlobal('__INCOMPLETE_LANGUAGES__', ['de', 'fr']);
    vi.stubGlobal('__AI_LANGUAGES__', ['fr', 'it']);
    expect(['de', 'fr', 'it', 'en_US'].map(languageNote)).toEqual(['incomplete', 'incompleteAndAi', 'ai', undefined]);
  });
});
