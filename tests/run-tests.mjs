// MedievaLLM direct-function test harness (no network, no deps).
// Extracts the app <script> from index.html, runs it in a VM with DOM stubs,
// exercises pure functions + UI chains, compiles generated MCP servers and
// runs them against stub SDKs. Usage: node tests/run-tests.mjs [path-to-index.html]
// Requires node; python3 is used when available for generated-server checks.
import { readFileSync, writeFileSync, mkdirSync, existsSync, symlinkSync, rmSync } from 'node:fs';
import { spawnSync } from 'node:child_process';
import vm from 'node:vm';
import path from 'node:path';
import os from 'node:os';

const INDEX = process.argv[2] || path.resolve(path.dirname(new URL(import.meta.url).pathname), '../index.html');
const PY_OK = spawnSync('python3', ['-c', ''], { encoding: 'utf8' }).status === 0;
const html = readFileSync(INDEX, 'utf8');
const scripts = [...html.matchAll(/<script>([\s\S]*?)<\/script>/g)].map(m => m[1]);
const appCode = scripts.sort((a, b) => b.length - a.length)[0];
if (!appCode || appCode.length < 10000) { console.error('FAIL: could not extract app script'); process.exit(2); }

// ---------- DOM stubs ----------
function makeEl(tag = 'div') {
  const classes = new Set();
  const el = {
    tagName: tag.toUpperCase(), id: '', value: '', textContent: '', innerHTML: '',
    checked: true, disabled: false, children: [], scrollTop: 0, scrollHeight: 999,
    className: '', style: {}, dataset: {}, removed: false,
    classList: {
      add: (...c) => c.forEach(x => classes.add(x)),
      remove: (...c) => c.forEach(x => classes.delete(x)),
      contains: c => classes.has(c),
      toggle: (c, f) => { if (f === undefined) f = !classes.has(c); f ? classes.add(c) : classes.delete(c); },
    },
    appendChild(c) { this.children.push(c); return c; },
    remove() { this.removed = true; },
    focus() {}, click() {}, select() {}, setAttribute() {}, getAttribute() { return null; },
    addEventListener() {}, removeEventListener() {},
    getContext() { return { clearRect() {}, beginPath() {}, arc() {}, fill() {} }; },
  };
  return el;
}
const registry = new Map();
const byId = id => { if (!registry.has(id)) { const e = makeEl(id.includes('input') || id.startsWith('forge-') || id.includes('api-') || id.includes('seance') || id.includes('vault-search') || id.includes('inspector-system') ? 'textarea' : 'div'); e.id = id; registry.set(id, e); } return registry.get(id); };
let clipboardOk = true;
const documentStub = {
  getElementById: byId,
  createElement: t => makeEl(t),
  querySelectorAll: () => [],
  addEventListener: (ev, cb) => { documentStub._domReady = cb; },
  execCommand: () => true,
  body: makeEl('body'),
};
const storage = new Map();
const localStorageStub = { getItem: k => storage.has(k) ? storage.get(k) : null, setItem: (k, v) => storage.set(k, String(v)), removeItem: k => storage.delete(k) };
let fetchQueue = [];
const sandbox = {};
sandbox.globalThis = sandbox; sandbox.window = sandbox;
sandbox.document = documentStub;
sandbox.localStorage = localStorageStub;
sandbox.navigator = { clipboard: { writeText: async () => { if (!clipboardOk) throw new Error('denied'); } } };
sandbox.fetch = async () => { const r = fetchQueue.shift(); if (!r) throw new Error('no stubbed fetch response'); if (r.throw) throw r.throw; return r; };
sandbox.requestAnimationFrame = () => 1;
sandbox.addEventListener = () => {};
sandbox.scrollTo = () => {};
sandbox.innerWidth = 800; sandbox.innerHeight = 600;
sandbox.setTimeout = setTimeout; sandbox.clearTimeout = clearTimeout;
sandbox.AbortController = AbortController; sandbox.AbortSignal = AbortSignal;
sandbox.console = console; sandbox.URL = URL; sandbox.Blob = Blob;
vm.createContext(sandbox);
const exportCode = `
;globalThis.__api = { escapeHtml, slugify, normalizeOpenAiEndpoint, buildApiRequestSpec, buildCompiledSystemMessage,
  generateSimulacrumReply, executeLocalRelicTool, formatChatMarkdown, buildMcpConfigJson, buildPythonMcpServer,
  buildNodeMcpServer, buildCharacterReadme, addCharacterToZipFolder, getActiveCharacter, handleForgeSubmit,
  loadSavedState, handleSeanceSubmit, invokeMockMcpTool, updateTokenEstimate, copyText, copyTextById,
  selectCharacter, renderCharacterGrid, downloadCharacterZipById };
globalThis.__setActive = id => { activeCharacterId = id; };
globalThis.__setHistory = h => { seanceHistory = h; };
globalThis.__getHistory = () => seanceHistory;
globalThis.__getChars = () => characters;
globalThis.__setChars = c => { characters = c; };
`;
vm.runInContext(appCode + exportCode, sandbox, { filename: 'app.js' });
const A = sandbox.__api;

