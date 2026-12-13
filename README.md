# MedievaLLM — Ancient Tomb of LLM Revenants & MCP Relics

A static web app (`index.html` + committed `assets/`, no build step required
to run) that hosts dark-fantasy LLM personas — "revenants" — each bundling a
system prompt, a skills matrix, workflow prompt templates, and a **runnable
MCP server** (Python + Node.js). Browse the vault, inspect/edit a persona,
test it live in chat against your own API endpoint (or the offline Tomb
Simulacrum), forge custom personas, and download any persona (or the full
anthology) as a client-generated `.zip`.

`prompt.md` is the original product brief the tomb was raised from.

## Run it

No build, no server required (the compiled stylesheet and JSZip are committed):

- Open `index.html` directly in a browser, **or**
- Serve it statically, e.g. `python3 -m http.server 8000` then visit
  `http://localhost:8000`, **or** deploy the folder to any static host
  (GitHub Pages works as-is; keep the `assets/` folder alongside).

Runtime dependencies: Tailwind CSS is **build-time** (`assets/styles.css`,
generated — see below), JSZip 3.10.2 is **vendored locally**
(`assets/vendor/jszip.min.js`, byte-identical to the SRI-verified CDN pin).
Google Fonts is the only remaining external request. Everything else —
personas, ZIP packaging, the offline simulacrum, and the local MCP tool
analyzer — runs entirely client-side. API keys stay in memory/local storage
on your machine and are sent only to the endpoint you configure.

### Rebuilding the CSS

If you add/change Tailwind classes in `index.html` (including classes inside
JS template strings — Tailwind scans the whole file), regenerate the
stylesheet and commit the result:

```sh
npm install   # dev-only: tailwindcss 3.4.x
npm run build # tailwindcss -i src/tailwind.css -o assets/styles.css --minify
```

Theme tokens live in `tailwind.config.js`; entry directives in
`src/tailwind.css`. Verify coverage before shipping: every class token in
the markup (static *and* JS-assigned) should have a matching selector in
`assets/styles.css`.

## What's inside

| Section | Purpose |
|---|---|
| **Vault** | Searchable/filterable grid of the 6 built-in revenants |
| **Inspector & ZIP** | Edit the system prompt, inspect skills/workflows, preview `mcp.json` / `server.py` / `server.mjs`, download the `.zip` reliquary |
| **Seance Chat** | Live chat against OpenAI-compatible endpoints, OpenRouter, Anthropic Messages, Ollama, Groq, or a custom URL — with local MCP tool execution, a payload inspector, and simulacrum fallback |
| **Forge** | Create your own revenant (name, covenant, skills, MCP tools, workflow rituals) and entomb it in the vault |

### Downloaded `.zip` reliquary contents

```
<revenant>/
├── README.md            # usage + server wiring notes
├── system_prompt.md     # paste into your LLM's system prompt
├── skills.json          # structured skill matrix
├── character.json       # full portable manifest
├── workflows/*.md       # slash-command ritual templates
└── mcp/
    ├── mcp.json         # Claude Desktop / Cursor client config
    ├── server.py        # Python MCP server (mcp>=1.2.0,<3.0.0)
    ├── requirements.txt
    ├── server.mjs       # Node MCP server (@modelcontextprotocol/sdk ^1.32.2, zod ^4)
    └── package.json
```

Python servers auto-select the right SDK API at import time: `MCPServer`
on `mcp` 2.x, `FastMCP` on `mcp` 1.x. Both generated servers implement real
local analysis (siege/defense scans, dependency toxicity, security probes,
schema flaws, entity extraction, ledger persistence for Lady Vespera) —
the same analyzer the Seance Chat uses in-browser for tool calls.

## Tests

```sh
npm test            # or: node tests/run-tests.mjs
```

The harness (`tests/run-tests.mjs`, zero dependencies, no network) extracts
the app script from `index.html`, runs it in a VM with DOM stubs, and
directly tests the logic chains end to end: data integrity, escaping/slugify,
compiled-prompt + API request construction (OpenAI & Anthropic shapes,
temperature handling), chat markdown rendering, every local MCP analyzer,
seance submit flows (simulacrum, live OpenAI, tool-call loops, Anthropic
`tool_use` loop, fallback, double-submit guard), the Forge pipeline,
persisted-state sanitization, clipboard fallback, ZIP assembly, and compile +
runtime tests of all generated Python/Node MCP servers against stub SDKs —
including a hostile forged character designed to break out of generated code.

Prerequisites: Node ≥ 18; `python3` is used when available for the
generated-Python checks (skipped gracefully otherwise).

## Production notes

- **No mutable CDN scripts.** Tailwind is compiled at build time to
  `assets/styles.css` (23.9 KB minified; regenerate with `npm run build`),
  and JSZip 3.10.2 is vendored at `assets/vendor/jszip.min.js` (SHA-512
  `/ICos1xr6gGjsbC2d7Z6D0hmKAnNbkCv5Pp803Q75xgHowbEcgI4CVOHMHUux/ZorCuod6dzuJOjfNoCKV0tRw==`,
  matching the former CDN SRI pin). The only external requests left are
  Google Fonts (stable css2 API, `display=swap`). The generated MCP servers
  pin tested SDK ranges (`mcp>=1.2.0,<3.0.0`,
  `@modelcontextprotocol/sdk ^1.32.2`, `zod ^4`).
- Persisted vault state (`localStorage`) is validated/coerced on load
  (`sanitizeCharacter`), so older or corrupted saves degrade gracefully
  instead of breaking the app.
- See `CHANGELOG.md` for the v1.1.0 polish pass and v1.1.1 build-time hardening.

## License

No license file — all rights reserved by the author unless/until one is added.
