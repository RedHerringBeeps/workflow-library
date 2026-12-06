/* Inbound Lead Qualifier: demo data for the shared engine in canvas.js.
 *
 * This file supplies only the canvas (nodes, edges, sticky notes), the scenarios and run(), which
 * turns a scenario into steps. Rules: docs/demo-style-guide.md. No eval, no new Function, no
 * string timers, no HTML strings, no network: plain values in, plain values out.
 */
(() => {
  'use strict';
  const { logNode, logStep, errorSteps, slugOf, listText } = window.WorkflowDemo;
  const WORKFLOW = 'Inbound Lead Qualifier';

  /* ---------- fixed choices ---------- */
  const SIZE_LABEL = { 1: '1–10', 2: '11–50', 3: '51–200', 4: '201–1000', 5: '1000+' };
  const RULES = { industries: ['Logistics', 'Manufacturing', 'Software'], minSize: '3', threshold: 70 };
  const SCENARIOS = [
    { id: 'good', title: 'Good lead', sub: 'Asks for a demo', lead: 'lumen', fail: 'none' },
    { id: 'unsure', title: 'Unsure lead', sub: 'Mixed signals', lead: 'quarry', fail: 'none' },
    { id: 'nothing', title: 'Nothing found', sub: 'No web presence', lead: 'kestrel', fail: 'none' },
    { id: 'breaks', title: 'Something breaks', sub: 'Task fails to save', lead: 'lumen', fail: 'task' },
  ];
  const INTENT = ['demo', 'pricing', 'price', 'quote', 'trial', 'evaluate', 'evaluating', 'automate', 'automation', 'workflow', 'call', 'team'];

  /* Fictional leads. Web addresses are built from the name under the reserved .example domain. */
  const SAMPLES = [
    { id: 'lumen', company: 'Lumen Robotics', contact: 'Avery', industry: 'Manufacturing', size: '4', presence: 'plenty',
      message: 'We run three warehouses and want to automate order exceptions. Could we see a demo next week?' },
    { id: 'quarry', company: 'Quarry Labs', contact: 'Rowan', industry: 'Software', size: '2', presence: 'few',
      message: 'Just exploring options for now.' },
    { id: 'kestrel', company: 'Kestrel', contact: 'Morgan', industry: 'Software', size: '2', presence: 'none',
      message: 'We are building something new and would like to talk.' },
  ];

  /* ---------- the simulation (pure: values in, steps out) ---------- */
  let seq = 1040;

  function research(lead) {
    const slug = slugOf(lead.company);
    const ind = lead.industry.toLowerCase();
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
    checks.push([indOk, `${lead.industry} is ${indOk ? '' : 'not '}on your ideal-customer list`, 0]);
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
    if (hits.length && verdict !== 'unsure') {
      const pts = hits.length * 3 * (verdict === 'fit' ? 1 : -1);
      conf += pts;
      checks.push([verdict === 'fit', `Buying signals in the message (${hits.join(', ')})${verdict === 'fit' ? '' : ' make a no less certain'}`, pts]);
    }
    conf = Math.max(5, Math.min(99, conf));
    return { verdict, confidence: conf, checks };
  }

  function draft(lead, rules, verdict) {
    const hi = `Hi ${lead.contact},`;
    if (verdict === 'fit') {
      return { subject: `Next steps for ${lead.company}`,
        body: `${hi}\n\nThanks for getting in touch. From what we found about ${lead.company}, a short call is the quickest way to see where automation would save your team time. Would one of these times next week work?\n\n[Rep adds two times]\n\nBest regards,\n[Rep name]` };
    }
    return { subject: `Thanks for contacting us, ${lead.contact}`,
      body: `${hi}\n\nThank you for your interest. Right now our service is built for ${listText(rules.industries.map((s) => s.toLowerCase()))} teams of ${SIZE_LABEL[rules.minSize].split('–')[0]} people or more, so we may not be the right fit for ${lead.company} today. Our free starter guide may still help: [link to guide]\n\nAll the best,\n[Rep name]` };
  }

  function simulate(lead, rules) {
    const rec = 'LEAD-' + (++seq);
    const log = (node, outcome, alert) => logStep({ node, workflow: WORKFLOW, rec, outcome, alert });
    const steps = [];
    const T = rules.threshold;
    steps.push({ node: 't', role: 'trigger', status: 'done',
      input: [['Source', 'Website form (made up)']],
      output: [['Record', rec], ['Company', lead.company], ['Website', lead.domain], ['Contact', lead.contact],
        ['Industry', lead.industry], ['Size', SIZE_LABEL[lead.size] + ' employees'], ['Message', lead.message]] });

    const s2 = { node: 'ra', role: 'ai', status: 'done', input: [['Company', lead.company], ['Website', lead.domain]] };
    steps.push(s2);

    if (rules.fail === 'research') {
      s2.status = 'failed';
      s2.output = [['Error', 'Agent step timed out (simulated)'], ['Lead status', 'Unchanged, so the lead can be run again']];
      steps.push(...errorSteps({ workflow: WORKFLOW, zap: 'Qualify and draft', step: '2. Agent: look up the company', rec,
        outcome: 'Failed: research agent timed out', alert: 'Step 2 (research agent) timed out. The lead is unchanged and can be run again.' }));
      return { rec, steps, outcome: { kind: 'error', title: 'Failed, owners alerted', text: 'The research agent timed out. The error watcher logged it and alerted the owners channel; no verdict or draft was made.' } };
    }

    const f = research(lead);
    s2.output = [['Found', f.found ? 'Yes' : 'No'], ['Summary', f.summary || '(none)'], ['Sources', f.sources.length ? f.sources : '(none)']];
    steps.push({ node: 'if1', role: 'branch', taken: f.found ? 'true' : 'false', paths: [['false', 'No sources'], ['true', 'Sources found']],
      why: f.found ? `${f.sources.length} source${f.sources.length === 1 ? '' : 's'} returned` : 'Found is no and the source list is empty' });

    if (!f.found) {
      steps.push({ node: 'flag', role: 'step', status: 'done', focus: true,
        input: [['Record', rec]], output: [['Lead status', 'Needs manual research'], ['Verdict', 'None'], ['Draft', 'None']] });
      steps.push(log('log4', 'Needs manual research'));
      return { rec, steps, outcome: { kind: 'manual', title: 'Flagged for manual research', text: 'No sources means no verdict and no draft. A person picks the lead up instead of it being judged on nothing.' } };
    }

    const j = judge(lead, f, rules);
    steps.push({ node: 'fit', role: 'ai', status: 'done',
      input: [['Research summary', f.summary], ['Ideal industries', listText(rules.industries)], ['Minimum size', SIZE_LABEL[rules.minSize] + ' employees']],
      output: [['Verdict', j.verdict], ['Confidence', String(j.confidence)]],
      checks: { title: 'Reasoning (simulated rules, starting from 50)', items: j.checks }, meter: { value: j.confidence, threshold: T } });

    steps.push({ node: 'save', role: 'step', status: 'done',
      input: [['Record', rec]], output: [['Saved', ['Research summary', `${f.sources.length} source${f.sources.length === 1 ? '' : 's'}`, `Verdict: ${j.verdict}`, `Confidence: ${j.confidence}`, 'Reasoning']]] });

    const clear = j.verdict !== 'unsure' && j.confidence >= T;
    steps.push({ node: 'if2', role: 'branch', taken: clear ? 'true' : 'false', paths: [['false', `Unsure or confidence below ${T}`], ['true', 'Clear verdict']],
      why: j.verdict === 'unsure' ? 'The verdict is unsure' : `Confidence ${j.confidence} is ${j.confidence >= T ? 'at or above' : 'below'} your threshold of ${T}` });

    if (!clear) {
      steps.push({ node: 'owner', role: 'human', status: 'waiting',
        input: [['Record', rec], ['Findings', 'Linked from step 6']],
        output: [['Task', `Decide on ${lead.company}`], ['Assigned to', 'Lead owner'], ['Draft', 'None: the owner writes the reply']],
        decide: { prompt: 'You are the lead owner. Read the saved findings and decide.',
          options: [['Mark as fit', 'Owner set verdict: fit'], ['Mark not a fit', 'Owner set verdict: not a fit']] } });
      steps.push(log('log8', 'Handed to owner'));
      return { rec, steps, outcome: { kind: 'person', title: 'Handed to the lead owner', text: `The verdict was ${j.verdict === 'unsure' ? 'unsure' : 'below your threshold'}, so no draft was written. The lead owner decides with the saved findings in front of them.` } };
    }

    const d = draft(lead, rules, j.verdict);
    steps.push({ node: 'draft', role: 'ai', status: 'done',
      input: [['Verdict', j.verdict], ['Contact', lead.contact], ['Company', lead.company]],
      output: [['Subject', d.subject], ['Sent', 'No: drafts only']], message: { label: 'Draft for the rep · simulated · not sent', ...d } });

    const s10 = { node: 'rep', role: 'human', input: [['Record', rec], ['Draft', d.subject]] };
    steps.push(s10);
    const failed = rules.fail === 'task';
    if (failed) {
      s10.status = 'failed';
      s10.output = [['Error', 'HubSpot did not save the task (simulated)']];
    } else {
      s10.status = 'waiting';
      s10.output = [['Task', `Review the reply to ${lead.company}`], ['Assigned to', "The lead's rep"]];
      s10.decide = { prompt: 'You are the rep. Nothing reaches the prospect until you approve.',
        options: [['Approve and send', 'Rep approved and sent the reply (simulated)'], ['Reject the draft', 'Rep rejected the draft; owner follows up']] };
    }
    steps.push({ node: 'if3', role: 'branch', taken: failed ? 'false' : 'true', paths: [['true', 'Yes'], ['false', 'Failed']],
      why: failed ? 'The task was not saved' : 'The task was saved' });
    if (failed) {
      steps.push(log('log12', 'Failed: rep task not saved', `The rep task for ${rec} was not saved, so the draft is not waiting for anyone. Open the run to retry.`));
      return { rec, steps, outcome: { kind: 'error', title: 'Failed, owners alerted', text: 'The rep task did not save. Instead of a lead silently waiting, the failure was logged and the owners channel was alerted.' } };
    }
    steps.push(log('log11', 'Draft waiting for rep'));
    return { rec, steps, outcome: { kind: 'person', title: 'Draft waiting for the rep', text: `A ${j.verdict === 'fit' ? 'next-steps' : 'polite decline'} draft is ready. It goes nowhere until the rep approves it.` } };
  }

  /* ---------- the canvas ---------- */
  const NODES = [
    { id: 't', kind: 'trigger', col: 0, icon: 'inbox', label: 'New inbound lead', sub: 'HubSpot: new lead', tl: 'New inbound lead arrives', n: 1, app: 'HubSpot', act: 'New lead', note: 'Fires when a new lead is created in HubSpot, for example from a website form.' },
    { id: 'ra', kind: 'agent', tone: 'ai', col: 1, icon: 'bot', label: 'Look up the company', sub: 'Agent: web research', tl: 'Agent: look up the company', n: 2, app: 'Zapier Agents', act: 'Agent step', note: 'Searches the web for what the company does and its size. Returns summary, size, sources and found yes or no.' },
    { id: 'ra_m', kind: 'sub', tone: 'ai', parent: 'ra', icon: 'cpu', label: 'Model', sub: 'Simulated', note: 'Stands in for the language model. Fixed scoring rules, so the same input always gives the same result. No AI call is made.' },
    { id: 'ra_t', kind: 'sub', tone: 'ai', parent: 'ra', icon: 'search', label: 'Web search', sub: 'Simulated', note: 'Stands in for the web search tool. It returns made-up sources under the reserved .example domain; nothing is fetched.' },
    { id: 'if1', kind: 'if', col: 3, icon: 'split', label: 'Any research found?', sub: 'If', note: 'True when the research agent found sources. False stops the lead here: no verdict, no draft.' },
    { id: 'flag', kind: 'node', col: 4, row: 'low', icon: 'flag', label: 'Flag for manual research', sub: 'HubSpot: update lead', tl: 'Flag lead for manual research', n: 3, app: 'HubSpot', act: 'Update record', note: 'Marks the lead for a person to research. No verdict or draft is produced.' },
    logNode('log4', 5, 'low', 4),
    { id: 'fit', kind: 'agent', tone: 'ai', col: 4, icon: 'bot', label: 'Score fit against profile', sub: 'Agent: fit verdict', tl: 'Agent: score fit against profile', n: 5, app: 'Zapier Agents', act: 'Agent step', note: 'Reads only the research summary and your ideal customer profile. Returns verdict, confidence 0 to 100 and reasoning.' },
    { id: 'fit_m', kind: 'sub', tone: 'ai', parent: 'fit', icon: 'cpu', label: 'Model', sub: 'Simulated', note: 'Stands in for the language model with fixed scoring rules you can read in the node details.' },
    { id: 'save', kind: 'node', col: 6, icon: 'database', label: 'Save findings on the lead', sub: 'HubSpot: update lead', n: 6, app: 'HubSpot', act: 'Update record', note: 'Stores summary, sources, verdict, confidence and reasoning on the lead before any draft, as the audit trail.' },
    { id: 'if2', kind: 'if', col: 7, icon: 'split', label: 'Is the verdict clear?', sub: 'If: your threshold', note: 'True for fit or not a fit with confidence at or above your threshold. False for unsure or low confidence.' },
    { id: 'owner', kind: 'node', tone: 'hu', col: 8, row: 'low', icon: 'user', label: 'Owner decides on lead', sub: 'Task: waits for a person', tl: 'Owner task: decide on lead', n: 7, app: 'HubSpot', act: 'Create record', note: 'Creates a task for the lead owner linking the saved findings. The owner sets the verdict and writes the reply.' },
    logNode('log8', 9, 'low', 8),
    { id: 'draft', kind: 'agent', tone: 'ai', col: 8, icon: 'bot', label: 'Write reply draft', sub: 'Agent: drafts only', tl: 'Agent: write reply draft', n: 9, app: 'Zapier Agents', act: 'Agent step', note: 'Fit: proposes next steps toward a call. Not a fit: a polite, helpful note. Returns subject and body and never sends.' },
    { id: 'draft_m', kind: 'sub', tone: 'ai', parent: 'draft', icon: 'cpu', label: 'Model', sub: 'Simulated', note: 'Stands in for the language model with a fixed reply text that only fills in the names.' },
    { id: 'rep', kind: 'node', tone: 'hu', col: 10, icon: 'user', label: 'Rep approves the draft', sub: 'Task: waits for a person', tl: 'Rep task with draft reply', n: 10, app: 'HubSpot', act: 'Create record', note: "Assigns the draft to the lead's rep as a task. The rep edits, approves and sends it from HubSpot." },
    { id: 'if3', kind: 'if', col: 11, icon: 'split', label: 'Task saved?', sub: 'If', tl: 'Succeeded?', note: 'True when the rep task was saved. False alerts the owners instead of leaving the lead waiting silently.' },
    logNode('log11', 12, 'main', 11),
    logNode('log12', 12, 'low', 12),
  ];
  const EDGES = [['t', 'main', 'ra'], ['ra', 'main', 'if1'], ['if1', 'true', 'fit'], ['if1', 'false', 'flag'], ['flag', 'main', 'log4'],
    ['fit', 'main', 'save'], ['save', 'main', 'if2'], ['if2', 'true', 'draft'], ['if2', 'false', 'owner'], ['owner', 'main', 'log8'],
    ['draft', 'main', 'rep'], ['rep', 'main', 'if3'], ['if3', 'true', 'log11'], ['if3', 'false', 'log12']];
  const STICKIES = [
    { x: 20, w: 340, title: 'Research first, then judge', text: 'No sources means no verdict and no draft: the lead goes to a person.' },
    { x: 744, w: 250, title: 'Your threshold decides', text: 'Unsure verdicts, or confidence below 70, go to the lead owner instead of getting a draft.' },
    { x: 1174, w: 300, title: 'A person sends every reply', text: 'The run stops at the rep task. Nothing is sent by the workflow.' },
  ];

  window.WorkflowDemo.start({
    slug: 'inbound-lead-qualifier',
    recordLabel: 'Lead',
    recordNoun: 'the lead',
    decideNote: 'In the template the person does this in HubSpot, and the decision is saved on the task.',
    nodes: NODES, edges: EDGES, stickies: STICKIES, scenarios: SCENARIOS,
    run(sc) {
      const s0 = SAMPLES.find((x) => x.id === sc.lead);
      const lead = { ...s0, domain: slugOf(s0.company) + '.example' };
      const res = simulate(lead, { ...RULES, fail: sc.fail });
      return { ...res, record: `${lead.company} · ${lead.industry} · ${SIZE_LABEL[lead.size]} employees · “${lead.message}”` };
    },
  });
})();
