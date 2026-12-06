/* Check a demo data file against docs/demo-style-guide.md without a browser.
 *
 * Usage:  node scripts/check_demo.js <slug> [--steps]
 *
 * Loads site/demo/canvas.js for its helpers, runs site/demo/<slug>.js with a stand-in start()
 * that captures the definition, then runs every scenario and checks the graph, the steps and the
 * copy rules. --steps also prints each scenario's path. Dev tool only: it is never served.
 */
'use strict';
const fs = require('fs');
const path = require('path');
const vm = require('vm');

const slug = process.argv[2];
const showSteps = process.argv.includes('--steps');
if (!slug) { console.error('usage: node scripts/check_demo.js <slug> [--steps]'); process.exit(2); }
const DEMO = path.join(__dirname, '..', 'site', 'demo');
const problems = [];
const warn = [];
const bad = (m) => problems.push(m);

/* load the engine for its helpers, in a sandbox with just enough of a browser */
const sandbox = { window: { matchMedia: () => ({ matches: false }) }, console };
sandbox.window.window = sandbox.window;
vm.createContext(sandbox);
vm.runInContext(fs.readFileSync(path.join(DEMO, 'canvas.js'), 'utf8'), sandbox, { filename: 'canvas.js' });
const real = sandbox.window.WorkflowDemo;
let def = null;
sandbox.window.WorkflowDemo = { ...real, start: (d) => { def = d; } };
vm.runInContext(fs.readFileSync(path.join(DEMO, slug + '.js'), 'utf8'), sandbox, { filename: slug + '.js' });
if (!def) { console.error('the data file never called WorkflowDemo.start(def)'); process.exit(1); }

const words = (s) => String(s || '').trim().split(/\s+/).filter(Boolean).length;
const ICONS = new Set(real.ICON_NAMES);
const KINDS = new Set(['trigger', 'node', 'agent', 'sub', 'if']);
const ROWS = new Set(['main', 'low']);

/* ---------- definition ---------- */
for (const k of ['slug', 'recordLabel', 'recordNoun', 'decideNote', 'nodes', 'edges', 'stickies', 'scenarios', 'run']) if (def[k] == null) bad(`def.${k} is missing`);
if (def.slug !== slug) bad(`def.slug is ${JSON.stringify(def.slug)}, expected ${JSON.stringify(slug)}`);

/* ---------- nodes ---------- */
const nodes = def.nodes.concat(def.errorWatcher === false ? [] : [{ id: 'ew', kind: 'trigger' }, { id: 'ewlog', kind: 'node', n: undefined }]);
const byId = {};
for (const n of def.nodes) {
  const at = `node ${n.id}`;
  if (byId[n.id]) bad(`${at}: duplicate id`);
  byId[n.id] = n;
  if (n.id === 'ew' || n.id === 'ewlog') bad(`${at}: ids ew and ewlog are reserved for the shared error watcher`);
  if (!KINDS.has(n.kind)) bad(`${at}: kind ${JSON.stringify(n.kind)} is not one of ${[...KINDS].join(', ')}`);
  if (!ICONS.has(n.icon)) bad(`${at}: icon ${JSON.stringify(n.icon)} is not in canvas.js (${[...ICONS].join(', ')})`);
  if (!n.label) bad(`${at}: no label`);
  if (words(n.label) > 5) bad(`${at}: label "${n.label}" is over 5 words`);
  if (!n.sub) bad(`${at}: no sub`);
  if (!n.note) bad(`${at}: no note`);
  if (n.kind === 'sub') {
    if (!n.parent) bad(`${at}: sub-node without parent`);
    if (n.sub !== 'Simulated') bad(`${at}: sub-node subtitle must be "Simulated"`);
    continue;
  }
  if (n.x != null || n.y != null) warn.push(`${at}: explicit x/y instead of col/row`);
  if (n.x == null && !(Number.isInteger(n.col) && n.col >= 0 && n.col <= 12)) bad(`${at}: col must be a whole number 0 to 12`);
  if (n.row != null && !ROWS.has(n.row)) bad(`${at}: row must be main or low (the error row belongs to the shared error watcher)`);
  if (n.kind === 'agent' && n.tone !== 'ai') bad(`${at}: agents take tone "ai"`);
  if (n.kind !== 'if' && n.kind !== 'sub' && !n.app) bad(`${at}: no app`);
  if (n.tone === 'hu' && !/waits for a person/i.test(n.sub)) warn.push(`${at}: human step subtitle usually reads "Task: waits for a person"`);
}
for (const n of def.nodes.filter((x) => x.kind === 'sub')) {
  if (!byId[n.parent] || byId[n.parent].kind !== 'agent') bad(`node ${n.id}: parent ${n.parent} is not an agent`);
}
for (const a of def.nodes.filter((x) => x.kind === 'agent')) {
  const k = def.nodes.filter((x) => x.parent === a.id).length;
  if (k < 1 || k > 3) bad(`agent ${a.id}: needs 1 to 3 sub-nodes (has ${k})`);
}
/* grid collisions: two nodes in the same cell, or an agent overlapping the next column */
const cells = {};
for (const n of def.nodes.filter((x) => x.kind !== 'sub' && x.x == null)) {
  const span = n.kind === 'agent' ? [n.col, n.col + 1] : [n.col];
  for (const c of span) {
    const key = `${c}:${n.row || 'main'}`;
    if (cells[key]) bad(`nodes ${cells[key]} and ${n.id} share column ${c} on the ${n.row || 'main'} row`);
    cells[key] = n.id;
  }
}
if (def.nodes.filter((x) => x.kind === 'trigger').length !== 1) bad('exactly one trigger node (the error watcher is added for you)');

