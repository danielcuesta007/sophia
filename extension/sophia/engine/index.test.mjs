// node --test "extension/**/*.test.mjs"
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { readFile } from 'node:fs/promises';
import './index.js';

const { localAnalyze, aiAnalyze, SPELL_DICT } = globalThis.SophiaEngine;
const messages = (text) => localAnalyze(text).corrections.map((c) => c.text);

test('counts words, sentences and characters', () => {
  const r = localAnalyze("  The dog ran. It didn't stop! Why?  ");
  assert.equal(r.words, 7);
  assert.equal(r.sentences, 3);
  assert.equal(r.chars, 33);
  assert.equal(r.readingTime, 1);
});

test('text with no closing punctuation is still one sentence', () => {
  assert.equal(localAnalyze('no full stop here').sentences, 1);
});

test('empty text gives zeros, not NaN', () => {
  const r = localAnalyze('   ');
  assert.deepEqual([r.words, r.sentences, r.fleschEase], [0, 0, 0]);
  assert.deepEqual([r.density, r.corrections, r.wordChoice], [[], [], []]);
  assert.ok(Number.isFinite(r.humanness));
});

test('reading ease follows the Flesch formula and its label', () => {
  // 6 words, 1 sentence, 6 syllables: 206.835 - 1.015*6 - 84.6*1 = 116.1, capped at 100.
  const easy = localAnalyze('The cat sat on the mat.');
  assert.deepEqual([easy.fleschEase, easy.readLabel], [100, 'Very Easy']);
  // 5 words, 1 sentence, 8 syllables: 206.835 - 1.015*5 - 84.6*1.6 = 66.4.
  const middling = localAnalyze('The garden paper needs water.');
  assert.deepEqual([middling.fleschEase, middling.readLabel], [66, 'Standard']);
  const dense = localAnalyze('Institutional accountability necessitates organizational transparency.');
  assert.deepEqual([dense.fleschEase, dense.readLabel], [0, 'Dense']);
});

test('density ranks repeated words and skips stop words', () => {
  const r = localAnalyze('Coffee is the best. Coffee and coffee, with the coffee and the farm. Farm the farm.');
  assert.deepEqual(r.density.slice(0, 2).map((d) => [d.word, d.count, d.level]), [
    ['coffee', 4, 'dense'],
    ['farm', 3, 'heavy'],
  ]);
  assert.ok(!r.density.some((d) => ['the', 'and', 'with', 'is'].includes(d.word)));
});

test('word choice offers synonyms only for a word used twice', () => {
  assert.deepEqual(localAnalyze('A good day.').wordChoice, []);
  const [first] = localAnalyze('A good day and a good night.').wordChoice;
  assert.equal(first.word, 'good');
  assert.ok(first.synonyms.includes('excellent'));
});

test('flags a doubled word, a lowercase i, a lowercase start and double spaces', () => {
  assert.deepEqual(messages('We saw the the dog.'), ['"the" appears twice in a row.']);
  assert.deepEqual(messages('Then i left.'), ['Lowercase "i" found — should be "I".']);
  assert.match(messages('we left early.')[0], /doesn't start with a capital: "we left early/);
  assert.deepEqual(messages('We  left.'), ['Double spaces detected.']);
  assert.deepEqual(messages('We left early, and I drove.'), []);
});

test('words that are also JavaScript property names are ordinary words', () => {
  const r = localAnalyze('The constructor calls another constructor.');
  const row = r.density.find((d) => d.word === 'constructor');
  assert.equal(row.count, 2);
  assert.deepEqual(r.wordChoice, []);
  assert.equal(SPELL_DICT.constructor, undefined);
});

test('the misspelling list never lists a word as its own fix', () => {
  assert.equal(SPELL_DICT.recieve, 'receive');
  for (const [wrong, right] of Object.entries(SPELL_DICT)) assert.notEqual(wrong, right);
});

test('the AI seam adds nothing', async () => {
  assert.equal(await aiAnalyze('Any text.'), null);
});

test('the manifest loads the engine before the content script', async () => {
  const manifest = JSON.parse(await readFile(new URL('../manifest.json', import.meta.url), 'utf8'));
  assert.deepEqual(manifest.content_scripts[0].js, ['engine/index.js', 'content/content.js']);
});