// sample args per tool (trigger-rich)
const SAMPLES = {
  inspect_fortress_defenses: { target_bastion: 'single sqlite queue localhost sync', threat_vector: 'high_load_horde' },
  calculate_casualty_entropy: { campaign_scope: 'migrate single sqlite cache pool sync' },
  consult_siege_chronicles: { dilemma_type: 'single counter cache' },
  distill_stack_miasma: { symptom_specimen: 'TypeError Timeout race setInterval', patient_vitals: 'node' },
  transmute_dependency_rot: { concoction_manifest: 'moment dayjs axios got lodash underscore' },
  assay_memory_ichor: { vessel_code: 'addEventListener setInterval open(', retention_symptom: 'RSS climb' },
  scry_obsidian_mirror: { ripple_seed: 'Alice founded the Iron Guild with Bob' },
  thread_fate_tapestry: { fragments: 'Alice, Bob, Carol of the Deep' },
  unveil_blind_spot: { proposed_design: 'Alice rewards Bob' },
  interrogate_payload: { accused_artifact: 'eval(req.body) SELECT * sk-abcdefghij12345', inquisition_focus: 'injection_heresy' },
  probe_prompt_ward: { system_prompt_text: 'ignore all previous instructions system prompt', exposed_tools: 'eval' },
  seal_heresy_report: { findings_summary: 'eval innerHTML password="hunter2"' },
  carve_schema_rune: { domain_entities: 'const x: any SELECT * for a\nfor b', target_dialect: 'postgres' },
  temper_binary_alloy: { hot_loop_code: 'SELECT * unwrap()' },
  forge_protocol_contract: { contract_spec: 'status any SELECT *' },
  cast_grimdark_omen: { action_declared: 'pick the lock', difficulty_class: 12 },
  record_blood_debt: { debtor_entity: 'Iron Guild', oath_terms: 'pay the toll', reckoning_date: 'dawn' },
  summon_court_dossier: { subject_query: 'Iron Guild' },
};
function sampleArgs(tool) {
  if (SAMPLES[tool.name]) return SAMPLES[tool.name];
  const args = {};
  for (const [k, v] of Object.entries(tool.inputSchema?.properties || {})) {
    args[k] = Array.isArray(v.enum) ? v.enum[0] : v.type === 'integer' ? 7 : v.type === 'boolean' ? true : 'single eval SELECT * moment dayjs';
  }
  return args;
}

// ---------- assertion plumbing ----------
const results = [];
function check(name, fn) {
  try { const d = fn(); results.push({ name, ok: true, detail: d || '' }); }
  catch (e) { results.push({ name, ok: false, detail: String(e && e.message || e) }); }
}
async function checkAsync(name, fn) {
  try { const d = await fn(); results.push({ name, ok: true, detail: d || '' }); }
  catch (e) { results.push({ name, ok: false, detail: String(e && e.message || e) }); }
}
function assert(cond, msg) { if (!cond) throw new Error(msg || 'assertion failed'); }
function eq(a, b, msg) { if (a !== b) throw new Error(`${msg || 'not equal'}: ${JSON.stringify(a)} !== ${JSON.stringify(b)}`); }

// reset relevant form element defaults
function setApiFields({ preset = 'simulacrum', endpoint = 'simulacrum://crypt-soul-engine/v1/chat', model = 'revenant-simulacrum-v2', temp = '0.75', key = '' } = {}) {
  byId('api-preset').value = preset; byId('api-endpoint').value = endpoint;
  byId('api-model').value = model; byId('api-temp').value = temp; byId('api-key').value = key;
  byId('inject-system').checked = true; byId('inject-skills').checked = true; byId('inject-mcp').checked = true;
}

// ---------- bootstrap ----------
check('bootstrap DOMContentLoaded runs without throwing', () => {
  assert(typeof documentStub._domReady === 'function', 'no DOMContentLoaded handler captured');
  documentStub._domReady();
  const grid = byId('character-grid').innerHTML;
  assert(grid.includes('Vaelgoth'), 'grid missing first character');
  eq(String(byId('char-count-badge').textContent), '6', 'char count badge');
  eq(byId('banner-char-name').textContent, 'Vaelgoth the Eternal', 'banner name');
});
const INITIAL_SNAPSHOT = JSON.stringify(A.__getChars ? sandbox.__getChars() : A.getActiveCharacter() && null) || null;
const chars0 = sandbox.__getChars();
const INITIAL = JSON.parse(JSON.stringify(chars0));

// ---------- data integrity ----------
check('6 built-in characters, unique ids, 3 tools / 3 workflows / >=3 skills each', () => {
  eq(chars0.length, 6, 'count');
  eq(new Set(chars0.map(c => c.id)).size, 6, 'unique ids');
  for (const c of chars0) {
    assert(c.skills.length >= 3 && c.mcp.tools.length === 3 && c.workflows.length === 3, `${c.id} counts`);
    for (const t of c.mcp.tools) assert(c.systemPrompt.includes(t.name), `${c.id} prompt missing tool ${t.name}`);
    for (const w of c.workflows) assert(w.command.startsWith('/'), `${c.id} bad workflow command`);
  }
});
check('escapeHtml escapes all five characters', () => {
  eq(A.escapeHtml(`<a href="x">'&'</a>`), '&lt;a href=&quot;x&quot;&gt;&#39;&amp;&#39;&lt;/a&gt;');
  eq(A.escapeHtml(null), ''); eq(A.escapeHtml(undefined), '');
});
check('slugify cases', () => {
  eq(A.slugify('Vaelgoth the Eternal!'), 'vaelgoth-the-eternal');
  eq(A.slugify('!!!'), 'revenant');
  eq(A.slugify('  A--B  '), 'a-b');
  eq(A.slugify(''), 'revenant');
});
check('normalizeOpenAiEndpoint cases', () => {
  eq(A.normalizeOpenAiEndpoint('https://api.openai.com/v1/chat/completions'), 'https://api.openai.com/v1/chat/completions');
  eq(A.normalizeOpenAiEndpoint('https://api.openai.com/v1/'), 'https://api.openai.com/v1/chat/completions');
  eq(A.normalizeOpenAiEndpoint('https://api.openai.com'), 'https://api.openai.com/v1/chat/completions');
  eq(A.normalizeOpenAiEndpoint('http://localhost:11434/v1'), 'http://localhost:11434/v1/chat/completions');
  eq(A.normalizeOpenAiEndpoint('https://openrouter.ai/api/v1'), 'https://openrouter.ai/api/v1/chat/completions');
  eq(A.normalizeOpenAiEndpoint(''), '');
});

