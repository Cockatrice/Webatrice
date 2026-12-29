const { execFileSync } = require('node:child_process');
const fs = require('node:fs');

if (!process.argv.includes('-i18nOnly')) {
  // Vite serves public/version.txt in dev and copies it into the production build.
  try {
    const commit = execFileSync('git', ['rev-parse', 'HEAD'], { encoding: 'utf8' }).trim();
    fs.mkdirSync('public', { recursive: true });
    fs.writeFileSync('public/version.txt', `${commit}\n`);
  } catch (error) {
    console.error(error);
    process.exitCode = 1;
  }
}

const rollup = {};
for (const file of collectCatalogs('src').sort()) {
  for (const [key, value] of Object.entries(readCatalog(file))) {
    if (key in rollup) {
      throw new Error(`i18n key collision: ${key} in ${file}`);
    }
    rollup[key] = value;
  }
}
fs.writeFileSync('src/i18n-default.json', JSON.stringify(rollup, null, 2));

function collectCatalogs(dir, files = []) {
  for (const name of fs.readdirSync(dir)) {
    // Sort with forward slashes on every platform, including Windows.
    const file = `${dir}/${name}`;
    if (fs.statSync(file).isDirectory()) {
      collectCatalogs(file, files);
    } else if (name.endsWith('.i18n.json')) {
      files.push(file);
    }
  }
  return files;
}

function readCatalog(file) {
  const text = fs.readFileSync(file, 'utf8');
  try {
    return JSON.parse(text.replace(/^\uFEFF/, ''));
  } catch (error) {
    throw new Error(`${file}: ${error.message}`, { cause: error });
  }
}
