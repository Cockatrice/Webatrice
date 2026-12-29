import { createHash } from 'node:crypto';
import { existsSync, readdirSync, readFileSync } from 'node:fs';
import { readdir, readFile, writeFile } from 'node:fs/promises';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { build } from 'vite';
import { localeVersion } from './shipped-locales.mjs';

export async function listFiles(directory, prefix = '') {
  const entries = await readdir(directory, { withFileTypes: true });
  const nested = await Promise.all(entries.map((entry) => {
    const file = `${prefix}${entry.name}`;
    return entry.isDirectory() ? listFiles(path.join(directory, entry.name), `${file}/`) : [file];
  }));
  return nested.flat().sort();
}

// Use the first path in a stable order for each exact recording. Keep every public URL.
export function soundAliases(directory) {
  const sounds = path.join(directory, 'sounds');
  const aliases = {};
  if (!existsSync(sounds)) {
    return aliases;
  }
  const recordings = [];
  const files = readdirSync(sounds, { recursive: true })
    .map((file) => file.split(path.sep).join('/')).filter((file) => file.endsWith('.wav')).sort();
  for (const name of files) {
    const file = `sounds/${name}`;
    const content = readFileSync(path.join(directory, file));
    const original = recordings.find((entry) => entry.content.equals(content));
    if (original) {
      aliases[file] = original.file;
    } else {
      recordings.push({ file, content });
    }
  }
  return aliases;
}

const LOCALE_FILE = /^locales\/([^/]+)\/translation\.json$/;

export function localeVersions(directory) {
  const locales = path.join(directory, 'locales');
  return Object.fromEntries((existsSync(locales) ? readdirSync(locales).sort() : [])
    .map((language) => [language, localeVersion(readFileSync(path.join(locales, language, 'translation.json')))]));
}

// Must be the exact URL the app requests, or the preloaded copy is never used.
export function precacheUrl(base, file, versions) {
  const language = LOCALE_FILE.exec(file)?.[1];
  return `${base}${file}${language ? `?v=${versions[language]}` : ''}`;
}

export function shouldPrecache(file, aliases = {}) {
  if (Object.hasOwn(aliases, file)) {
    return false;
  }
  return file === 'index.html'
    || /\.(?:js|css|woff2?|ttf|otf|mp3|ogg|wav)$/i.test(file)
    || LOCALE_FILE.test(file);
}

export default function serviceWorkerPlugin() {
  let config;
  return {
    name: 'webatrice-service-worker',
    apply: 'build',
    configResolved(resolved) {
      config = resolved;
    },
    async closeBundle() {
      const directory = path.resolve(config.root, config.build.outDir);
      // env.json is replaced after the build. Never serve it from a worker cache.
      const files = (await listFiles(directory))
        .filter((file) => !['sw.js', 'sw-manifest.json', 'env.json'].includes(file));
      const base = new URL(config.base, 'https://build.invalid').pathname;
      const hash = createHash('sha256').update(base);
      const workerEntry = fileURLToPath(new URL('../src/services/serviceWorker/worker.ts', import.meta.url));
      hash.update(await readFile(workerEntry));
      hash.update(await readFile(new URL('../src/services/serviceWorker/policy.ts', import.meta.url)));
      const aliases = soundAliases(directory);
      if (JSON.stringify(aliases) !== (config.define?.__SOUND_ALIASES__ ?? '{}')) {
        throw new Error('Built sounds do not match the playback URLs used by the app');
      }
      const versions = localeVersions(directory);
      if (JSON.stringify(versions) !== (config.define?.__LOCALE_VERSIONS__ ?? '{}')) {
        throw new Error('Built language files do not match the versions the app asks for');
      }
      const precache = files.filter((file) => shouldPrecache(file, aliases));
      let bytes = 0;
      for (const file of files) {
        const content = await readFile(path.join(directory, file));
        hash.update(file).update(content);
        if (precache.includes(file)) {
          bytes += content.byteLength;
        }
      }
      const manifest = {
        base, hash: hash.digest('hex').slice(0, 16), bytes,
        soundAliases: aliases,
        precache: precache.map((file) => precacheUrl(base, file, versions)),
        publicFiles: files.filter((file) => !file.startsWith('assets/') && file !== 'index.html')
          .map((file) => `${base}${file}`),
      };
      const result = await build({
        configFile: false,
        root: config.root,
        publicDir: false,
        logLevel: 'error',
        define: { __SW_MANIFEST__: JSON.stringify(manifest) },
        build: {
          write: false,
          target: config.build.target,
          lib: {
            entry: workerEntry,
            formats: ['iife'], name: 'WebatriceServiceWorker',
          },
        },
      });
      const output = (Array.isArray(result) ? result[0] : result).output;
      const worker = output.find((entry) => entry.type === 'chunk');
      if (!worker) {
        throw new Error('Service worker build did not emit a chunk');
      }
      await writeFile(path.join(directory, 'sw.js'), worker.code);
      await writeFile(path.join(directory, 'sw-manifest.json'), JSON.stringify(manifest, null, 2));
      config.logger.info(`Service worker precache: ${precache.length} files, ${(bytes / 1024 / 1024).toFixed(2)} MiB (uncompressed)`);
    },
  };
}