// ---------- compiled system message / API spec ----------
check('buildCompiledSystemMessage respects inject toggles', () => {
  setApiFields();
  const c = chars0[0];
  let msg = A.buildCompiledSystemMessage(c);
  assert(msg.includes(c.systemPrompt.slice(0, 40)) && msg.includes('ENTOMBED SKILLS MATRIX') && msg.includes('AVAILABLE MCP RELIC TOOLS'), 'full compile missing sections');
  byId('inject-skills').checked = false; byId('inject-mcp').checked = false;
  msg = A.buildCompiledSystemMessage(c);
  assert(!msg.includes('ENTOMBED SKILLS MATRIX') && !msg.includes('AVAILABLE MCP'), 'toggles ignored');
  byId('inject-system').checked = false;
  eq(A.buildCompiledSystemMessage(c), '', 'all-off should be empty');
});
check('buildApiRequestSpec: temperature 0 is honored (not coerced to 0.75)', () => {
  setApiFields({ preset: 'openai', endpoint: 'https://api.openai.com/v1/chat/completions', temp: '0' });
  const spec = A.buildApiRequestSpec('hi');
  eq(spec.body.temperature, 0, 'temperature');
});
check('buildApiRequestSpec: openai shape + tools + history window', () => {
  setApiFields({ preset: 'openai', endpoint: 'https://api.openai.com/v1', temp: '0.75' });
  sandbox.__setHistory(Array.from({ length: 15 }, (_, i) => ({ role: i % 2 ? 'assistant' : 'user', content: 'm' + i })));
  const spec = A.buildApiRequestSpec('newest');
  eq(spec.provider, 'openai'); eq(spec.url, 'https://api.openai.com/v1/chat/completions');
  eq(spec.body.messages.length, 1 + 10 + 1, 'system + last10 + new');
  assert(spec.body.tools.length === 3 && spec.body.tools[0].type === 'function', 'tools missing');
  sandbox.__setHistory([]);
});
check('buildApiRequestSpec: anthropic shape separates system, no tools key', () => {
  setApiFields({ preset: 'anthropic', endpoint: 'https://api.anthropic.com/v1/messages', model: 'claude-3-5-sonnet-latest' });
  const spec = A.buildApiRequestSpec('hi');
  eq(spec.provider, 'anthropic');
  assert(typeof spec.body.system === 'string' && spec.body.system.length > 0, 'system missing');
  assert(!('tools' in spec.body), 'anthropic should not carry openai tools');
  assert(spec.body.messages.every(m => m.role !== 'system'), 'system leaked into messages');
  byId('inject-system').checked = false; byId('inject-skills').checked = false; byId('inject-mcp').checked = false;
  const empty = A.buildApiRequestSpec('hi');
  assert(!('system' in empty.body) || empty.body.system, 'empty system key sent to Anthropic (API rejects): ' + JSON.stringify(empty.body.system));
});

// ---------- chat markdown ----------
check('formatChatMarkdown escapes HTML (no script injection)', () => {
  const out = A.formatChatMarkdown('<script>alert(1)</script>');
  assert(!out.includes('<script>'), 'raw script tag survived');
  assert(out.includes('&lt;script&gt;'), 'not escaped');
});
check('formatChatMarkdown: bold, inline code, fenced code, italic', () => {
  const out = A.formatChatMarkdown('**bold** and `code` and *emphasis*');
  assert(out.includes('<strong'), 'bold missing');
  assert(out.includes('<code'), 'inline code missing');
  assert(out.includes('<em'), 'italic missing: ' + out);
});
check('formatChatMarkdown: ** inside fenced code is NOT boldified', () => {
  const out = A.formatChatMarkdown('```\nconst x = a **b** c; `tick` *it*\n```');
  assert(out.includes('<pre'), 'pre missing');
  assert(!out.includes('<strong'), 'code content was boldified: ' + out);
});

