// The "Personal dictionary" card on the settings page: list, add, remove, import, export.
import {
  DICT_KEY, addTerm, formatDictionary, mergeDictionaries, parseDictionary, removeTerm, termsOf,
} from '../dictionary.js';

const $ = (id) => document.getElementById(id);
const read = async () => (await chrome.storage.local.get(DICT_KEY))[DICT_KEY];
const write = (dict) => chrome.storage.local.set({ [DICT_KEY]: dict });
const say = (text) => { $('dict-status').textContent = text; };
const count = (n) => `${n} ${n === 1 ? 'word' : 'words'}`;

function render(dict) {
  const list = $('dict-list');
  const terms = termsOf(dict).sort((a, b) => a.localeCompare(b));
  list.replaceChildren(...terms.map((term) => {
    const item = document.createElement('li');
    const remove = document.createElement('button');
    remove.type = 'button';
    remove.textContent = 'Remove';
    remove.setAttribute('aria-label', `Remove ${term}`);
    remove.addEventListener('click', async () => {
      await write(removeTerm(await read(), term));
      say(`Removed "${term}".`);
    });
    item.append(term, remove);
    return item;
  }));
  if (!terms.length) {
    const empty = document.createElement('li');
    empty.className = 'empty';
    empty.textContent = 'No words yet.';
    list.append(empty);
  }
}

$('dict-form').addEventListener('submit', async (e) => {
  e.preventDefault();
  const word = $('dict-input').value.trim();
  if (!word) return;
  await write(addTerm(await read(), word));
  $('dict-input').value = '';
  say(`"${word}" will not be flagged.`);
});

$('dict-import').addEventListener('click', () => $('dict-file').click());
$('dict-file').addEventListener('change', async () => {
  const [file] = $('dict-file').files;
  $('dict-file').value = ''; // so the same file can be chosen again
  if (!file) return;
  try {
    const before = await read();
    const after = mergeDictionaries(before, parseDictionary(await file.text()));
    await write(after);
    say(`Added ${count(termsOf(after).length - termsOf(before).length)}. Nothing was removed.`);
  } catch (err) {
    say(err.message);
  }
});

$('dict-export').addEventListener('click', async () => {
  const link = document.createElement('a');
  link.href = URL.createObjectURL(new Blob([formatDictionary(await read())], { type: 'application/json' }));
  link.download = 'dictionary.json';
  link.click();
  setTimeout(() => URL.revokeObjectURL(link.href), 1000);
});

chrome.storage.onChanged.addListener((changes, area) => {
  if (area === 'local' && changes[DICT_KEY]) render(changes[DICT_KEY].newValue);
});
render(await read());
