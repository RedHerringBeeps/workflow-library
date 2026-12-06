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

  /* ---------- rendering (DOM nodes and textContent only) ---------- */
  const APP = { 'HubSpot': ['HS', 'b-hs'], 'Zapier Agents': ['AG', 'b-ag'], 'Sub-Zap': ['SZ', 'b-sz'], 'Zapier Manager': ['ZM', 'b-zm'], 'Paths': ['PA', 'b-pa'] };
  const ROLE = { trigger: 'Trigger', ai: 'AI · simulated', human: 'Human checkpoint', step: 'Step', log: 'Audit & alert' };
  const STATE = { done: 'Done', failed: 'Failed', waiting: 'Waiting for a person', alert: 'Alert sent' };

  function valueNode(v) {
    if (Array.isArray(v)) return el('ul', {}, v.map((x) => el('li', { text: x })));
    return document.createTextNode(String(v));
  }
  function kv(title, rows) {
    const dl = el('dl');
    for (const [k, v] of rows || []) dl.append(el('dt', { text: k }), el('dd', {}, [valueNode(v)]));
    return el('div', { cls: 'kv' }, [el('h4', { text: title }), dl]);
  }

  function branchCard(s) {
    const opts = el('ul', { cls: 'paths' }, s.paths.map(([name, taken]) =>
      el('li', { cls: taken ? 'taken' : 'skipped' }, [el('span', { cls: 'pmark', text: taken ? 'Taken' : 'Not taken' }), el('span', { text: name })])));
    return el('li', { cls: 'step branch' }, [
      el('div', { cls: 'bhead' }, [el('span', { cls: 'badge b-pa', text: 'PA', attrs: { 'aria-hidden': 'true' } }),
        el('h3', { text: s.label }), el('span', { cls: 'meta', text: 'Paths · split into paths' })]),
      opts, el('p', { cls: 'why', text: 'Because: ' + s.why })]);
  }

  function stepCard(s) {
    const [ab, bcls] = APP[s.app] || ['?', 'b-pa'];
    const head = el('div', { cls: 'shead' }, [
      el('span', { cls: 'num', text: s.n === '' ? '·' : s.n, attrs: { 'aria-hidden': 'true' } }),
      el('span', { cls: 'badge ' + bcls, text: ab, attrs: { 'aria-hidden': 'true' } }),
      el('div', { cls: 'stitle' }, [
        el('h3', { text: (s.n === '' ? '' : `Step ${s.n}: `) + s.label }),
        el('p', { cls: 'meta', text: `${s.shared ? 'Shared · ' + s.shared + ' · ' : ''}${s.app} · ${s.act}` })]),
      el('div', { cls: 'tags' }, [el('span', { cls: 'role r-' + s.role, text: ROLE[s.role] }), el('span', { cls: 'state st-' + s.status, text: STATE[s.status] })])]);
    const li = el('li', { cls: `step role-${s.role} status-${s.status}` }, [head]);
    if (s.note) li.append(el('p', { cls: 'snote', text: s.note }));
    li.append(el('div', { cls: 'io' }, [kv('Input', s.input), kv('Output', s.output)]));
    if (s.meter) li.append(meter(s.meter));
    if (s.checks) {
      li.append(el('div', { cls: 'checks' }, [el('h4', { text: 'Reasoning (simulated rules, starting from 50)' }), el('ul', {}, s.checks.map(([ok, text, pts]) =>
        el('li', { cls: ok ? 'ok' : 'no' }, [el('span', { cls: 'mark', text: ok ? '✓' : '✗', attrs: { 'aria-hidden': 'true' } }),
          el('span', { cls: 'sr', text: ok ? 'Passes: ' : 'Fails: ' }),
          el('span', { text: text }), pts ? el('span', { cls: 'pts', text: (pts > 0 ? '+' : '−') + Math.abs(pts) }) : null])))]));
    }
    if (s.draft) {
      li.append(el('div', { cls: 'mail' }, [el('p', { cls: 'mlabel', text: 'Draft for the rep · simulated · not sent' }),
        el('p', { cls: 'msubj', text: s.draft.subject }), el('p', { cls: 'mbody', text: s.draft.body })]));
    }
    if (s.alert) {
      li.append(el('div', { cls: 'alertmsg', attrs: { role: 'group', 'aria-label': 'Error alert' } }, [
        el('p', { cls: 'mlabel', text: 'Slack · owners channel · simulated' }), el('p', { cls: 'atitle', text: s.alert.title }),
        el('p', { text: s.alert.text }), el('p', { cls: 'meta', text: 'Links: the run · the audit row · the lead' })]));
    }
    if (s.decide) li.append(decision(s));
    return li;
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
    const result = el('p', { cls: 'dresult', attrs: { role: 'status' } });
    for (const [label, outcome] of s.decide.options) {
      const b = el('button', { cls: 'btn ' + (row.children.length ? 'ghost' : 'run'), text: label, attrs: { type: 'button' } });
      b.addEventListener('click', () => {
        for (const x of row.querySelectorAll('button')) x.disabled = true;
        addAudit(auditRow(current.rec, current.lead, outcome, s.decide.who, ''));
        result.textContent = `Recorded: ${outcome}. In the template the person does this in HubSpot; the demo adds it to the audit trail below.`;
        const state = box.closest('li').querySelector('.state');
        state.textContent = 'Decided';
        state.className = 'state st-done';
      });
      row.append(b);
    }
    box.append(row, result);
    return box;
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

  /* ---------- run ---------- */
  let current = null;
  let timer = 0;

  function run() {
    const { lead, rules, errors } = readForm();
    showErrors(errors);
    if (errors.length) return;
    window.clearTimeout(timer);
    const res = simulate(lead, rules);
    current = { rec: res.rec, lead };
    const list = $('steps');
    const cards = res.steps.map((s) => (s.role === 'branch' ? branchCard(s) : stepCard(s)));
    list.replaceChildren(...cards);
    const out = $('outcome');
    out.hidden = true;
    out.className = 'outcome o-' + res.outcome.kind;
    out.replaceChildren(el('p', { cls: 'otitle', text: res.outcome.title }), el('p', { text: res.outcome.text }));
    if (res.outcome.kind === 'error') {
      const again = el('button', { cls: 'btn ghost', text: 'Run again without the failure', attrs: { type: 'button' } });
      again.addEventListener('click', () => { $('fail').value = 'none'; run(); });
      out.append(again);
    }
    $('status').textContent = `Running ${res.rec} for ${lead.company}…`;

    const heading = $('res-h');
    const r = heading.getBoundingClientRect();
    if (r.top < 0 || r.top > window.innerHeight * 0.6) {
      heading.focus({ preventScroll: true });
      heading.scrollIntoView({ behavior: reduceMotion ? 'auto' : 'smooth', block: 'start' });
    }

    const finish = () => {
      out.hidden = false;
      for (const s of res.steps) if (s.audit) addAudit(s.audit);
      $('status').textContent = `Finished ${res.rec}: ${res.outcome.title}. ${cards.length} steps shown below.`;
      $('run').disabled = false;
    };
    if (reduceMotion) { finish(); return; }
    for (const c of cards) c.classList.add('pending');
    $('run').disabled = true;
    let i = 0;
    const tick = () => {
      if (i < cards.length) { cards[i].classList.remove('pending'); cards[i].classList.add('shown'); i++; timer = window.setTimeout(tick, 260); }
      else finish();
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
  }

  if (document.readyState === 'loading') document.addEventListener('DOMContentLoaded', init);
  else init();
})();
