import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { createRequire } from 'node:module';
import test from 'node:test';

const require = createRequire(import.meta.url);
const lock = JSON.parse(readFileSync(new URL('../package-lock.json', import.meta.url), 'utf8'));

// Known safe floors from the 10 November 2026 audit, not a replacement for npm audit.
const floors = {
  next: '15.5.29', postcss: '8.5.23', sharp: '0.35.5',
  'source-map-js': '1.2.2', vitest: '4.1.12', '@vitest/mocker': '4.1.12',
  tar: '7.5.21', undici: '8.12.2', vite: '8.2.4',
};

function atLeast(version, floor) {
  if (!/^\d+\.\d+\.\d+$/.test(version)) return false;
  const actual = version.split('.').map(Number);
  const minimum = floor.split('.').map(Number);
  for (let i = 0; i < 3; i++) {
    if (actual[i] !== minimum[i]) return actual[i] > minimum[i];
  }
  return true;
}

test('every installed lockfile occurrence meets the reviewed security floor', () => {
  for (const [name, floor] of Object.entries(floors)) {
    const entries = Object.entries(lock.packages).filter(([path]) => path.endsWith(`node_modules/${name}`));
    assert.ok(entries.length > 0, `${name} is present`);
    for (const [path, entry] of entries) {
      assert.ok(atLeast(entry.version, floor), `${path}: ${entry.version} must be >= ${floor}`);
    }
  }
  assert.equal(lock.packages['node_modules/next'].version, '15.5.29');
  assert.equal(lock.packages['node_modules/react'].version, '19.0.0');
  assert.equal(lock.packages['node_modules/react-dom'].version, '19.0.0');
});

test('Next resolves the patched PostCSS and can process CSS with source maps', async () => {
  const nextRequire = createRequire(require.resolve('next/package.json'));
  assert.equal(nextRequire('postcss/package.json').version, '8.5.26');
  const result = await nextRequire('postcss')([]).process('.fixture { color: red; }', {
    from: 'synthetic.css', to: 'synthetic-output.css', map: { inline: false },
  });
  assert.match(result.css, /color: red/);
  assert.equal(result.map.toJSON().sources[0], 'synthetic.css');
});

test('patched sharp native image processing works for a synthetic SVG and PNG', async () => {
  const sharp = require('sharp');
  const input = Buffer.from('<svg xmlns="http://www.w3.org/2000/svg" width="2" height="2"><rect width="2" height="2" fill="red"/></svg>');
  const png = await sharp(input).resize(4, 4).png().toBuffer();
  const metadata = await sharp(png).metadata();
  assert.equal(metadata.format, 'png');
  assert.equal(metadata.width, 4);
  assert.equal(metadata.height, 4);
});
