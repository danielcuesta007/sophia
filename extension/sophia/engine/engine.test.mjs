// node --test extension/sophia/engine/  (needs sophia.wasm: tools/build-wasm.sh)
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { readFile } from 'node:fs/promises';
import { createEngine, toCorrections } from './engine.js';

const engine = await createEngine(await readFile(new URL('./sophia.wasm', import.meta.url)));
const fixes = (text, opts) => engine.lint(text, opts).map((i) => i.replacement);

test('catches what the old hand-written list never could', () => {
  assert.ok(fixes('I wonder weather or not we should go.').includes('whether'));
  assert.ok(fixes('Its important that we leave now.').some((r) => /it's/i.test(r ?? '')));
  assert.ok(engine.lint('The quater ended well.').some((i) => /spell/i.test(i.kind)));
  assert.ok(engine.lint('She go to school every day.').length > 0);
});

test('stays quiet on correct prose', () => {
  for (const ok of ['It is sunny outside today.', 'The company raised its prices.', 'I think we should leave now.', 'She writes to her friends every week.']) {
    assert.deepEqual(engine.lint(ok), [], ok);
  }
});

test('a time word after an adjective is not a missing preposition', () => {
  for (const ok of ['The weather is lovely today.', 'The house is quiet tonight.', 'Rent is due Friday.']) {
    assert.deepEqual(engine.lint(ok), [], ok);
  }
  assert.ok(engine.lint('The city is famous its beaches.').some((i) => /preposition/.test(i.message)));
});

test('a misplaced tomorrow moves to the end, and a correct one is left alone', () => {
  const text = 'I will tomorrow go to the store.';
  const [issue] = engine.lint(text);
  assert.equal(text.slice(0, issue.start) + issue.replacement + text.slice(issue.end), 'I will go to the store tomorrow.');
  assert.deepEqual(engine.lint('I will go to the store tomorrow.'), []);
  assert.deepEqual(engine.lint('What will tomorrow bring?'), []);
});

test('offsets are UTF-16 indexes into the JS string, even after emoji', () => {
  const text = 'Hi 👋 there, the quater ended.';
  const issue = engine.lint(text).find((i) => i.anchor_text === 'quater');
  assert.ok(issue);
  assert.equal(text.slice(issue.start, issue.end), 'quater');
});

test('personal dictionary suppresses a spelling flag', () => {
  assert.ok(engine.lint('Addisuna ships coffee.').some((i) => i.anchor_text === 'Addisuna'));
  assert.ok(!engine.lint('Addisuna ships coffee.', { dictionary: ['addisuna'] }).some((i) => i.anchor_text === 'Addisuna'));
});

test('hostile or empty input degrades to no issues', () => {
  assert.deepEqual(engine.lint(''), []);
  assert.ok(Array.isArray(engine.lint('\u0000\uD800 <script>alert(1)</script>')));
});

test('toCorrections maps kinds and suggestions', () => {
  const rows = toCorrections([
    { kind: 'Spelling', anchor_text: 'quater', message: 'Did you mean to spell this?', replacement: 'quarter', start: 4, end: 10 },
    { kind: 'Miscellaneous', anchor_text: 'its', message: 'Did you mean it\'s?', replacement: null, start: 0, end: 3 },
  ]);
  assert.equal(rows[0].type, 'spell');
  assert.match(rows[0].text, /Try "quarter"/);
  assert.equal(rows[1].type, 'grammar');
  assert.doesNotMatch(rows[1].text, /Try/);
});
