/* Self-Learning IT Helpdesk: demo data for the shared engine in canvas.js.
 *
 * The canvas shows the template's "Solved ticket to article" workflow end to end. The "Chat to
 * request" workflow that comes before it is a sticky note. This file supplies only the canvas
 * (nodes, edges, sticky notes), the scenarios and run(), which turns a scenario into steps.
 * Rules: docs/demo-style-guide.md. No eval, no new Function, no string timers, no HTML strings,
 * no network: plain values in, plain values out.
 */
(() => {
  'use strict';
  const { logNode, logStep, slugOf, listText } = window.WorkflowDemo;
  const WORKFLOW = 'Self-Learning IT Helpdesk';

  /* ---------- fixed choices ---------- */
  const RULES = { threshold: 6, categories: ['Network', 'Accounts and access', 'Hardware', 'Software'] };
  const SCENARIOS = [
    { id: 'good', title: 'Clear fix', sub: 'Well-documented VPN fix', ticket: 'vpn', fail: 'none' },
    { id: 'review', title: 'Needs IT review', sub: 'Category not on list', ticket: 'badge', fail: 'none' },
    { id: 'thin', title: 'Thin write-up', sub: 'Notes too short', ticket: 'printer', fail: 'none' },
    { id: 'breaks', title: 'Something breaks', sub: 'Article fails to publish', ticket: 'vpn', fail: 'publish' },
  ];
  /* The simulated model picks a category from keywords. Facilities is a word it may write, but it
     is not on the fixed list, so the validity check catches it. */
  const CATEGORY_WORDS = [
    ['vpn', 'Network'], ['wifi', 'Network'], ['password', 'Accounts and access'], ['login', 'Accounts and access'],
    ['printer', 'Hardware'], ['laptop', 'Hardware'], ['install', 'Software'], ['badge', 'Facilities'], ['door', 'Facilities'],
  ];
  /* Existing knowledge-base articles the similar-article search can find. */
  const KB = [
    { title: 'Connect to the VPN from home', tags: ['vpn', 'remote'] },
    { title: 'Reset your password', tags: ['password', 'login'] },
    { title: 'Set up a docking station', tags: ['laptop', 'dock', 'monitor'] },
  ];
  const REVIEWER = 'Theo Brandt';

  /* Fictional resolved tickets. */
  const SAMPLES = [
    { id: 'vpn', summary: 'VPN drops after the laptop wakes from sleep', requester: 'Maya Ortiz', assignee: 'Jordan Vale',
      cause: 'Power saving turned the network adapter off during sleep.',
      steps: ['Open the network adapter settings', 'Turn off the option that lets the computer switch the adapter off', 'Reconnect the VPN and test one sleep and wake cycle'],
      verified: true, errorText: '', tags: ['vpn', 'laptop', 'sleep'] },
    { id: 'badge', summary: 'Badge reader at the third-floor door rejects badges', requester: 'Lena Fischer', assignee: 'Omar Haddad',
      cause: 'The reader lost its link to the door controller after a power cut.',
      steps: ['Power-cycle the reader', 'Pair it again with the door controller', 'Test with two different badges'],
      verified: true, errorText: 'Reader shows code E-17', tags: ['badge', 'door'] },
    { id: 'printer', summary: 'Shared printer on floor two not printing', requester: 'Ravi Menon', assignee: 'Ines Marlow',
      cause: '', steps: ['Restarted the printer'], verified: true, errorText: '', tags: ['printer'] },
  ];

  /* ---------- the simulation (pure: values in, steps out) ---------- */
  let seq = 2040;

  const emailOf = (name) => name.toLowerCase().replace(/[^a-z]+/g, '.') + '@example.com';
  const notesOf = (t) => [t.cause ? 'Cause: ' + t.cause : '', 'Fix: ' + t.steps.join('; ') + '.', t.verified ? 'Confirmed working with the employee.' : '', t.errorText ? 'Error seen: ' + t.errorText + '.' : '']
    .filter(Boolean).join(' ');

  /* Step 3: rate the write-up from 1 to 10, pick a category and draft. Fixed rules, no AI call. */
  function rate(t) {
    const checks = [];
    let score = 1;
    const add = (ok, text, pts) => { checks.push([ok, text, ok ? pts : 0]); if (ok) score += pts; };
    add(Boolean(t.cause), t.cause ? 'States what caused the problem' : 'No cause written down', 3);
    add(t.steps.length >= 2, `${t.steps.length} fix step${t.steps.length === 1 ? '' : 's'} written down (2 or more needed)`, 2);
    add(t.verified, t.verified ? 'Fix confirmed with the employee' : 'Fix not confirmed with the employee', 2);
    add(Boolean(t.errorText), t.errorText ? 'Error message recorded' : 'No error message recorded', 2);
    const words = t.summary.toLowerCase().match(/[a-z]+/g) || [];
    const hit = CATEGORY_WORDS.find(([w]) => words.includes(w));
    const category = hit ? hit[1] : 'Other';
    const tips = [];
    if (!t.cause) tips.push('Say what caused the problem');
    if (t.steps.length < 2) tips.push('List the fix as numbered steps someone else can follow');
    if (!t.verified) tips.push('Note that the employee confirmed the fix');
    if (!t.errorText) tips.push('Paste the error message or code the employee saw');
    const draft = { subject: t.summary,
      body: [`Symptom: ${t.summary}.`, t.cause ? `Cause: ${t.cause}` : 'Cause: not recorded.', 'Fix:', ...t.steps.map((s, i) => `${i + 1}. ${s}`),
        t.errorText ? `Error seen: ${t.errorText}.` : ''].filter(Boolean).join('\n') };
    return { score, category, checks, tips, draft };
  }

  function similar(t) {
    let best = null;
    for (const a of KB) {
      const shared = a.tags.filter((g) => t.tags.includes(g));
      if (shared.length && (!best || shared.length > best.shared.length)) best = { ...a, shared };
    }
    return best;
  }

  function simulate(t, rules) {
    const rec = 'IT-' + (++seq);
    const log = (node, outcome, alert, note) => ({ ...logStep({ node, workflow: WORKFLOW, rec, outcome, alert }), ...(note ? { note } : {}) });
    const steps = [];
    const T = rules.threshold;
    steps.push({ node: 't', role: 'trigger', status: 'done',
      input: [['Source', 'Jira ticket updated (made up)']],
      output: [['Ticket', rec], ['Summary', t.summary], ['Status', 'Resolved'], ['Requester', t.requester], ['Assignee', `${t.assignee} (${emailOf(t.assignee)})`],
        ['Resolution notes', notesOf(t)], ['Article link', 'None yet, so step 2 lets the run continue']] });

    const r = rate(t);
    steps.push({ node: 'rate', role: 'ai', status: 'done',
      input: [['Summary', t.summary], ['Resolution notes', notesOf(t)], ['Category list', listText(rules.categories)]],
      output: [['Score', `${r.score} out of 10`], ['Category', r.category], ['Coaching tips', r.tips.length ? r.tips : '(none)'], ['Draft title', r.draft.subject]],
      checks: { title: 'Documentation score (simulated rules, starting from 1)', items: r.checks },
      message: { label: 'Draft article · simulated · not published', ...r.draft } });

    const scoreOk = Number.isInteger(r.score) && r.score >= 1 && r.score <= 10;
    const catOk = rules.categories.includes(r.category);
    const stepsOk = t.steps.length >= 1;
    const valid = scoreOk && catOk && stepsOk;
    steps.push({ node: 'valid', role: 'branch', taken: valid ? 'true' : 'false', paths: [['true', 'Valid'], ['false', 'Invalid or unsure']],
      why: valid ? `Score ${r.score} is between 1 and 10, ${r.category} is on the list and the draft has steps`
        : `${r.category} is not on the category list (${listText(rules.categories)})` });

    if (!valid) {
      steps.push(log('flag', 'Flagged for IT review', null,
        'Writes the audit row as flagged, so a person on the IT team reviews the ticket by hand. No draft goes anywhere.'));
      steps[steps.length - 1].focus = true;
      return { rec, steps, outcome: { kind: 'manual', title: 'Flagged for IT to review', text: `The AI picked "${r.category}", which is not on the list. Nothing was drafted for approval; a person on the IT team reviews the ticket by hand.` } };
    }

    const good = r.score >= T;
    steps.push({ node: 'doc', role: 'branch', taken: good ? 'true' : 'false', paths: [['true', `Score ${T} or more`], ['false', `Score below ${T}`]],
      why: `Score ${r.score} is ${good ? 'at or above' : 'below'} ${T}` });

    if (!good) {
      const hi = `Hi ${t.assignee.split(' ')[0]},`;
      steps.push({ node: 'tips', role: 'step', status: 'done', focus: true,
        input: [['Assignee', emailOf(t.assignee)], ['Score', `${r.score} out of 10`]],
        output: [['Slack user', `@${slugOf(t.assignee).replace(/-/g, '.')} (found by email)`], ['Message', 'Sent as a direct message (simulated)']],
        message: { label: 'Tips for the assignee · simulated · not sent', subject: `Your write-up for ${rec} scored ${r.score} out of 10`,
          body: `${hi}\n\nThanks for closing ${rec}. A few additions would turn a fix like this into an article the chatbot can use next time:\n\n${r.tips.map((x) => '- ' + x).join('\n')}\n\nNo article was drafted this time.` } });
      steps.push(log('log21', 'Coached: write-up too thin'));
      return { rec, steps, outcome: { kind: 'ok', title: 'Assignee coached, no article', text: `A score of ${r.score} is too thin for an article. The assignee got specific tips, and the score counts in the quality trend.` } };
    }

    const m = similar(t);
    const closest = m ? `${m.title} (shares ${m.shared.length} of ${t.tags.length} tags: ${listText(m.shared)})` : 'None found';
    steps.push({ node: 'search', role: 'step', status: 'done',
      input: [['Draft title', r.draft.subject], ['Tags', listText(t.tags)]],
      output: [['Closest article', closest], ['Link', m ? 'https://kb.example/it/' + slugOf(m.title) : '(none)']] });

    const failed = rules.fail === 'publish';
    const sRev = { node: 'rev', role: 'human',
      input: [['Ticket', rec], ['Draft', r.draft.subject], ['Score', `${r.score} out of 10`], ['Closest article', closest]] };
    steps.push(sRev);
    if (failed) {
      sRev.status = 'done';
      sRev.output = [['Decision', 'Approved (simulated)'], ['Reviewer', REVIEWER]];
    } else {
      sRev.status = 'waiting';
      sRev.output = [['Approval request', `Publish "${r.draft.subject}"?`], ['Sent to', 'The IT reviewer in Slack']];
      sRev.decide = { prompt: 'You are the IT reviewer. Compare the draft with the closest existing article and decide.',
        options: [['Approve and publish', 'Reviewer approved; the article publishes (simulated)'], ['Decline', 'Reviewer declined; the decision is logged and nothing publishes']] };
      steps.push(log('log10', 'Draft waiting for reviewer', null,
        'In the template this row is written once the reviewer answers, with the decision. The demo stops at the approval, so it records the draft as waiting.'));
      return { rec, steps, outcome: { kind: 'person', title: 'Draft waiting for the reviewer', text: `The write-up scored ${r.score}, so a draft article is ready. Nothing reaches the knowledge base or the chatbot until the reviewer approves it.` } };
    }

    steps.push(log('log10', 'Article approved by reviewer'));
    steps.push({ node: 'pub', role: 'step', status: 'failed',
      input: [['Decision', 'Approved'], ['Title', r.draft.subject], ['Space', 'IT knowledge base']],
      output: [['Error', 'Confluence did not create the page (simulated)'], ['Ticket', 'No article link stored, so it can be published again']] });
    steps.push({ node: 'ok', role: 'branch', taken: 'false', paths: [['true', 'Yes'], ['false', 'Failed']], why: 'The page was not created' });
    steps.push(log('log17', 'Failed: approved article not published',
      `The approved article for ${rec} ("${r.draft.subject}") did not publish. The draft is attached so IT can publish it by hand.`));
    return { rec, steps, outcome: { kind: 'error', title: 'Failed, owners alerted', text: 'The approved article did not publish. Instead of it vanishing quietly, the failure was logged and the owners channel got the draft to publish by hand.' } };
  }

  /* ---------- the canvas ---------- */
  const NODES = [
    { id: 't', kind: 'trigger', col: 0, icon: 'check', label: 'Ticket marked resolved', sub: 'Jira: issue updated', n: 1, app: 'Jira', act: 'Issue updated', note: 'Fires when a ticket is updated. Step 2, a filter, continues only when the status is Resolved and no article link is stored, so later edits never refire it.' },
    { id: 'rate', kind: 'agent', tone: 'ai', col: 1, icon: 'bot', label: 'Rate fix and draft', sub: 'Agent: score and draft', tl: 'AI: rate fix and draft', n: 3, app: 'AI by Zapier', act: 'AI prompt', note: 'Reads the resolution notes. Returns a documentation score from 1 to 10, a category from a fixed list, coaching tips and a draft article.' },
    { id: 'rate_m', kind: 'sub', tone: 'ai', parent: 'rate', icon: 'cpu', label: 'Model', sub: 'Simulated', note: 'Stands in for the language model. Fixed scoring and keyword rules, so the same ticket always gives the same result. No AI call is made.' },
    { id: 'valid', kind: 'if', col: 3, icon: 'split', label: 'Is the output valid?', sub: 'If: checks on AI output', tl: 'Valid output?', n: 4, note: 'True when the score is a number from 1 to 10, the category is on the list and the draft contains steps. False goes to a person.' },
    { ...logNode('flag', 4, 'low', 23), tl: 'Log & alert: flag for IT review' },
    { id: 'doc', kind: 'if', col: 4, icon: 'split', label: 'Well documented?', sub: 'If: score 6 or more', n: 6, note: 'True for a score of 6 or more: the draft goes on to approval. Below 6, the assignee gets tips instead of a thin article.' },
    { id: 'tips', kind: 'node', col: 5, row: 'low', icon: 'message', label: 'Send documentation tips', sub: 'Slack: direct message', tl: 'Find the assignee and send tips', n: 20, app: 'Slack', act: 'Direct message', note: 'Finds the assignee in Slack by email (step 19, folded in here), then shares the score and concrete suggestions for the next write-up.' },
    logNode('log21', 6, 'low', 21),
    { id: 'search', kind: 'node', col: 5, icon: 'search', label: 'Look for similar article', sub: 'Confluence: find page', tl: 'Look for a similar article', n: 8, app: 'Confluence', act: 'Find page', note: "Searches the knowledge base by the draft's title and tags and keeps the closest match for the reviewer." },
    { id: 'rev', kind: 'node', tone: 'hu', col: 6, icon: 'user', label: 'Reviewer approves the draft', sub: 'Task: waits for a person', n: 9, app: 'Slack', act: 'Request approval', note: 'Shows the draft, its score and the closest existing article in Slack, so duplicates can be declined.' },
    { ...logNode('log10', 7, 'main', 10), tl: 'Log & alert: record the decision' },
    { id: 'pub', kind: 'node', col: 8, icon: 'book', label: 'Publish the article', sub: 'Confluence: create page', n: 12, app: 'Confluence', act: 'Create page', note: 'Runs only if the reviewer approved (step 11, a filter, folded in here): declined drafts stop once their decision is logged.' },
    { id: 'ok', kind: 'if', col: 9, icon: 'split', label: 'Published?', sub: 'If', tl: 'Succeeded?', n: 13, note: 'True when the page was created. False alerts IT with the draft instead of losing an approved article.' },
    { id: 'share', kind: 'node', col: 10, icon: 'message', label: 'Share the new article', sub: 'Slack: channel message', n: 15, app: 'Slack', act: 'Channel message', note: 'Tells the IT team what was added. The chatbot reads the new article through its Confluence connection, which closes the loop.' },
    logNode('log17', 10, 'low', 17),
  ];
  const EDGES = [['t', 'main', 'rate'], ['rate', 'main', 'valid'], ['valid', 'true', 'doc'], ['valid', 'false', 'flag'],
    ['doc', 'true', 'search'], ['doc', 'false', 'tips'], ['tips', 'main', 'log21'],
    ['search', 'main', 'rev'], ['rev', 'main', 'log10'], ['log10', 'main', 'pub'], ['pub', 'main', 'ok'],
    ['ok', 'true', 'share'], ['ok', 'false', 'log17']];
  const STICKIES = [
    { x: 20, w: 350, title: 'Chats become requests first', text: 'A separate workflow turns chats the bot could not solve into Jira requests. IT resolving one starts this run.' },
    { x: 390, w: 330, title: 'Weak write-ups never become articles', text: 'Invalid AI output goes to a person. Scores below 6 send the assignee tips instead of a draft.' },
    { x: 740, w: 340, title: 'A person approves every article', text: 'The run waits for the reviewer, who sees the closest existing article. Nothing publishes without that approval.' },
  ];

  window.WorkflowDemo.start({
    slug: 'self-learning-it-helpdesk',
    recordLabel: 'Ticket',
    recordNoun: 'the ticket',
    decideNote: 'In the template the reviewer does this in Slack, and the decision is logged for the audit trail.',
    nodes: NODES, edges: EDGES, stickies: STICKIES, scenarios: SCENARIOS,
    run(sc) {
      const t = SAMPLES.find((x) => x.id === sc.ticket);
      const res = simulate(t, { ...RULES, fail: sc.fail });
      return { ...res, record: `${t.summary} · resolved by ${t.assignee} · “${t.cause || t.steps[0]}”` };
    },
  });
})();
