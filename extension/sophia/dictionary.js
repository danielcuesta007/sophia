// The personal dictionary, in the same JSON shape as Sophia for Mac
// (~/.config/sophia/dictionary.json): {"version":1,"terms":[{"term":"Addisuna"}]}.
// Pure functions: stored value in, new value out. Keys we don't know are kept, so a file can
// travel between the two apps without losing anything.

export const DICT_KEY = 'sophia-dictionary';
const MAX_TERM = 100;

const isRecord = (v) => v !== null && typeof v === 'object' && !Array.isArray(v);
const clean = (term) => (typeof term === 'string' ? term.trim() : '');
const same = (a, b) => a.toLowerCase() === b.toLowerCase();

function entriesOf(dict) {
  const list = isRecord(dict) && Array.isArray(dict.terms) ? dict.terms : [];
  return list.filter((e) => isRecord(e) && clean(e.term) && clean(e.term).length <= MAX_TERM);
}

const withEntries = (dict, terms) => ({ version: 1, ...(isRecord(dict) ? dict : {}), terms });

/** The words themselves, in the order they were added. */
export function termsOf(dict) {
  return entriesOf(dict).map((e) => clean(e.term));
}

export function addTerm(dict, term) {
  return mergeDictionaries(dict, { terms: [{ term }] });
}

export function removeTerm(dict, term) {
  return withEntries(dict, entriesOf(dict).filter((e) => !same(clean(e.term), clean(term))));
}

/** Everything in `dict`, plus the words in `other` it doesn't have yet (ignoring case). */
export function mergeDictionaries(dict, other) {
  const entries = entriesOf(dict);
  const seen = new Set(entries.map((e) => clean(e.term).toLowerCase()));
  for (const entry of entriesOf(other)) {
    const term = clean(entry.term);
    if (seen.has(term.toLowerCase())) continue;
    seen.add(term.toLowerCase());
    entries.push({ ...entry, term });
  }
  return withEntries(dict, entries);
}

/** Read an exported file. Throws an error worth showing to a person. */
export function parseDictionary(text) {
  let value;
  try { value = JSON.parse(text); } catch { throw new Error('That file is not valid JSON.'); }
  if (!isRecord(value) || !Array.isArray(value.terms)) {
    throw new Error('That file is not a Sophia dictionary.');
  }
  return value;
}

export function formatDictionary(dict) {
  return JSON.stringify(withEntries(dict, entriesOf(dict)), null, 2) + '\n';
}
