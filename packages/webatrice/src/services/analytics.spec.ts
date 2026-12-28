import { initAnalytics, trackEvent } from './analytics';

const GTAG_SRC_PREFIX = 'https://www.googletagmanager.com/gtag/js?id=';

function gtagScripts(): HTMLScriptElement[] {
  return Array.from(
    document.head.querySelectorAll<HTMLScriptElement>(`script[src^="${GTAG_SRC_PREFIX}"]`),
  );
}

const fetchConfig = vi.fn<typeof fetch>();
const config = (id: unknown) => new Response(JSON.stringify({ RR_GA_KEY: id }));

describe('analytics', () => {
  beforeEach(() => {
    vi.stubGlobal('fetch', fetchConfig.mockReset());
  });

  afterEach(() => {
    vi.unstubAllGlobals();
    vi.unstubAllEnvs();
    delete window.gtag;
    delete window.dataLayer;
    gtagScripts().forEach(script => script.remove());
  });

  describe('initAnalytics', () => {
    it('bootstraps gtag only when a valid measurement id arrives', async () => {
      fetchConfig.mockResolvedValueOnce(config('G-NEW123'));
      const loading = initAnalytics();
      trackEvent('deck_opened');
      expect(window.gtag).toBeUndefined();
      expect(window.dataLayer).toBeUndefined();

      await loading;

      expect(typeof window.gtag).toBe('function');
      const scripts = gtagScripts();
      expect(scripts).toHaveLength(1);
      expect(scripts[0].src).toBe(`${GTAG_SRC_PREFIX}G-NEW123`);
      expect(scripts[0].async).toBe(true);
      expect(window.dataLayer).toEqual([['js', expect.any(Date)], ['config', 'G-NEW123']]);
    });

    it.each(['/', '/Webatrice/'])('ignores the old env.js key after opt-out at %s', async (base) => {
      vi.stubEnv('BASE_URL', base);
      vi.stubGlobal('Cockatrice', { env: { RR_GA_KEY: 'G-STALE' } });
      fetchConfig.mockResolvedValueOnce(config(''));

      await initAnalytics();

      expect(fetchConfig).toHaveBeenCalledExactlyOnceWith(`${base}env.json?sw-disable`, { cache: 'no-store' });
      expect(window.gtag).toBeUndefined();
      expect(window.dataLayer).toBeUndefined();
      expect(gtagScripts()).toHaveLength(0);
    });

    it.each([
      ['offline', () => Promise.reject(new TypeError('offline'))],
      ['server error', async () => new Response('{"RR_GA_KEY":"G-OLD"}', { status: 503 })],
      ['malformed JSON', async () => new Response('<html>')],
      ['missing key', async () => config(undefined)],
      ['invalid id', async () => config('invalid')],
      ['non-string id', async () => config(['G-OLD'])],
    ] as const)('leaves analytics disabled on %s', async (_, response) => {
      vi.stubGlobal('Cockatrice', { env: { RR_GA_KEY: 'G-STALE' } });
      fetchConfig.mockImplementationOnce(response);

      await initAnalytics();

      expect(window.gtag).toBeUndefined();
      expect(window.dataLayer).toBeUndefined();
      expect(gtagScripts()).toHaveLength(0);
    });

    it('injects one tag even if initializations overlap', async () => {
      fetchConfig.mockImplementation(async () => config('G-NEW123'));

      await Promise.all([initAnalytics(), initAnalytics()]);
      await initAnalytics();

      expect(gtagScripts()).toHaveLength(1);
    });
  });

  describe('trackEvent', () => {
    it('no-ops when analytics was never initialized', () => {
      expect(() => trackEvent('deck_opened', { format: 'standard' })).not.toThrow();
      expect(window.dataLayer).toBeUndefined();
    });

    it('leaves a host page tag untouched and sends it no events when disabled', async () => {
      const pageTag = vi.fn();
      vi.stubGlobal('gtag', pageTag);
      fetchConfig.mockResolvedValueOnce(config(''));

      await initAnalytics();
      trackEvent('deck_opened');

      expect(fetchConfig).toHaveBeenCalledOnce();
      expect(window.gtag).toBe(pageTag);
      expect(pageTag).not.toHaveBeenCalled();
      expect(gtagScripts()).toHaveLength(0);
    });

    it('records an event on the dataLayer after init', async () => {
      fetchConfig.mockResolvedValueOnce(config('G-NEW123'));
      await initAnalytics();

      trackEvent('game_deck_submitted', { format: 'commander' });

      expect(window.dataLayer).toContainEqual([
        'event',
        'game_deck_submitted',
        { format: 'commander' },
      ]);
    });
  });
});
