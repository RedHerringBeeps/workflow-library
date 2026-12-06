/* Stripe to NetSuite Invoice Sync: demo data for the shared engine in canvas.js.
 *
 * This file supplies only the canvas (nodes, edges, sticky notes), the scenarios and run(), which
 * turns a scenario into steps. Rules: docs/demo-style-guide.md. No eval, no new Function, no
 * string timers, no HTML strings, no network: plain values in, plain values out.
 *
 * The canvas shows the invoice intake zap end to end, with the invoice and payment sub-Zap it
 * calls laid out inline. The daily reconciliation zap is a separate workflow and appears as a
 * sticky note.
 */
(() => {
  'use strict';
  const { logNode, logStep, listText } = window.WorkflowDemo;
  const WORKFLOW = 'Stripe to NetSuite Invoice Sync';
  const SUB = ' of the invoice and payment sub-Zap';

  /* ---------- fixed choices ---------- */
  const SCENARIOS = [
    { id: 'new', title: 'New customer', sub: 'Clean name, posts', inv: 'brightwater', fail: 'none' },
    { id: 'unclear', title: 'Unclear name', sub: 'No person named', inv: 'northfold', fail: 'none' },
    { id: 'known', title: 'Known customer', sub: 'Already in NetSuite', inv: 'tidewell', fail: 'none' },
    { id: 'breaks', title: 'Something breaks', sub: 'NetSuite rejects invoice', inv: 'quillon', fail: 'post' },
  ];

  /* The settings table finance edits: tax code and rate by billing country (all made up). */
  const SETTINGS = {
    Spain: { code: 'ES-VAT-21', rate: 0.21 },
    Germany: { code: 'DE-VAT-19', rate: 0.19 },
    'United Kingdom': { code: 'GB-VAT-20', rate: 0.20 },
  };

  /* Fictional invoices. "gross" is the Stripe total including tax; "discount" is net of tax. */
  const SAMPLES = [
    { id: 'brightwater', company: 'Brightwater Ceramics', billingName: 'MS ELENA VARGAS-ORTIZ (Brightwater Ceramics)', cus: 'cus_ex_brightwater',
      onFile: null, country: 'Spain', currency: 'EUR', plan: 'Studio plan, annual', item: 'Item 310', gross: 1452, discount: 0,
      period: '2026-12-01 to 2027-11-30', month: '2026-12' },
    { id: 'northfold', company: 'Northfold Supply', billingName: 'Accounts Payable Dept.', cus: 'cus_ex_northfold',
      onFile: null, country: 'Germany', currency: 'EUR', plan: 'Team plan, monthly', item: 'Item 120', gross: 357, discount: 0,
      period: '2026-12-01 to 2026-12-31', month: '2026-12' },
    { id: 'tidewell', company: 'Tidewell Logistics', billingName: 'Priya Natarajan', cus: 'cus_ex_tidewell',
      onFile: 'Customer 4417', country: 'United Kingdom', currency: 'GBP', plan: 'Fleet plan, annual', item: 'Item 450', gross: 2160, discount: 200,
      period: '2026-12-01 to 2027-11-30', month: '2026-12' },
    { id: 'quillon', company: 'Quillon Analytics', billingName: 'Jonas Brandt', cus: 'cus_ex_quillon',
      onFile: 'Customer 3920', country: 'Germany', currency: 'EUR', plan: 'Team plan, monthly', item: 'Item 120', gross: 595, discount: 0,
      period: '2026-12-01 to 2026-12-31', month: '2026-12' },
  ];

  /* ---------- the simulation (pure: values in, steps out) ---------- */
  let seq = 1040;

  const round2 = (v) => Math.round(v * 100) / 100;
  const money = (v, cur) => {
    const [i, d] = Math.abs(v).toFixed(2).split('.');
    return (v < 0 ? '−' : '') + i.replace(/\B(?=(\d{3})+(?!\d))/g, ',') + '.' + d + ' ' + cur;
  };

  /* Simulated AI name step: fixed, readable rules instead of a model call. */
  const TITLES = ['mr', 'mrs', 'ms', 'mx', 'dr'];
  const TEAM_WORDS = ['accounts', 'payable', 'billing', 'dept', 'department', 'team', 'finance', 'office', 'admin', 'invoices'];
  const cap = (w) => w.split('-').map((p) => p.charAt(0).toUpperCase() + p.slice(1).toLowerCase()).join('-');

  function cleanName(raw) {
    const hadBrackets = /\(.*?\)/.test(raw);
    const words = raw.replace(/\(.*?\)/g, ' ').replace(/[.,]/g, ' ').split(/\s+/).filter(Boolean);
    const titles = words.filter((w) => TITLES.includes(w.toLowerCase()));
    const kept = words.filter((w) => !TITLES.includes(w.toLowerCase()));
    const team = kept.filter((w) => TEAM_WORDS.includes(w.toLowerCase()));
    const found = kept.length >= 2 && team.length === 0;
    const checks = [];
    if (titles.length || hadBrackets) {
      checks.push([true, `Removed ${listText(titles.map((t) => `the title "${t}"`).concat(hadBrackets ? ['the company in brackets'] : []))}`, 0]);
    }
    checks.push([kept.length >= 2, `${kept.length} name word${kept.length === 1 ? '' : 's'} left; a first and last name need at least 2`, 0]);
    checks.push([team.length === 0, team.length ? `Words that name a team, not a person: ${team.map((w) => w.toLowerCase()).join(', ')}` : 'No team or department words', 0]);
    if (found) checks.push([true, 'Capitals fixed, so the name reads the way NetSuite stores it', 0]);
    return { found, first: found ? cap(kept[0]) : '', last: found ? kept.slice(1).map(cap).join(' ') : '', checks };
  }

  /* The invoice lines the sub-Zap's code step builds from the settings table. */
  function buildLines(inv) {
    const set = SETTINGS[inv.country];
    const net = round2(inv.gross / (1 + set.rate));
    const tax = round2(inv.gross - net);
    const itemNet = round2(net + inv.discount);
    const lines = [`${inv.item} · ${inv.plan} · ${money(itemNet, inv.currency)}`];
    if (inv.discount) lines.push(`Discount line · ${money(-inv.discount, inv.currency)}`);
    lines.push(`Tax ${set.code} at ${Math.round(set.rate * 100)}% · ${money(tax, inv.currency)}`);
    const checks = [
      [true, `Billing country ${inv.country} uses tax code ${set.code} at ${Math.round(set.rate * 100)}% (settings table)`, 0],
      [true, `Net of tax: ${money(inv.gross, inv.currency)} total less ${money(tax, inv.currency)} tax is ${money(net, inv.currency)}`, 0],
      [true, inv.discount ? `Stripe applied a discount, so a discount line of ${money(-inv.discount, inv.currency)} is added` : 'No discount on the invoice, so no discount line', 0],
    ];
    return { set, net, tax, lines, checks };
  }

  function simulate(inv, fail) {
    const n = ++seq;
    const rec = 'INV-' + n;
    const ids = { inv: 'in_ex' + n, pay: 'py_ex' + n, nsInv: 'Invoice ' + (n + 7000), nsPay: 'Payment ' + (n + 8000) };
    const log = (node, outcome, alert) => logStep({ node, workflow: WORKFLOW, rec, outcome, alert });
    const total = money(inv.gross, inv.currency);
    const steps = [];

    steps.push({ node: 't', role: 'trigger', status: 'done',
      input: [['Source', 'Stripe: invoice finalized (made up)']],
      output: [['Record', rec], ['Stripe invoice', ids.inv], ['Company', inv.company], ['Billing name', inv.billingName],
        ['Plan', inv.plan], ['Total', total], ['Service period', inv.period], ['Billing month', inv.month]] });

    steps.push({ node: 'find', role: 'step', status: 'done',
      input: [['Stripe customer', inv.cus], ['Company', inv.company]],
      output: [['Request queue', 'Waited its turn, so NetSuite is not flooded'],
        ['NetSuite customer', inv.onFile ? `${inv.onFile} · ${inv.company}` : 'Not found'],
        ['Billing country', `${inv.country} (from the Stripe charge)`]] });

    const isNew = !inv.onFile;
    steps.push({ node: 'if1', role: 'branch', taken: isNew ? 'true' : 'false', paths: [['false', 'Found: customer on file'], ['true', 'Not found: new customer']],
      why: isNew ? 'No NetSuite customer carries this Stripe customer ID' : `NetSuite already has ${inv.onFile} for this Stripe customer` });

    let customer = inv.onFile;
    if (isNew) {
      const nm = cleanName(inv.billingName);
      steps.push({ node: 'ai', role: 'ai', status: 'done',
        input: [['Billing name (free text)', inv.billingName]],
        output: [['First name', nm.first || '(empty)'], ['Last name', nm.last || '(empty)'], ['Name found', nm.found ? 'Yes' : 'No']],
        checks: { title: 'Rules used (simulated, in place of the AI step)', items: nm.checks } });
      steps.push({ node: 'if2', role: 'branch', taken: nm.found ? 'true' : 'false', paths: [['false', 'Invalid or unsure'], ['true', 'Valid']],
        why: nm.found ? 'Name found is yes and both name fields are filled' : 'Name found is no and both name fields are empty' });

      if (!nm.found) {
        steps.push({ node: 'q1', role: 'human', status: 'waiting', focus: true,
          input: [['Record', rec], ['Stripe invoice', ids.inv], ['Raw name', inv.billingName]],
          output: [['Exception queue row', `Name unclear · ${ids.inv}`], ['Reason', 'The name step found no person in the billing name'], ['Posted to NetSuite', 'No: nothing was posted']],
          decide: { prompt: 'You are on the finance team. Fix the name in the queue row, then rerun the invoice.',
            options: [['Enter the name and rerun', 'Name entered; the rerun posts once, keyed to the Stripe invoice ID'],
              ['Use the company name', 'Customer to be created under the company name on rerun']] } });
        steps.push(log('log7', 'Needs review: name unclear'));
        return { rec, steps, outcome: { kind: 'person', title: 'Waiting in the exception queue', text: 'The name step found no person in the billing name, so nothing was posted. Finance fixes the name and reruns; the Stripe ID prevents a double posting.' } };
      }

      customer = 'Customer ' + (n + 4000);
      steps.push({ node: 'addc', role: 'step', status: 'done',
        input: [['First name', nm.first], ['Last name', nm.last], ['Company', inv.company], ['Country', inv.country], ['External ID', inv.cus]],
        output: [['NetSuite customer', `${customer} · ${inv.company}`], ['Saved', 'Yes, so the run calls the posting sub-Zap']] });
    } else {
      steps.push({ node: 'found', role: 'step', status: 'done',
        input: [['NetSuite customer', `${inv.onFile} · ${inv.company}`]],
        output: [['Calls', 'Invoice and payment sub-Zap'], ['Passes', ['Matched customer', 'Invoice details', `Billing country: ${inv.country}`]]] });
    }

    const L = buildLines(inv);
    steps.push({ node: 'lines', role: 'step', status: 'done',
      input: [['Customer', customer], ['Billing country', inv.country], ['Total from Stripe', total]],
      output: [['Settings row', `${inv.country}: ${L.set.code}, ${Math.round(L.set.rate * 100)}%`], ['Invoice lines', L.lines]],
      checks: { title: 'Rules applied (settings table and code)', items: L.checks } });

    const post = { node: 'post', role: 'step', input: [['Customer', customer], ['Lines', String(L.lines.length)], ['External ID', ids.inv]] };
    steps.push(post);
    const failed = fail === 'post';
    if (failed) {
      post.status = 'failed';
      post.output = [['Error', `NetSuite rejected the invoice: tax code ${L.set.code} is inactive (simulated)`], ['Posted', 'No']];
    } else {
      post.status = 'done';
      post.output = [['NetSuite invoice', ids.nsInv], ['External ID', ids.inv], ['Duplicate check', 'External ID is new, so exactly one invoice exists']];
    }
    steps.push({ node: 'if3', role: 'branch', taken: failed ? 'false' : 'true', paths: [['true', 'Yes'], ['false', 'Failed']],
      why: failed ? 'NetSuite returned an error instead of an invoice' : `NetSuite returned ${ids.nsInv}` });

    if (failed) {
      steps.push({ node: 'q2', role: 'human', status: 'waiting',
        input: [['Record', rec], ['Stripe invoice', ids.inv], ['NetSuite error', `Tax code ${L.set.code} is inactive`]],
        output: [['Exception queue row', `NetSuite error · ${ids.inv}`], ['Reason', 'Invoice rejected by NetSuite'], ['Posted to NetSuite', 'No']],
        decide: { prompt: 'You are on the finance team. Fix the cause, then rerun; the external ID stops a duplicate.',
          options: [['Fix the tax code and rerun', 'Settings table updated; the rerun posts once under the same external ID'],
            ['Hold the invoice', 'Invoice held in the queue with a note for the controller']] } });
      steps.push(log('logB', 'Failed: NetSuite rejected invoice', `NetSuite rejected ${ids.inv} for ${rec}: tax code ${L.set.code} is inactive. It is in the exception queue; fix the setting and rerun.`));
      return { rec, steps, outcome: { kind: 'error', title: 'Failed, owners alerted', text: 'NetSuite rejected the invoice. It went to the exception queue with the error, the owners channel was alerted, and a rerun after the fix cannot duplicate it.' } };
    }

    steps.push({ node: 'pay', role: 'step', status: 'done',
      input: [['Stripe payment', ids.pay], ['Amount', total], ['Apply to', ids.nsInv]],
      output: [['NetSuite payment', ids.nsPay], ['External ID', ids.pay], ['Invoice status', 'Paid in full']] });

    steps.push({ node: 'ledger', role: 'step', status: 'done', focus: true,
      input: [['Record', rec]],
      output: [['Ledger row', [`Stripe: ${ids.inv} · ${ids.pay}`, `NetSuite: ${ids.nsInv} · ${ids.nsPay}`, `Amount: ${total}`, `Tax: ${L.set.code}`]]] });

    steps.push(log('log12', isNew ? 'Posted: new customer, invoice and payment' : 'Posted: invoice and payment'));
    if (isNew) {
      return { rec, steps, outcome: { kind: 'ok', title: 'Posted with a new customer', text: 'The name was cleaned and checked, the customer added, and the invoice and payment posted once under their Stripe IDs. The ledger row traces both.' } };
    }
    return { rec, steps, outcome: { kind: 'ok', title: 'Posted to the existing customer', text: 'The customer was already on file, so the name step was skipped. Tax and discount lines came from the settings table, and the ledger records both IDs.' } };
  }

  /* ---------- the canvas ---------- */
  const NODES = [
    { id: 't', kind: 'trigger', col: 0, icon: 'receipt', label: 'Invoice finalized', sub: 'Stripe: invoice finalized', tl: 'Stripe invoice finalized', n: 1, app: 'Stripe', act: 'New invoice', note: 'Fires when Stripe finalizes an invoice. A formatter step then shapes the service period, billing month and currency code for NetSuite (step 2).' },
    { id: 'find', kind: 'node', col: 1, icon: 'search', label: 'Find the customer', sub: 'NetSuite: find record', tl: 'Look up customer record', n: 4, app: 'NetSuite', act: 'Find record', note: 'Waits in one request queue first so NetSuite is never flooded (step 3), then looks up the customer and reads the billing country from the Stripe charge (step 5).' },
    { id: 'if1', kind: 'if', col: 2, icon: 'split', label: 'New customer?', sub: 'If: customer on file', tl: 'Customer on file?', note: 'True when NetSuite has no customer for this invoice, so a new one is needed. False uses the customer on file.' },
    { id: 'found', kind: 'node', col: 3, row: 'low', icon: 'link', label: 'Use matched customer', sub: 'Sub-Zap: call posting', tl: 'Run invoice and payment sub-Zap', n: 21, app: 'Sub-Zap', act: 'Call sub-Zap', note: 'The customer is already in NetSuite, so the name step is skipped and the same posting sub-Zap runs with the matched customer.' },
    { id: 'ai', kind: 'agent', tone: 'ai', col: 3, icon: 'bot', label: 'Split and clean name', sub: 'AI: first and last name', tl: 'AI: split and clean name', n: 8, app: 'AI by Zapier', act: 'AI prompt', note: 'Splits the free-text billing name into first and last name, with a name-found flag, as structured output.' },
    { id: 'ai_m', kind: 'sub', tone: 'ai', parent: 'ai', icon: 'cpu', label: 'Model', sub: 'Simulated', note: 'Stands in for the AI model with fixed rules you can read in the node details, so the same name always gives the same result. No AI call is made.' },
    { id: 'if2', kind: 'if', col: 5, icon: 'split', label: 'Is the name valid?', sub: 'If: name found, both filled', tl: 'Valid output?', note: 'True when a name was found and both fields are filled. Anything invalid or unsure goes to a person instead of NetSuite.' },
    { id: 'q1', kind: 'node', tone: 'hu', col: 6, row: 'low', icon: 'user', label: 'Finance fixes the name', sub: 'Task: waits for a person', tl: 'Send to exception queue', n: 18, app: 'Zapier Tables', act: 'Create record', note: 'Stores the Stripe invoice ID, the reason and the raw name in the exception queue. A person fixes the name and reruns.' },
    logNode('log7', 7, 'low', 19),
    { id: 'addc', kind: 'node', col: 6, icon: 'database', label: 'Add the new customer', sub: 'NetSuite: create customer', n: 11, app: 'NetSuite', act: 'Create or update record', note: 'Creates the customer with the cleaned name, then calls the posting sub-Zap (step 14). If NetSuite refuses, the run goes to the exception queue and alert instead (step 12).' },
    { id: 'lines', kind: 'node', col: 7, icon: 'table', label: 'Build lines with tax', sub: 'Tables + Code: invoice lines', tl: 'Look up tax settings and build lines', n: '2 and 3' + SUB, app: 'Zapier Tables, Code', act: 'Find record, run code', note: 'Reads the item, tax code and rate from the settings table finance edits, then builds net-of-tax lines and a discount line only when needed.' },
    { id: 'post', kind: 'node', col: 8, icon: 'receipt', label: 'Post invoice to NetSuite', sub: 'NetSuite: create invoice', n: '4' + SUB, app: 'NetSuite', act: 'Create or update record', note: 'Posts one or two lines in a single step. The Stripe invoice ID becomes the external ID, so a rerun cannot create a duplicate.' },
    { id: 'if3', kind: 'if', col: 9, icon: 'split', label: 'Invoice posted?', sub: 'If', tl: 'Succeeded?', note: 'True when NetSuite returns the invoice. False sends the NetSuite error to the exception queue and alerts the owners.' },
    { id: 'q2', kind: 'node', tone: 'hu', col: 10, row: 'low', icon: 'user', label: 'Finance resolves the error', sub: 'Task: waits for a person', tl: 'Send to exception queue', n: '15' + SUB, app: 'Zapier Tables', act: 'Create record', note: 'Stores the Stripe IDs and the NetSuite error. A person fixes the cause and reruns; external IDs prevent duplicates.' },
    logNode('logB', 11, 'low', '16' + SUB),
    { id: 'pay', kind: 'node', col: 10, icon: 'card', label: 'Record the payment', sub: 'NetSuite: apply payment', tl: 'Record payment against invoice', n: '7' + SUB, app: 'NetSuite', act: 'Create or update record', note: 'Applies the Stripe payment to the posted invoice, keyed to the Stripe payment ID. A refusal goes to the same queue and alert (step 8).' },
    { id: 'ledger', kind: 'node', col: 11, icon: 'table', label: 'Add sync ledger row', sub: 'Tables: create record', tl: 'Add row to sync ledger', n: '10' + SUB, app: 'Zapier Tables', act: 'Create record', note: 'Records the Stripe and NetSuite invoice and payment IDs, amount, tax treatment and time, so any entry traces back to its source.' },
    { ...logNode('log12', 12, 'main', '11' + SUB), tl: 'Hand results back and log', note: 'Hands the NetSuite IDs back to the intake run, and the shared building block writes one audit row. No alert on success.' },
  ];
  const EDGES = [['t', 'main', 'find'], ['find', 'main', 'if1'], ['if1', 'true', 'ai'], ['if1', 'false', 'found'], ['found', 'main', 'lines'],
    ['ai', 'main', 'if2'], ['if2', 'true', 'addc'], ['if2', 'false', 'q1'], ['q1', 'main', 'log7'],
    ['addc', 'main', 'lines'], ['lines', 'main', 'post'], ['post', 'main', 'if3'], ['if3', 'true', 'pay'], ['if3', 'false', 'q2'], ['q2', 'main', 'logB'],
    ['pay', 'main', 'ledger'], ['ledger', 'main', 'log12']];
  const STICKIES = [
    { x: 400, w: 330, title: 'Unclear names wait for a person', text: 'The name step must find a real person. Anything unsure goes to the exception queue, never into NetSuite.' },
    { x: 860, w: 320, title: 'Stripe IDs block double posting', text: 'Invoice and payment carry their Stripe IDs as NetSuite external IDs, so a fix and rerun never duplicates.' },
    { x: 1210, w: 330, title: 'Checked again every morning', text: 'A separate daily reconciliation compares Stripe with NetSuite and sends any gap to the exception queue.' },
  ];

  window.WorkflowDemo.start({
    slug: 'stripe-netsuite-invoice-sync',
    recordLabel: 'Invoice',
    recordNoun: 'the invoice',
    decideNote: 'In the template the person works the row in the exception queue table, then reruns the invoice.',
    nodes: NODES, edges: EDGES, stickies: STICKIES, scenarios: SCENARIOS,
    run(sc) {
      const inv = SAMPLES.find((x) => x.id === sc.inv);
      const res = simulate(inv, sc.fail);
      return { ...res, record: `${inv.company} · ${inv.country} · ${money(inv.gross, inv.currency)} · ${inv.plan} · billing name “${inv.billingName}”` };
    },
  });
})();
