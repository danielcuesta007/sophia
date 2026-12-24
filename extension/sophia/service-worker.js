'use strict';

import { createEngine, toCorrections } from './engine/engine.js';
import { DICT_KEY, addTerm, termsOf } from './dictionary.js';

// Generate the Sophia "S" icon dynamically using OffscreenCanvas.
// This runs once on install/startup so the extension icon shows the serif S
// without needing hand-crafted PNG files.

function setDynamicIcon() {
  const sizes   = [16, 32, 48, 128];
  const imageData = {};

  for (const size of sizes) {
    const canvas = new OffscreenCanvas(size, size);
    const ctx    = canvas.getContext('2d');
    const r      = size / 2;

    // Sage green circle background
    ctx.fillStyle = '#6b7c52';
    ctx.beginPath();
    ctx.arc(r, r, r, 0, Math.PI * 2);
    ctx.fill();

    // Subtle inner highlight ring
    const grad = ctx.createRadialGradient(r * .6, r * .4, 0, r, r, r);
    grad.addColorStop(0, 'rgba(255,255,255,.18)');
    grad.addColorStop(1, 'rgba(255,255,255,0)');
    ctx.fillStyle = grad;
    ctx.beginPath();
    ctx.arc(r, r, r, 0, Math.PI * 2);
    ctx.fill();

    // Serif S
    const fontSize = Math.round(size * 0.64);
    ctx.fillStyle   = 'rgba(255,255,255,.96)';
    ctx.font        = `${fontSize}px Georgia, "Times New Roman", serif`;
    ctx.textAlign   = 'center';
    ctx.textBaseline = 'middle';
    ctx.fillText('S', r, r + size * 0.04);

    imageData[size] = ctx.getImageData(0, 0, size, size);
  }

  chrome.action.setIcon({ imageData });
}

chrome.runtime.onInstalled.addListener(setDynamicIcon);
chrome.runtime.onStartup.addListener(setDynamicIcon);

// ── Grammar engine ─────────────────────────────────────────────────────────
// Harper + Sophia's curated linters, compiled from core/ to engine/sophia.wasm.
// Loaded once on first use; a failure resets it so the next request retries, and the
// content script falls back to its local checks meanwhile.

let enginePromise = null;
function getEngine() {
  if (!enginePromise) {
    enginePromise = fetch(chrome.runtime.getURL('engine/sophia.wasm'))
      .then((r) => r.arrayBuffer())
      .then(createEngine)
      .catch((err) => { enginePromise = null; throw err; });
  }
  return enginePromise;
}

chrome.runtime.onMessage.addListener((msg, sender, sendResponse) => {
  if (!msg || msg.type !== 'SOPHIA_LINT') return false;
  Promise.all([getEngine(), readDictionary()])
    .then(([engine, dict]) => {
      const issues = engine.lint(msg.text || '', { dictionary: termsOf(dict) });
      sendResponse({ ok: true, corrections: toCorrections(issues) });
    })
    .catch((err) => { enginePromise = null; sendResponse({ ok: false, error: String(err) }); });
  return true; // async response
});

// ── Personal dictionary ────────────────────────────────────────────────────

async function readDictionary() {
  return (await chrome.storage.local.get(DICT_KEY))[DICT_KEY];
}

// One write at a time: two quick "Add to dictionary" clicks must not overwrite each other.
let dictWrites = Promise.resolve();

chrome.runtime.onMessage.addListener((msg, sender, sendResponse) => {
  if (!msg || msg.type !== 'SOPHIA_DICT_ADD') return false;
  dictWrites = dictWrites
    .then(async () => {
      await chrome.storage.local.set({ [DICT_KEY]: addTerm(await readDictionary(), msg.word) });
      sendResponse({ ok: true });
    })
    .catch((err) => sendResponse({ ok: false, error: String(err) }));
  return true; // async response
});