/* ---------- edges ---------- */
const edgeSet = new Set();
for (const [a, port, b] of def.edges) {
  if (!byId[a] || !byId[b]) bad(`edge ${a} -> ${b}: unknown node`);
  if (!['main', 'true', 'false'].includes(port)) bad(`edge ${a} -> ${b}: port must be main, true or false`);
  if (byId[a] && byId[a].kind === 'if' && port === 'main') bad(`edge ${a} -> ${b}: decisions use the true and false ports`);
  if (byId[a] && byId[a].kind !== 'if' && port !== 'main') bad(`edge ${a} -> ${b}: only decisions have true/false ports`);
  edgeSet.add(`${a}:${port}>${b}`);
}
for (const n of def.nodes.filter((x) => x.kind === 'if')) {
  for (const p of ['true', 'false']) if (!def.edges.some(([a, port]) => a === n.id && port === p)) bad(`decision ${n.id}: no ${p} connection`);
}

/* ---------- stickies ---------- */
if (def.stickies.length > 4) bad('at most 4 sticky notes (the error-watcher note is added for you)');
for (const s of def.stickies) {
  if (words(s.title) > 6) bad(`sticky "${s.title}": title over 6 words`);
  if (words(s.text) > 22) bad(`sticky "${s.title}": text over 22 words`);
  if (s.y != null && s.y > 100) bad(`sticky "${s.title}": keep sticky notes in the top band (y 14)`);
}