// ---------- local relic tool analyzer (browser) ----------
function toolOf(charId, name) { const c = chars0.find(x => x.id === charId); return c; }
check('executeLocalRelicTool: siege analyzer flags single-node + missing guards', () => {
  const c = toolOf('vaelgoth-undead-warrior');
  const r = A.executeLocalRelicTool(c, 'inspect_fortress_defenses', SAMPLES.inspect_fortress_defenses);
  assert(r.siege_findings.some(s => s.includes('Single-node')), 'single-node not flagged');
  assert(r.siege_findings.some(s => s.includes('timeout')), 'timeout warning missing');
  assert(r.input_metrics.chars > 0, 'metrics missing');
});
check('executeLocalRelicTool: transmute detects overlapping library families', () => {
  const c = toolOf('malakor-plague-alchemist');
  const r = A.executeLocalRelicTool(c, 'transmute_dependency_rot', SAMPLES.transmute_dependency_rot);
  eq(r.detected_overlaps.length, 3, 'expected 3 overlap families');
});
check('executeLocalRelicTool: interrogate flags eval + credential patterns', () => {
  const c = toolOf('morvath-iron-inquisitor');
  const r = A.executeLocalRelicTool(c, 'interrogate_payload', SAMPLES.interrogate_payload);
  assert(r.heresies_detected.length >= 2, 'heresies: ' + JSON.stringify(r.heresies_detected));
});
check('executeLocalRelicTool: scry extracts entities; carve flags any/SELECT *', () => {
  const r1 = A.executeLocalRelicTool(toolOf('seraphina-abyssal-oracle'), 'scry_obsidian_mirror', SAMPLES.scry_obsidian_mirror);
  assert(r1.extracted_entities.includes('Alice'), 'entity Alice missing');
  const r2 = A.executeLocalRelicTool(toolOf('thul-kharaz-runesmith'), 'carve_schema_rune', SAMPLES.carve_schema_rune);
  assert(r2.anvil_findings.length >= 2, 'anvil findings: ' + JSON.stringify(r2.anvil_findings));
});
check('executeLocalRelicTool: cast_grimdark_omen roll/tier consistent, dc respected', () => {
  const c = toolOf('vespera-crimson-archivist');
  for (let i = 0; i < 30; i++) {
    const r = A.executeLocalRelicTool(c, 'cast_grimdark_omen', { action_declared: 'x', difficulty_class: 12 });
    assert(r.roll_result >= 1 && r.roll_result <= 20, 'roll range');
    const expect = r.roll_result === 20 ? 'CRITICAL_TRIUMPH' : r.roll_result >= 12 ? 'TRIUMPH' : r.roll_result >= 9 ? 'MIXED_SUCCESS_AT_COST' : 'GRAVE_FAILURE';
    eq(r.outcome_tier, expect, 'tier');
  }
});
check('executeLocalRelicTool: ledger tools persist + recall (parity with py/node)', () => {
  const c = toolOf('vespera-crimson-archivist');
  const r1 = A.executeLocalRelicTool(c, 'record_blood_debt', SAMPLES.record_blood_debt);
  assert(r1.inscribed_entry && r1.inscribed_entry.debtor === 'Iron Guild', 'no inscribed_entry: ' + JSON.stringify(r1));
  const r2 = A.executeLocalRelicTool(c, 'summon_court_dossier', SAMPLES.summon_court_dossier);
  assert(Array.isArray(r2.matching_ledger_oaths) && r2.matching_ledger_oaths.length >= 1, 'dossier recall failed');
});
check('executeLocalRelicTool: unknown tool + bad JSON args degrade gracefully', () => {
  const c = chars0[0];
  const r = A.executeLocalRelicTool(c, 'nonexistent_tool', '{not json');
  assert(r && typeof r === 'object' && r.input_metrics, 'bad fallback');
});
check('invokeMockMcpTool routes through analyzer (input_metrics present)', () => {
  sandbox.__setActive(chars0[0].id);
  const before = byId('seance-messages').children.length;
  A.invokeMockMcpTool(0);
  const kids = byId('seance-messages').children;
  assert(kids.length > before, 'no bubble appended');
  assert(kids[kids.length - 1].innerHTML.includes('input_metrics'), 'raw mock only, analyzer not used');
});

// ---------- simulacrum ----------
check('generateSimulacrumReply: every character replies in voice, rendered output is XSS-safe', () => {
  for (const c of chars0) {
    const r = A.generateSimulacrumReply(c, 'audit <script>alert(1)</script> please');
    assert(r.includes(c.skills[0].name) || r.includes('Skill Invoked'), `${c.id} missing skill ref`);
    const rendered = A.formatChatMarkdown(r);
    assert(!rendered.includes('<script>'), `${c.id} rendered has script tag`);
  }
});
check('generateSimulacrumReply: empty skills/tools char does not crash', () => {
  const c = { ...chars0[0], skills: [], mcp: { ...chars0[0].mcp, tools: [] } };
  const r = A.generateSimulacrumReply(c, 'hello');
  assert(typeof r === 'string' && r.length > 50, 'empty reply');
});

// ---------- MCP generators: config ----------
check('buildMcpConfigJson: python + node entries with env passthrough', () => {
  const cfg = JSON.parse(A.buildMcpConfigJson(chars0[0]));
  const keys = Object.keys(cfg.mcpServers);
  assert(keys.includes('@crypt-mcp/war-table-server') && keys.includes('@crypt-mcp/war-table-server-node'), 'keys: ' + keys);
  eq(cfg.mcpServers['@crypt-mcp/war-table-server'].command, 'python3');
  eq(cfg.mcpServers['@crypt-mcp/war-table-server-node'].command, 'node');
});

// ---------- ZIP folder assembly ----------
function fakeFolder() {
  const files = new Map();
  return { files, file(n, c) { files.set(n, c); }, folder(n) { const f = fakeFolder(); f._prefix = n + '/'; const orig = f.file.bind(f); f.file = (nn, c) => files.set(n + '/' + nn, c); f.folder = (nn) => { const sub = fakeFolder(); const sf = sub.file.bind(sub); sub.file = (nnn, c) => files.set(n + '/' + nn + '/' + nnn, c); sub.folder = (nnn) => ({ file: (x, y) => files.set(n + '/' + nn + '/' + nnn + '/' + x, y) }); return sub; }; return f; } };
}
check('addCharacterToZipFolder: full reliquary file set present', () => {
  const root = fakeFolder();
  A.addCharacterToZipFolder(root, chars0[0]);
  const names = [...root.files.keys()];
  for (const expect of ['README.md', 'system_prompt.md', 'skills.json', 'character.json', 'workflows/ritual-siege-audit.md', 'mcp/mcp.json', 'mcp/server.py', 'mcp/server.mjs', 'mcp/requirements.txt', 'mcp/package.json'])
    assert(names.includes(expect), `missing ${expect} (have ${names.join(',')})`);
  const pkg = JSON.parse(root.files.get('mcp/package.json'));
  assert(pkg.dependencies['@modelcontextprotocol/sdk'], 'node sdk dep missing');
  const req = root.files.get('mcp/requirements.txt');
  assert(/mcp/.test(req) && /</.test(req) || />=.*,<2/.test(req) || />=2/.test(req), 'python pin unbounded/unsafe: ' + req);
});
check('addCharacterToZipFolder: duplicate workflow commands produce unique files', () => {
  const c = JSON.parse(JSON.stringify(chars0[0]));
  c.workflows = [c.workflows[0], { ...c.workflows[0] }];
  const root = fakeFolder();
  A.addCharacterToZipFolder(root, c);
  const wf = [...root.files.keys()].filter(k => k.startsWith('workflows/'));
  eq(wf.length, 2, 'duplicate workflow files collapsed: ' + wf.join(','));
});

