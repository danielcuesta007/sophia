<p align="center">
  <img src="assets/banner.png" alt="Sophia: write clearly, keep every word your own" width="100%">
</p>

# Sophia

<p align="center">
  <a href="https://sophia-writing.pages.dev">Website</a> | <a href="extension/README.md">Chrome extension</a> | <a href="https://github.com/danielcuesta007/sophia/discussions">Discussions</a>
</p>
<p align="center">
  <a href="https://sophia-writing.pages.dev"><img src="https://img.shields.io/badge/Website-sophia--writing.pages.dev-5f6c4a?style=for-the-badge" alt="Website"></a>
  <a href="LICENSE"><img src="https://img.shields.io/badge/License-MIT-b4c290?style=for-the-badge" alt="License: MIT"></a>
  <img src="https://img.shields.io/badge/Status-Preview-141414?style=for-the-badge" alt="Status: preview">
  <img src="https://img.shields.io/badge/Chrome-Manifest%20V3-5f6c4a?style=for-the-badge&logo=googlechrome&logoColor=white" alt="Chrome, Manifest V3">
  <img src="https://img.shields.io/badge/macOS-in%20development-545454?style=for-the-badge&logo=apple&logoColor=white" alt="macOS app in development">
  <a href="https://danielcuesta007.com"><img src="https://img.shields.io/badge/Built%20by-DC%20Labs-5f6c4a?style=for-the-badge" alt="Built by DC Labs"></a>
</p>

> **Preview.** Sophia is still in development. What is here, and the site at
> https://sophia-writing.pages.dev, is an early preview version: expect rough edges and changes.

A writing companion from DC Labs that keeps your words on your machine. Spelling, grammar and
better word choices, checked where you write, with no account, no API key and no network calls.

<table>
<tr><td><b>Sophia for Chrome</b></td><td>Select text on any page, or type in any text box. Spelling and grammar fixes, better word choices and a word-density read. Available now as an unpacked extension (<a href="extension/README.md">install</a>).</td></tr>
<tr><td><b>Sophia for Mac</b></td><td>An ambient, system-wide writing layer ("Sophia Write"). Errors come from a deterministic Rust engine (Harper); rewrites come from Apple's on-device foundation model (⌘⇧K). In development; build it from source below.</td></tr>
<tr><td><b>Nothing leaves your machine</b></td><td>No account, no API key and no network calls. The extension's fonts are bundled with it.</td></tr>
<tr><td><b>Predictable checks</b></td><td>A rules engine you can read, plus Sophia's confusion-pair linters and a personal dictionary, so the same sentence gets the same answer every time.</td></tr>
</table>

## Get started with Claude Code

Open Claude Code (or Codex, or Hermes) in an empty folder and paste:

```
Clone https://github.com/danielcuesta007/sophia.git into this folder. Read README.md,
CONTRIBUTING.md and extension/README.md. Load the Chrome extension unpacked for me, then
build the Mac app with tools/build.sh and tell me what passed before changing anything.
```

## Community

