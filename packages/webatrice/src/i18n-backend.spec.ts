import I18nBackend from './i18n-backend';

describe('I18nBackend', () => {
  afterEach(() => vi.unstubAllGlobals());

  it('asks for the version of the language file this app was built with', async () => {
    const fetchFile = vi.fn().mockResolvedValue(new Response('{"Help":"Aide"}'));
    vi.stubGlobal('fetch', fetchFile);
    vi.stubGlobal('__LOCALE_VERSIONS__', { fr: 'abc12345' });
    const loaded = await new Promise((resolve) => {
      new I18nBackend().read('fr', 'translation', (_, data) => resolve(data));
    });
    expect(fetchFile).toHaveBeenCalledWith('/locales/fr/translation.json?v=abc12345');
    expect(loaded).toEqual({ Help: 'Aide' });
  });
});
