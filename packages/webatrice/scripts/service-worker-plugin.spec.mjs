// @vitest-environment node
import { mkdtemp, mkdir, readFile, rm, writeFile } from 'node:fs/promises';
import os from 'node:os';
import path from 'node:path';
import { execFile } from 'node:child_process';
import { promisify } from 'node:util';
import { describe, expect, it } from 'vitest';
import { localeVersions, shouldPrecache, soundAliases } from './service-worker-plugin.mjs';
import { checkServiceWorkerBuild } from './check-service-worker-build.mjs';

describe('service worker build', () => {
  it('selects boot resources, fonts, languages and sounds without precaching flags or source maps', () => {
    for (const file of ['index.html', 'assets/boot-12345678.js', 'assets/app-12345678.css',
      'assets/font-12345678.woff2', 'locales/de/translation.json', 'sounds/Default/tap.wav', 'preflight.js']) {
      expect(shouldPrecache(file)).toBe(true);
    }
    for (const file of ['assets/us-12345678.svg', 'assets/app-12345678.js.map', 'logo192.png', 'version.txt']) {
      expect(shouldPrecache(file)).toBe(false);
    }
  });

  it('emits a worker matching real Vite output and changes the build hash when public contents change', async () => {
    const root = await mkdtemp(path.join(os.tmpdir(), 'webatrice-sw-'));
    try {
      await mkdir(path.join(root, 'public/locales/de'), { recursive: true });
      await writeFile(path.join(root, 'index.html'), '<script type="module" src="/main.js"></script>');
      await writeFile(path.join(root, 'main.js'), 'document.body.textContent = "app";');
      await writeFile(path.join(root, 'public/locales/de/translation.json'), '{"hello":"Hallo"}');
      await mkdir(path.join(root, 'public/sounds'));
      for (const name of ['b', 'a', 'c']) {
        await writeFile(path.join(root, `public/sounds/${name}.wav`), name === 'c' ? 'different' : 'identical');
      }
      const config = await readFile(new URL('../public/env.json', import.meta.url));
      await writeFile(path.join(root, 'public/env.json'), config);
      const options = {
        root, configFile: false, base: '/Webatrice/', logLevel: 'silent',
        build: { outDir: 'build' },
      };
      const defines = () => ({
        __LOCALE_VERSIONS__: JSON.stringify(localeVersions(path.join(root, 'public'))),
        __SOUND_ALIASES__: JSON.stringify(soundAliases(path.join(root, 'public'))),
      });
      const buildFixture = (define = defines()) => promisify(execFile)(process.execPath, ['--input-type=module', '-e', `
        import { build } from 'vite';
        import plugin from ${JSON.stringify(new URL('./service-worker-plugin.mjs', import.meta.url).href)};
        await build({ ...${JSON.stringify({ ...options, define })}, plugins: [plugin()] });
      `]);
      await buildFixture();
      const first = await checkServiceWorkerBuild(path.join(root, 'build'), '/Webatrice/');
      expect(first.soundAliases).toEqual({ 'sounds/b.wav': 'sounds/a.wav' });
      expect(first.publicFiles).toContain('/Webatrice/sounds/b.wav');
      expect(first.precache.filter((file) => file.endsWith('.wav'))).toEqual([
        '/Webatrice/sounds/a.wav', '/Webatrice/sounds/c.wav',
      ]);
      const german = (manifest) => manifest.precache.find((url) => url.includes('/locales/de/'));
      expect(german(first)).toBe(`/Webatrice/locales/de/translation.json?v=${localeVersions(path.join(root, 'public')).de}`);
      expect(first.publicFiles).toContain('/Webatrice/locales/de/translation.json');
      expect(JSON.parse(await readFile(path.join(root, 'build/env.json'), 'utf8'))).toEqual({ RR_GA_KEY: '' });
      expect(first.precache).not.toContain('/Webatrice/env.json');
      expect(first.publicFiles).not.toContain('/Webatrice/env.json');
      expect(first.precache.some((file) => /^\/Webatrice\/assets\/index-.+\.js$/.test(file))).toBe(true);
      const oldDefines = defines();
      await writeFile(path.join(root, 'public/locales/de/translation.json'), '{"hello":"Servus"}');
      await expect(buildFixture(oldDefines)).rejects.toThrow(/Built language files do not match/);
      await buildFixture();
      const second = await checkServiceWorkerBuild(path.join(root, 'build'), '/Webatrice/');
      expect(second.hash).not.toBe(first.hash);
      expect(german(second)).not.toBe(german(first));
      const manifestPath = path.join(root, 'build/sw-manifest.json');
      const broken = JSON.parse(await readFile(manifestPath, 'utf8'));
      broken.precache.pop();
      await writeFile(manifestPath, JSON.stringify(broken));
      await expect(checkServiceWorkerBuild(path.join(root, 'build'), '/Webatrice/')).rejects.toThrow();

      await writeFile(path.join(root, 'public/sounds/b.wav'), 'no longer identical');
      expect(soundAliases(path.join(root, 'public'))).toEqual({});
      await expect(buildFixture({ ...defines(), __SOUND_ALIASES__: oldDefines.__SOUND_ALIASES__ }))
        .rejects.toThrow(/Built sounds do not match/);
    } finally {
      await rm(root, { recursive: true, force: true });
    }
  });
});