Questions and ideas go in [Discussions](https://github.com/danielcuesta007/sophia/discussions);
bugs go in [Issues](https://github.com/danielcuesta007/sophia/issues). Please read the
[code of conduct](CODE_OF_CONDUCT.md) and [CONTRIBUTING](CONTRIBUTING.md); security reports go
privately through the Security tab ([SECURITY.md](SECURITY.md)).

**Website:** https://sophia-writing.pages.dev (source in `site/`).

Spec: see the companion blueprint repo (`sophia-write-blueprint`).

## Layout

```
core/                Rust workspace (Layer 1 of the hybrid engine)
  sophia-core/       Harper + Sophia's confusion-pair linters + dictionary suppression
  ffi/               C ABI staticlib: sophia_lint / sophia_warmup / sophia_free
platform-macos/      SwiftPM menu-bar agent (accessory / LSUIElement)
  Insertion/         Cadence's InsertionEngine, vendored verbatim (MIT, attributed)
  App/               AX watcher, overlay underlines, suggestion card, hotkeys, stores
spikes/              Phase 0 evidence (kept; results in each RESULTS.md)
tools/               build.sh (core + shell + selftest), package-app.sh (.app bundle)
extension/           Sophia for Chrome (Manifest V3); was its own repo, folded in with history
site/                The product website (static, no dependencies; Cloudflare Pages)
```

## Build and run

```sh
tools/build.sh                 # cargo build --release, swift build, selftest
tools/package-app.sh           # → dist/Sophia Write.app (LSUIElement)
platform-macos/.build/release/sophia-write selftest   # headless invariants
SOPHIA_DEBUG=1 platform-macos/.build/release/sophia-write   # run with state logging
```

First run prompts for Accessibility permission (the agent is useless without it and
says so in the menu). Revoking it at runtime tears down all overlays; re-granting
restarts watching without a relaunch.

## Phase 0 spikes (evidence, kept)

| Spike | Question | Status |
|---|---|---|
| 1 — Underline positioning | Per-character screen bounds via AX in real apps? | **Done — viable.** `spikes/spike1-underline-bounds/RESULTS.md` |
| 2 — Xcode / `@Generable` | Guided generation needs the Xcode-only macros plugin | Deferred, non-blocking — prompt-constrained JSON measured at 100% anchor rate |
| 3 — Harper embedding | Rust staticlib linting under 50 ms via FFI | **Done — 0.32 ms.** `spikes/spike3-harper-ffi/RESULTS.md` |

## Ambient loop (Phase 1)

Focus enters a text field → 300 ms typing pause → Harper lints (<1 ms) → underlines
drawn by a click-through overlay at AX-reported bounds → click or `⌘⇧;` opens the
suggestion card → Accept applies through the insertion engine with anchor
re-verification — if the text moved, the edit is abandoned silently.

- Corrections underline solid; style marks dot — distinguishable by style, not hue.
- Secure text fields and deny-listed apps (password managers by default) get nothing.
- Personal dictionary at `~/.config/sophia/dictionary.json` (shared schema, designed
  for Cadence to adopt); per-app rules + pause in `~/.config/sophia/settings.json`.
- Keyboard: `⌘⇧K` rewrite selection · `⌘⇧;` next issue · `⌘⇧'` accept · `⌥⇧D` add word
  · `⌥⇧P` pause · `Esc` dismiss.

## Rewrite (Phase 2)

Select text anywhere and press `⌘⇧K`: a non-activating panel offers Proofread,
Concise, Professional, Friendly, Expand, or a free-text instruction. Apple's
on-device ~3B model rewrites the whole span (pre-warmed at launch; text never
leaves the machine); a word-level LCS diff in Rust recovers the edit spans; the
guards reject rewrites that change length wildly, merge sentences in Proofread,
or silently expand contractions (voice guard). Nothing applies until Accept.
Suggestion cards also gain a "Why?" button — the model explains the rule in one
sentence, on demand.

## Tests

```sh
(cd site && npm test)                       # the website
node --test "extension/**/*.test.mjs"       # the Chrome extension (Node 21 or newer)
(cd core && cargo test --release)           # the Rust engine
```

All three run on every pull request (`.github/workflows/tests.yml`).

## Website

```sh
(cd site && npm test)                       # builds site/dist, then links, CSP, honesty, art checks
(cd site && npm run preview)                # http://127.0.0.1:4176
npx wrangler pages deploy site/dist --project-name sophia-writing --branch main
```

If your Cloudflare login sees more than one account, Wrangler stops with "More than one account
available". Set `CLOUDFLARE_ACCOUNT_ID` to the account that owns the `sophia-writing` project
(`npx wrangler whoami` lists them) and run the deploy again.

## Requirements

- macOS 14+ (measured on macOS 26, Apple Silicon)
- Xcode Command Line Tools (`swiftc`); full Xcode only for Phase 2 `@Generable`
- Rust toolchain (`cargo`)
- Accessibility permission at runtime

## Roadmap: deferred candidates

- **NotchPresence** (`~/notch-presence`, single-file Swift, MIT) — ambient activity
  signal in the camera notch. Deferred to Phase 3+: Sophia's current workloads are too
  fast to drive it honestly (Harper lints in <50 ms, warm rewrites in ~0.6 s), so today
  it would be decorative. Adopt when a long-running ambient process exists (style-profile
  learning, batch document review), driven by that progress as the 0–1 signal. Rules if
  it ships: it is the host's *only* activity signal (the ⌘⇧K panel loses its spinner),
  accent `#3F8A4F`, retune `bloomFloor` (0.12 is mic-RMS-tuned), verify by logging
  `phaseName` at session end — not by eye.

## Principles

- Never corrupt the user's document; every ambiguity resolves to doing nothing.
- Every Accessibility call is timeout-bounded; the target app must never freeze.
- No HTTP client linked into the binary — privacy is structural, not a promise
  (verified: `nm -u` shows no URLSession/CFNetwork/curl symbols).
- No Rust panic crosses the FFI; a panic degrades the lint to empty.
- No hardcoded user paths; portable from the first commit.

## Attribution

The insertion engine is vendored verbatim from
[Cadence](https://github.com/danielcuesta007/cadence) (MIT). Grammar checking by
[Harper](https://crates.io/crates/harper-core) (Apache-2.0).

## Built with

Sophia is designed and directed by Daniel J. Cuesta, with AI coding agents doing much of the hands-on work:

- **Claude Code** (Anthropic): most of the code, plus a written "Review by Claude" on most pull requests.
- **Codex** (OpenAI): independent "Review by Codex" passes on pull requests.

---

Built by DC Labs, a Daniel J. Cuesta company.
