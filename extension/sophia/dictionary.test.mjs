import { test } from 'node:test';
import assert from 'node:assert/strict';
import { readFile } from 'node:fs/promises';
import {
  addTerm, formatDictionary, mergeDictionaries, parseDictionary, removeTerm, termsOf,
} from './dictionary.js';
import { createEngine, toCorrections } from './engine/engine.js';

test('the first word creates the same JSON the Mac app writes', () => {
  assert.deepEqual(addTerm(undefined, ' Addisuna '), { version: 1, terms: [{ term: 'Addisuna' }] });
});

test('a word is kept once, whatever its case', () => {
  const dict = addTerm(addTerm(undefined, 'Addisuna'), 'ADDISUNA');
  assert.deepEqual(termsOf(dict), ['Addisuna']);
  assert.deepEqual(termsOf(removeTerm(dict, 'addisuna')), []);
});

test('blank, oversized and malformed words are ignored', () => {
  assert.deepEqual(termsOf(addTerm(undefined, '   ')), []);
  assert.deepEqual(termsOf(addTerm(undefined, 'x'.repeat(101))), []);
  assert.deepEqual(termsOf({ terms: [null, 'text', { term: 5 }, { term: 'Sidama' }] }), ['Sidama']);
  assert.deepEqual(termsOf('nonsense'), []);
});

test('nothing changes in the value passed in', () => {
  const dict = { version: 1, terms: [{ term: 'one' }] };
  addTerm(dict, 'two');
  removeTerm(dict, 'one');
  assert.deepEqual(dict, { version: 1, terms: [{ term: 'one' }] });
});

test('a Mac file survives import, edit and export with keys we do not know', () => {
  const mac = '{"version":2,"owner":"mac","terms":[{"term":"Addisuna","note":"company"}]}';
  const edited = addTerm(mergeDictionaries(undefined, parseDictionary(mac)), 'Yirgacheffe');
  assert.deepEqual(edited.terms, [{ term: 'Addisuna', note: 'company' }, { term: 'Yirgacheffe' }]);
  const roundTrip = parseDictionary(formatDictionary(mergeDictionaries(parseDictionary(mac), edited)));
  assert.equal(roundTrip.owner, 'mac');
  assert.equal(roundTrip.version, 2);
  assert.deepEqual(termsOf(roundTrip), ['Addisuna', 'Yirgacheffe']);
});

test('importing keeps the words already here', () => {
  const merged = mergeDictionaries(addTerm(undefined, 'Kaldi'), { terms: [{ term: 'kaldi' }, { term: 'Sidama' }] });
  assert.deepEqual(termsOf(merged), ['Kaldi', 'Sidama']);
});

test('a wrong file is refused in plain words', () => {
  assert.throws(() => parseDictionary('not json'), /not valid JSON/);
  assert.throws(() => parseDictionary('[1,2]'), /not a Sophia dictionary/);
  assert.throws(() => parseDictionary('{"version":1}'), /not a Sophia dictionary/);
});

test('only spelling suggestions carry a word that can be added', () => {
  const [spell, grammar] = toCorrections([
    { kind: 'Spelling', anchor_text: 'Addisuna', message: 'm', replacement: null, start: 0, end: 8 },
    { kind: 'Grammar', anchor_text: 'She go', message: 'm', replacement: null, start: 0, end: 6 },
  ]);
  assert.equal(spell.word, 'Addisuna');
  assert.equal(grammar.word, undefined);
});

test('a word in the dictionary is never flagged by the engine', async () => {
  const engine = await createEngine(await readFile(new URL('./engine/sophia.wasm', import.meta.url)));
  const flagged = (dict) => engine
    .lint('Yirgacheffe is a region.', { dictionary: termsOf(dict) })
    .some((i) => i.anchor_text === 'Yirgacheffe');
  assert.ok(flagged(undefined));
  assert.ok(!flagged(addTerm(undefined, 'yirgacheffe')));
});

// The page's own click listener runs before the card's buttons. Without this check it closed the
// card first, and Accept, Dismiss and Add to dictionary did nothing.
test('a click inside the suggestion card does not close it before its button runs', async () => {
  const content = await readFile(new URL('./content/content.js', import.meta.url), 'utf8');
  const listener = content.match(/\/\/ Hide tip when clicking elsewhere\n([\s\S]*?)\}, true\);/)[1];
  const guard = listener.indexOf('if (e.target === tipHost) return;');
  assert.ok(guard > 0 && guard < listener.indexOf('hideInlineTip()'));
});