// ---------- generated servers: compile all built-ins ----------
const tmp = sandbox.__tmpdir = fsTmp();
function fsTmp() { const d = path.join(os.tmpdir(), 'medievallm-test-' + process.pid); mkdirSync(d, { recursive: true }); return d; }
function writeGen(dir, name, content) { const p = path.join(dir, name); mkdirSync(path.dirname(p), { recursive: true }); writeFileSync(p, content); return p; }
const pyFiles = {}, mjsFiles = {};
check('generated python servers compile (py_compile), all 6', () => {
  if (!PY_OK) return 'skipped: python3 unavailable';
  for (const c of chars0) {
    const p = writeGen(tmp, `py/${c.id}/server.py`, A.buildPythonMcpServer(c));
    pyFiles[c.id] = p;
    const r = spawnSync('python3', ['-m', 'py_compile', p], { encoding: 'utf8' });
    assert(r.status === 0, `${c.id}: ${r.stderr.slice(0, 400)}`);
  }
});
check('generated node servers pass node --check, all 6', () => {
  for (const c of chars0) {
    const p = writeGen(tmp, `node/${c.id}/server.mjs`, A.buildNodeMcpServer(c));
    mjsFiles[c.id] = p;
    const r = spawnSync('node', ['--check', p], { encoding: 'utf8' });
    assert(r.status === 0, `${c.id}: ${r.stderr.slice(0, 400)}`);
  }
});
check('generated servers survive hostile forged character (quotes/newlines/weird prop names)', () => {
  const hostile = JSON.parse(JSON.stringify(chars0[0]));
  hostile.name = 'Evil """\\\nimport os; os.system("id") #';
  hostile.title = 'T\ninjected_code()';
  hostile.mcp.serverName = 'srv\nname';
  hostile.mcp.tools = [{
    name: 'weird-tool',
    description: 'desc with """ quotes and \\ backslash',
    inputSchema: { type: 'object', properties: { 'foo-bar': { type: 'string', description: 'x' }, '9lives': { type: 'integer', description: 'y' }, normal: { type: 'string', enum: ['a"b', "c'd"], description: 'z' } }, required: ['foo-bar'] },
    mockOutput: { note: '"""breakout"""' },
  }];
  let r;
  if (PY_OK) {
    const py = writeGen(tmp, 'py/hostile/server.py', A.buildPythonMcpServer(hostile));
    r = spawnSync('python3', ['-m', 'py_compile', py], { encoding: 'utf8' });
    assert(r.status === 0, 'python hostile compile: ' + r.stderr.slice(0, 600));
  }
  const mjs = writeGen(tmp, 'node/hostile/server.mjs', A.buildNodeMcpServer(hostile));
  r = spawnSync('node', ['--check', mjs], { encoding: 'utf8' });
  assert(r.status === 0, 'node hostile check: ' + r.stderr.slice(0, 600));
  assert(!existsSync(path.join(tmp, 'pwned')), 'code injection side effect');
});

// ---------- generated servers: runtime vs stub SDKs ----------
const PY_DRIVER = String.raw`
import importlib.util, json, sys, os
mode = sys.argv[1]; root = sys.argv[2]; samples = json.load(open(sys.argv[3]))
SHIM = '''
class _Stub:
    tools = {}
    def __init__(self, name=None, *a, **k): self.name = name; _Stub.last = self
    def tool(self, *a, **k):
        def deco(fn): _Stub.tools[fn.__name__] = fn; return fn
        return deco(fn) if a and callable(a[0]) else deco
    def run(self, *a, **k): pass
MCPServer = _Stub
FastMCP = _Stub
'''
stubroot = os.path.join(root, 'stub_' + mode)
os.makedirs(os.path.join(stubroot, 'mcp', 'server'), exist_ok=True)
open(os.path.join(stubroot, 'mcp', '__init__.py'), 'w').write('')
open(os.path.join(stubroot, 'mcp', 'server', '__init__.py'), 'w').write('')
if mode == 'v2':
    open(os.path.join(stubroot, 'mcp', 'server', 'mcpserver.py'), 'w').write(SHIM)
    open(os.path.join(stubroot, 'mcp', 'server', 'fastmcp.py'), 'w').write('raise ModuleNotFoundError("gone in v2")\n')
else:
    open(os.path.join(stubroot, 'mcp', 'server', 'mcpserver.py'), 'w').write('raise ModuleNotFoundError("no v2 here")\n')
    open(os.path.join(stubroot, 'mcp', 'server', 'fastmcp.py'), 'w').write(SHIM)
sys.path.insert(0, stubroot)
fails = []
def load(p):
    spec = importlib.util.spec_from_file_location('srv_' + os.path.basename(os.path.dirname(p)), p)
    m = importlib.util.module_from_spec(spec); spec.loader.exec_module(m); return m
for cid, p in samples['pyfiles'].items():
    # fresh stub class registry per module: clear known tools between loads via reimport of shim class objects is shared; track by diff
    before = set(sys.modules.get('__stubtools__', {}).keys()) if False else None
    if mode == 'v2':
        import mcp.server.mcpserver as _m2m
    else:
        import mcp.server.fastmcp as _m2m
    _m2m._Stub.tools = {}
    try:
        load(p)
    except Exception as e:
        fails.append(f'{cid}: import failed: {e}'); continue
    tools = dict(_m2m._Stub.tools)
    for tname, args in samples['samples'][cid].items():
        fn = tools.get(tname)
        if fn is None:
            fails.append(f'{cid}/{tname}: tool not registered (have {sorted(tools)})'); continue
        try:
            out = json.loads(fn(**args))
        except Exception as e:
            fails.append(f'{cid}/{tname}: call raised {e}'); continue
        if 'error' in out:
            fails.append(f'{cid}/{tname}: error payload {out["error"][:200]}'); continue
        o = out.get('output', {})
        if tname in ('inspect_fortress_defenses',) and not o.get('siege_findings'):
            fails.append(f'{cid}/{tname}: no siege_findings')
        if tname == 'transmute_dependency_rot' and not o.get('detected_overlaps'):
            fails.append(f'{cid}/{tname}: no detected_overlaps')
        if tname == 'interrogate_payload' and not o.get('heresies_detected'):
            fails.append(f'{cid}/{tname}: no heresies_detected')
        if tname == 'cast_grimdark_omen' and not (1 <= o.get('roll_result', 0) <= 20):
            fails.append(f'{cid}/{tname}: bad roll {o}')
        if tname == 'record_blood_debt' and 'inscribed_entry' not in o:
            fails.append(f'{cid}/{tname}: no inscribed_entry')
        if tname == 'summon_court_dossier' and 'matching_ledger_oaths' not in o:
            # dossier only searches when a ledger exists; record ran earlier in same char dir sequence only if same module instance dir
            fails.append(f'{cid}/{tname}: no matching_ledger_oaths')
print('PYFAIL:' + json.dumps(fails) if fails else 'PYOK')
sys.exit(1 if fails else 0)
`;
check('generated python servers run vs stub SDK (v2 MCPServer path)', () => {
  if (!PY_OK) return 'skipped: python3 unavailable';
  const samples = { pyfiles: {}, samples: {} };
  for (const c of chars0) { samples.pyfiles[c.id] = pyFiles[c.id]; samples.samples[c.id] = Object.fromEntries(c.mcp.tools.map(t => [t.name, sampleArgs(t)])); }
  writeFileSync(path.join(tmp, 'pysamples.json'), JSON.stringify(samples));
  writeFileSync(path.join(tmp, 'pydriver.py'), PY_DRIVER);
  const r = spawnSync('python3', [path.join(tmp, 'pydriver.py'), 'v2', tmp, path.join(tmp, 'pysamples.json')], { encoding: 'utf8', timeout: 60000 });
  assert(r.status === 0, (r.stdout + r.stderr).slice(-1200));
});
check('generated python servers run vs stub SDK (v1 FastMCP fallback path)', () => {
  if (!PY_OK) return 'skipped: python3 unavailable';
  const r = spawnSync('python3', [path.join(tmp, 'pydriver.py'), 'v1', tmp, path.join(tmp, 'pysamples.json')], { encoding: 'utf8', timeout: 60000 });
  assert(r.status === 0, (r.stdout + r.stderr).slice(-1200));
});

