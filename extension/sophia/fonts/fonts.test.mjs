import { test } from 'node:test';
import assert from 'node:assert/strict';
import { access, readFile } from 'node:fs/promises';

const fontsCssUrl = new URL('./fonts.css', import.meta.url);
const extensionRoot = new URL('../', import.meta.url);

test('every font stylesheet URL points to a local WOFF2 file', async () => {
  const css = await readFile(fontsCssUrl, 'utf8');
  assert.doesNotMatch(css, /https?:\/\//);

  const urls = [...css.matchAll(/url\("([^"]+)"\)/g)].map((match) => match[1]);
  assert.ok(urls.length > 0);

  for (const relativeUrl of urls) {
    const fontUrl = new URL(relativeUrl, fontsCssUrl);
    const bytes = await readFile(fontUrl);
    assert.equal(bytes.subarray(0, 4).toString('ascii'), 'wOF2', `${relativeUrl} is WOFF2`);
    await access(fontUrl);
  }
});

test('extension surfaces no longer reference Google Fonts', async () => {
  const files = [
    'content/content.js',
    'options/options.html',
    'popup/popup.html',
    '../sophia.html',
  ];

  for (const file of files) {
    const source = await readFile(new URL(file, extensionRoot), 'utf8');
    assert.doesNotMatch(source, /fonts\.(googleapis|gstatic)\.com/, file);
  }
});

test('the panel requests the local stylesheet through the extension URL', async () => {
  const content = await readFile(new URL('content/content.js', extensionRoot), 'utf8');
  assert.match(content, /chrome\.runtime\.getURL\("fonts\/fonts\.css"\)/);

  const manifest = JSON.parse(await readFile(new URL('manifest.json', extensionRoot), 'utf8'));
  const resources = manifest.web_accessible_resources.flatMap((entry) => entry.resources);
  assert.ok(resources.includes('fonts/*'));
});
