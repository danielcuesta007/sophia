// Sophia's grammar engine in the browser: Harper plus Sophia's curated linters, compiled
// from core/ (the same Rust the Mac app uses) to sophia.wasm. No network, no JS dependency.
//
// Works in the extension's service worker and in Node (for tests): pass the .wasm bytes.

const MAX_CHARS = 20000; // a lint pass is ~linear; cap what one request can ask for

// Harper's part-of-speech model depends on burn, whose browser path declares a few
// wasm-bindgen imports. Linting never takes that path, so answer each with a stub: the two
// bookkeeping calls are no-ops, and anything else fails loudly instead of misbehaving.
function hostStubs(module) {
  const imports = {};
  for (const { module: mod, name, kind } of WebAssembly.Module.imports(module)) {
    if (kind !== 'function') continue;
    imports[mod] ??= {};
    imports[mod][name] =
      name === '__wbindgen_describe' || name.endsWith('table_set_null') ? () => {} :
      name.endsWith('table_grow') ? () => 0 :
      () => { throw new Error(`sophia engine: unexpected host call ${mod}.${name}`); };
  }
  return imports;
}

export async function createEngine(wasmBytes) {
  const module = await WebAssembly.compile(wasmBytes);
  const instance = await WebAssembly.instantiate(module, hostStubs(module));
  const ex = instance.exports;
  ex.sophia_warmup();
  const enc = new TextEncoder();
  const dec = new TextDecoder();

  function put(str) {
    const bytes = enc.encode(str);
    const ptr = ex.sophia_alloc(bytes.length);
    new Uint8Array(ex.memory.buffer, ptr, bytes.length).set(bytes);
    return [ptr, bytes.length];
  }

  return {
    /** Issues for `text`, offsets in UTF-16 units (JS string indexes). */
    lint(text, { dictionary = [] } = {}) {
      const t = String(text).slice(0, MAX_CHARS);
      const [tp, tl] = put(t);
      const [op, ol] = put(JSON.stringify({ dictionary }));
      try {
        const packed = BigInt.asUintN(64, BigInt(ex.sophia_lint(tp, tl, op, ol)));
        const ptr = Number(packed >> 32n);
        const len = Number(packed & 0xffffffffn);
        const json = dec.decode(new Uint8Array(ex.memory.buffer, ptr, len).slice());
        ex.sophia_free(ptr, len);
        return JSON.parse(json);
      } finally {
        ex.sophia_free(tp, tl);
        ex.sophia_free(op, ol);
      }
    },
  };
}

/** Map engine issues to the panel's correction rows ({type, text, word?}). Pure. */
export function toCorrections(issues) {
  return issues.map((i) => {
    const type = /spell/i.test(i.kind) ? 'spell' : 'grammar';
    const fix = i.replacement != null && i.replacement !== '' ? ` Try "${i.replacement}".` : '';
    const row = { type, text: `"${i.anchor_text}": ${i.message}${fix}`, start: i.start, end: i.end };
    if (type === 'spell') row.word = i.anchor_text; // what "Add to dictionary" would add
    return row;
  });
}
