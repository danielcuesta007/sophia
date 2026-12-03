//! WebAssembly build of sophia-core for the Chrome extension.
//!
//! A plain C-style ABI over linear memory, so the extension needs no generated
//! glue and no JavaScript dependency:
//!   1. `sophia_alloc(n)` reserves n bytes; JS writes UTF-8 text (and options JSON) there.
//!   2. `sophia_lint(text_ptr, text_len, opts_ptr, opts_len)` returns `(ptr << 32) | len`
//!      of a UTF-8 JSON array of issues (the same wire format as the Mac FFI).
//!   3. JS reads the result, then frees every buffer with `sophia_free(ptr, len)`.
//! Offsets in issues are UTF-16 code units, which is exactly how JS strings index.

use sophia_core::{lint_text, parse_options, warmup, LintOptions};

#[no_mangle]
pub extern "C" fn sophia_alloc(len: usize) -> *mut u8 {
    let mut buf = Vec::<u8>::with_capacity(len.max(1));
    let ptr = buf.as_mut_ptr();
    std::mem::forget(buf);
    ptr
}

/// # Safety
/// `ptr`/`len` must come from `sophia_alloc` or `sophia_lint`, freed once.
#[no_mangle]
pub unsafe extern "C" fn sophia_free(ptr: *mut u8, len: usize) {
    if !ptr.is_null() {
        drop(Vec::from_raw_parts(ptr, 0, len.max(1)));
    }
}

#[no_mangle]
pub extern "C" fn sophia_warmup() {
    warmup();
}

fn read<'a>(ptr: *const u8, len: usize) -> &'a [u8] {
    if ptr.is_null() || len == 0 {
        return &[];
    }
    // SAFETY: JS wrote `len` bytes at `ptr`, which it got from `sophia_alloc`.
    unsafe { std::slice::from_raw_parts(ptr, len) }
}

/// Lint UTF-8 text. Invalid UTF-8, bad options or a panic yield `[]`, never a trap
/// that would take the extension down (same rule as the Mac FFI).
#[no_mangle]
pub extern "C" fn sophia_lint(text_ptr: *const u8, text_len: usize, opts_ptr: *const u8, opts_len: usize) -> u64 {
    let out = std::panic::catch_unwind(|| {
        let text = std::str::from_utf8(read(text_ptr, text_len)).ok()?;
        let opts = match std::str::from_utf8(read(opts_ptr, opts_len)).ok() {
            Some(json) if !json.trim().is_empty() => parse_options(json)?,
            _ => LintOptions::default(),
        };
        Some(lint_text(text, &opts))
    })
    .ok()
    .flatten()
    .unwrap_or_else(|| b"[]".to_vec());
    let mut boxed = out.into_boxed_slice();
    let (ptr, len) = (boxed.as_mut_ptr(), boxed.len());
    std::mem::forget(boxed);
    ((ptr as u64) << 32) | len as u64
}

/// getrandom's custom backend for wasm32-unknown-unknown (see .cargo/config.toml).
/// Nothing here is security-sensitive: the engine only lints text. A splitmix64 stream
/// keeps lint results deterministic between runs.
#[no_mangle]
unsafe extern "Rust" fn __getrandom_v03_custom(dest: *mut u8, len: usize) -> Result<(), getrandom::Error> {
    static mut STATE: u64 = 0x5EED_50F1_A000_0001;
    for i in 0..len {
        STATE = STATE.wrapping_add(0x9E37_79B9_7F4A_7C15);
        let mut z = STATE;
        z = (z ^ (z >> 30)).wrapping_mul(0xBF58_476D_1CE4_E5B9);
        z = (z ^ (z >> 27)).wrapping_mul(0x94D0_49BB_1331_11EB);
        *dest.add(i) = (z ^ (z >> 31)) as u8;
    }
    Ok(())
}
