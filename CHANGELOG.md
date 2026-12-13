# Changelog

## v1.1.1 — 2026-12-13 (production hardening)

- **Tailwind Play CDN eliminated.** The mutable `cdn.tailwindcss.com` script
  (latest-v3, unpinnable, runtime JIT) is replaced by a build-time stylesheet:
  `tailwind.config.js` (same theme tokens, plus the missing `blight.300` that
  made `hover:text-blight-300` a dead class since v1.0), `src/tailwind.css`
  entry, and committed minified output at `assets/styles.css` (23.9 KB).
  Regenerate with `npm run build` after class changes; no build is needed to
  run or deploy. Dev-only dependency `tailwindcss ^3.4.17` (lockfile committed).
- **JSZip vendored locally** at `assets/vendor/jszip.min.js` (3.10.2,
  byte-identical to the SRI-verified CDN file; SHA-512 recorded in
  `index.html` and the README). The app's only remaining external requests
  are Google Fonts.
- Verified: class-coverage audit (340 runtime-assigned tokens), `npm test`
  42/42, headless-Chrome CDP 17/17 computed-style + network checks (no CDN
  script requests), and desktop/mobile screenshots pixel-faithful to v1.1.0.

## v1.1.0 — 2026-12-13 (autonomous polish pass)

### Critical fixes

- **Generated Python MCP servers were dead on arrival**: `requirements.txt`
  pinned `mcp>=1.2.0` unbounded, which now installs mcp 2.3.x where
  `mcp.server.fastmcp.FastMCP` was removed. Generated servers now import
  `MCPServer` on mcp 2.x with a `FastMCP` fallback on 1.x, and the pin is
  bounded (`mcp>=1.2.0,<3.0.0`). Verified live against mcp 1.30.0 and 2.3.0
  over real MCP stdio handshakes.
- **Temperature `0` was silently coerced to `0.75`** (`parseFloat(v) || 0.75`).
- **Malformed persisted vault state crashed the whole app** — characters
  loaded from `localStorage` are now sanitized/coerced to the full runtime
  shape (`sanitizeCharacter`), with built-in defaults as fallback.
- **Hostile/forged characters broke generated servers**: names/titles with
  newlines or `"""` could break out of the Python docstring / Node comments,
  and schema properties like `foo-bar` or `9lives` produced invalid code.
  Generated headers are now single-line escaped, Python parameters are mapped
  to valid identifiers (keywords excluded), Node schema keys are quoted, and
  mock-output booleans/nulls are embedded via `json.loads` so they survive
  as real Python values.

### Logic-chain improvements

- Chat markdown: fenced code blocks are now placeholder-protected (bold/code
  passes no longer mangle code), `<br>` no longer injected inside `<pre>`,
  and `*italic*` renders (the simulacrum's voice openers use it).
- Browser MCP analyzer gained ledger parity (`record_blood_debt` /
  `summon_court_dossier` now persist in-memory, like the generated servers);
  the one-click MCP test buttons now run the real analyzer instead of
  showing a bare canned mock.
- Anthropic chats now execute `tool_use` blocks through the same local
  analyzer (previously OpenAI-only), with `tool_result` follow-ups.
- Seance submit is guarded against concurrent double-submits, and every live
  request now has a 120 s `AbortController` timeout (falls back per settings).
- Empty compiled system prompt is no longer sent to Anthropic as `system: ""`.
- Copy-to-clipboard falls back to a textarea/`execCommand` path when the
  async Clipboard API is unavailable (e.g. `file://`).
- Web Audio init is guarded when `AudioContext` is missing.
- ZIP download failures are caught and surfaced as toasts instead of
  unhandled promise rejections.
- Duplicate workflow commands no longer overwrite each other in ZIPs
  (`-2`, `-3` suffixes, mirrored in the inspector's ZIP-tree preview).
- Forge parsing: skill descriptions keep `|` remainders; MCP tool names are
  de-duplicated after sanitization.
- Stored-XSS hardening: revenant icons are escaped at every HTML render site.

### Efficiency

- Prompt-editor and API-settings persistence are debounced (no full-vault
  `JSON.stringify` per keystroke), flushed on `beforeunload`/tab-hide.
- Generated Python/Node MCP sources are memoized per character.
- Tomb-dust canvas pauses while the tab is hidden and respects
  `prefers-reduced-motion`.

### Packaging & dependencies

- JSZip `3.10.1 → 3.10.2` with SRI hash (verified against the served bytes).
- Generated Node servers: `@modelcontextprotocol/sdk ^1.17.0 → ^1.32.2`,
  `zod ^3.24.0 → ^4.0.0` (verified live; `npm audit` clean).
- Added `package.json` (`npm test`), `.gitignore`, `tests/run-tests.mjs`
  (42-check zero-dependency harness), this changelog, and a full `README.md`.
- Accessibility/meta: description + theme-color, `aria-label`s on search and
  selectors, `aria-live` toast, `aria-hidden` particle canvas, Esc/backdrop
  dismissal for the payload modal.

### Verification

- `node tests/run-tests.mjs` — 42/42 (baseline before fixes: 26/39).
- Headless Chrome (CDP): 15/15 UI-chain checks, zero JS errors.
- Real-SDK runtime: Python generated servers vs mcp 1.30.0 + 2.3.0, Node
  generated server vs SDK 1.32.2/zod 4.6.7, real-JSZip anthology round-trip
  (91 entries, integrity-checked).
