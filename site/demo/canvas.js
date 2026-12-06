/* Shared workflow-demo engine: canvas, runner and step-details panel.
 *
 * Every demo page loads this file, then its own data file, which calls WorkflowDemo.start(def).
 * The data file supplies only nodes, edges, sticky notes, scenarios and a run() function that
 * turns a scenario into steps; everything a visitor sees is built here, so all demos look and
 * behave the same. The rules are in docs/demo-style-guide.md.
 *
 * Safety rules for this file and every demo data file:
 *   - No eval, no new Function, no string timers, no innerHTML / outerHTML / insertAdjacentHTML.
 *     All text reaches the page through textContent; the page's Content-Security-Policy enforces
 *     this with Trusted Types, so an HTML string sink would throw instead of rendering.
 *   - Visitors pick one of a few fixed scenarios; there is no free-text input at all.
 *   - No network, no storage, nothing read from the URL. AI steps are fixed rules, labelled simulated.
 *
 * Canvas icons follow Lucide (ISC License, Copyright (c) Lucide Contributors).
 */
(() => {
  'use strict';

  /* ---------- small helpers ---------- */
  const $ = (id) => document.getElementById(id);
  const reduceMotion = window.matchMedia('(prefers-reduced-motion: reduce)').matches;

  /* Build an element. Text always goes through textContent; attributes through setAttribute. */
  function el(tag, opts, kids) {
    const node = document.createElement(tag);
    const o = opts || {};
    if (o.cls) node.className = o.cls;
    if (o.text != null) node.textContent = String(o.text);
    if (o.attrs) for (const [k, v] of Object.entries(o.attrs)) node.setAttribute(k, String(v));
    for (const kid of kids || []) if (kid) node.append(kid);
    return node;
  }

  const slugOf = (name) => name.toLowerCase().normalize('NFKD').replace(/[̀-ͯ]/g, '')
    .replace(/&/g, ' and ').replace(/[^a-z0-9]+/g, '-').replace(/^-+|-+$/g, '').slice(0, 30).replace(/-+$/, '') || 'unnamed';
  const clock = () => new Date().toLocaleTimeString([], { hour: '2-digit', minute: '2-digit', second: '2-digit' });
  const listText = (xs) => (xs.length < 2 ? xs.join('') : xs.slice(0, -1).join(', ') + ' and ' + xs[xs.length - 1]);

  /* ---------- icons (Lucide shapes) ---------- */
  const SVGNS = 'http://www.w3.org/2000/svg';
  const ICONS = {
    inbox: [['polyline', { points: '22 12 16 12 14 15 10 15 8 12 2 12' }], ['path', { d: 'M5.45 5.11 2 12v6a2 2 0 0 0 2 2h16a2 2 0 0 0 2-2v-6l-3.45-6.89A2 2 0 0 0 16.76 4H7.24a2 2 0 0 0-1.79 1.11z' }]],
    bot: [['path', { d: 'M12 8V4H8' }], ['rect', { width: 16, height: 12, x: 4, y: 8, rx: 2 }], ['path', { d: 'M2 14h2M20 14h2M15 13v2M9 13v2' }]],
    split: [['path', { d: 'M16 3h5v5M8 3H3v5' }], ['path', { d: 'M12 22v-8.3a4 4 0 0 0-1.172-2.872L3 3' }], ['path', { d: 'm15 9 6-6' }]],
    flag: [['path', { d: 'M4 15s1-1 4-1 5 2 8 2 4-1 4-1V3s-1 1-4 1-5-2-8-2-4 1-4 1z' }], ['path', { d: 'M4 22v-7' }]],
    log: [['path', { d: 'M15 2H6a2 2 0 0 0-2 2v16a2 2 0 0 0 2 2h12a2 2 0 0 0 2-2V7Z' }], ['path', { d: 'M14 2v4a2 2 0 0 0 2 2h4' }], ['path', { d: 'M16 13H8M16 17H8M10 9H8' }]],
    database: [['ellipse', { cx: 12, cy: 5, rx: 9, ry: 3 }], ['path', { d: 'M3 5v14a9 3 0 0 0 18 0V5' }], ['path', { d: 'M3 12a9 3 0 0 0 18 0' }]],
    user: [['path', { d: 'M16 21v-2a4 4 0 0 0-4-4H6a4 4 0 0 0-4 4v2' }], ['circle', { cx: 9, cy: 7, r: 4 }], ['polyline', { points: '16 11 18 13 22 9' }]],
    users: [['path', { d: 'M16 21v-2a4 4 0 0 0-4-4H6a4 4 0 0 0-4 4v2' }], ['circle', { cx: 9, cy: 7, r: 4 }], ['path', { d: 'M22 21v-2a4 4 0 0 0-3-3.87M16 3.13a4 4 0 0 1 0 7.75' }]],
    alert: [['path', { d: 'm21.73 18-8-14a2 2 0 0 0-3.48 0l-8 14A2 2 0 0 0 4 21h16a2 2 0 0 0 1.73-3' }], ['path', { d: 'M12 9v4M12 17h.01' }]],
    cpu: [['rect', { width: 16, height: 16, x: 4, y: 4, rx: 2 }], ['rect', { width: 6, height: 6, x: 9, y: 9, rx: 1 }], ['path', { d: 'M15 2v2M15 20v2M2 15h2M2 9h2M20 15h2M20 9h2M9 2v2M9 20v2' }]],
    search: [['circle', { cx: 11, cy: 11, r: 8 }], ['path', { d: 'm21 21-4.3-4.3' }]],
    check: [['path', { d: 'M20 6 9 17l-5-5' }]],
    clock: [['circle', { cx: 12, cy: 12, r: 10 }], ['polyline', { points: '12 6 12 12 16 14' }]],
    zap: [['polygon', { points: '13 2 3 14 12 14 11 22 21 10 12 10 13 2' }]],
    play: [['polygon', { points: '6 3 20 12 6 21 6 3' }]],
    mail: [['rect', { width: 20, height: 16, x: 2, y: 4, rx: 2 }], ['path', { d: 'm22 7-8.97 5.7a1.94 1.94 0 0 1-2.06 0L2 7' }]],
    send: [['path', { d: 'M14.536 21.686a.5.5 0 0 0 .937-.024l6.5-19a.496.496 0 0 0-.635-.635l-19 6.5a.5.5 0 0 0-.024.937l7.93 3.18a2 2 0 0 1 1.112 1.11z' }], ['path', { d: 'm21.854 2.147-10.94 10.939' }]],
    message: [['path', { d: 'M21 15a2 2 0 0 1-2 2H7l-4 4V5a2 2 0 0 1 2-2h12a2 2 0 0 1 2 2z' }]],
    bell: [['path', { d: 'M6 8a6 6 0 0 1 12 0c0 7 3 9 3 9H3s3-2 3-9' }], ['path', { d: 'M10.3 21a1.94 1.94 0 0 0 3.4 0' }]],
    calendar: [['path', { d: 'M8 2v4M16 2v4' }], ['rect', { width: 18, height: 18, x: 3, y: 4, rx: 2 }], ['path', { d: 'M3 10h18' }]],
    card: [['rect', { width: 20, height: 14, x: 2, y: 5, rx: 2 }], ['path', { d: 'M2 10h20' }]],
    receipt: [['path', { d: 'M4 2v20l2-1 2 1 2-1 2 1 2-1 2 1 2-1 2 1V2l-2 1-2-1-2 1-2-1-2 1-2-1-2 1Z' }], ['path', { d: 'M16 8h-6a2 2 0 1 0 0 4h4a2 2 0 1 1 0 4H8' }], ['path', { d: 'M12 17.5v-11' }]],
    dollar: [['path', { d: 'M12 2v20' }], ['path', { d: 'M17 5H9.5a3.5 3.5 0 0 0 0 7h5a3.5 3.5 0 0 1 0 7H6' }]],
    table: [['path', { d: 'M12 3v18' }], ['rect', { width: 18, height: 18, x: 3, y: 3, rx: 2 }], ['path', { d: 'M3 9h18M3 15h18' }]],
    filter: [['polygon', { points: '22 3 2 3 10 12.46 10 19 14 21 14 12.46 22 3' }]],
    refresh: [['path', { d: 'M3 12a9 9 0 0 1 9-9 9.75 9.75 0 0 1 6.74 2.74L21 8' }], ['path', { d: 'M21 3v5h-5' }], ['path', { d: 'M21 12a9 9 0 0 1-9 9 9.75 9.75 0 0 1-6.74-2.74L3 16' }], ['path', { d: 'M8 16H3v5' }]],
    repeat: [['path', { d: 'm17 2 4 4-4 4' }], ['path', { d: 'M3 11v-1a4 4 0 0 1 4-4h14' }], ['path', { d: 'm7 22-4-4 4-4' }], ['path', { d: 'M21 13v1a4 4 0 0 1-4 4H3' }]],
    tag: [['path', { d: 'M12.586 2.586A2 2 0 0 0 11.172 2H4a2 2 0 0 0-2 2v7.172a2 2 0 0 0 .586 1.414l8.704 8.704a2.426 2.426 0 0 0 3.42 0l6.58-6.58a2.426 2.426 0 0 0 0-3.42z' }], ['circle', { cx: 7.5, cy: 7.5, r: 0.5 }]],
    gift: [['rect', { x: 3, y: 8, width: 18, height: 4, rx: 1 }], ['path', { d: 'M12 8v13' }], ['path', { d: 'M19 12v7a2 2 0 0 1-2 2H7a2 2 0 0 1-2-2v-7' }], ['path', { d: 'M7.5 8a2.5 2.5 0 0 1 0-5A4.8 8 0 0 1 12 8a4.8 8 0 0 1 4.5-5 2.5 2.5 0 0 1 0 5' }]],
    book: [['path', { d: 'M12 7v14' }], ['path', { d: 'M3 18a1 1 0 0 1-1-1V4a1 1 0 0 1 1-1h5a4 4 0 0 1 4 4 4 4 0 0 1 4-4h5a1 1 0 0 1 1 1v13a1 1 0 0 1-1 1h-6a3 3 0 0 0-3 3 3 3 0 0 0-3-3z' }]],
    link: [['path', { d: 'M10 13a5 5 0 0 0 7.54.54l3-3a5 5 0 0 0-7.07-7.07l-1.72 1.71' }], ['path', { d: 'M14 11a5 5 0 0 0-7.54-.54l-3 3a5 5 0 0 0 7.07 7.07l1.71-1.71' }]],
    shield: [['path', { d: 'M20 13c0 5-3.5 7.5-7.66 8.95a1 1 0 0 1-.67-.01C7.5 20.5 4 18 4 13V6a1 1 0 0 1 1-1c2 0 4.5-1.2 6.24-2.72a1.17 1.17 0 0 1 1.52 0C14.51 3.81 17 5 19 5a1 1 0 0 1 1 1z' }], ['path', { d: 'm9 12 2 2 4-4' }]],
    globe: [['circle', { cx: 12, cy: 12, r: 10 }], ['path', { d: 'M12 2a14.5 14.5 0 0 0 0 20 14.5 14.5 0 0 0 0-20' }], ['path', { d: 'M2 12h20' }]],
    list: [['path', { d: 'm3 17 2 2 4-4' }], ['path', { d: 'm3 7 2 2 4-4' }], ['path', { d: 'M13 6h8M13 12h8M13 18h8' }]],
    clipboard: [['rect', { width: 8, height: 4, x: 8, y: 2, rx: 1, ry: 1 }], ['path', { d: 'M16 4h2a2 2 0 0 1 2 2v14a2 2 0 0 1-2 2H6a2 2 0 0 1-2-2V6a2 2 0 0 1 2-2h2' }], ['path', { d: 'm9 14 2 2 4-4' }]],
    trend: [['polyline', { points: '22 7 13.5 15.5 8.5 10.5 2 17' }], ['polyline', { points: '16 7 22 7 22 13' }]],
    timer: [['path', { d: 'M10 2h4M12 14l3-3' }], ['circle', { cx: 12, cy: 14, r: 8 }]],
  };
  function icon(name, cls) {
    const svg = document.createElementNS(SVGNS, 'svg');
    for (const [k, v] of Object.entries({ viewBox: '0 0 24 24', fill: 'none', stroke: 'currentColor', 'stroke-width': 2, 'stroke-linecap': 'round', 'stroke-linejoin': 'round', 'aria-hidden': 'true', focusable: 'false' })) svg.setAttribute(k, String(v));
    if (cls) svg.setAttribute('class', cls);
    for (const [tag, attrs] of ICONS[name] || []) {
      const p = document.createElementNS(SVGNS, tag);
      for (const [k, v] of Object.entries(attrs)) p.setAttribute(k, String(v));
      svg.append(p);
    }
    return svg;
  }
  function svgEl(tag, attrs, text) {
    const n = document.createElementNS(SVGNS, tag);
    for (const [k, v] of Object.entries(attrs || {})) n.setAttribute(k, String(v));
    if (text != null) n.textContent = text;
    return n;
  }

  /* ---------- the grid ----------
   * Columns are 120px apart from x=40; an agent is wider and takes two columns. Rows: the main
   * path, agent sub-nodes under it, a lower lane for the other branch, and the error row. */
  const NW = 64, AW = 168, SW = 48;
  const ROWS = { main: 132, sub: 240, low: 352, err: 480 };
  const colX = (c) => 40 + 120 * c;
  const LOG_NOTE = 'The shared building block writes one audit row and, on failure, alerts the owners channel.';

  /* ---------- shared building blocks every demo uses the same way ---------- */
  const logNode = (id, col, row, n) => ({ id, kind: 'node', col, row, icon: 'log', label: 'Log & alert', sub: 'Shared workflow', tl: 'Log & alert (shared)', n, app: 'Sub-Zap', act: 'Call sub-Zap', note: LOG_NOTE });

  /* One audit row, and an alert when the run failed. */
  function logStep({ node, workflow, rec, outcome, alert }) {
    return { node, role: 'log', status: alert ? 'alert' : 'done',
      input: [['Workflow', workflow], ['Record', rec], ['Outcome', outcome]],
      output: [['Audit row', `${clock()} · ${rec} · ${outcome}`], ['Alert', alert ? 'Sent to the owners channel' : 'None: the run succeeded']],
      alert: alert ? { title: `${workflow} failed on ${rec}`, text: alert } : null };
  }

  /* An error no step handled: the shared error watcher catches it, logs it and alerts. */
  function errorSteps({ workflow, zap, step, rec, outcome, alert }) {
    return [
      { node: 'ew', shared: 'Error watcher', role: 'trigger', status: 'done', flowStart: true,
        input: [['Zap', zap], ['Step', step]], output: [['Error', 'Timed out'], ['Record', rec]] },
      { ...logStep({ node: 'ewlog', workflow, rec, outcome, alert }), shared: 'Error watcher' },
    ];
  }

  /* ---------- engine state ---------- */
  let D = null, NODES = [], NODE = {}, EDGES = [], STICKIES = [], CW = 0, CH = 0, COMPACT = false;
  const ui = { nodes: {}, wires: {}, labels: {}, subWires: {}, z: 1, manualZoom: false };
  const KIND_TEXT = { trigger: 'trigger', agent: 'AI agent, simulated', sub: 'agent sub-node, simulated', if: 'decision', node: 'step' };
  const STATE_TEXT = { idle: '', running: 'Running.', success: 'Ran successfully.', error: 'Failed.', waiting: 'Waiting for a person.', skipped: 'Not run on this path.' };

  const nw = (n) => (n.kind === 'agent' ? AW : n.kind === 'sub' ? SW : NW);
  const outPt = (n, port) => [n.x + nw(n), n.y + (n.kind === 'if' ? (port === 'false' ? 44 : 20) : 32)];
  const inPt = (n) => [n.x, n.y + 32];
  const curve = ([x1, y1], [x2, y2]) => { const dx = Math.max(28, Math.abs(x2 - x1) / 2); return `M${x1} ${y1} C${x1 + dx} ${y1} ${x2 - dx} ${y2} ${x2} ${y2}`; };
  const edgeKey = (a, p, b) => `${a}:${p}>${b}`;

  /* Place nodes on the grid; sub-nodes spread evenly under their agent. */
  function place(def) {
    const nodes = def.nodes.map((n) => ({ ...n }));
    if (def.errorWatcher !== false) {
      nodes.push({ id: 'ew', kind: 'trigger', col: 0, row: 'err', icon: 'alert', label: 'On workflow error', sub: 'Error trigger', tl: 'Any zap errors', app: 'Zapier Manager', act: 'New Zap error', note: 'The shared error watcher catches errors no workflow handled itself, across the whole account.' },
        logNode('ewlog', 1, 'err'));
    }
    const byId = Object.fromEntries(nodes.map((n) => [n.id, n]));
    for (const n of nodes) {
      if (n.kind === 'sub') continue;
      if (n.x == null) n.x = colX(n.col);
      if (n.y == null) n.y = ROWS[n.row || 'main'];
    }
    const SUBX = { 1: [60], 2: [12, 108], 3: [0, 60, 120] };
    for (const p of nodes.filter((n) => n.kind === 'agent')) {
      const kids = nodes.filter((n) => n.parent === p.id);
      kids.forEach((k, i) => { if (k.x == null) k.x = p.x + SUBX[kids.length][i]; if (k.y == null) k.y = ROWS.sub; });
    }
    for (const n of nodes) if (n.kind === 'sub' && !byId[n.parent]) console.error('demo: sub-node without an agent', n.id);
    return nodes;
  }

  /* ---------- page skeleton: the same for every demo ---------- */
  function skeleton(root) {
    const legend = COMPACT
      ? [['lg lg-ai', '', 'AI, simulated'], ['lg lg-hu', '', 'Waits for a person'], ['lg lg-ok', '✓', 'Ran'], ['lg lg-err', '!', 'Failed']]
      : [['lg lg-ai', '', 'AI agent, simulated'], ['lg lg-hu', '', 'Waits for a person'], ['lg lg-ok', '✓', 'Ran'], ['lg lg-err', '!', 'Failed'], ['lg lg-wait', '', 'Waiting']];
    const head = el('div', { cls: 'cv-head' }, [
      el('div', { cls: 'scenarios', attrs: { id: 'scenarios', role: 'group', 'aria-label': 'Scenarios' } }),
      el('ul', { cls: 'legend', attrs: { 'aria-label': 'Legend' } }, legend.map(([c, t, label]) =>
        el('li', {}, [el('span', { cls: c, text: t, attrs: { 'aria-hidden': 'true' } }), document.createTextNode(label)])))]);
    const recLine = el('p', { cls: 'lead-line' }, [el('span', { cls: 'meta', text: (D.recordLabel || 'Record') + ':' }), document.createTextNode(' '), el('span', { attrs: { id: 'lead-line' } })]);
    const zoom = el('div', { cls: 'cv-zoom', attrs: { id: 'cv-zoom', role: 'group', 'aria-label': 'Zoom' } }, [
      el('button', { text: 'Fit', attrs: { type: 'button', 'data-z': '0' } }),
      el('button', { text: '+', attrs: { type: 'button', 'data-z': '1', 'aria-label': 'Zoom in' } }),
      el('button', { text: '−', attrs: { type: 'button', 'data-z': '-1', 'aria-label': 'Zoom out' } })]);
    const frame = el('div', { cls: 'cv-frame' }, [
      el('div', { cls: 'canvas', attrs: { id: 'canvas', role: 'group', 'aria-label': 'Workflow canvas. Tab moves between nodes; each node opens its details.' } }, [
        el('div', { cls: 'stage', attrs: { id: 'stage' } }, [el('div', { cls: 'plane', attrs: { id: 'plane' } })])]),
      el('p', { cls: 'cv-toast', text: 'Ready. Nothing has run yet.', attrs: { id: 'cv-toast', role: 'status' } }), zoom]);
    const ndvHead = el('div', { cls: 'ndv-head' }, [el('h2', { text: COMPACT ? 'Step details' : 'Node details', attrs: { id: 'ndv-h' } }),
      el('div', { cls: 'ndv-nav' }, [el('span', { cls: 'meta', attrs: { id: 'ndv-pos' } }),
        el('button', { cls: 'btn ghost small', text: 'Previous', attrs: { type: 'button', id: 'ndv-prev' } }),
        el('button', { cls: 'btn ghost small', text: 'Next', attrs: { type: 'button', id: 'ndv-next' } })])]);
    const results = [el('div', { cls: 'outcome', attrs: { id: 'outcome', hidden: '' } }), ndvHead, el('div', { cls: 'ndv-body', attrs: { id: 'ndv-body' } })];
    if (COMPACT) {
      root.append(el('section', { cls: 'cv-band', attrs: { 'aria-label': 'Workflow' } }, [head, recLine, frame]),
        el('section', { cls: 'ndv-band', attrs: { 'aria-labelledby': 'ndv-h' } }, results));
    } else {
      results.push(el('p', { cls: 'back' }, [el('a', { text: 'See the full template: business case, design decisions and add-ons', attrs: { href: '../#' + D.slug } })]));
      root.append(el('section', { cls: 'cv-band', attrs: { id: 'cv-band', 'aria-label': 'Workflow' } }, [el('div', { cls: 'cv-wide' }, [head, recLine, frame])]),
        el('section', { cls: 'band ndv-band' }, [el('div', { cls: 'wrap' }, [el('section', { cls: 'results', attrs: { 'aria-labelledby': 'ndv-h' } }, results)])]));
    }
  }

  /* ---------- the canvas ---------- */
  function buildCanvas() {
    const plane = $('plane');
    plane.style.width = CW + 'px';
    plane.style.height = CH + 'px';
    for (const s of STICKIES) {
      const d = el('div', { cls: 'sticky', attrs: { role: 'note' } }, [el('p', { cls: 'st-t', text: s.title }), el('p', { text: s.text })]);
      Object.assign(d.style, { left: s.x + 'px', top: (s.y ?? 14) + 'px', width: s.w + 'px', height: (s.h ?? 84) + 'px' });
      plane.append(d);
    }
    const svg = svgEl('svg', { class: 'wires', width: CW, height: CH, viewBox: `0 0 ${CW} ${CH}`, 'aria-hidden': 'true' });
    for (const n of NODES.filter((x) => x.kind === 'sub')) {
      const p = NODE[n.parent], cx = n.x + SW / 2;
      const path = svgEl('path', { class: 'wire sublink', d: `M${cx} ${p.y + NW} L${cx} ${n.y}` });
      ui.subWires[n.id] = path;
      svg.append(path);
    }
    for (const [a, port, b] of EDGES) {
      const A = NODE[a], B = NODE[b];
      if (!A || !B) { console.error('demo: edge to an unknown node', a, b); continue; }
      const p1 = outPt(A, port), p2 = inPt(B), k = edgeKey(a, port, b);
      ui.wires[k] = svgEl('path', { class: 'wire', d: curve(p1, p2) });
      ui.labels[k] = svgEl('text', { class: 'wlabel', x: (p1[0] + p2[0]) / 2, y: (p1[1] + p2[1]) / 2 - 7, 'text-anchor': 'middle' }, '1 item');
      svg.append(ui.wires[k]);
    }
    for (const n of NODES.filter((x) => x.kind === 'if')) {
      for (const port of ['true', 'false']) {
        const [x, y] = outPt(n, port);
        svg.append(svgEl('text', { class: 'plabel', x: x + 8, y: y + (port === 'true' ? -5 : 13) }, port));
      }
    }
    for (const k of Object.keys(ui.labels)) svg.append(ui.labels[k]);
    plane.append(svg);

    const hasOut = new Set(EDGES.map((e) => e[0]));
    for (const n of NODES) {
      const card = el('span', { cls: 'card' }, [icon(n.icon, 'nicon')]);
      if (n.kind === 'agent') card.append(el('span', { cls: 'atext' }, [el('span', { cls: 'alabel', text: n.label }), el('span', { cls: 'asub', text: n.sub })]));
      if (n.kind !== 'trigger' && n.kind !== 'sub') card.append(el('span', { cls: 'h-in' }));
      if (n.kind === 'if') card.append(el('span', { cls: 'h-out t' }), el('span', { cls: 'h-out f' }));
      else if (n.kind !== 'sub' && hasOut.has(n.id)) card.append(el('span', { cls: 'h-out' }));
      if (n.kind === 'sub') card.append(el('span', { cls: 'h-dia top' }));
      for (const c of NODES.filter((x) => x.parent === n.id)) {
        const d = el('span', { cls: 'h-dia bottom' });
        d.style.left = (c.x + SW / 2 - n.x) + 'px';
        card.append(d);
      }
      card.append(el('span', { cls: 'sbadge' }));
      const kids = [card];
      if (n.kind === 'trigger') kids.unshift(el('span', { cls: 'bolt' }, [icon('zap')]));
      if (n.kind !== 'agent') kids.push(el('span', { cls: 'nlabel', text: n.label }));
      if (n.kind !== 'agent') kids.push(el('span', { cls: 'nsub', text: n.sub }));
      const b = el('button', { cls: `node k-${n.kind}${n.tone ? ' tone-' + n.tone : ''} st-idle`, attrs: { type: 'button', 'aria-pressed': 'false' } }, kids);
      Object.assign(b.style, { left: n.x + 'px', top: n.y + 'px', width: nw(n) + 'px' });
      b.addEventListener('click', () => select(n.id));
      ui.nodes[n.id] = b;
      plane.append(b);
      setState(n.id, 'idle');
    }
  }

  function setState(id, st) {
    const b = ui.nodes[id], n = NODE[id];
    b.className = b.className.replace(/\bst-\w+/, 'st-' + st);
    const badge = b.querySelector('.sbadge');
    badge.replaceChildren();
    const ico = { success: 'check', error: 'alert', waiting: 'clock' }[st];
    if (ico) badge.append(icon(ico));
    b.setAttribute('aria-label', `${n.label}, ${KIND_TEXT[n.kind]}. ${STATE_TEXT[st]}`.trim());
  }

  /* Zoom and pan, like a canvas editor: fit on load, buttons to zoom, drag the background to move. */
  function applyZoom(z) {
    ui.z = Math.max(0.5, Math.min(1.2, z));
    $('plane').style.transform = `scale(${ui.z})`;
    $('stage').style.width = Math.round(CW * ui.z) + 'px';
    $('stage').style.height = Math.round(CH * ui.z) + 'px';
  }
  const fitZoom = () => applyZoom(Math.min(1, ($('canvas').clientWidth - 24) / CW));
  function follow(id, instant) {
    const n = NODE[id], cv = $('canvas'), x = n.x * ui.z, w = nw(n) * ui.z;
    if (x < cv.scrollLeft + 20 || x + w > cv.scrollLeft + cv.clientWidth - 20) {
      cv.scrollTo({ left: Math.max(0, x - cv.clientWidth / 3), behavior: instant || reduceMotion ? 'auto' : 'smooth' });
    }
  }
  function enablePan() {
    const cv = $('canvas');
    let drag = null;
    cv.addEventListener('pointerdown', (e) => {
      if (e.pointerType !== 'mouse' || e.button !== 0 || e.target.closest('button')) return; // touch scrolls natively
      drag = { x: e.clientX, y: e.clientY, l: cv.scrollLeft, t: cv.scrollTop };
      cv.setPointerCapture(e.pointerId);
      cv.classList.add('panning');
    });
    cv.addEventListener('pointermove', (e) => { if (drag) { cv.scrollLeft = drag.l - (e.clientX - drag.x); cv.scrollTop = drag.t - (e.clientY - drag.y); } });
    const end = () => { drag = null; cv.classList.remove('panning'); };
    cv.addEventListener('pointerup', end);
    cv.addEventListener('pointercancel', end);
  }

  /* ---------- step details (DOM nodes and textContent only) ---------- */
  const STATE = { done: 'Ran', failed: 'Failed', waiting: 'Waiting for a person', alert: 'Ran · alert sent' };
  const ROLE = { trigger: 'Trigger', ai: 'AI · simulated', human: 'Human checkpoint', step: 'Step', log: 'Audit & alert' };

  function valueNode(v) {
    if (Array.isArray(v)) return el('ul', {}, v.map((x) => el('li', { text: x })));
    return document.createTextNode(String(v));
  }
  function kv(title, rows) {
    const dl = el('dl');
    for (const [k, v] of rows || []) dl.append(el('dt', { text: k }), el('dd', {}, [valueNode(v)]));
    return el('div', { cls: 'kv' }, [el('h4', { text: title }), dl]);
  }
  function head(n, tags, metaText) {
    return el('div', { cls: 'shead' }, [
      el('span', { cls: `nbadge k-${n.kind}${n.tone ? ' tone-' + n.tone : ''}` }, [icon(n.icon)]),
      el('div', { cls: 'stitle' }, [el('h3', { text: n.tl || n.label }), el('p', { cls: 'meta', text: metaText })]),
      el('div', { cls: 'tags' }, tags)]);
  }
  const metaOf = (n, s) => [n.n ? `Template step ${n.n}` : (s && s.shared) || (n.kind === 'sub' ? 'Sub-node' : n.kind === 'if' ? 'Decision' : n.id === 'ew' || n.id === 'ewlog' ? 'Shared error watcher' : 'Shared workflow'), n.app && `${n.app} · ${n.act}`].filter(Boolean).join(' · ');

  /* A decision step: paths are [port, label] pairs in display order; taken is the port it took. */
  function branchCard(s) {
    const n = NODE[s.node];
    const opts = el('ul', { cls: 'paths' }, s.paths.map(([port, name]) => {
      const taken = port === s.taken;
      return el('li', { cls: taken ? 'taken' : 'skipped' }, [el('span', { cls: 'pmark', text: taken ? 'Taken' : 'Not taken' }), el('span', { text: `${port}: ${name}` })]);
    }));
    const other = s.taken === 'true' ? 'false' : 'true';
    return el('article', { cls: 'step branch' }, [head(n, [el('span', { cls: 'state st-done', text: 'Ran' })], metaOf(n, s)),
      el('p', { cls: 'snote', text: n.note }), opts, el('p', { cls: 'why', text: 'Because: ' + s.why }),
      el('div', { cls: 'io' }, [kv('Input', [['Items', '1']]), kv('Output', [[s.taken + ' output', '1 item'], [other + ' output', 'no items']])])]);
  }

  function stepCard(s) {
    const n = NODE[s.node];
    const tags = [el('span', { cls: 'role r-' + s.role, text: ROLE[s.role] }), el('span', { cls: 'state st-' + s.status, text: s.decided ? 'Decided' : STATE[s.status] })];
    const card = el('article', { cls: `step role-${s.role} status-${s.status}` }, [head(n, tags, metaOf(n, s))]);
    const note = s.note ?? n.note;
    if (note) card.append(el('p', { cls: 'snote', text: note }));
    card.append(el('div', { cls: 'io' }, [kv('Input', s.input), kv('Output', s.output)]));
    if (s.meter) card.append(meter(s.meter));
    if (s.checks) {
      card.append(el('div', { cls: 'checks' }, [el('h4', { text: s.checks.title }), el('ul', {}, s.checks.items.map(([ok, text, pts]) =>
        el('li', { cls: ok ? 'ok' : 'no' }, [el('span', { cls: 'mark', text: ok ? '✓' : '✗', attrs: { 'aria-hidden': 'true' } }),
          el('span', { cls: 'sr', text: ok ? 'Passes: ' : 'Fails: ' }),
          el('span', { text: text }), pts ? el('span', { cls: 'pts', text: (pts > 0 ? '+' : '−') + Math.abs(pts) }) : null])))]));
    }
    if (s.message) {
      card.append(el('div', { cls: 'mail' }, [el('p', { cls: 'mlabel', text: s.message.label }),
        el('p', { cls: 'msubj', text: s.message.subject }), el('p', { cls: 'mbody', text: s.message.body })]));
    }
    if (s.alert) {
      card.append(el('div', { cls: 'alertmsg', attrs: { role: 'group', 'aria-label': 'Error alert' } }, [
        el('p', { cls: 'mlabel', text: 'Slack · owners channel · simulated' }), el('p', { cls: 'atitle', text: s.alert.title }),
        el('p', { text: s.alert.text }), el('p', { cls: 'meta', text: 'Links: the run · the audit row · ' + (D.recordNoun || 'the record') })]));
    }
    if (s.decide) card.append(decision(s));
    return card;
  }

  function idleCard(n) {
    const why = !current ? 'Pick a scenario to see what this node receives and returns.' : 'This node did not run on this path.';
    return el('article', { cls: 'step idle' }, [head(n, [el('span', { cls: 'state', text: current ? 'Not run' : 'Not run yet' })], metaOf(n)),
      el('p', { cls: 'snote', text: n.note }), el('p', { cls: 'why', text: why })]);
  }

  function meter(m) {
    const label = m.label || 'Confidence';
    const bar = el('div', { cls: 'meter', attrs: { role: 'img', 'aria-label': `${label} ${m.value} of 100; your threshold is ${m.threshold}` } }, [
      el('span', { cls: 'fill' }), el('span', { cls: 'mark' })]);
    bar.style.setProperty('--v', m.value + '%');
    bar.style.setProperty('--t', m.threshold + '%');
    bar.classList.toggle('below', m.value < m.threshold);
    return el('div', { cls: 'meterwrap' }, [bar, el('p', { cls: 'meta', text: `${label} ${m.value} · threshold ${m.threshold}` })]);
  }

  /* The human checkpoint: the run stops here and the visitor plays the person. */
  function decision(s) {
    const box = el('div', { cls: 'decide' }, [el('p', { cls: 'dprompt', text: s.decide.prompt })]);
    const row = el('div', { cls: 'drow' });
    const result = el('p', { cls: 'dresult', attrs: { role: 'status' }, text: s.decided ? s.decidedText : '' });
    for (const [label, outcome] of s.decide.options) {
      const b = el('button', { cls: 'btn ' + (row.children.length ? 'ghost' : 'run'), text: label, attrs: { type: 'button' } });
      b.disabled = Boolean(s.decided);
      b.addEventListener('click', () => {
        if (s.decided) return;
        s.decided = outcome;
        s.decidedText = `Recorded: ${outcome}. ${D.decideNote}`;
        for (const x of row.querySelectorAll('button')) x.disabled = true;
        result.textContent = s.decidedText;
        setState(s.node, 'success');
        const state = box.closest('.step').querySelector('.state');
        state.textContent = 'Decided';
        state.className = 'state st-done';
      });
      row.append(b);
    }
    box.append(row, result);
    return box;
  }

  /* Details panel: shows the selected node, with previous/next through the run. */
  let selected = null;
  function select(id) {
    selected = id;
    for (const [k, b] of Object.entries(ui.nodes)) b.setAttribute('aria-pressed', k === id ? 'true' : 'false');
    const steps = current ? current.steps : [];
    const i = steps.findIndex((s) => s.node === id);
    const n = NODE[id];
    $('ndv-body').replaceChildren(i >= 0 ? (steps[i].role === 'branch' ? branchCard(steps[i]) : stepCard(steps[i])) : idleCard(n));
    $('ndv-pos').textContent = i >= 0 ? `Run order ${i + 1} of ${steps.length}` : '';
    $('ndv-prev').disabled = !(i > 0);
    $('ndv-next').disabled = !(i >= 0 && i < steps.length - 1);
    $('ndv-prev').hidden = $('ndv-next').hidden = false;
  }
  function unselect() {
    for (const b of Object.values(ui.nodes)) b.setAttribute('aria-pressed', 'false');
    $('ndv-body').replaceChildren(el('p', { cls: 'hint', text: 'Click any step to see what it received and returned.' }));
    $('ndv-pos').textContent = '';
    $('ndv-prev').hidden = $('ndv-next').hidden = true;
  }
  function stepBy(d) {
    if (!current) return;
    const i = current.steps.findIndex((s) => s.node === selected);
    const s = current.steps[i + d];
    if (s) { select(s.node); follow(s.node); }
  }

  /* ---------- run: light up the canvas node by node ---------- */
  let current = null;
  let timer = 0;
  const FINAL = { done: 'success', alert: 'success', failed: 'error', waiting: 'waiting' };

  function resetCanvas() {
    for (const id of Object.keys(ui.nodes)) setState(id, 'idle');
    for (const w of Object.values(ui.wires)) w.classList.remove('on');
    for (const w of Object.values(ui.subWires)) w.classList.remove('on');
    for (const l of Object.values(ui.labels)) l.classList.remove('on');
  }
  function toast(text, kind) {
    const t = $('cv-toast');
    t.textContent = text;
    t.className = 'cv-toast' + (kind ? ' o-' + kind : '');
  }

  function run(sc, animate) {
    window.clearTimeout(timer);
    const res = D.run(sc);
    for (const s of res.steps) if (!NODE[s.node]) console.error('demo: step on an unknown node', s.node);
    current = { rec: res.rec, steps: res.steps };
    for (const b of $('scenarios').querySelectorAll('button')) b.setAttribute('aria-pressed', b.dataset.s === sc.id ? 'true' : 'false');
    $('lead-line').textContent = res.record;
    resetCanvas();
    if (COMPACT) unselect();
    $('outcome').hidden = true;
    toast(`Running ${res.rec}…`);

    /* each step lights its node; the connection it arrived on shows its item count */
    const plan = [];
    let prev = null;
    for (const s of res.steps) {
      plan.push({ s, edge: prev && !s.flowStart ? edgeKey(prev.node, prev.port, s.node) : null });
      prev = { node: s.node, port: s.role === 'branch' ? s.taken : 'main' };
    }
    const light = ({ s, edge }, final) => {
      if (edge && ui.wires[edge]) { ui.wires[edge].classList.add('on'); ui.labels[edge].classList.add('on'); }
      else if (edge) console.error('demo: no connection for', edge);
      const st = final ? (s.role === 'branch' ? 'success' : FINAL[s.status]) : 'running';
      setState(s.node, st);
      for (const c of NODES.filter((x) => x.parent === s.node)) {
        if (st === 'success' || st === 'waiting') { setState(c.id, 'success'); ui.subWires[c.id].classList.add('on'); }
        else if (st === 'running') setState(c.id, 'running');
        else setState(c.id, 'idle');
      }
    };
    const finish = () => {
      for (const id of Object.keys(ui.nodes)) if (ui.nodes[id].classList.contains('st-idle')) setState(id, 'skipped');
      const out = $('outcome');
      out.className = 'outcome o-' + res.outcome.kind;
      out.replaceChildren(el('p', { cls: 'otitle', text: res.outcome.title }), el('p', { text: res.outcome.text }));
      out.hidden = false;
      toast(`${res.rec}: ${res.outcome.title}`, res.outcome.kind);
      const focusStep = res.steps.find((s) => s.focus) || res.steps.find((s) => s.status === 'waiting') ||
        [...res.steps].reverse().find((s) => s.alert) || res.steps[res.steps.length - 1];
      if (COMPACT) unselect(); else select(focusStep.node);
      follow(focusStep.node, true); // instant: the result node must end in view even if smooth scrolling is cut short
    };
    if (!animate || reduceMotion) { for (const p of plan) light(p, true); finish(); return; }
    let i = 0;
    const tick = () => {
      if (i >= plan.length) { finish(); return; }
      const p = plan[i];
      light(p, false);
      follow(p.s.node);
      timer = window.setTimeout(() => { light(p, true); i++; timer = window.setTimeout(tick, 140); }, 260);
    };
    tick();
  }

  /* Framed on the template page: tell the host page how tall the demo is, so the frame never
     scrolls on its own. Only a number is sent, and only to this site's own origin. */
  function reportHeight() {
    if (window.parent === window) return;
    const main = document.querySelector('main');
    let last = 0;
    const send = () => {
      const h = Math.ceil(main.getBoundingClientRect().height);
      if (h !== last) { last = h; window.parent.postMessage({ demoHeight: h }, window.location.origin); }
    };
    new ResizeObserver(send).observe(main);
    send();
  }

  /* ---------- wire up ---------- */
  function init() {
    COMPACT = document.body.classList.contains('embed');
    NODES = place(D);
    NODE = Object.fromEntries(NODES.map((n) => [n.id, n]));
    EDGES = D.edges.slice();
    if (D.errorWatcher !== false) EDGES.push(['ew', 'main', 'ewlog']);
    STICKIES = D.stickies.slice();
    if (D.errorWatcher !== false) STICKIES.push({ x: 296, y: 470, w: 340, title: 'Shared error watcher', text: 'Catches errors no step handled, then logs and alerts the same way as handled failures.' });
    CW = Math.max(...NODES.map((n) => n.x + nw(n)), ...STICKIES.map((s) => s.x + s.w)) + 56;
    CH = Math.max(...NODES.map((n) => n.y), ...STICKIES.map((s) => (s.y ?? 14))) + 120;
    skeleton($('demo'));
    const bar = $('scenarios');
    for (const sc of D.scenarios) {
      const b = el('button', { cls: 'scn', attrs: { type: 'button', 'data-s': sc.id, 'aria-pressed': 'false' } }, [
        el('span', { cls: 'scn-t', text: sc.title }), el('span', { cls: 'scn-s', text: sc.sub })]);
      b.addEventListener('click', () => run(sc, true));
      bar.append(b);
    }
    buildCanvas();
    fitZoom();
    enablePan();
    new ResizeObserver(() => { if (!ui.manualZoom) fitZoom(); }).observe($('canvas'));
    $('cv-zoom').addEventListener('click', (e) => {
      const b = e.target.closest('button');
      if (!b) return;
      const d = Number(b.dataset.z);
      if (d) { ui.manualZoom = true; applyZoom(ui.z + d * 0.1); } else { ui.manualZoom = false; fitZoom(); }
    });
    $('ndv-prev').addEventListener('click', () => stepBy(-1));
    $('ndv-next').addEventListener('click', () => stepBy(1));
    run(D.scenarios[0], false); // the page opens on a finished run, so there is something to read without clicking
    for (const b of Object.values(ui.nodes)) b.setAttribute('aria-pressed', 'false');
    $('canvas').scrollLeft = 0;
    reportHeight();
  }

  function start(def) {
    D = def;
    if (document.readyState === 'loading') document.addEventListener('DOMContentLoaded', init);
    else init();
  }

  window.WorkflowDemo = Object.freeze({ start, logNode, logStep, errorSteps, slugOf, clock, listText, ICON_NAMES: Object.freeze(Object.keys(ICONS)) });
})();
