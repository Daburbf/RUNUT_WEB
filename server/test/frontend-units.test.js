import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

import {
  CATEGORIES,
  DECISIONS,
  canon,
  countWords,
  calculateTokenCost,
  TOKEN_PACKAGES as FE_PACKAGES,
  MIN_ANALYSIS_WORDS as FE_MIN_WORDS,
  WORDS_PER_TOKEN as FE_WORDS_PER_TOKEN,
  AI_MAX_CHARS as FE_AI_MAX_CHARS,
} from '../../src/utils/categories.js';

import {
  TOKEN_PACKAGES as BE_PACKAGES,
  MIN_ANALYSIS_WORDS as BE_MIN_WORDS,
  WORDS_PER_TOKEN as BE_WORDS_PER_TOKEN,
} from '../src/services/tokens.js';

const __dirname = path.dirname(fileURLToPath(import.meta.url));
const rootDir = path.resolve(__dirname, '../..');

test('FE-01: CATEGORIES, canon(), dan keselarasan variabel warna CSS --hl-* dengan main.css', () => {
  const keys = Object.keys(CATEGORIES);
  assert.deepEqual(keys, [
    'repetition',
    'sentence_pattern',
    'uniform_structure',
    'transition',
    'formality',
    'style_consistency',
  ]);
  assert.deepEqual(DECISIONS, ['active', 'applied', 'rejected']);

  for (const k of keys) {
    assert.equal(canon(k), k);
    assert.ok(CATEGORIES[k].label.length > 0);
    assert.match(CATEGORIES[k].color, /^var\(--hl-[a-z]+-color\)$/);
    assert.match(CATEGORIES[k].bg, /^var\(--hl-[a-z]+-bg\)$/);
  }
  assert.equal(canon('unknown_cat'), 'transition');
  assert.equal(canon(''), 'transition');

  const mainCss = fs.readFileSync(path.join(rootDir, 'src/assets/main.css'), 'utf8');
  for (const k of keys) {
    const colorVar = CATEGORIES[k].color.slice(4, -1);
    const bgVar = CATEGORIES[k].bg.slice(4, -1);
    assert.ok(mainCss.includes(colorVar), `CSS variable ${colorVar} harus ada di main.css`);
    assert.ok(mainCss.includes(bgVar), `CSS variable ${bgVar} harus ada di main.css`);
  }
});

test('FE-02: countWords() dan calculateTokenCost() frontend presisi pada kasus batas', () => {
  assert.equal(countWords(''), 0);
  assert.equal(countWords(null), 0);
  assert.equal(countWords('   \n\t  '), 0);
  assert.equal(countWords('Runut membantu penulisan akademik 2026.'), 5);
  assert.equal(countWords("Don't stop, Jum'at berkah!"), 4);

  assert.equal(calculateTokenCost(0), 0);
  assert.equal(calculateTokenCost(-5), 0);
  assert.equal(calculateTokenCost(NaN), 0);
  assert.equal(calculateTokenCost(1), 1);
  assert.equal(calculateTokenCost(20), 1);
  assert.equal(calculateTokenCost(1000), 1);
  assert.equal(calculateTokenCost(1001), 2);
  assert.equal(calculateTokenCost(2001), 3);
  assert.equal(calculateTokenCost(7200), 8);
});

test('FE-03: Keselarasan konstanta tarif & katalog paket token frontend dengan backend', () => {
  assert.equal(FE_MIN_WORDS, BE_MIN_WORDS);
  assert.equal(FE_WORDS_PER_TOKEN, BE_WORDS_PER_TOKEN);
  assert.equal(FE_AI_MAX_CHARS, 200000);

  assert.equal(FE_PACKAGES.length, BE_PACKAGES.length);
  for (const fePkg of FE_PACKAGES) {
    const bePkg = BE_PACKAGES.find((p) => p.id === fePkg.id);
    assert.ok(bePkg, `paket ${fePkg.id} harus ada di backend`);
    assert.equal(fePkg.tokens, bePkg.tokens);
    assert.equal(fePkg.price_idr, bePkg.price_idr);
  }
});

test('FE-04: Integritas router SPA (seluruh target komponen view ada & tidak memakai localStorage untuk JWT)', () => {
  const routerSrc = fs.readFileSync(path.join(rootDir, 'src/router/index.js'), 'utf8');
  const viewImports = [...routerSrc.matchAll(/import\(['"]\.\.\/views\/([^'"]+\.vue)['"]\)/g)].map((m) => m[1]);
  assert.ok(viewImports.length >= 13, `diharapkan >= 13 view, ditemukan ${viewImports.length}`);

  for (const viewFile of viewImports) {
    const fullPath = path.join(rootDir, 'src/views', viewFile);
    assert.ok(fs.existsSync(fullPath), `view ${viewFile} yang direferensikan router harus ada`);
  }

  // Pastikan api.js tidak menyimpan access/refresh token di localStorage/sessionStorage
  const apiSrc = fs.readFileSync(path.join(rootDir, 'src/utils/api.js'), 'utf8');
  assert.equal(/localStorage|sessionStorage/.test(apiSrc), false, 'api.js tidak boleh menyimpan token di Web Storage');
  assert.ok(apiSrc.includes('credentials: \'include\''), 'api.js harus mengirim cookie HttpOnly');
  assert.ok(apiSrc.includes('refreshing ??='), 'api.js harus menggunakan mutex refresh tunggal');
});
