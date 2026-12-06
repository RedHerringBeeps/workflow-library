/* Inbound Lead Qualifier: interactive demo.
 *
 * Runs the template's core workflow on made-up leads, entirely in the browser.
 * Safety rules for this file:
 *   - No eval, no new Function, no string timers, no innerHTML / outerHTML / insertAdjacentHTML.
 *     All text reaches the page through textContent; the page's Content-Security-Policy enforces
 *     this with Trusted Types, so an HTML string sink would throw instead of rendering.
 *   - Inputs are plain values: fixed choices (checked against allow-lists), one slider and short
 *     text fields that are cleaned and cut to a maximum length.
 *   - No network, no storage, nothing in the URL. The AI steps are fixed rules, labelled simulated.
 */
(() => {
  'use strict';

  /* ---------- fixed choices ---------- */
  const INDUSTRIES = ['Logistics', 'Manufacturing', 'Software', 'Healthcare', 'Retail', 'Hospitality', 'Education', 'Other'];
  const SIZES = [['1', '1–10'], ['2', '11–50'], ['3', '51–200'], ['4', '201–1000'], ['5', '1000+']];
  const SIZE_LABEL = Object.fromEntries(SIZES);
  const PRESENCE = [['plenty', 'Plenty of sources'], ['few', 'One thin source'], ['none', 'Nothing found']];
  const FAILURES = [['none', 'No failure'], ['research', 'Research agent times out'], ['task', 'Rep task fails to save']];
  const DEFAULT_RULES = { industries: ['Logistics', 'Manufacturing', 'Software'], minSize: '3', threshold: 70, fail: 'none' };
  const INTENT = ['demo', 'pricing', 'price', 'quote', 'trial', 'evaluate', 'evaluating', 'automate', 'automation', 'workflow', 'call', 'team'];
  const LIMITS = { company: 40, contact: 24, message: 240 };

  /* Fictional sample leads. Web addresses are built from the name under the reserved .example domain. */
  const SAMPLES = [
    { id: 'lumen', title: 'Lumen Robotics: strong fit', company: 'Lumen Robotics', contact: 'Avery', industry: 'Manufacturing', size: '4', presence: 'plenty',
      message: 'We run three warehouses and want to automate order exceptions. Could we see a demo next week?' },
    { id: 'northgate', title: 'Northgate Freight: fit, near the threshold', company: 'Northgate Freight', contact: 'Jordan', industry: 'Logistics', size: '3', presence: 'few',
      message: 'Looking for pricing for a team of 12 dispatchers.' },
    { id: 'quarry', title: 'Quarry Labs: mixed signals', company: 'Quarry Labs', contact: 'Rowan', industry: 'Software', size: '2', presence: 'few',
      message: 'Just exploring options for now.' },
    { id: 'pebble', title: 'Pebble & Pine Café: not a fit', company: 'Pebble & Pine Café', contact: 'Sam', industry: 'Hospitality', size: '1', presence: 'plenty',
      message: 'Do you have a plan for small cafés? Just curious.' },
    { id: 'kestrel', title: 'Kestrel (stealth): no research found', company: 'Kestrel', contact: 'Morgan', industry: 'Software', size: '2', presence: 'none',
      message: 'We are building something new and would like to talk.' },
  ];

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

  /* Strip control and bidirectional-override characters, collapse spaces, enforce the length limit. */
  function clean(value, max) {
    return String(value ?? '')
      .replace(/[\u0000-\u001f\u007f-\u009f​-‏‪-‮⁦-⁩﻿]/g, ' ')
      .replace(/\s+/g, ' ')
      .trim()
      .slice(0, max);
  }
  const pick = (value, allowed, fallback) => (allowed.includes(value) ? value : fallback);
  const slugOf = (name) => name.toLowerCase().normalize('NFKD').replace(/[̀-ͯ]/g, '')
    .replace(/&/g, ' and ').replace(/[^a-z0-9]+/g, '-').replace(/^-+|-+$/g, '').slice(0, 30).replace(/-+$/, '') || 'unnamed-company';
  const clock = () => new Date().toLocaleTimeString([], { hour: '2-digit', minute: '2-digit', second: '2-digit' });
  const listText = (xs) => (xs.length < 2 ? xs.join('') : xs.slice(0, -1).join(', ') + ' and ' + xs[xs.length - 1]);

  /* ---------- the simulation (pure: values in, steps out) ---------- */
  let seq = 1040;

  function research(lead) {
    const slug = slugOf(lead.company);
    const ind = lead.industry === 'Other' ? 'an unclear industry' : lead.industry.toLowerCase();
    const size = SIZE_LABEL[lead.size];
    if (lead.presence === 'none') return { found: false, summary: '', sources: [] };
    if (lead.presence === 'few') {
      return { found: true, sources: ['https://' + lead.domain],
        summary: `${lead.company} appears to work in ${ind}, with roughly ${size} employees. Only its own website mentions it.` };
    }
    return { found: true,
      sources: ['https://' + lead.domain + '/about', 'https://news.example/' + slug + '-profile', 'https://jobs.example/' + slug],
      summary: `${lead.company} works in ${ind} with about ${size} employees. Its website, a news profile and a jobs page describe its products and customers.` };
  }

  function judge(lead, found, rules) {
    const checks = [];
    let conf = 50;
    const indOk = rules.industries.includes(lead.industry);
    const sizeOk = Number(lead.size) >= Number(rules.minSize);
    if (lead.industry === 'Other') { conf -= 10; checks.push([false, 'Industry unclear from the research', -10]); }
    else checks.push([indOk, `${lead.industry} is ${indOk ? '' : 'not '}on your ideal-customer list`, 0]);
    checks.push([sizeOk, `${SIZE_LABEL[lead.size]} employees ${sizeOk ? 'meets' : 'is below'} your minimum of ${SIZE_LABEL[rules.minSize]}`, 0]);
    const depth = found.sources.length >= 3 ? 25 : 5;
    conf += depth;
    checks.push([true, `${found.sources.length} source${found.sources.length === 1 ? '' : 's'} behind the summary`, depth]);
    let verdict;
    if (indOk && sizeOk) verdict = 'fit';
    else if (!indOk && !sizeOk) verdict = 'not a fit';
    else verdict = 'unsure';
    if (verdict === 'unsure') { conf -= 10; checks.push([false, 'Industry and size point different ways', -10]); }
    else { conf += 15; checks.push([true, 'Industry and size agree', 15]); }
    const words = lead.message.toLowerCase().match(/[a-z]+/g) || [];
    const hits = INTENT.filter((w) => words.includes(w)).slice(0, 3);
    if (!lead.message) { conf -= 5; checks.push([false, 'No message on the form', -5]); }
    else if (hits.length && verdict !== 'unsure') {
      const pts = hits.length * 3 * (verdict === 'fit' ? 1 : -1);
      conf += pts;
      checks.push([verdict === 'fit', `Buying signals in the message (${hits.join(', ')})${verdict === 'fit' ? '' : ' make a no less certain'}`, pts]);
    }
    conf = Math.max(5, Math.min(99, conf));
    return { verdict, confidence: conf, checks };
  }

  function draft(lead, rules, verdict) {
    const hi = `Hi ${lead.contact || 'there'},`;
    if (verdict === 'fit') {
      return { subject: `Next steps for ${lead.company}`,
        body: `${hi}\n\nThanks for getting in touch. From what we found about ${lead.company}, a short call is the quickest way to see where automation would save your team time. Would one of these times next week work?\n\n[Rep adds two times]\n\nBest regards,\n[Rep name]` };
    }
    return { subject: `Thanks for contacting us, ${lead.contact || 'and welcome'}`,
      body: `${hi}\n\nThank you for your interest. Right now our service is built for ${listText(rules.industries.map((s) => s.toLowerCase()))} teams of ${SIZE_LABEL[rules.minSize].split('–')[0]} people or more, so we may not be the right fit for ${lead.company} today. Our free starter guide may still help: [link to guide]\n\nAll the best,\n[Rep name]` };
  }

  const auditRow = (rec, lead, outcome, by, alert) => ({ time: clock(), lead: `${rec} · ${lead.company}`, outcome, by: by || '—', alert: alert || '—' });

  function logStep(n, rec, lead, outcome, alert) {
    const row = auditRow(rec, lead, outcome, '', alert ? 'Posted to owners channel' : '');
    return { n, label: 'Log & alert (shared)', app: 'Sub-Zap', act: 'Call sub-Zap', role: 'log', status: alert ? 'alert' : 'done',
      note: 'The shared building block writes one audit row and, on failure, alerts the owners channel.',
      input: [['Workflow', 'Inbound Lead Qualifier'], ['Record', rec], ['Outcome', outcome]],
      output: [['Audit row', 'Written'], ['Alert', alert ? 'Sent to the owners channel' : 'None: the run succeeded']],
      alert: alert ? { title: `Inbound Lead Qualifier failed on ${rec}`, text: alert, rec } : null, audit: row };
  }

  function simulate(lead, rules) {
    const rec = 'LEAD-' + (++seq);
    const steps = [];
    const T = rules.threshold;
    steps.push({ n: 1, label: 'New inbound lead arrives', app: 'HubSpot', act: 'New lead', role: 'trigger', status: 'done',
      note: 'Fires when a new lead is created in HubSpot, for example from a website form.',
      input: [['Source', 'Website form (made up)']],
      output: [['Record', rec], ['Company', lead.company], ['Website', lead.domain], ['Contact', lead.contact || '(none)'],
        ['Industry', lead.industry], ['Size', SIZE_LABEL[lead.size] + ' employees'], ['Message', lead.message || '(empty)']] });

    const s2 = { n: 2, label: 'Agent: look up the company', app: 'Zapier Agents', act: 'Agent step', role: 'ai', status: 'done',
      note: 'Searches the web for what the company does and its size. Returns summary, size, sources and found yes or no.',
      input: [['Company', lead.company], ['Website', lead.domain]] };
    steps.push(s2);

    if (rules.fail === 'research') {
      s2.status = 'failed';
      s2.output = [['Error', 'Agent step timed out (simulated)'], ['Lead status', 'Unchanged, so the lead can be run again']];
      steps.push({ n: '', shared: 'Error watcher', label: 'Any zap errors', app: 'Zapier Manager', act: 'New Zap error', role: 'trigger', status: 'done',
        note: 'The shared error watcher catches errors no workflow handled itself, across the whole account.',
        input: [['Zap', 'Qualify and draft'], ['Step', '2. Agent: look up the company']], output: [['Error', 'Timed out'], ['Record', rec]] });
      const log = logStep('', rec, lead, 'Failed: research agent timed out', 'Step 2 (research agent) timed out. The lead is unchanged and can be run again.');
      log.shared = 'Error watcher';
      steps.push(log);
      return { rec, steps, outcome: { kind: 'error', title: 'Failed, owners alerted', text: 'The research agent timed out. The error watcher logged it and alerted the owners channel; no verdict or draft was made.' } };
    }

    const f = research(lead);
    s2.output = [['Found', f.found ? 'Yes' : 'No'], ['Summary', f.summary || '(none)'], ['Sources', f.sources.length ? f.sources : '(none)']];
    steps.push({ role: 'branch', label: 'Any research found?', paths: [['No sources', !f.found], ['Sources found', f.found]],
      why: f.found ? `${f.sources.length} source${f.sources.length === 1 ? '' : 's'} returned` : 'Found is no and the source list is empty' });

    if (!f.found) {
      steps.push({ n: 3, label: 'Flag lead for manual research', app: 'HubSpot', act: 'Update record', role: 'step', status: 'done',
        note: 'Marks the lead for a person to research. No verdict or draft is produced.',
        input: [['Record', rec]], output: [['Lead status', 'Needs manual research'], ['Verdict', 'None'], ['Draft', 'None']] });
      const log = logStep(4, rec, lead, 'Needs manual research');
      steps.push(log);
      return { rec, steps, outcome: { kind: 'manual', title: 'Flagged for manual research', text: 'No sources means no verdict and no draft. A person picks the lead up instead of it being judged on nothing.' } };
    }

    const j = judge(lead, f, rules);
    steps.push({ n: 5, label: 'Agent: score fit against profile', app: 'Zapier Agents', act: 'Agent step', role: 'ai', status: 'done',
      note: 'Reads only the research summary and your ideal customer profile. Returns verdict, confidence 0 to 100 and reasoning.',
      input: [['Research summary', f.summary], ['Ideal industries', listText(rules.industries)], ['Minimum size', SIZE_LABEL[rules.minSize] + ' employees']],
      output: [['Verdict', j.verdict], ['Confidence', String(j.confidence)]], checks: j.checks, meter: { value: j.confidence, threshold: T } });

    steps.push({ n: 6, label: 'Save findings on the lead', app: 'HubSpot', act: 'Update record', role: 'step', status: 'done',
      note: 'Stores summary, sources, verdict, confidence and reasoning on the lead before any draft, as the audit trail.',
      input: [['Record', rec]], output: [['Saved', ['Research summary', `${f.sources.length} source${f.sources.length === 1 ? '' : 's'}`, `Verdict: ${j.verdict}`, `Confidence: ${j.confidence}`, 'Reasoning']]] });

    const clear = j.verdict !== 'unsure' && j.confidence >= T;
    steps.push({ role: 'branch', label: 'Is the verdict clear?', paths: [[`Unsure or confidence below ${T}`, !clear], ['Clear verdict', clear]],
      why: j.verdict === 'unsure' ? 'The verdict is unsure' : `Confidence ${j.confidence} is ${j.confidence >= T ? 'at or above' : 'below'} your threshold of ${T}` });

    if (!clear) {
      steps.push({ n: 7, label: 'Owner task: decide on lead', app: 'HubSpot', act: 'Create record', role: 'human', status: 'waiting',
        note: 'Creates a task for the lead owner linking the saved findings. The owner sets the verdict and writes the reply.',
        input: [['Record', rec], ['Findings', 'Linked from step 6']],
        output: [['Task', `Decide on ${lead.company}`], ['Assigned to', 'Lead owner'], ['Draft', 'None: the owner writes the reply']],
        decide: { who: 'Lead owner (you)', prompt: 'You are the lead owner. Read the saved findings and decide.',
          options: [['Mark as fit', 'Owner set verdict: fit'], ['Mark not a fit', 'Owner set verdict: not a fit']] } });
      steps.push(logStep(8, rec, lead, 'Handed to owner'));
      return { rec, steps, outcome: { kind: 'owner', title: 'Handed to the lead owner', text: `The verdict was ${j.verdict === 'unsure' ? 'unsure' : 'below your threshold'}, so no draft was written. The lead owner decides with the saved findings in front of them.` } };
    }

    const d = draft(lead, rules, j.verdict);
    steps.push({ n: 9, label: 'Agent: write reply draft', app: 'Zapier Agents', act: 'Agent step', role: 'ai', status: 'done',
      note: 'Fit: proposes next steps toward a call. Not a fit: a polite, helpful note. Returns subject and body and never sends.',
      input: [['Verdict', j.verdict], ['Contact', lead.contact || '(none)'], ['Company', lead.company]],
      output: [['Subject', d.subject], ['Sent', 'No: drafts only']], draft: d });

    const s10 = { n: 10, label: 'Rep task with draft reply', app: 'HubSpot', act: 'Create record', role: 'human',
      note: "Assigns the draft to the lead's rep as a task. The rep edits, approves and sends it from HubSpot.",
      input: [['Record', rec], ['Draft', d.subject]] };
    steps.push(s10);
    const failed = rules.fail === 'task';
    if (failed) {
      s10.status = 'failed';
      s10.output = [['Error', 'HubSpot did not save the task (simulated)']];
    } else {
      s10.status = 'waiting';
      s10.output = [['Task', `Review the reply to ${lead.company}`], ['Assigned to', "The lead's rep"]];
      s10.decide = { who: 'Rep (you)', prompt: 'You are the rep. Nothing reaches the prospect until you approve.',
        options: [['Approve and send', 'Rep approved and sent the reply (simulated)'], ['Reject the draft', 'Rep rejected the draft; owner follows up']] };
    }
    steps.push({ role: 'branch', label: 'Succeeded?', paths: [['Yes', !failed], ['Failed', failed]],
      why: failed ? 'The task was not saved' : 'The task was saved' });
    if (failed) {
      steps.push(logStep(12, rec, lead, 'Failed: rep task not saved', `The rep task for ${rec} was not saved, so the draft is not waiting for anyone. Open the run to retry.`));
      return { rec, steps, outcome: { kind: 'error', title: 'Failed, owners alerted', text: 'The rep task did not save. Instead of a lead silently waiting, the failure was logged and the owners channel was alerted.' } };
    }
    steps.push(logStep(11, rec, lead, 'Draft waiting for rep'));
    return { rec, steps, outcome: { kind: 'rep', title: 'Draft waiting for the rep', text: `A ${j.verdict === 'fit' ? 'next-steps' : 'polite decline'} draft is ready. It goes nowhere until the rep approves it.` } };
  }

  /* ---------- the canvas: nodes, connections and sticky notes ----------
   * Layout follows common workflow-canvas conventions: left to right, square nodes with the
   * label and operation below, inputs on the left and outputs on the right, labelled true/false
   * outputs on decisions, agents with their sub-nodes underneath, sticky notes for comments.
   * Icon shapes follow Lucide (ISC License, Copyright (c) Lucide Contributors).
   */
  const SVGNS = 'http://www.w3.org/2000/svg';
  const ICONS = {
    inbox: [['polyline', { points: '22 12 16 12 14 15 10 15 8 12 2 12' }], ['path', { d: 'M5.45 5.11 2 12v6a2 2 0 0 0 2 2h16a2 2 0 0 0 2-2v-6l-3.45-6.89A2 2 0 0 0 16.76 4H7.24a2 2 0 0 0-1.79 1.11z' }]],
    bot: [['path', { d: 'M12 8V4H8' }], ['rect', { width: 16, height: 12, x: 4, y: 8, rx: 2 }], ['path', { d: 'M2 14h2M20 14h2M15 13v2M9 13v2' }]],
    split: [['path', { d: 'M16 3h5v5M8 3H3v5' }], ['path', { d: 'M12 22v-8.3a4 4 0 0 0-1.172-2.872L3 3' }], ['path', { d: 'm15 9 6-6' }]],
    flag: [['path', { d: 'M4 15s1-1 4-1 5 2 8 2 4-1 4-1V3s-1 1-4 1-5-2-8-2-4 1-4 1z' }], ['path', { d: 'M4 22v-7' }]],
    log: [['path', { d: 'M15 2H6a2 2 0 0 0-2 2v16a2 2 0 0 0 2 2h12a2 2 0 0 0 2-2V7Z' }], ['path', { d: 'M14 2v4a2 2 0 0 0 2 2h4' }], ['path', { d: 'M16 13H8M16 17H8M10 9H8' }]],
    database: [['ellipse', { cx: 12, cy: 5, rx: 9, ry: 3 }], ['path', { d: 'M3 5v14a9 3 0 0 0 18 0V5' }], ['path', { d: 'M3 12a9 3 0 0 0 18 0' }]],
    user: [['path', { d: 'M16 21v-2a4 4 0 0 0-4-4H6a4 4 0 0 0-4 4v2' }], ['circle', { cx: 9, cy: 7, r: 4 }], ['polyline', { points: '16 11 18 13 22 9' }]],
    alert: [['path', { d: 'm21.73 18-8-14a2 2 0 0 0-3.48 0l-8 14A2 2 0 0 0 4 21h16a2 2 0 0 0 1.73-3' }], ['path', { d: 'M12 9v4M12 17h.01' }]],
    cpu: [['rect', { width: 16, height: 16, x: 4, y: 4, rx: 2 }], ['rect', { width: 6, height: 6, x: 9, y: 9, rx: 1 }], ['path', { d: 'M15 2v2M15 20v2M2 15h2M2 9h2M20 15h2M20 9h2M9 2v2M9 20v2' }]],
    search: [['circle', { cx: 11, cy: 11, r: 8 }], ['path', { d: 'm21 21-4.3-4.3' }]],
    check: [['path', { d: 'M20 6 9 17l-5-5' }]],
    clock: [['circle', { cx: 12, cy: 12, r: 10 }], ['polyline', { points: '12 6 12 12 16 14' }]],
    zap: [['polygon', { points: '13 2 3 14 12 14 11 22 21 10 12 10 13 2' }]],
    play: [['polygon', { points: '6 3 20 12 6 21 6 3' }]],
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

  const CW = 1600, CH = 600, NW = 64, AW = 168, SW = 48;
  const Y = 132, SUBY = 240, LOW = 352, ERR = 480;
  const LOG_NOTE = 'The shared building block writes one audit row and, on failure, alerts the owners channel.';
  const NODES = [
    { id: 't', kind: 'trigger', x: 40, y: Y, icon: 'inbox', label: 'New inbound lead', sub: 'HubSpot: new lead', tl: 'New inbound lead arrives', n: 1, app: 'HubSpot', act: 'New lead', note: 'Fires when a new lead is created in HubSpot, for example from a website form.' },
    { id: 'ra', kind: 'agent', tone: 'ai', x: 160, y: Y, icon: 'bot', label: 'Look up the company', sub: 'Agent: web research', tl: 'Agent: look up the company', n: 2, app: 'Zapier Agents', act: 'Agent step', note: 'Searches the web for what the company does and its size. Returns summary, size, sources and found yes or no.' },
    { id: 'ra_m', kind: 'sub', tone: 'ai', parent: 'ra', x: 172, y: SUBY, icon: 'cpu', label: 'Model', sub: 'Simulated', note: 'Stands in for the language model. Fixed scoring rules, so the same input always gives the same result. No AI call is made.' },
    { id: 'ra_t', kind: 'sub', tone: 'ai', parent: 'ra', x: 268, y: SUBY, icon: 'search', label: 'Web search', sub: 'Simulated', note: 'Stands in for the web search tool. It returns made-up sources under the reserved .example domain; nothing is fetched.' },
    { id: 'if1', kind: 'if', x: 400, y: Y, icon: 'split', label: 'Any research found?', sub: 'If', tl: 'Any research found?', note: 'True when the research agent found sources. False stops the lead here: no verdict, no draft.' },
    { id: 'flag', kind: 'node', x: 520, y: LOW, icon: 'flag', label: 'Flag for manual research', sub: 'HubSpot: update lead', tl: 'Flag lead for manual research', n: 3, app: 'HubSpot', act: 'Update record', note: 'Marks the lead for a person to research. No verdict or draft is produced.' },
    { id: 'log4', kind: 'node', x: 640, y: LOW, icon: 'log', label: 'Log & alert', sub: 'Shared workflow', tl: 'Log & alert (shared)', n: 4, app: 'Sub-Zap', act: 'Call sub-Zap', note: LOG_NOTE },
    { id: 'fit', kind: 'agent', tone: 'ai', x: 520, y: Y, icon: 'bot', label: 'Score fit against profile', sub: 'Agent: fit verdict', tl: 'Agent: score fit against profile', n: 5, app: 'Zapier Agents', act: 'Agent step', note: 'Reads only the research summary and your ideal customer profile. Returns verdict, confidence 0 to 100 and reasoning.' },
    { id: 'fit_m', kind: 'sub', tone: 'ai', parent: 'fit', x: 580, y: SUBY, icon: 'cpu', label: 'Model', sub: 'Simulated', note: 'Stands in for the language model with fixed scoring rules you can read in the node details.' },
    { id: 'save', kind: 'node', x: 760, y: Y, icon: 'database', label: 'Save findings on the lead', sub: 'HubSpot: update lead', tl: 'Save findings on the lead', n: 6, app: 'HubSpot', act: 'Update record', note: 'Stores summary, sources, verdict, confidence and reasoning on the lead before any draft, as the audit trail.' },
    { id: 'if2', kind: 'if', x: 880, y: Y, icon: 'split', label: 'Is the verdict clear?', sub: 'If: your threshold', tl: 'Is the verdict clear?', note: 'True for fit or not a fit with confidence at or above your threshold. False for unsure or low confidence.' },
    { id: 'owner', kind: 'node', tone: 'hu', x: 1000, y: LOW, icon: 'user', label: 'Owner decides on lead', sub: 'Task: waits for a person', tl: 'Owner task: decide on lead', n: 7, app: 'HubSpot', act: 'Create record', note: 'Creates a task for the lead owner linking the saved findings. The owner sets the verdict and writes the reply.' },
    { id: 'log8', kind: 'node', x: 1120, y: LOW, icon: 'log', label: 'Log & alert', sub: 'Shared workflow', tl: 'Log & alert (shared)', n: 8, app: 'Sub-Zap', act: 'Call sub-Zap', note: LOG_NOTE },
    { id: 'draft', kind: 'agent', tone: 'ai', x: 1000, y: Y, icon: 'bot', label: 'Write reply draft', sub: 'Agent: drafts only', tl: 'Agent: write reply draft', n: 9, app: 'Zapier Agents', act: 'Agent step', note: 'Fit: proposes next steps toward a call. Not a fit: a polite, helpful note. Returns subject and body and never sends.' },
    { id: 'draft_m', kind: 'sub', tone: 'ai', parent: 'draft', x: 1060, y: SUBY, icon: 'cpu', label: 'Model', sub: 'Simulated', note: 'Stands in for the language model with a fixed reply text that only fills in the names.' },
    { id: 'rep', kind: 'node', tone: 'hu', x: 1240, y: Y, icon: 'user', label: 'Rep approves the draft', sub: 'Task: waits for a person', tl: 'Rep task with draft reply', n: 10, app: 'HubSpot', act: 'Create record', note: "Assigns the draft to the lead's rep as a task. The rep edits, approves and sends it from HubSpot." },
    { id: 'if3', kind: 'if', x: 1360, y: Y, icon: 'split', label: 'Task saved?', sub: 'If', tl: 'Succeeded?', note: 'True when the rep task was saved. False alerts the owners instead of leaving the lead waiting silently.' },
    { id: 'log11', kind: 'node', x: 1480, y: Y, icon: 'log', label: 'Log & alert', sub: 'Shared workflow', tl: 'Log & alert (shared)', n: 11, app: 'Sub-Zap', act: 'Call sub-Zap', note: LOG_NOTE },
    { id: 'log12', kind: 'node', x: 1480, y: LOW, icon: 'log', label: 'Log & alert', sub: 'Shared workflow', tl: 'Log & alert (shared)', n: 12, app: 'Sub-Zap', act: 'Call sub-Zap', note: LOG_NOTE },
    { id: 'ew', kind: 'trigger', x: 40, y: ERR, icon: 'alert', label: 'On workflow error', sub: 'Error trigger', tl: 'Any zap errors', app: 'Zapier Manager', act: 'New Zap error', note: 'The shared error watcher catches errors no workflow handled itself, across the whole account.' },
    { id: 'ewlog', kind: 'node', x: 160, y: ERR, icon: 'log', label: 'Log & alert', sub: 'Shared workflow', tl: 'Log & alert (shared)', app: 'Sub-Zap', act: 'Call sub-Zap', note: LOG_NOTE },
  ];
  const NODE = Object.fromEntries(NODES.map((n) => [n.id, n]));
  const EDGES = [['t', 'main', 'ra'], ['ra', 'main', 'if1'], ['if1', 'true', 'fit'], ['if1', 'false', 'flag'], ['flag', 'main', 'log4'],
    ['fit', 'main', 'save'], ['save', 'main', 'if2'], ['if2', 'true', 'draft'], ['if2', 'false', 'owner'], ['owner', 'main', 'log8'],
    ['draft', 'main', 'rep'], ['rep', 'main', 'if3'], ['if3', 'true', 'log11'], ['if3', 'false', 'log12'], ['ew', 'main', 'ewlog']];
  const STICKIES = [
    { x: 20, y: 14, w: 340, h: 84, title: 'Research first, then judge', text: 'No sources means no verdict and no draft: the lead goes to a person.' },
    { x: 744, y: 14, w: 250, h: 84, title: 'Your threshold decides', text: 'Set it below the canvas. Unsure or low-confidence verdicts go to the lead owner.' },
    { x: 1174, y: 14, w: 300, h: 84, title: 'A person sends every reply', text: 'The run stops at the rep task. Nothing is sent by the workflow.' },
    { x: 296, y: 470, w: 340, h: 84, title: 'Shared error watcher', text: 'Catches errors no step handled, then logs and alerts the same way as handled failures.' },
  ];
  const NODE_BY_N = { 1: 't', 2: 'ra', 3: 'flag', 4: 'log4', 5: 'fit', 6: 'save', 7: 'owner', 8: 'log8', 9: 'draft', 10: 'rep', 11: 'log11', 12: 'log12' };
  const BRANCH = { 'Any research found?': ['if1', 1], 'Is the verdict clear?': ['if2', 1], 'Succeeded?': ['if3', 0] }; // [node, index of the "true" path]

  /* Attach canvas node ids to the simulated steps. */
  function annotate(steps) {
    for (const s of steps) {
      if (s.role === 'branch') { const [id, t] = BRANCH[s.label]; s.node = id; s.port = s.paths[t][1] ? 'true' : 'false'; }
      else if (s.shared === 'Error watcher') { s.node = s.role === 'trigger' ? 'ew' : 'ewlog'; s.flowStart = s.role === 'trigger'; }
      else s.node = NODE_BY_N[s.n];
    }
    return steps;
  }

  const nw = (n) => (n.kind === 'agent' ? AW : n.kind === 'sub' ? SW : NW);
  const outPt = (n, port) => [n.x + nw(n), n.y + (n.kind === 'if' ? (port === 'false' ? 44 : 20) : 32)];
  const inPt = (n) => [n.x, n.y + 32];
  const curve = ([x1, y1], [x2, y2]) => { const dx = Math.max(28, Math.abs(x2 - x1) / 2); return `M${x1} ${y1} C${x1 + dx} ${y1} ${x2 - dx} ${y2} ${x2} ${y2}`; };
  const edgeKey = (a, p, b) => `${a}:${p}>${b}`;

  const ui = { nodes: {}, wires: {}, labels: {}, subWires: {}, z: 1, manualZoom: false };
  const KIND_TEXT = { trigger: 'trigger', agent: 'AI agent, simulated', sub: 'agent sub-node, simulated', if: 'decision', node: 'step' };
  const STATE_TEXT = { idle: '', running: 'Running.', success: 'Ran successfully.', error: 'Failed.', waiting: 'Waiting for a person.', skipped: 'Not run on this path.' };

  function buildCanvas() {
    const plane = $('plane');
    plane.style.width = CW + 'px';
    plane.style.height = CH + 'px';
    for (const s of STICKIES) {
      const d = el('div', { cls: 'sticky', attrs: { role: 'note' } }, [el('p', { cls: 'st-t', text: s.title }), el('p', { text: s.text })]);
      Object.assign(d.style, { left: s.x + 'px', top: s.y + 'px', width: s.w + 'px', height: s.h + 'px' });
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
      const A = NODE[a], B = NODE[b], p1 = outPt(A, port), p2 = inPt(B), k = edgeKey(a, port, b);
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

    for (const n of NODES) {
      const card = el('span', { cls: 'card' }, [icon(n.icon, 'nicon')]);
      if (n.kind === 'agent') card.append(el('span', { cls: 'atext' }, [el('span', { cls: 'alabel', text: n.label }), el('span', { cls: 'asub', text: n.sub })]));
      if (n.kind !== 'trigger' && n.kind !== 'sub') card.append(el('span', { cls: 'h-in' }));
      if (n.kind === 'if') card.append(el('span', { cls: 'h-out t' }), el('span', { cls: 'h-out f' }));
      else if (n.kind !== 'sub' && !['log4', 'log8', 'log11', 'log12', 'ewlog'].includes(n.id)) card.append(el('span', { cls: 'h-out' }));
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
  function follow(id) {
    const n = NODE[id], cv = $('canvas'), x = n.x * ui.z, w = nw(n) * ui.z;
    if (x < cv.scrollLeft + 20 || x + w > cv.scrollLeft + cv.clientWidth - 20) {
      cv.scrollTo({ left: Math.max(0, x - cv.clientWidth / 3), behavior: reduceMotion ? 'auto' : 'smooth' });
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

  /* ---------- node details (DOM nodes and textContent only) ---------- */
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
  const metaOf = (n, s) => [n.n ? `Template step ${n.n}` : (s && s.shared) || (n.kind === 'sub' ? 'Sub-node' : n.kind === 'if' ? 'Decision' : 'Shared error watcher'), n.app && `${n.app} · ${n.act}`].filter(Boolean).join(' · ');

  function branchCard(s) {
    const n = NODE[s.node];
    const opts = el('ul', { cls: 'paths' }, s.paths.map(([name, taken], k) => {
      const port = (BRANCH[s.label][1] === k) ? 'true' : 'false';
      return el('li', { cls: taken ? 'taken' : 'skipped' }, [el('span', { cls: 'pmark', text: taken ? 'Taken' : 'Not taken' }), el('span', { text: `${port}: ${name}` })]);
    }));
    return el('article', { cls: 'step branch' }, [head(n, [el('span', { cls: 'state st-done', text: 'Ran' })], metaOf(n, s)),
      el('p', { cls: 'snote', text: n.note }), opts, el('p', { cls: 'why', text: 'Because: ' + s.why }),
      el('div', { cls: 'io' }, [kv('Input', [['Items', '1']]), kv('Output', [[s.port + ' output', '1 item'], [(s.port === 'true' ? 'false' : 'true') + ' output', 'no items']])])]);
  }

  function stepCard(s) {
    const n = NODE[s.node];
    const tags = [el('span', { cls: 'role r-' + s.role, text: ROLE[s.role] }), el('span', { cls: 'state st-' + s.status, text: s.decided ? 'Decided' : STATE[s.status] })];
    const card = el('article', { cls: `step role-${s.role} status-${s.status}` }, [head(n, tags, metaOf(n, s))]);
    if (s.note) card.append(el('p', { cls: 'snote', text: s.note }));
    card.append(el('div', { cls: 'io' }, [kv('Input', s.input), kv('Output', s.output)]));
    if (s.meter) card.append(meter(s.meter));
    if (s.checks) {
      card.append(el('div', { cls: 'checks' }, [el('h4', { text: 'Reasoning (simulated rules, starting from 50)' }), el('ul', {}, s.checks.map(([ok, text, pts]) =>
        el('li', { cls: ok ? 'ok' : 'no' }, [el('span', { cls: 'mark', text: ok ? '✓' : '✗', attrs: { 'aria-hidden': 'true' } }),
          el('span', { cls: 'sr', text: ok ? 'Passes: ' : 'Fails: ' }),
          el('span', { text: text }), pts ? el('span', { cls: 'pts', text: (pts > 0 ? '+' : '−') + Math.abs(pts) }) : null])))]));
    }
    if (s.draft) {
      card.append(el('div', { cls: 'mail' }, [el('p', { cls: 'mlabel', text: 'Draft for the rep · simulated · not sent' }),
        el('p', { cls: 'msubj', text: s.draft.subject }), el('p', { cls: 'mbody', text: s.draft.body })]));
    }
    if (s.alert) {
      card.append(el('div', { cls: 'alertmsg', attrs: { role: 'group', 'aria-label': 'Error alert' } }, [
        el('p', { cls: 'mlabel', text: 'Slack · owners channel · simulated' }), el('p', { cls: 'atitle', text: s.alert.title }),
        el('p', { text: s.alert.text }), el('p', { cls: 'meta', text: 'Links: the run · the audit row · the lead' })]));
    }
    if (s.decide) card.append(decision(s));
    return card;
  }

  function idleCard(n) {
    const why = !current ? 'Press Run to see what this node receives and returns.' : 'This node did not run on this path.';
    return el('article', { cls: 'step idle' }, [head(n, [el('span', { cls: 'state', text: current ? 'Not run' : 'Not run yet' })], metaOf(n)),
      el('p', { cls: 'snote', text: n.note }), el('p', { cls: 'why', text: why })]);
  }

  function meter(m) {
    const bar = el('div', { cls: 'meter', attrs: { role: 'img', 'aria-label': `Confidence ${m.value} of 100; your threshold is ${m.threshold}` } }, [
      el('span', { cls: 'fill' }), el('span', { cls: 'mark' })]);
    bar.style.setProperty('--v', m.value + '%');
    bar.style.setProperty('--t', m.threshold + '%');
    bar.classList.toggle('below', m.value < m.threshold);
    return el('div', { cls: 'meterwrap' }, [bar, el('p', { cls: 'meta', text: `Confidence ${m.value} · threshold ${m.threshold}` })]);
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
        s.decidedText = `Recorded: ${outcome}. In the template the person does this in HubSpot; the demo adds it to the audit trail.`;
        for (const x of row.querySelectorAll('button')) x.disabled = true;
        addAudit(auditRow(current.rec, current.lead, outcome, s.decide.who, ''));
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

  /* Node details panel: shows the selected node, with previous/next through the run. */
  let selected = 't';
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
  }
  function stepBy(d) {
    if (!current) return;
    const i = current.steps.findIndex((s) => s.node === selected);
    const s = current.steps[i + d];
    if (s) { select(s.node); follow(s.node); }
  }

  /* ---------- audit trail (kept in memory for this tab only) ---------- */
  const audit = [];
  function addAudit(row) {
    audit.unshift(row);
    if (audit.length > 50) audit.length = 50;
    const body = $('audit-rows');
    body.replaceChildren();
    for (const r of audit) {
      body.append(el('tr', { cls: r.alert !== '—' ? 'arow' : '' }, [el('td', { text: r.time }), el('td', { text: r.lead }),
        el('td', { text: r.outcome }), el('td', { text: r.by }), el('td', { text: r.alert })]));
    }
  }
  function clearAudit() {
    audit.length = 0;
    $('audit-rows').replaceChildren(el('tr', { cls: 'empty' }, [el('td', { text: 'No runs yet.', attrs: { colspan: 5 } })]));
  }

  /* ---------- form ---------- */
  function fillOptions(select, pairs) {
    select.replaceChildren(...pairs.map(([v, t]) => el('option', { text: t, attrs: { value: v } })));
  }
  function loadSample(id) {
    const s = SAMPLES.find((x) => x.id === id);
    if (!s) return;
    $('company').value = s.company; $('contact').value = s.contact; $('industry').value = s.industry;
    $('size').value = s.size; $('presence').value = s.presence; $('message').value = s.message;
    updateDerived();
  }
  function setRules(r) {
    for (const box of document.querySelectorAll('input[name="icp"]')) box.checked = r.industries.includes(box.value);
    $('minsize').value = r.minSize; $('threshold').value = String(r.threshold); $('fail').value = r.fail;
    updateDerived();
  }
  function updateDerived() {
    const name = clean($('company').value, LIMITS.company);
    $('domain').textContent = name ? slugOf(name) + '.example' : '—';
    $('msg-count').textContent = `${$('message').value.length}/${LIMITS.message}`;
    const t = $('threshold').value;
    $('th-out').textContent = t;
    $('threshold').setAttribute('aria-valuetext', `${t} out of 100`);
  }

  function readForm() {
    const errors = [];
    const company = clean($('company').value, LIMITS.company);
    if (!company) errors.push(['company', 'Give the company a name.']);
    const industries = [...document.querySelectorAll('input[name="icp"]:checked')].map((b) => b.value).filter((v) => INDUSTRIES.includes(v));
    if (!industries.length) errors.push(['icp-first', 'Pick at least one ideal-customer industry.']);
    const lead = {
      company, domain: slugOf(company) + '.example',
      contact: clean($('contact').value, LIMITS.contact),
      industry: pick($('industry').value, INDUSTRIES, 'Other'),
      size: pick($('size').value, SIZES.map((s) => s[0]), '1'),
      presence: pick($('presence').value, PRESENCE.map((s) => s[0]), 'none'),
      message: clean($('message').value, LIMITS.message),
    };
    const th = Math.round(Number($('threshold').value) / 5) * 5;
    const rules = {
      industries,
      minSize: pick($('minsize').value, SIZES.map((s) => s[0]), DEFAULT_RULES.minSize),
      threshold: Number.isFinite(th) ? Math.max(50, Math.min(95, th)) : DEFAULT_RULES.threshold,
      fail: pick($('fail').value, FAILURES.map((s) => s[0]), 'none'),
    };
    return { lead, rules, errors };
  }

  function showErrors(errors) {
    for (const id of ['company', 'icp-first']) $(id).removeAttribute('aria-invalid');
    const box = $('form-err');
    if (!errors.length) { box.hidden = true; box.textContent = ''; return; }
    for (const [id] of errors) $(id).setAttribute('aria-invalid', 'true');
    box.textContent = errors.map((e) => e[1]).join(' ');
    box.hidden = false;
    $(errors[0][0]).focus();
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
  function busy(on) { $('run').disabled = on; $('cv-run').disabled = on; }

  function run() {
    const { lead, rules, errors } = readForm();
    showErrors(errors);
    if (errors.length) return;
    window.clearTimeout(timer);
    const res = simulate(lead, rules);
    annotate(res.steps);
    current = { rec: res.rec, lead, steps: res.steps };
    resetCanvas();
    $('outcome').hidden = true;
    toast(`Running ${res.rec} for ${lead.company}…`);
    const band = $('cv-band').getBoundingClientRect();
    if (band.bottom < 80 || band.top > window.innerHeight * 0.5) $('cv-band').scrollIntoView({ behavior: reduceMotion ? 'auto' : 'smooth', block: 'start' });

    /* each step lights its node; the connection it arrived on shows its item count */
    const plan = [];
    let prev = null;
    for (const s of res.steps) {
      plan.push({ s, edge: prev && !s.flowStart ? edgeKey(prev.node, prev.port, s.node) : null });
      prev = { node: s.node, port: s.role === 'branch' ? s.port : 'main' };
    }
    const light = ({ s, edge }, final) => {
      if (edge && ui.wires[edge]) { ui.wires[edge].classList.add('on'); ui.labels[edge].classList.add('on'); }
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
      if (res.outcome.kind === 'error') {
        const again = el('button', { cls: 'btn ghost', text: 'Run again without the failure', attrs: { type: 'button' } });
        again.addEventListener('click', () => { $('fail').value = 'none'; run(); });
        out.append(again);
      }
      out.hidden = false;
      for (const s of res.steps) if (s.audit) addAudit(s.audit);
      toast(`${res.rec}: ${res.outcome.title}`, res.outcome.kind);
      const focusStep = res.steps.find((s) => s.status === 'waiting') || [...res.steps].reverse().find((s) => s.alert) ||
        res.steps.find((s) => s.node === 'flag') || res.steps[res.steps.length - 1];
      select(focusStep.node);
      follow(focusStep.node);
      busy(false);
    };
    if (reduceMotion) { for (const p of plan) light(p, true); finish(); return; }
    busy(true);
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

  /* ---------- wire up ---------- */
  function init() {
    fillOptions($('sample'), [...SAMPLES.map((s) => [s.id, s.title]), ['custom', 'Custom (your edits)']]);
    fillOptions($('industry'), INDUSTRIES.map((x) => [x, x]));
    fillOptions($('size'), SIZES);
    fillOptions($('minsize'), SIZES);
    fillOptions($('presence'), PRESENCE);
    fillOptions($('fail'), FAILURES);
    const icp = $('icp');
    INDUSTRIES.filter((x) => x !== 'Other').forEach((x, k) => {
      const id = k ? 'icp-' + x.toLowerCase() : 'icp-first';
      icp.append(el('label', { cls: 'check', attrs: { for: id } }, [el('input', { attrs: { type: 'checkbox', name: 'icp', value: x, id } }), document.createTextNode(x)]));
    });
    for (const [id, max] of Object.entries(LIMITS)) $(id).setAttribute('maxlength', String(max));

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
    $('cv-run').prepend(icon('play'));
    $('cv-run').addEventListener('click', () => $('cfg').requestSubmit());
    $('ndv-prev').addEventListener('click', () => stepBy(-1));
    $('ndv-next').addEventListener('click', () => stepBy(1));

    $('sample').addEventListener('change', (e) => loadSample(e.target.value));
    for (const id of ['company', 'contact', 'industry', 'size', 'presence', 'message']) {
      $(id).addEventListener('input', () => { $('sample').value = 'custom'; updateDerived(); });
    }
    $('threshold').addEventListener('input', updateDerived);
    $('cfg').addEventListener('submit', (e) => { e.preventDefault(); run(); });
    $('reset').addEventListener('click', () => {
      $('sample').value = SAMPLES[0].id; loadSample(SAMPLES[0].id); setRules(DEFAULT_RULES); showErrors([]);
    });
    $('clear-audit').addEventListener('click', clearAudit);

    $('sample').value = SAMPLES[0].id;
    loadSample(SAMPLES[0].id);
    setRules(DEFAULT_RULES);
    select('t');
    ui.nodes.t.setAttribute('aria-pressed', 'false'); // details show the trigger, but nothing is selected until the visitor clicks
  }

  if (document.readyState === 'loading') document.addEventListener('DOMContentLoaded', init);
  else init();
})();