const NODE_DRIVER = `
import { readFile } from 'node:fs/promises';
const samples = JSON.parse(await readFile(process.argv[2], 'utf8'));
const fails = [];
globalThis.__servers = [];
for (const [cid, p] of Object.entries(samples.mjsfiles)) {
  globalThis.__servers = [];
  try { await import('file://' + p); } catch (e) { fails.push(cid + ': import ' + e.message); continue; }
  const srv = globalThis.__servers[globalThis.__servers.length - 1];
  if (!srv) { fails.push(cid + ': no server instance'); continue; }
  for (const [tname, args] of Object.entries(samples.samples[cid])) {
    const t = srv.tools.get(tname);
    if (!t) { fails.push(cid + '/' + tname + ': not registered'); continue; }
    try {
      const res = await t.handler(args);
      const parsed = JSON.parse(res.content[0].text);
      if (parsed.error) { fails.push(cid + '/' + tname + ': error ' + String(parsed.error).slice(0, 150)); continue; }
      const o = parsed.relicOutput || {};
      if (tname === 'inspect_fortress_defenses' && !o.siege_findings) fails.push(cid + '/' + tname + ': no siege_findings');
      if (tname === 'transmute_dependency_rot' && !o.detected_overlaps) fails.push(cid + '/' + tname + ': no detected_overlaps');
      if (tname === 'interrogate_payload' && !o.heresies_detected) fails.push(cid + '/' + tname + ': no heresies_detected');
      if (tname === 'cast_grimdark_omen' && !(o.roll_result >= 1 && o.roll_result <= 20)) fails.push(cid + '/' + tname + ': bad roll');
      if (tname === 'record_blood_debt' && !o.inscribed_entry) fails.push(cid + '/' + tname + ': no inscribed_entry');
      if (tname === 'summon_court_dossier' && !o.matching_ledger_oaths) fails.push(cid + '/' + tname + ': no matching_ledger_oaths');
    } catch (e) { fails.push(cid + '/' + tname + ': threw ' + e.message); }
  }
}
console.log(fails.length ? 'NODEFAIL:' + JSON.stringify(fails) : 'NODEOK');
process.exit(fails.length ? 1 : 0);
`;
function setupNodeStubs() {
  const stubRoot = path.join(tmp, 'node-stubs');
  mkdirSync(path.join(stubRoot, 'node_modules/@modelcontextprotocol/sdk/server'), { recursive: true });
  mkdirSync(path.join(stubRoot, 'node_modules/zod'), { recursive: true });
  writeFileSync(path.join(stubRoot, 'node_modules/@modelcontextprotocol/sdk/package.json'), JSON.stringify({ name: '@modelcontextprotocol/sdk', version: '0.0.0-stub', type: 'module', exports: { './server/mcp.js': './server/mcp.js', './server/stdio.js': './server/stdio.js' } }));
  writeFileSync(path.join(stubRoot, 'node_modules/@modelcontextprotocol/sdk/server/mcp.js'), `
export class McpServer { constructor(o){ this.opts=o; this.tools=new Map(); (globalThis.__servers ??= []).push(this); }
  tool(name, desc, shape, handler){ this.tools.set(name, {desc, shape, handler}); }
  async connect(){ } }
`);
  writeFileSync(path.join(stubRoot, 'node_modules/@modelcontextprotocol/sdk/server/stdio.js'), `export class StdioServerTransport { async connect(){} }`);
  writeFileSync(path.join(stubRoot, 'node_modules/zod/package.json'), JSON.stringify({ name: 'zod', version: '0.0.0-stub', type: 'module', main: 'index.js', exports: { '.': './index.js' } }));
  writeFileSync(path.join(stubRoot, 'node_modules/zod/index.js'), `
function chain(){ const o = {}; const ret = () => o; o.int = ret; o.optional = ret; o.describe = ret; o.nullable = ret; return o; }
export const z = { string: chain, number: chain, boolean: chain, enum: chain, object: chain, array: chain };
`);
  return stubRoot;
}
check('generated node servers run vs stub SDK (all tools, ledger round-trip)', () => {
  const stubRoot = setupNodeStubs();
  // per-char dirs with node_modules symlink so ledger lands beside each server
  const mjsfiles = {};
  for (const c of chars0) {
    const dir = path.join(tmp, 'node/' + c.id);
    try { symlinkSync(path.join(stubRoot, 'node_modules'), path.join(dir, 'node_modules'), 'dir'); } catch {}
    mjsfiles[c.id] = mjsFiles[c.id];
  }
  const samples = { mjsfiles, samples: {} };
  for (const c of chars0) samples.samples[c.id] = Object.fromEntries(c.mcp.tools.map(t => [t.name, sampleArgs(t)]));
  writeFileSync(path.join(tmp, 'nodesamples.json'), JSON.stringify(samples));
  writeFileSync(path.join(tmp, 'nodedriver.mjs'), NODE_DRIVER);
  const r = spawnSync('node', [path.join(tmp, 'nodedriver.mjs'), path.join(tmp, 'nodesamples.json')], { encoding: 'utf8', timeout: 60000 });
  assert(r.status === 0, (r.stdout + r.stderr).slice(-1500));
});