/* ---------- scenarios ---------- */
const sc = def.scenarios;
if (sc.length < 3 || sc.length > 4) bad(`3 or 4 scenarios (has ${sc.length})`);
if (sc.length && sc[sc.length - 1].title !== 'Something breaks') bad('the last scenario is titled "Something breaks"');
for (const s of sc) {
  if (words(s.title) > 3) bad(`scenario "${s.title}": title over 3 words`);
  if (words(s.sub) > 4) bad(`scenario "${s.title}": subtitle over 4 words`);
}
const ROLES = new Set(['trigger', 'ai', 'human', 'step', 'log', 'branch']);
const STATUS = new Set(['done', 'failed', 'waiting', 'alert']);
const KIND_OUT = new Set(['person', 'manual', 'error', 'ok']);
const seen = { waiting: false, alert: false, kinds: new Set(), nodes: new Set() };
for (const s of sc) {
  let res;
  try { res = def.run(s); } catch (e) { bad(`scenario "${s.title}": run() threw ${e.message}`); continue; }
  const at = `scenario "${s.title}"`;
  if (!res || !res.rec || !res.record || !Array.isArray(res.steps) || !res.outcome) { bad(`${at}: run() must return { rec, record, steps, outcome }`); continue; }
  if (words(res.record) > 28) warn.push(`${at}: record line is ${words(res.record)} words; aim for 25 or fewer`);
  if (!KIND_OUT.has(res.outcome.kind)) bad(`${at}: outcome kind ${JSON.stringify(res.outcome.kind)} is not one of ${[...KIND_OUT].join(', ')}`);
  if (words(res.outcome.title) > 6) bad(`${at}: outcome title over 6 words`);
  if (words(res.outcome.text) > 30) bad(`${at}: outcome text over 30 words`);
  seen.kinds.add(res.outcome.kind);
  let prev = null;
  const trail = [];
  for (const st of res.steps) {
    const n = byId[st.node] || (st.node === 'ew' || st.node === 'ewlog' ? { id: st.node } : null);
    if (!n) { bad(`${at}: step on unknown node ${st.node}`); continue; }
    seen.nodes.add(st.node);
    if (!ROLES.has(st.role)) bad(`${at}: step ${st.node} role ${JSON.stringify(st.role)}`);
    if (st.role === 'branch') {
      if (!['true', 'false'].includes(st.taken) || !Array.isArray(st.paths) || st.paths.length !== 2 || !st.why) bad(`${at}: branch ${st.node} needs taken, two paths and why`);
      if (n.kind && n.kind !== 'if') bad(`${at}: branch step on ${st.node}, which is not a decision node`);
    } else {
      if (!STATUS.has(st.status)) bad(`${at}: step ${st.node} status ${JSON.stringify(st.status)}`);
      if (!Array.isArray(st.input) || !Array.isArray(st.output)) bad(`${at}: step ${st.node} needs input and output rows`);
      if (st.status === 'waiting') { seen.waiting = true; if (!st.decide) bad(`${at}: waiting step ${st.node} needs a decide box`); }
      if (st.alert) seen.alert = true;
      if (st.role === 'human' && n.tone !== 'hu') bad(`${at}: human step on ${st.node}, which is not tone "hu"`);
      if (st.role === 'ai' && n.tone !== 'ai') bad(`${at}: AI step on ${st.node}, which is not tone "ai"`);
    }
    if (prev && !st.flowStart && !edgeSet.has(`${prev.node}:${prev.port}>${st.node}`) && !(prev.node === 'ew' && st.node === 'ewlog')) {
      bad(`${at}: no connection ${prev.node} (${prev.port}) -> ${st.node}`);
    }
    prev = { node: st.node, port: st.role === 'branch' ? st.taken : 'main' };
    trail.push(st.role === 'branch' ? `${st.node}[${st.taken}]` : `${st.node}(${st.status})`);
  }
  const last = res.steps[res.steps.length - 1];
  if (last && last.role !== 'log') bad(`${at}: every run ends in a Log & alert step`);
  if (showSteps) console.log(`${s.title}: ${trail.join(' > ')}  => ${res.outcome.kind}: ${res.outcome.title}`);
  /* fake data only: web addresses on reserved example domains, no real-looking emails */
  const text = JSON.stringify(res);
  for (const m of text.match(/https?:\/\/[^\s"',)]+/g) || []) if (!/^https?:\/\/([a-z0-9-]+\.)*example(\.(com|org|net))?(\/|$)/.test(m)) bad(`${at}: address ${m} is not on an example domain`);
  for (const m of text.match(/[\w.+-]+@[\w-]+(\.[\w-]+)+/g) || []) if (!/@([\w-]+\.)*example(\.(com|org|net))?$/.test(m)) bad(`${at}: email ${m} is not on an example domain`);
}
if (!seen.waiting) bad('no scenario stops at a human checkpoint (a waiting step)');
if (!seen.alert) bad('no scenario fires the error alert');
for (const n of def.nodes.filter((x) => x.kind !== 'sub')) if (!seen.nodes.has(n.id)) warn.push(`node ${n.id} never runs in any scenario`);

/* ---------- copy: sales words and claims ---------- */
const SALES = /\b(production[- ]grade|in production|proven|powerful|seamless(ly)?|cutting[- ]edge|best[- ]in[- ]class|revolutionar\w*|game[- ]chang\w*|effortless(ly)?|supercharge\w*|blazing|world[- ]class|robust)\b/i;
const allText = JSON.stringify({ nodes: def.nodes, stickies: def.stickies, scenarios: def.scenarios });
const m = allText.match(SALES);
if (m) bad(`sales word or claim in the demo text: "${m[0]}"`);

const width = Math.max(...def.nodes.filter((n) => n.kind !== 'sub').map((n) => (n.x ?? 40 + 120 * n.col) + (n.kind === 'agent' ? 168 : 64))) + 56;
console.log(`${slug}: ${def.nodes.length} nodes, ${def.edges.length} connections, ${sc.length} scenarios, canvas ${width}px wide`);
for (const w of warn) console.log('  note: ' + w);
if (problems.length) { console.log(`${problems.length} problem(s):`); for (const p of problems) console.log('  ' + p); process.exit(1); }
console.log('check_demo: OK');
