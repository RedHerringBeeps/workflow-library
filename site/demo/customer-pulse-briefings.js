/* Customer Pulse Briefings: demo data for the shared engine in canvas.js.
 *
 * This file supplies only the canvas (nodes, edges, sticky notes), the scenarios and run(), which
 * turns a scenario into steps. Rules: docs/demo-style-guide.md. No eval, no new Function, no
 * string timers, no HTML strings, no network: plain values in, plain values out.
 *
 * The template has four workflows. The canvas follows one conversation through the nightly
 * snapshot workflow and into the next morning's daily brief; the weekly and monthly briefs are
 * one node, because they run on their own timers.
 */
(() => {
  'use strict';
  const { logNode, logStep, listText } = window.WorkflowDemo;
  const WORKFLOW = 'Customer Pulse Briefings';
  const DAY = '4 Dec';

  /* ---------- fixed choices ---------- */
  const SCENARIOS = [
    { id: 'normal', title: 'Normal night', sub: 'Login fix confirmed', conv: 'login', fail: 'none' },
    { id: 'unclear', title: 'Unclear conversation', sub: 'No product area', conv: 'vague', fail: 'none' },
    { id: 'held', title: 'Brief held back', sub: 'Issue is unsure', conv: 'upload', fail: 'none' },
    { id: 'breaks', title: 'Something breaks', sub: 'Helpdesk call fails', conv: 'login', fail: 'helpdesk' },
  ];

  /* Each product line carries its own allowed product areas (with the words that point to them),
   * its recipients and its Slack channel, as in the template's loop settings. */
  const LINES = {
    'Mobile app': {
      areas: [['Login', ['logged out', 'log in', 'password', 'sign in']], ['Sync', ['sync', 'not showing']],
        ['Notifications', ['notification', 'reminder']], ['Payments', ['charged', 'refund', 'payment']]],
      recipients: 'Mobile app leads list (3 people)', channel: '#cx-mobile-app',
      stored: [
        { id: 'CONV-4417', area: 'Sync', outcome: 'Unresolved', rating: 2 },
        { id: 'CONV-4422', area: 'Sync', outcome: 'Unresolved', rating: 1 },
        { id: 'CONV-4430', area: 'Notifications', outcome: 'Resolved', rating: 5 },
      ] },
    'Web dashboard': {
      areas: [['Reports', ['report', 'chart']], ['Uploads', ['upload', 'import']],
        ['Permissions', ['permission', 'invite', 'access']], ['Billing', ['invoice', 'plan']]],
      recipients: 'Web dashboard leads list (4 people)', channel: '#cx-web-dashboard',
      stored: [
        { id: 'CONV-4503', area: 'Reports', outcome: 'Resolved', rating: 5 },
        { id: 'CONV-4511', area: 'Permissions', outcome: 'Resolved', rating: 4 },
      ] },
  };

  /* Fictional support conversations: one per scenario. */
  const SAMPLES = [
    { id: 'login', line: 'Mobile app', customer: 'Priya', rating: 4, comment: 'Quick fix, thanks.',
      thread: [['Customer', 'I get logged out every time I switch between my two accounts.'],
        ['Agent', 'Sorry about that. Please update to the latest version and try switching again.'],
        ['Customer', 'Updated it and it works now, thanks.']] },
    { id: 'vague', line: 'Mobile app', customer: 'Tomas', rating: 2, comment: '',
      thread: [['Customer', 'Hi, quick question about the thing from last week.'],
        ['Agent', 'Happy to help. Could you tell me a bit more about what happened?']] },
    { id: 'upload', line: 'Web dashboard', customer: 'Ines', rating: 2, comment: 'Still waiting on a fix.',
      thread: [['Customer', 'My nightly CSV upload has failed every time since Monday.'],
        ['Agent', 'Thanks for flagging this. I have passed it to the product team and will follow up by Friday.']] },
  ];

  /* ---------- the simulation (pure: values in, steps out) ---------- */
  let seq = 5180;

  /* Simulated conversation snapshot: four readable rules instead of a model call. */
  function snapshot(conv) {
    const line = LINES[conv.line];
    const said = (who) => conv.thread.filter(([w]) => w === who).map(([, t]) => t);
    const customer = said('Customer');
    const agent = said('Agent').join(' ').toLowerCase();
    const text = customer.join(' ').toLowerCase();
    let area = '', word = '';
    for (const [name, words] of line.areas) {
      const hit = words.find((w) => text.includes(w));
      if (hit) { area = name; word = hit; break; }
    }
    const resolved = customer.slice(1).some((t) => /\b(works|fixed|solved)\b/i.test(t));
    let handling;
    if (resolved && /\b(try|update|please)\b/.test(agent)) handling = 'Clear: gave a fix and checked it worked';
    else if (/\b(follow up|will)\b/.test(agent)) handling = 'Fair: escalated with a clear next step';
    else handling = 'Unclear: too little in the thread to judge';
    const names = line.areas.map(([n]) => n);
    const allowed = names.slice(0, -1).join(', ') + ' or ' + names[names.length - 1];
    const checks = [
      [true, 'Issue: the customer’s first message', 0],
      [Boolean(area), area ? `Product area: “${word}” points to ${area}` : `Product area: no word points to ${allowed}`, 0],
      [true, resolved ? 'Outcome: resolved, the customer confirmed it works' : 'Outcome: unresolved, no confirmation from the customer', 0],
      [!handling.startsWith('Unclear'), `Agent handling judged on the thread only: ${handling.split(':')[0].toLowerCase()}`, 0],
    ];
    return { issue: customer[0], area, outcome: resolved ? 'Resolved' : 'Unresolved', handling, checks, valid: Boolean(area), allowed };
  }

  /* Simulated daily brief: counts per product area, then one rule for the issue flag. */
  function brief(lineName, snaps) {
    const by = {};
    for (const s of snaps) (by[s.area] = by[s.area] || []).push(s);
    const unresolved = (list) => list.filter((s) => s.outcome === 'Unresolved');
    const areas = Object.keys(by).sort((a, b) => unresolved(by[b]).length - unresolved(by[a]).length || by[b].length - by[a].length);
    const pattern = areas.find((a) => unresolved(by[a]).length >= 2);
    const lone = areas.find((a) => unresolved(by[a]).length === 1 && unresolved(by[a])[0].rating <= 2);
    const checks = [[true, `${snaps.length} snapshots for ${lineName}, none waiting for review`, 0]];
    let flag, issueLine;
    if (pattern) {
      flag = 'yes';
      const r = unresolved(by[pattern]).map((s) => s.rating);
      issueLine = `Product issue: yes, ${pattern}. ${r.length} unresolved conversations, rated ${listText(r.map(String))}.`;
      checks.push([true, `${pattern} has ${r.length} unresolved conversations: a pattern, so the issue flag is yes`, 0]);
    } else if (lone) {
      flag = 'unsure';
      issueLine = `Product issue: unsure. ${lone} has one unresolved conversation, rated ${unresolved(by[lone])[0].rating}.`;
      checks.push([false, `${lone} has one unresolved, low-rated conversation: not yet a pattern, so the flag is unsure`, 0]);
    } else {
      flag = 'no';
      issueLine = 'Product issue: none found yesterday.';
      checks.push([true, 'No product area has an unresolved conversation, so the issue flag is no', 0]);
    }
    const bullets = areas.map((a) => {
      const list = by[a];
      const open = unresolved(list).length;
      const avg = list.reduce((t, s) => t + s.rating, 0) / list.length;
      const state = open === list.length ? (list.length === 1 ? 'unresolved' : 'all unresolved') : open ? `${open} unresolved` : (list.length === 1 ? 'resolved' : 'all resolved');
      return `${a}: ${list.length} conversation${list.length === 1 ? '' : 's'}, ${state}, average rating ${avg.toFixed(1)}`;
    });
    checks.push([true, 'Bullets: one per product area, counted from the snapshots', 0]);
    const subject = `${lineName} · daily customer brief · ${DAY}`;
    const body = `${snaps.length} conversations yesterday, every one read.\n\n${issueLine}\n\n${bullets.map((b) => '• ' + b).join('\n')}\n\nEvery point traces back to its conversation ID in the snapshot table.`;
    return { flag, bullets, subject, body, checks };
  }

  function simulate(conv, fail) {
    const rec = 'CONV-' + (++seq);
    const line = LINES[conv.line];
    const log = (node, outcome, alert) => logStep({ node, workflow: WORKFLOW, rec, outcome, alert });
    const steps = [];
    const count = line.stored.length + 1;

    steps.push({ node: 't', role: 'trigger', status: 'done',
      input: [['Schedule', 'Every night, after the support day closes']],
      output: [['Support day', DAY], ['Product lines', listText(Object.keys(LINES))]] });

    const pull = { node: 'pull', role: 'step', input: [['Support day', DAY], ['Queues', `${conv.line} and ${Object.keys(LINES).length - 1} other line`]] };
    steps.push(pull);
    if (fail === 'helpdesk') {
      pull.status = 'failed';
      pull.output = [['Error', `Helpdesk call for the ${conv.line} queue timed out (simulated)`], ['Conversations read', 'None for this line']];
      steps.push({ node: 'ifc', role: 'branch', taken: 'false', paths: [['true', 'All calls succeeded'], ['false', 'Failed']],
        why: `The ${conv.line} call was reported as failed` });
      steps.push(log('logf', 'Failed: helpdesk call timed out',
        `The helpdesk call for the ${conv.line} queue timed out, so the ${DAY} conversations (including ${rec}) were not read. Rerun the night once the helpdesk responds.`));
      return { rec, steps, outcome: { kind: 'error', title: 'Failed, owners alerted', text: 'The helpdesk call timed out. Instead of a silent gap in tomorrow’s brief, the night was logged and the owners channel was alerted to rerun it.' } };
    }
    pull.status = 'done';
    pull.output = [['Product line', conv.line], ['Conversations', `${count} on ${DAY}, each tagged with its line`], ['Followed here', rec], ['Failed calls', 'None']];
    steps.push({ node: 'ifc', role: 'branch', taken: 'true', paths: [['true', 'All calls succeeded'], ['false', 'Failed']],
      why: 'Every helpdesk call returned and there are conversations to read' });

    const sn = snapshot(conv);
    steps.push({ node: 'snap', role: 'ai', status: 'done',
      input: [['Conversation', rec], ['Product line', conv.line], ['Thread', conv.thread.map(([w, t]) => `${w}: ${t}`)],
        ['Rating', `${conv.rating} of 5`], ['Comment', conv.comment || '(none)']],
      output: [['Issue', sn.issue], ['Product area', sn.area || '(none from the allowed list)'], ['Outcome', sn.outcome], ['Agent handling', sn.handling]],
      checks: { title: 'Rules (simulated, no AI call)', items: sn.checks } });
    steps.push({ node: 'ifv', role: 'branch', taken: sn.valid ? 'true' : 'false', paths: [['true', 'Valid'], ['false', 'Invalid or unsure']],
      why: sn.valid ? `Every field is filled and ${sn.area} is on the ${conv.line} list` : `No product area from the allowed list (${sn.allowed}), so the snapshot is unsure` });

    if (!sn.valid) {
      steps.push({ node: 'park', role: 'human', status: 'waiting',
        input: [['Conversation', rec], ['Raw output', 'Product area missing']],
        output: [['Snapshot status', 'Waiting for review'], ['In briefs', 'No: left out until corrected'], ['CX team', 'Gets a link to the conversation']],
        decide: { prompt: 'You are the CX lead. Read the conversation, then correct the snapshot or leave it out.',
          options: [['Correct and include', 'CX lead set the product area; the snapshot joins the next brief'], ['Leave it out', 'CX lead marked it as not about the product']] } });
      steps.push(log('logp', 'Snapshot parked for review'));
      return { rec, steps, outcome: { kind: 'person', title: 'Snapshot parked for review', text: 'No product area matched the allowed list, so the snapshot is unsure. It waits for a CX lead and stays out of every brief until corrected.' } };
    }

    steps.push({ node: 'store', role: 'step', status: 'done', input: [['Conversation', rec]],
      output: [['Saved', [`Conversation ${rec}`, `Product line: ${conv.line}`, `Rating: ${conv.rating} of 5`, `${sn.area} · ${sn.outcome.toLowerCase()}`, 'Agent handling']]] });

    const snaps = line.stored.concat([{ id: rec, area: sn.area, outcome: sn.outcome, rating: conv.rating }]);
    const b = brief(conv.line, snaps);
    const valid = b.flag === 'yes' || b.flag === 'no';
    steps.push({ node: 'daily', role: 'ai', status: 'done',
      input: [['Product line', conv.line], ['Day', DAY], ['Snapshots', snaps.map((s) => `${s.id} · ${s.area} · ${s.outcome.toLowerCase()} · ${s.rating} of 5`)]],
      output: [['Brief', b.subject], ['Executive bullets', b.bullets], ['Product issue', b.flag]],
      checks: { title: 'Rules (simulated, no AI call)', items: b.checks },
      message: { label: (valid ? 'Daily brief' : 'Draft brief') + ' · simulated · not sent', subject: b.subject, body: b.body } });
    steps.push({ node: 'ifb', role: 'branch', taken: valid ? 'true' : 'false', paths: [['true', 'Valid'], ['false', 'Invalid or unsure']],
      why: valid ? `Brief and bullets are present and the issue flag is ${b.flag}` : 'The issue flag is “unsure”, not yes or no' });

    if (!valid) {
      steps.push({ node: 'cxl', role: 'human', status: 'waiting',
        input: [['Draft', b.subject], ['Reason', 'Issue flag is unsure']],
        output: [['Email', 'None sent'], ['Slack', 'Draft and reason sent to the CX lead (simulated)']],
        decide: { prompt: 'You are the CX lead. Nothing reaches the team until you send it.',
          options: [['Flag it as an issue', 'CX lead set the issue flag to yes, edited and sent the brief'], ['Not an issue yet', 'CX lead set the issue flag to no, edited and sent the brief']] } });
      steps.push(log('logc', 'Daily brief held for CX lead'));
      return { rec, steps, outcome: { kind: 'person', title: 'Brief held for the CX lead', text: 'One unresolved conversation is not yet a pattern, so the issue flag came back unsure. No email went out; the CX lead decides and sends.' } };
    }

    steps.push({ node: 'send', role: 'step', status: 'done',
      input: [['Brief', b.subject], ['Recipients', line.recipients], ['Channel', line.channel]],
      output: [['Email', `Sent to the ${line.recipients.split(' (')[0]} (simulated)`], ['Slack', `Posted in ${line.channel} (simulated)`],
        ['History sheet', `Row added: ${conv.line} · ${DAY} · ${snaps.length} snapshots`], ['Kept for the weekly brief', 'Yes']] });
    steps.push({ node: 'later', role: 'step', status: 'done', input: [['Daily brief', `${conv.line} · ${DAY}`]],
      output: [['Weekly brief', 'Monday: reads the week’s daily briefs'], ['Monthly brief', 'Reads the weekly briefs, then waits for a CX lead to approve it'], ['Leaders', 'Get the monthly brief only after approval']] });
    steps.push(log('logok', 'Daily brief sent'));
    return { rec, steps, outcome: { kind: 'ok', title: 'Daily brief sent', text: `The conversation was summarized, checked and stored. Next morning it joined the ${conv.line} brief, which passed its check and went out by email and Slack.` } };
  }

  /* ---------- the canvas ---------- */
  const NODES = [
    { id: 't', kind: 'trigger', col: 0, icon: 'clock', label: 'Every night', sub: 'Schedule: every day', n: 1, app: 'Schedule', act: 'Every day', note: 'Runs once a night, after the support day closes.' },
    { id: 'pull', kind: 'node', col: 1, icon: 'inbox', label: 'Pull yesterday’s conversations', sub: 'Code: helpdesk API', tl: 'Code: pull yesterday’s conversations', n: 2, app: 'Code', act: 'Run code', note: 'Calls the helpdesk for each product line’s queues, tags every conversation with its line and reports any failed call.' },
    { id: 'ifc', kind: 'if', col: 2, icon: 'split', label: 'Helpdesk calls succeeded?', sub: 'If', note: 'True when every helpdesk call returned. False logs the failed night and product line and alerts the owners.' },
    logNode('logf', 3, 'low', 18),
    { id: 'snap', kind: 'agent', tone: 'ai', col: 3, icon: 'bot', label: 'Summarize the conversation', sub: 'Agent: snapshot fields', tl: 'AI: summarize the conversation', n: 10, app: 'AI by Zapier', act: 'AI prompt', note: 'Runs once per conversation on the full thread, rating and comment. Returns issue, product area, outcome and a fair, evidence-based view of the agent.' },
    { id: 'snap_m', kind: 'sub', tone: 'ai', parent: 'snap', icon: 'cpu', label: 'Model', sub: 'Simulated', note: 'Stands in for the language model with four fixed rules you can read in the node details. No AI call is made.' },
    { id: 'ifv', kind: 'if', col: 5, icon: 'split', label: 'Snapshot valid?', sub: 'If', tl: 'Valid output?', note: 'True when every field is filled and the product area is on the line’s allowed list. False parks the snapshot for review.' },
    { id: 'park', kind: 'node', tone: 'hu', col: 6, row: 'low', icon: 'user', label: 'Park for review', sub: 'Task: waits for a person', tl: 'Park snapshot for review', n: 15, app: 'Zapier Tables', act: 'Create record', note: 'Saves the conversation ID and raw output flagged for review. Briefs skip it until a CX lead corrects it.' },
    logNode('logp', 7, 'low', 16),
    { id: 'store', kind: 'node', col: 6, icon: 'database', label: 'Store the snapshot', sub: 'Tables: create record', n: 13, app: 'Zapier Tables', act: 'Create record', note: 'Keeps conversation ID, product line and rating with it, so any brief traces back to real conversations.' },
    { id: 'daily', kind: 'agent', tone: 'ai', col: 7, icon: 'bot', label: 'Write the daily brief', sub: 'Agent: brief and bullets', tl: 'Daily brief: AI writes the brief', n: 5, app: 'AI by Zapier', act: 'AI prompt', note: 'A separate morning workflow, once per product line. It gathers yesterday’s snapshots, skipping any under review, and returns a brief, bullets and an issue flag.' },
    { id: 'daily_m', kind: 'sub', tone: 'ai', parent: 'daily', icon: 'cpu', label: 'Model', sub: 'Simulated', note: 'Stands in for the language model: it counts snapshots per product area and applies one rule for the issue flag.' },
    { id: 'ifb', kind: 'if', col: 9, icon: 'split', label: 'Brief valid?', sub: 'If', tl: 'Daily brief: valid output?', note: 'True when brief and bullets are present and the issue flag is yes or no. Anything else goes to the CX lead.' },
    { id: 'cxl', kind: 'node', tone: 'hu', col: 10, row: 'low', icon: 'user', label: 'CX lead reviews draft', sub: 'Task: waits for a person', tl: 'Daily brief: draft goes to CX lead', n: 14, app: 'Slack', act: 'Direct message', note: 'No email goes out. The CX lead sees the draft and the reason in Slack, edits it and sends it.' },
    { ...logNode('logc', 11, 'low', 15), tl: 'Daily brief: Log & alert (shared)' },
    { id: 'send', kind: 'node', col: 10, icon: 'send', label: 'Email and share brief', sub: 'Gmail, Slack: send', tl: 'Daily brief: email, Slack and history', n: 8, app: 'Gmail', act: 'Send email', note: 'Emails the line’s recipients, posts in its Slack channel, adds a history sheet row and keeps the brief for the weekly one.' },
    { id: 'later', kind: 'node', col: 11, icon: 'calendar', label: 'Weekly and monthly briefs', sub: 'Separate workflows', tl: 'Weekly and monthly briefs (separate workflows)', n: 1, app: 'Schedule', act: 'Every week, every month', note: 'Weekly reads the daily briefs. Monthly reads the weeklies, stops with an alert if one is missing, and waits for a CX lead’s approval in Slack.' },
    logNode('logok', 12, 'main'),
  ];
  const EDGES = [['t', 'main', 'pull'], ['pull', 'main', 'ifc'], ['ifc', 'true', 'snap'], ['ifc', 'false', 'logf'],
    ['snap', 'main', 'ifv'], ['ifv', 'true', 'store'], ['ifv', 'false', 'park'], ['park', 'main', 'logp'],
    ['store', 'main', 'daily'], ['daily', 'main', 'ifb'], ['ifb', 'true', 'send'], ['ifb', 'false', 'cxl'], ['cxl', 'main', 'logc'],
    ['send', 'main', 'later'], ['later', 'main', 'logok']];
  const STICKIES = [
    { x: 140, w: 330, title: 'A failed night is never silent', text: 'If any helpdesk call fails, the night is logged and the owners are alerted, so it gets rerun.' },
    { x: 620, w: 360, title: 'Unsure AI output waits for people', text: 'A snapshot or brief that fails its check goes to a CX lead, never straight to readers.' },
    { x: 1180, w: 360, title: 'Leaders’ brief needs approval', text: 'Weekly and monthly briefs run on their own timers. The monthly one reaches leaders only after a CX lead approves.' },
  ];

  window.WorkflowDemo.start({
    slug: 'customer-pulse-briefings',
    recordLabel: 'Conversation',
    recordNoun: 'the conversation',
    decideNote: 'In the template the CX lead gets this as a Slack message, and the decision is saved before anything goes out.',
    nodes: NODES, edges: EDGES, stickies: STICKIES, scenarios: SCENARIOS,
    run(sc) {
      const conv = SAMPLES.find((x) => x.id === sc.conv);
      const res = simulate(conv, sc.fail);
      const first = conv.thread[0][1];
      return { ...res, record: `${conv.line} · ${conv.customer} · rating ${conv.rating} of 5 · “${first}”` };
    },
  });
})();