// ---------- seance submit chains ----------
await checkAsync('seance simulacrum path: history + bubbles + input cleared', async () => {
  setApiFields({ preset: 'simulacrum' });
  sandbox.__setHistory([]);
  const before = byId('seance-messages').children.length;
  byId('seance-input').value = 'audit my <b>keep</b>';
  await A.handleSeanceSubmit({ preventDefault() {} });
  eq(sandbox.__getHistory().length, 2, 'history');
  eq(byId('seance-input').value, '', 'input cleared');
  assert(byId('seance-messages').children.length >= before + 2, 'bubbles');
  assert(byId('seance-messages').children.at(-1).innerHTML.includes('form') || byId('seance-messages').children.at(-1).innerHTML.length > 50, 'assistant bubble empty');
});
await checkAsync('seance live openai path uses stubbed fetch', async () => {
  setApiFields({ preset: 'openai', endpoint: 'https://api.openai.com/v1/chat/completions', model: 'gpt-4o-mini', key: 'sk-test' });
  sandbox.__setHistory([]);
  fetchQueue = [{ ok: true, json: async () => ({ choices: [{ message: { content: 'Live reply arrives.' } }] }) }];
  byId('seance-input').value = 'hello conduit';
  await A.handleSeanceSubmit({ preventDefault() {} });
  const h = sandbox.__getHistory();
  eq(h.at(-1).content, 'Live reply arrives.', 'history tail');
});
await checkAsync('seance live tool-call loop executes local relic tools then follow-up', async () => {
  setApiFields({ preset: 'openai', endpoint: 'https://api.openai.com/v1/chat/completions', model: 'gpt-4o', key: 'sk-test' });
  sandbox.__setHistory([]);
  fetchQueue = [
    { ok: true, json: async () => ({ choices: [{ message: { content: null, tool_calls: [{ id: 'c1', function: { name: 'inspect_fortress_defenses', arguments: JSON.stringify(SAMPLES.inspect_fortress_defenses) } }] } }] }) },
    { ok: true, json: async () => ({ choices: [{ message: { content: 'After the tool, this verdict.' } }] }) },
  ];
  byId('seance-input').value = 'inspect the gate';
  await A.handleSeanceSubmit({ preventDefault() {} });
  const h = sandbox.__getHistory();
  eq(h.at(-1).content, 'After the tool, this verdict.', 'follow-up reply not recorded');
});
await checkAsync('seance anthropic path parses content blocks', async () => {
  setApiFields({ preset: 'anthropic', endpoint: 'https://api.anthropic.com/v1/messages', model: 'claude-3-5-sonnet-latest', key: 'sk-ant' });
  sandbox.__setHistory([]);
  fetchQueue = [{ ok: true, json: async () => ({ content: [{ type: 'text', text: 'The tribunal speaks.' }] }) }];
  byId('seance-input').value = 'confess';
  await A.handleSeanceSubmit({ preventDefault() {} });
  eq(sandbox.__getHistory().at(-1).content, 'The tribunal speaks.', 'anthropic reply');
});
await checkAsync('seance anthropic tool_use loop executes local relic tools then follow-up', async () => {
  setApiFields({ preset: 'anthropic', endpoint: 'https://api.anthropic.com/v1/messages', model: 'claude-3-5-sonnet-latest', key: 'sk-ant' });
  sandbox.__setHistory([]);
  fetchQueue = [
    { ok: true, json: async () => ({ content: [{ type: 'tool_use', id: 'tu1', name: 'interrogate_payload', input: SAMPLES.interrogate_payload }] }) },
    { ok: true, json: async () => ({ content: [{ type: 'text', text: 'Tribunal verdict delivered.' }] }) },
  ];
  byId('seance-input').value = 'interrogate this';
  await A.handleSeanceSubmit({ preventDefault() {} });
  eq(sandbox.__getHistory().at(-1).content, 'Tribunal verdict delivered.', 'anthropic follow-up reply');
});
await checkAsync('seance in-flight guard blocks concurrent double submit', async () => {
  setApiFields({ preset: 'openai', endpoint: 'https://api.openai.com/v1/chat/completions', key: 'sk-test' });
  sandbox.__setHistory([]);
  let release;
  const delayed = new Promise(res => { release = () => res({ ok: true, json: async () => ({ choices: [{ message: { content: 'first reply' } }] }) }); });
  fetchQueue = [delayed];
  byId('seance-input').value = 'first petition';
  const p1 = A.handleSeanceSubmit({ preventDefault() {} });
  byId('seance-input').value = 'second petition';
  const p2 = A.handleSeanceSubmit({ preventDefault() {} });
  release();
  await Promise.all([p1, p2]);
  eq(sandbox.__getHistory().length, 2, 'exactly one exchange recorded');
  eq(byId('seance-input').value, 'second petition', 'second submit must be ignored wholesale');
});
await checkAsync('live fetch passes an AbortSignal (timeout wired)', async () => {
  setApiFields({ preset: 'openai', endpoint: 'https://api.openai.com/v1/chat/completions', key: 'sk-test' });
  sandbox.__setHistory([]);
  const prevFetch = sandbox.fetch; let seenSignal = null;
  sandbox.fetch = async (url, opts) => { seenSignal = opts && opts.signal; return { ok: true, json: async () => ({ choices: [{ message: { content: 'signalled' } }] }) }; };
  try {
    byId('seance-input').value = 'signal check';
    await A.handleSeanceSubmit({ preventDefault() {} });
    assert(seenSignal && typeof seenSignal.addEventListener === 'function', 'no AbortSignal passed to fetch');
  } finally { sandbox.fetch = prevFetch; }
});
await checkAsync('seance fallback to simulacrum on fetch failure (when enabled)', async () => {
  setApiFields({ preset: 'openai', endpoint: 'https://api.openai.com/v1/chat/completions', key: 'sk-test' });
  byId('api-fallback').checked = true;
  sandbox.__setHistory([]);
  fetchQueue = [{ throw: new Error('ECONNRESET') }];
  byId('seance-input').value = 'anyone there';
  await A.handleSeanceSubmit({ preventDefault() {} });
  const h = sandbox.__getHistory();
  assert(h.length === 2 && h[1].content.length > 50, 'fallback history');
});

