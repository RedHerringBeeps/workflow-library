/* Partner Inbox Agent: demo data for the shared engine in canvas.js.
 *
 * This file supplies only the canvas (nodes, edges, sticky notes), the scenarios and run(), which
 * turns a scenario into steps. Rules: docs/demo-style-guide.md. No eval, no new Function, no
 * string timers, no HTML strings, no network: plain values in, plain values out.
 *
 * It shows the template's main workflow, "Draft replies", end to end. The follow-on workflow,
 * "Learn from edits", is described in a sticky note.
 */
(() => {
  'use strict';
  const { logNode, logStep, slugOf, listText } = window.WorkflowDemo;
  const WORKFLOW = 'Partner Inbox Agent';

  /* ---------- fixed choices ---------- */
  const TEAM_DOMAIN = 'team.example';
  const MIN_BODY = 40;
  const SCENARIOS = [
    { id: 'payment', title: 'Payment question', sub: 'Asks about a payout', mail: 'mira', fail: 'none' },
    { id: 'unclear', title: 'No answer fits', sub: 'Not in knowledge base', mail: 'theo', fail: 'none' },
    { id: 'internal', title: 'Internal note', sub: 'From a colleague', mail: 'dana', fail: 'none' },
    { id: 'breaks', title: 'Something breaks', sub: 'Draft fails to save', mail: 'mira', fail: 'draft' },
  ];

  /* The simulated knowledge base (a Google Doc in the template). Made-up answers. */
  const KB = [
    { id: 'payout', title: 'Payout schedule', category: 'Payments', keys: ['payout', 'paid', 'pending', 'commission', 'commissions', 'invoice'],
      answer: 'Commissions are confirmed 30 days after each sale and paid on the 15th of the following month. No invoice is needed: the statement in the partner portal serves as one.' },
    { id: 'links', title: 'Tracking links', category: 'Tracking', keys: ['link', 'links', 'tracking', 'clicks', 'click'],
      answer: 'New tracking links are made in the partner portal under Links. Clicks appear in reports within an hour.' },
    { id: 'terms', title: 'Commission terms', category: 'Terms', keys: ['terms', 'contract', 'rate', 'agreement'],
      answer: 'Rates and terms are set in your partner agreement. Changes are agreed with your partner manager in writing.' },
  ];
  const ALLOWED = ['Payments', 'Tracking', 'Terms'];

  /* Fictional emails. Partner web addresses use the reserved .example domain. */
  const SAMPLES = [
    { id: 'mira', name: 'Mira Okafor', company: 'Brightfold Media', subject: 'When is the March payout?',
      body: 'Hi team, our March commissions still show as pending. When will they be paid, and do you need an invoice from us?' },
    { id: 'theo', name: 'Theo Lindqvist', company: 'Lark and Loom Journal', subject: 'Moving our site next month',
      body: 'Hello, we are moving our blog to a new platform next month and want to make sure nothing goes wrong on our side. Who should we talk to?' },
    { id: 'dana', name: 'Dana Ruiz', company: 'Your finance team', internal: true, subject: 'Payout run moves to Friday',
      body: 'Heads up for the partner inbox: this month the payout run moves to Friday the 16th.' },
  ];

  /* ---------- the simulation (pure: values in, steps out) ---------- */
  let seq = 1040;

  function route(mail) {
    if (mail.domain === TEAM_DOMAIN) return { fresh: false, kind: 'Internal mail', label: 'Partners/Internal', why: `The sender is on your own domain (${TEAM_DOMAIN}), so it is internal mail` };
    if (/^re:/i.test(mail.subject)) return { fresh: false, kind: 'Thread reply', label: 'Partners/Thread reply', why: 'The subject starts with Re:, so it is a reply in an existing thread' };
    if (mail.automated) return { fresh: false, kind: 'Automated notice', label: 'Partners/Automated', why: 'The sender is an automated address, so it is a notification' };
    if (mail.body.length < MIN_BODY) return { fresh: false, kind: 'Too short', label: 'Partners/Manual review', why: `The body is under ${MIN_BODY} characters, too short to answer` };
    return { fresh: true, kind: 'Fresh partner email', why: `From a partner domain, a new thread, not automated, and ${mail.body.length} characters long` };
  }

  /* Stands in for the AI step: count each knowledge-base entry's keywords in the email. */
  function sortAndDraft(mail) {
    const words = (mail.subject + ' ' + mail.body).toLowerCase().match(/[a-z]+/g) || [];
    const scored = KB.map((e) => ({ e, hits: e.keys.filter((k) => words.includes(k)) }));
    const checks = scored.map(({ e, hits }) => [hits.length > 0,
      hits.length ? `${e.title}: ${hits.length} matching words (${listText(hits)})` : `${e.title}: no matching words`, 0]);
    const best = scored.reduce((a, b) => (b.hits.length > a.hits.length ? b : a));
    if (!best.hits.length) return { category: 'Unsure', entry: null, reply: '', checks };
    const first = mail.name.split(' ')[0];
    const reply = {
      subject: 'Re: ' + mail.subject,
      body: `Hi ${first},\n\nThanks for checking in. ${best.e.answer}\n\n[Partner manager checks the details]\n\nBest regards,\n[Partner manager]`,
    };
    return { category: best.e.category, entry: best.e, reply, checks };
  }

  function codeCheck(ai) {
    const items = [
      [true, 'The AI step ran without an error', 0],
      [ALLOWED.includes(ai.category), `Category "${ai.category}" is ${ALLOWED.includes(ai.category) ? '' : 'not '}on the allowed list (${listText(ALLOWED)})`, 0],
      [Boolean(ai.reply), ai.reply ? 'The reply has text' : 'The reply is empty', 0],
    ];
    const valid = items.every(([ok]) => ok);
    return { valid, items, label: valid ? 'Partners/' + ai.category : 'Partners/Manual review' };
  }

  function simulate(mail, fail) {
    const rec = 'MSG-' + (++seq);
    const log = (node, outcome, alert, shared) => ({ ...logStep({ node, workflow: WORKFLOW, rec, outcome, alert }), ...(shared ? { shared } : {}) });
    const steps = [];
    steps.push({ node: 't', role: 'trigger', status: 'done',
      input: [['Inbox', 'Partner inbox, unread mail (made up)']],
      output: [['Message ID', rec], ['From', `${mail.name}, ${mail.company} (${mail.domain})`], ['Subject', mail.subject], ['Body', mail.body]] });
    steps.push({ node: 'seen', role: 'step', status: 'done',
      input: [['Message ID', rec]], output: [['In the run log', 'No: first time seen'], ['Continue', 'Yes']] });

    const r = route(mail);
    steps.push({ node: 'kind', role: 'branch', taken: r.fresh ? 'true' : 'false',
      paths: [['false', 'Internal, reply or automated'], ['true', 'Fresh email with content']], why: r.why });

    if (!r.fresh) {
      steps.push({ node: 'skip', role: 'step', status: 'done', focus: true,
        input: [['Message ID', rec], ['Kind', r.kind]], output: [['Label', r.label], ['AI call', 'None'], ['Draft', 'None']] });
      steps.push(log('log_skip', 'Internal mail labelled and skipped', null, 'Shared workflow'));
      return { rec, steps, outcome: { kind: 'ok', title: 'Labelled, no draft needed', text: 'Mail from your own team needs no partner reply, so it got a label and never reached the AI. Nothing was drafted or sent.' } };
    }

    const ai = sortAndDraft(mail);
    steps.push({ node: 'ai', role: 'ai', status: 'done',
      input: [['Subject', mail.subject], ['Body', mail.body], ['Knowledge base', listText(KB.map((e) => e.title))]],
      output: [['Category', ai.category], ['Knowledge-base entry', ai.entry ? ai.entry.title : '(none)'], ['Reply', ai.reply ? ai.reply.subject : '(empty)']],
      checks: { title: 'Reasoning (simulated rules: knowledge-base words found in the email)', items: ai.checks },
      ...(ai.reply ? { message: { label: 'Reply text from the AI step · simulated · not sent', ...ai.reply } } : {}) });

    const c = codeCheck(ai);
    steps.push({ node: 'code', role: 'step', status: 'done',
      input: [['Category', ai.category], ['Reply', ai.reply ? 'Has text' : 'Empty']],
      output: [['Valid', c.valid ? 'Yes' : 'No'], ['Gmail label', c.label]],
      checks: { title: 'Checks in code', items: c.items } });
    steps.push({ node: 'valid', role: 'branch', taken: c.valid ? 'true' : 'false', paths: [['false', 'Invalid or AI error'], ['true', 'Valid']],
      why: c.valid ? 'Every check passed' : 'Failed: ' + c.items.filter(([ok]) => !ok).map(([, text]) => text[0].toLowerCase() + text.slice(1)).join('; ') });

    if (!c.valid) {
      steps.push({ node: 'flag', role: 'human', status: 'waiting',
        input: [['Message ID', rec], ['Reason', 'No knowledge-base answer fits']],
        output: [['Label', c.label], ['Email', 'Left unread in the inbox'], ['Draft', 'None: a person writes the reply']],
        decide: { prompt: 'You are the partner manager. The email waits, unread, under Manual review.',
          options: [['Reply by hand', 'Partner manager replied by hand in the thread'], ['Leave for a rerun', 'Left unread, so the next run can try again']] } });
      steps.push(log('log_flag', 'AI check failed: flagged for manual reply'));
      return { rec, steps, outcome: { kind: 'manual', title: 'Flagged for a manual reply', text: 'No knowledge-base answer fit, so the code check stopped the draft. The email stays unread under Manual review for a person, and nothing is marked handled.' } };
    }

    const sd = { node: 'draft', role: 'human', input: [['Thread', mail.subject], ['Reply', ai.reply.subject]] };
    steps.push(sd);
    const failed = fail === 'draft';
    if (failed) {
      sd.status = 'failed';
      sd.output = [['Error', 'Gmail did not save the draft (simulated)']];
    } else {
      sd.status = 'waiting';
      sd.output = [['Draft', 'Saved, unsent, in the same thread'], ['For', 'The partner manager']];
      sd.message = { label: 'Draft in the Gmail thread · simulated · not sent', ...ai.reply };
      sd.decide = { prompt: 'You are the partner manager. Nothing reaches the partner until you send it.',
        options: [['Edit and send', 'Partner manager edited and sent the reply (simulated)'], ['Discard the draft', 'Partner manager discarded the draft and replies by hand']] };
    }
    steps.push({ node: 'saved', role: 'branch', taken: failed ? 'false' : 'true', paths: [['true', 'Yes'], ['false', 'Failed']],
      why: failed ? 'Gmail returned an error, so no draft is in the thread' : 'Gmail confirmed the draft' });

    if (failed) {
      steps.push(log('log_fail', 'Failed: draft not saved',
        `Gmail did not save the draft for ${rec} ("${mail.subject}" from ${mail.name}). The email is still unread in the inbox. Open the run to retry.`));
      return { rec, steps, outcome: { kind: 'error', title: 'Failed, owners alerted', text: 'Gmail did not save the draft. The email was not labelled or archived, so it stays unread, and the owners channel got the subject, sender and a run link.' } };
    }

    steps.push({ node: 'record', role: 'step', status: 'done',
      input: [['Message ID', rec]], output: [['Saved', ['Email', 'AI draft', `Category: ${ai.category}`, `Knowledge-base entry: ${ai.entry.title}`]]] });
    steps.push({ node: 'label', role: 'step', status: 'done', input: [['Message ID', rec]], output: [['Label added', c.label]] });
    steps.push({ node: 'archive', role: 'step', status: 'done', input: [['Message ID', rec]], output: [['Unread', 'Removed'], ['Inbox', 'Removed (archived)']] });
    steps.push(log('log_ok', 'Draft saved, waiting for partner manager', null, 'Shared workflow'));
    return { rec, steps, outcome: { kind: 'person', title: 'Draft waiting in the thread', text: `The reply is saved as an unsent draft in the partner's thread, labelled ${ai.category} and archived. Nothing reaches the partner until the partner manager sends it.` } };
  }

  /* ---------- the canvas ---------- */
  const NODES = [
    { id: 't', kind: 'trigger', col: 0, icon: 'inbox', label: 'New partner email', sub: 'Gmail: find email', n: 1, app: 'Gmail', act: 'Find email', note: 'Checks the partner inbox for unread messages on a schedule.' },
    { id: 'seen', kind: 'node', col: 1, icon: 'search', label: 'Skip if already handled', sub: 'Tables: find record', tl: 'Look up message ID', n: 2, app: 'Zapier Tables', act: 'Find record', note: 'Searches the run log for this message ID. If it is already there, the filter in template step 3 ends the run, so a rerun never drafts twice.' },
    { id: 'kind', kind: 'if', col: 2, icon: 'split', label: 'What kind of email?', sub: 'If: sender and thread', n: 4, app: 'Paths', act: 'Split into paths', note: 'True only for a fresh partner email with a body long enough to answer. Internal mail, thread replies and automated notices get a label instead.' },
    { id: 'skip', kind: 'node', col: 3, row: 'low', icon: 'tag', label: 'Label and skip', sub: 'Gmail: add label', n: 22, app: 'Gmail', act: 'Add label', note: 'Labels the email so the inbox shows it needs no AI draft. No AI call is made.' },
    { ...logNode('log_skip', 4, 'low'), note: 'Writes the outcome to the shared audit table, where every outcome of this template lands.' },
    { id: 'ai', kind: 'agent', tone: 'ai', col: 3, icon: 'bot', label: 'Sort, match and draft', sub: 'AI: category and reply', tl: 'AI: sort, find answer, draft', n: 6, app: 'AI by Zapier', act: 'AI prompt', note: 'Returns category, best knowledge-base entry and a reply as structured fields. Continues on error, so problems reach the code check.' },
    { id: 'ai_m', kind: 'sub', tone: 'ai', parent: 'ai', icon: 'cpu', label: 'Model', sub: 'Simulated', note: 'Stands in for the language model. A fixed keyword rule, so the same email always gives the same result. No AI call is made.' },
    { id: 'ai_kb', kind: 'sub', tone: 'ai', parent: 'ai', icon: 'book', label: 'Knowledge base', sub: 'Simulated', note: 'Stands in for the Google Doc of approved answers. Three made-up entries: payouts, tracking links and terms.' },
    { id: 'code', kind: 'node', col: 5, icon: 'shield', label: 'Check the AI output', sub: 'Code: run code', tl: 'Code: check output, pick label', n: 7, app: 'Code', act: 'Run code', note: 'Confirms the AI step ran, the category is allowed and the reply has text; then picks the Gmail label and formats the reply.' },
    { id: 'valid', kind: 'if', col: 6, icon: 'split', label: 'Valid output?', sub: 'If: code check', n: 8, app: 'Paths', act: 'Split into paths', note: 'True when every code check passed. False sends the email to a person instead of drafting or archiving it.' },
    { id: 'flag', kind: 'node', tone: 'hu', col: 7, row: 'low', icon: 'user', label: 'Flag for manual reply', sub: 'Task: waits for a person', n: 19, app: 'Gmail', act: 'Add label', note: 'Keeps the email unread in the inbox under a Manual review label, so a person answers it.' },
    logNode('log_flag', 8, 'low', 20),
    { id: 'draft', kind: 'node', tone: 'hu', col: 7, icon: 'user', label: 'Save reply as draft', sub: 'Task: waits for a person', n: 10, app: 'Gmail', act: 'Create draft reply', note: 'Adds the reply as an unsent draft in the same thread. The partner manager edits and sends it.' },
    { id: 'saved', kind: 'if', col: 8, icon: 'split', label: 'Draft saved?', sub: 'If', n: 11, app: 'Paths', act: 'Split into paths', note: 'True when Gmail confirmed the draft. False alerts the owners instead of leaving the email waiting silently.' },
    logNode('log_fail', 9, 'low', 17),
    { id: 'record', kind: 'node', col: 9, icon: 'database', label: 'Record the AI draft', sub: 'Tables: create record', n: 13, app: 'Zapier Tables', act: 'Create record', note: 'Keeps the email, draft and category, so the learning workflow can compare them with what was sent.' },
    { id: 'label', kind: 'node', col: 10, icon: 'tag', label: 'Label by category', sub: 'Gmail: add label', n: 14, app: 'Gmail', act: 'Add label', note: 'Applies the chosen label before archiving, so every email stays findable by what it needs.' },
    { id: 'archive', kind: 'node', col: 11, icon: 'check', label: 'Mark read and archive', sub: 'Gmail: remove label', n: 15, app: 'Gmail', act: 'Remove label', note: 'Clears unread and inbox once the draft and label are in place.' },
    { ...logNode('log_ok', 12, 'main'), note: 'Writes the outcome to the shared audit table, where every outcome of this template lands.' },
  ];
  const EDGES = [['t', 'main', 'seen'], ['seen', 'main', 'kind'], ['kind', 'true', 'ai'], ['kind', 'false', 'skip'], ['skip', 'main', 'log_skip'],
    ['ai', 'main', 'code'], ['code', 'main', 'valid'], ['valid', 'true', 'draft'], ['valid', 'false', 'flag'], ['flag', 'main', 'log_flag'],
    ['draft', 'main', 'saved'], ['saved', 'true', 'record'], ['saved', 'false', 'log_fail'], ['record', 'main', 'label'], ['label', 'main', 'archive'],
    ['archive', 'main', 'log_ok']];
  const STICKIES = [
    { x: 20, w: 330, title: 'Each email is handled once', text: 'The message ID is checked first, so reruns never draft a second reply. Only fresh partner emails reach the AI.' },
    { x: 616, w: 250, title: 'Code checks the AI first', text: 'A bad category or empty reply keeps the email unread for a person. Nothing is drafted or archived.' },
    { x: 880, w: 340, title: 'A person sends every reply', text: 'The AI only saves a draft in the thread. A separate workflow learns from the edits, with approval in Slack.' },
  ];

  window.WorkflowDemo.start({
    slug: 'partner-inbox-agent',
    recordLabel: 'Email',
    recordNoun: 'the email',
    decideNote: "In the template the person does this in Gmail, in the partner's own thread.",
    nodes: NODES, edges: EDGES, stickies: STICKIES, scenarios: SCENARIOS,
    run(sc) {
      const s0 = SAMPLES.find((x) => x.id === sc.mail);
      const mail = { ...s0, domain: s0.internal ? TEAM_DOMAIN : slugOf(s0.company) + '.example' };
      const res = simulate(mail, sc.fail);
      const short = mail.body.length > 50 ? mail.body.slice(0, mail.body.lastIndexOf(' ', 50)) + '…' : mail.body;
      return { ...res, record: `${mail.name} · ${mail.company} · “${mail.subject}” · “${short}”` };
    },
  });
})();
