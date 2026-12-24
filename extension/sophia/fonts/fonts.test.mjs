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

// Chrome ignores @font-face inside a shadow root, so an @import there quietly gives the panel a system font.
test('the panel adds its bundled fonts to the page, under names of its own', async () => {
  const content = await readFile(new URL('content/content.js', extensionRoot), 'utf8');
  assert.doesNotMatch(content, /@import|@font-face \{/);
  const list = content.match(/const PANEL_FONTS = \[([\s\S]*?)\n  \];/)[1];
  const fonts = [...list.matchAll(/\['([^']+)',\s*'([^']+\.woff2)'/g)];
  assert.equal(fonts.length, 3);
  const panelCss = content.slice(content.indexOf('const SHADOW_CSS'), content.indexOf('PANEL_HTML'));
  for (const [, family, file] of fonts) {
    await access(new URL(file, fontsCssUrl));
    assert.ok(panelCss.includes(`"${family}"`), `${family} is used by the panel`);
  }
  assert.doesNotMatch(panelCss, /"(Cormorant Garamond|Hanken Grotesk)"/, "the page's own fonts are never borrowed");

  const manifest = JSON.parse(await readFile(new URL('manifest.json', extensionRoot), 'utf8'));
  const resources = manifest.web_accessible_resources.flatMap((entry) => entry.resources);
  assert.ok(resources.includes('fonts/*'));
});