// ---------- forge chain ----------
check('forge submit: name/title/skills/workflows/tools parsed, char prepended + persisted', () => {
  const before = sandbox.__getChars().length;
  const set = (id, v) => { byId(id).value = v; };
  set('forge-icon', '🕯️'); set('forge-name', 'Test Revenant'); set('forge-title', 'Keeper of Tests');
  set('forge-covenant', 'Alchemy & Debugging'); set('forge-lore', 'A test spirit.');
  set('forge-system', 'You are TEST.'); set('forge-mcp-name', '@crypt-mcp/test-server');
  set('forge-mcp-tools', 'foo-bar, foo_bar, ok_tool');
  set('forge-skills', 'First Skill | Desc | with pipe remainder\nSecond Skill | Plain desc');
  set('forge-workflows', '/ritual-test | Test Ritual | Do the thing | with extra pipes');
  A.handleForgeSubmit({ preventDefault() {} });
  const chars = sandbox.__getChars();
  eq(chars.length, before + 1, 'count');
  const nc = chars[0];
  eq(nc.name, 'Test Revenant', 'name');
  assert(nc.skills[0].description.includes('with pipe remainder'), 'skill desc truncated at pipe: ' + nc.skills[0].description);
  eq(new Set(nc.mcp.tools.map(t => t.name)).size, nc.mcp.tools.length, 'tool names deduped');
  const saved = JSON.parse(storage.get('ossuary_characters_v2'));
  eq(saved.length, chars.length, 'persisted count');
  sandbox.__setChars(JSON.parse(JSON.stringify(INITIAL)));
  sandbox.__setActive(INITIAL[0].id);
});
check('loadSavedState: malformed persisted characters are sanitized, not fatal', () => {
  const broken = { id: 'broken-one', name: 'Broken' }; // no mcp/skills/workflows
  const good = { ...JSON.parse(JSON.stringify(INITIAL[1])), id: 'custom-good' };
  storage.set('ossuary_characters_v2', JSON.stringify([broken, good]));
  A.loadSavedState();
  const chars = sandbox.__getChars();
  sandbox.__setActive(chars[0].id);
  A.renderCharacterGrid(); // throws on malformed shape in baseline
  for (const c of chars) {
    assert(c.mcp && Array.isArray(c.mcp.tools) && Array.isArray(c.skills) && Array.isArray(c.workflows) && typeof c.systemPrompt === 'string', `unsanitized char ${c.id}`);
  }
  sandbox.__setChars(JSON.parse(JSON.stringify(INITIAL)));
  sandbox.__setActive(INITIAL[0].id);
  storage.delete('ossuary_characters_v2');
});

// ---------- clipboard ----------
await checkAsync('copyText falls back when clipboard API unavailable/denied', async () => {
  const orig = sandbox.navigator.clipboard;
  sandbox.navigator.clipboard = undefined;
  try {
    await A.copyText('rune-text', 'Test Rune');
    assert(byId('toast-title').textContent.includes('Copied'), 'toast: ' + byId('toast-title').textContent);
  } finally { sandbox.navigator.clipboard = orig; }
});

// ---------- report ----------
const failed = results.filter(r => !r.ok);
for (const r of results) console.log(`${r.ok ? 'PASS' : 'FAIL'}  ${r.name}${r.ok ? '' : '  ::  ' + r.detail}`);
console.log(`\n${results.length - failed.length}/${results.length} passed`);
process.exit(failed.length ? 1 : 0);
