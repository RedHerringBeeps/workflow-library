/* HR Nudge Engine: demo data for the shared engine in canvas.js.
 *
 * This file supplies only the canvas (nodes, edges, sticky notes), the scenarios and run(), which
 * turns a scenario into steps. Rules: docs/demo-style-guide.md. No eval, no new Function, no
 * string timers, no HTML strings, no network: plain values in, plain values out.
 */
(() => {
  'use strict';
  const { logNode, logStep, listText } = window.WorkflowDemo;
  const WORKFLOW = 'HR Nudge Engine';

  /* ---------- fixed choices ---------- */
  const RULES = { carryOver: 5, channel: '#hr-private', uploader: 'Iris Calloway', directorySize: 186, slackSize: 201 };
  const SCENARIOS = [
    { id: 'timeoff', title: 'Time-off report', sub: 'Waits for HR', report: 'timeoff', choice: null, fail: 'none' },
    { id: 'wrong', title: 'Wrong file', sub: 'HR cancels the run', report: 'oldsheet', choice: 'cancel', fail: 'none' },
    { id: 'sent', title: 'Timesheets approved', sub: 'HR sends urgent', report: 'timesheet', choice: 'urgent', fail: 'none' },
    { id: 'breaks', title: 'Something breaks', sub: 'A DM fails', report: 'timesheet', choice: 'regular', fail: 'manager' },
  ];
  const CHOICE = { regular: 'Send regular', urgent: 'Send urgent', cancel: 'Cancel' };

  /* Fictional people, keyed by work-email handle. The directory gives each a person ID and a manager; Slack lists who has an account. */
  const DIRECTORY = {
    'maya.torres': { name: 'Maya Torres', id: 'P-1012', manager: 'Dana Whitfield' },
    'jonah.reed': { name: 'Jonah Reed', id: 'P-1018', manager: 'Dana Whitfield' },
    'priya.natarajan': { name: 'Priya Natarajan', id: 'P-1023', manager: 'Felix Ortega' },
    'eli.brandt': { name: 'Eli Brandt', id: 'P-1031', manager: 'Felix Ortega' },
    'sam.okafor': { name: 'Sam Okafor', id: 'P-1035', manager: 'Dana Whitfield' },
    'lena.fischer': { name: 'Lena Fischer', id: 'P-1040', manager: 'Dana Whitfield' },
    'omar.haddad': { name: 'Omar Haddad', id: 'P-1043', manager: 'Dana Whitfield' },
    'tess.kowalski': { name: 'Tess Kowalski', id: 'P-1045', manager: 'Felix Ortega' },
    'ravi.menon': { name: 'Ravi Menon', id: 'P-1047', manager: 'Felix Ortega' },
    'ada.quinn': { name: 'Ada Quinn', id: 'P-1052', manager: 'Felix Ortega' },
  };
  const NOT_IN_SLACK = ['tess.kowalski'];

  /* Fictional HRIS reports. Each row is [handle, value]: a balance in days, or whether the timesheet was submitted. */
  const REPORTS = {
    timeoff: { kind: 'timeoff', label: 'Time-off balances', period: 'as of 30 Nov 2026', file: 'timeoff-balances-2026-11-30.csv',
      columns: ['Employee', 'Email', 'Balance (days)'],
      rows: [['maya.torres', 12.5], ['jonah.reed', 4], ['priya.natarajan', 9], ['eli.brandt', 7], ['sam.okafor', 3]] },
    oldsheet: { kind: 'timesheet', label: 'Missing timesheets', period: 'week of 16 Nov 2026', file: 'missing-timesheets-2026-11-16.csv',
      columns: ['Employee', 'Email', 'Week', 'Submitted'],
      rows: [['lena.fischer', 'No'], ['omar.haddad', 'No'], ['ravi.menon', 'No'], ['ada.quinn', 'Yes']] },
    timesheet: { kind: 'timesheet', label: 'Missing timesheets', period: 'week of 30 Nov 2026', file: 'missing-timesheets-2026-11-30.csv',
      columns: ['Employee', 'Email', 'Week', 'Submitted'],
      rows: [['lena.fischer', 'No'], ['omar.haddad', 'No'], ['tess.kowalski', 'No'], ['ravi.menon', 'No'], ['ada.quinn', 'Yes']] },
  };

  /* ---------- the simulation (pure: values in, steps out) ---------- */
  let seq = 3100;
  const first = (name) => name.split(' ')[0];
  const people = (n) => (n === 1 ? '1 person' : `${n} people`);

  /* The Code step, as readable rules: detect the type, keep the rows that need a nudge, match people. */
  function sortAndMatch(report, rules) {
    const isTimeoff = report.columns.includes('Balance (days)');
    const checks = [[true, `Columns ${listText(report.columns)} mean a ${isTimeoff ? 'time-off' : 'timesheet'} report`, 0]];
    const kept = report.rows.filter(([, v]) => (isTimeoff ? v > rules.carryOver : v === 'No'));
    checks.push([true, isTimeoff
      ? `${kept.length} of ${report.rows.length} balances are above the ${rules.carryOver}-day carry-over limit`
      : `${kept.length} of ${report.rows.length} people have not submitted a timesheet`, 0]);
    const matched = [];
    const skipped = [];
    for (const [handle, value] of kept) {
      const p = DIRECTORY[handle];
      if (!p) skipped.push({ handle, why: 'not in the employee directory' });
      else if (NOT_IN_SLACK.includes(handle)) skipped.push({ ...p, handle, why: 'no Slack account' });
      else matched.push({ ...p, handle, value });
    }
    checks.push([skipped.length === 0, `${matched.length} of ${kept.length} found in both the directory and Slack`, 0]);
    for (const s of skipped) checks.push([false, `${s.name || s.handle} has ${s.why === 'no Slack account' ? 'no Slack account' : 'no directory entry'}: skipped and listed for HR`, 0]);
    return { type: isTimeoff ? 'Time-off balance' : 'Missing timesheet', matched, skipped, checks };
  }

  function employeeDM(p, report, choice) {
    const week = report.period.replace('week of ', '');
    if (choice === 'urgent') {
      return { subject: `Timesheet for the week of ${week}: due today`,
        body: `Hi ${first(p.name)},\n\nYour timesheet for the week of ${week} is still missing, and payroll closes at 17:00 today. Could you submit it before then?\n\nThanks,\nPeople team` };
    }
    return { subject: `Timesheet for the week of ${week}`,
      body: `Hi ${first(p.name)},\n\nA quick reminder: your timesheet for the week of ${week} has not been submitted yet. When you have a moment, please fill it in.\n\nThanks,\nPeople team` };
  }

  function managerDM(p, report) {
    const week = report.period.replace('week of ', '');
    return { subject: `${p.name}: timesheet missing`,
      body: `Hi ${first(p.manager)},\n\n${p.name} on your team has not submitted a timesheet for the week of ${week}. They have had a reminder from HR; a word from you may help.\n\nThanks,\nPeople team` };
  }

  function simulate(sc, report, rules) {
    const rec = 'RUN-' + (++seq);
    const log = (node, outcome, alert) => logStep({ node, workflow: WORKFLOW, rec, outcome, alert });
    const steps = [];

    steps.push({ node: 't', role: 'trigger', status: 'done',
      input: [['Channel', rules.channel + ' (private)']],
      output: [['Record', rec], ['File', report.file], ['Uploaded by', rules.uploader + ' (HR)']] });

    steps.push({ node: 'ext', role: 'step', status: 'done',
      input: [['File', report.file]],
      output: [['Columns', report.columns], ['Rows', String(report.rows.length)]] });

    steps.push({ node: 'dir', role: 'step', status: 'done',
      input: [['Lookup', 'All active employees, once per run']],
      output: [['Employees loaded', String(rules.directorySize)], ['Fields', ['Person ID', 'Email', 'Manager']]] });

    steps.push({ node: 'mem', role: 'step', status: 'done',
      input: [['Request', 'Slack member list, once per run']],
      output: [['Members loaded', String(rules.slackSize)], ['Lookups per person', 'None needed']] });

    const m = sortAndMatch(report, rules);
    steps.push({ node: 'code', role: 'step', status: 'done',
      input: [['Rows', String(report.rows.length)], ['Carry-over limit', rules.carryOver + ' days']],
      output: [['Report type', m.type], ['Matched', m.matched.length ? m.matched.map((p) => `${p.name} (${p.id})`) : 'None'],
        ['Skipped', m.skipped.length ? m.skipped.map((s) => `${s.name || s.handle}: ${s.why}`) : 'None']],
      checks: { title: 'Rules (simulated code, same input gives the same result)', items: m.checks } });

    const n = m.matched.length;
    const skippedText = m.skipped.length ? m.skipped.map((s) => `${s.name || s.handle} (${s.why})`).join(', ') : 'nobody';
    steps.push({ node: 'prev', role: 'step', status: 'done',
      input: [['Report type', m.type], ['Matched', String(n)], ['Skipped', String(m.skipped.length)]],
      output: [['Posted to', rules.channel], ['Figures shown', 'None: counts and names only']],
      message: { label: `Run preview for HR in ${rules.channel} · simulated · not sent`,
        subject: `${report.label}, ${report.period}: ready to send?`,
        body: `Report: ${m.type.toLowerCase()} (${report.file})\nEmployee DMs: ${n}\nManager DMs: ${n}\nSkipped: ${skippedText}\n\nNo individual figures are shown here. Pick send regular, send urgent or cancel.` } });

    const hr = { node: 'hr', role: 'human', input: [['Preview', `${people(n)} to message, ${m.skipped.length} skipped`]] };
    steps.push(hr);
    if (!sc.choice) {
      hr.status = 'waiting';
      hr.output = [['Form', 'Send regular · Send urgent · Cancel'], ['Assigned to', 'HR team'], ['Messages sent so far', 'None']];
      hr.decide = { prompt: 'You are HR. Check the counts and skipped names. Nobody is messaged until you choose.',
        options: [['Send regular', 'HR chose regular wording'], ['Send urgent', 'HR chose urgent wording'], ['Cancel the run', 'HR cancelled; nobody is messaged']] };
      steps.push(log('log7', 'Preview waiting for HR'));
      return { rec, steps, outcome: { kind: 'person', title: 'Preview waiting for HR',
        text: `${people(n)} ${n === 1 ? 'is' : 'are'} above the ${rules.carryOver}-day carry-over limit. HR sees counts only and picks send regular, send urgent or cancel; nobody is messaged before that.` } };
    }
    hr.status = 'done';
    hr.output = [['HR picked', CHOICE[sc.choice]], ['Picked by', rules.uploader]];

    const send = sc.choice !== 'cancel';
    steps.push({ node: 'if1', role: 'branch', taken: send ? 'true' : 'false', paths: [['false', 'Cancel'], ['true', 'Send regular or urgent']],
      why: send ? `HR picked ${CHOICE[sc.choice].toLowerCase()}` : `HR picked cancel: the preview showed the ${report.period}, an old file` });

    if (!send) {
      steps.push({ ...log('log8', `Cancelled by ${rules.uploader}: nobody messaged`), focus: true });
      return { rec, steps, outcome: { kind: 'ok', title: 'Cancelled, nobody messaged',
        text: 'HR spotted a two-week-old file in the preview and cancelled. The run is logged with who stopped it, and no employee or manager heard anything.' } };
    }

    steps.push({ node: 'loop', role: 'step', status: 'done',
      input: [['Matched people', String(n)], ['Skipped', 'Already listed in the preview']],
      output: [['Runs', `${n}, one per person`], ['People', m.matched.map((p) => p.name)]] });

    const p0 = m.matched[0];
    const e = employeeDM(p0, report, sc.choice);
    steps.push({ node: 'emp', role: 'step', status: 'done',
      input: [['Message type', `${m.type}, ${sc.choice}`], ['First person', `${p0.name} (${p0.id})`]],
      output: [['Sent', `${n} of ${n} employee DMs`], ['Shown below', `The DM to ${p0.name}`]],
      message: { label: `Slack DM to ${p0.name} · simulated · not sent`, ...e } });

    const failed = sc.fail === 'manager';
    const bad = m.matched[m.matched.length - 1];
    const mgr = { node: 'mgr', role: 'step', input: [['Managers', [...new Set(m.matched.map((p) => p.manager))]], ['Per person', 'One DM per team member']] };
    steps.push(mgr);
    if (failed) {
      mgr.status = 'failed';
      mgr.output = [['Sent', `${n - 1} of ${n} manager DMs`], ['Failed', `${bad.manager}, about ${bad.name}: Slack says the account is inactive (simulated)`]];
    } else {
      mgr.status = 'done';
      mgr.output = [['Sent', `${n} of ${n} manager DMs`], ['Shown below', `The DM to ${p0.manager}`]];
      mgr.message = { label: `Slack DM to ${p0.manager} · simulated · not sent`, ...managerDM(p0, report) };
    }

    steps.push({ node: 'if2', role: 'branch', taken: failed ? 'false' : 'true', paths: [['true', 'Yes'], ['false', 'Failed']],
      why: failed ? `The manager DM about ${bad.name} was not delivered` : 'Every employee and manager DM was delivered' });

    if (failed) {
      steps.push(log('log13', `Failed: manager DM about ${bad.name}`,
        `The manager DM about ${bad.name} (${bad.id}) to ${bad.manager} was not delivered: the Slack account is inactive. The other DMs went out. Open the run to resend it.`));
      return { rec, steps, outcome: { kind: 'error', title: 'One DM failed, HR alerted',
        text: `The manager DM about ${bad.name} was not delivered. The failure was logged and HR was alerted with a link to resend it; the other DMs went out.` } };
    }
    const skipNote = m.skipped.length ? m.skipped.map((s) => `${s.name || s.handle} was skipped (${s.why}) and listed for HR.`).join(' ') : 'Nobody was skipped.';
    steps.push({ ...log('log12', `Sent ${n} employee and ${n} manager DMs, each logged`), focus: true });
    return { rec, steps, outcome: { kind: 'ok', title: `${CHOICE[sc.choice].replace('Send ', '')} nudges sent and logged`.replace(/^./, (c) => c.toUpperCase()),
      text: `${n} employees and their managers got a personal DM with only their own figures. ${skipNote}` } };
  }

  /* ---------- the canvas ---------- */
  const NODES = [
    { id: 't', kind: 'trigger', col: 0, icon: 'inbox', label: 'HR uploads a report', sub: 'Slack: new file', tl: 'HRIS report lands in Slack', n: 1, app: 'Slack', act: 'New file', note: 'HR drops a time-off or timesheet report from the HRIS into a private HR channel.' },
    { id: 'ext', kind: 'node', col: 1, icon: 'clipboard', label: 'Extract the report text', sub: 'Files: extract text', n: 2, app: 'Files', act: 'Extract text from file', note: 'Turns the uploaded file into rows and columns the next steps can read.' },
    { id: 'dir', kind: 'node', col: 2, icon: 'table', label: 'Load employee directory', sub: 'Zapier Tables: find records', tl: 'Load the employee directory', n: 3, app: 'Zapier Tables', act: 'Find records', note: 'One find-many lookup returns person ID, email and manager for everyone.' },
    { id: 'mem', kind: 'node', col: 3, icon: 'users', label: 'Fetch Slack members once', sub: 'Slack: API request', n: 4, app: 'Slack', act: 'API request', note: 'A single member-list request, so matching never needs a lookup per person.' },
    { id: 'code', kind: 'node', col: 4, icon: 'filter', label: 'Sort report, match people', sub: 'Code: run code', tl: 'Code: sort report, match people', n: 5, app: 'Code', act: 'Run code', note: 'Detects the report type from its columns, keeps balances above your carry-over limit, and separates matched people from unmatched ones.' },
    { id: 'prev', kind: 'node', col: 5, icon: 'message', label: 'Show HR the preview', sub: 'Slack: channel message', tl: 'Show HR the run preview', n: 6, app: 'Slack', act: 'Channel message', note: 'Report type, counts of employee and manager DMs, and who is skipped and why. No individual figures.' },
    { id: 'hr', kind: 'node', tone: 'hu', col: 6, icon: 'user', label: 'HR picks send or cancel', sub: 'Task: waits for a person', n: 7, app: 'Human in the Loop', act: 'Collect data', note: 'A form with three choices: send regular, send urgent or cancel. Nothing goes out until HR picks one.' },
    { ...logNode('log7', 7, 'low', 7), note: "Records that the run is waiting on HR's choice at step 7. The demo adds this row so a paused run leaves a trace; the template's run simply waits." },
    { id: 'if1', kind: 'if', col: 7, icon: 'split', label: 'Send or cancel?', sub: "If: HR's choice", tl: 'Which button?', note: 'True for send regular or send urgent. False for cancel: the run is logged and nobody is messaged.' },
    logNode('log8', 8, 'low', 8),
    { id: 'loop', kind: 'node', col: 8, icon: 'repeat', label: 'Repeat for each match', sub: 'Looping: each person', tl: 'Repeat for each matched person', n: 9, app: 'Looping', act: 'Loop', note: 'Unmatched people already appear in the preview, so only matches are looped.' },
    { id: 'emp', kind: 'node', col: 9, icon: 'send', label: 'Message the employee', sub: 'Slack: direct message', n: 10, app: 'Slack', act: 'Direct message', note: "A path per message type (time-off balance, missing timesheet regular or urgent) picks the wording. Shows only this person's own figures." },
    { id: 'mgr', kind: 'node', col: 10, icon: 'message', label: 'Message their manager', sub: 'Slack: direct message', n: 11, app: 'Slack', act: 'Direct message', note: "One message per team member, showing only that person's figures." },
    { id: 'if2', kind: 'if', col: 11, icon: 'split', label: 'DMs sent?', sub: 'If', tl: 'Succeeded?', note: 'True when both DMs were delivered. False logs the failure and alerts HR with a link to resend.' },
    logNode('log12', 12, 'main', 12),
    logNode('log13', 12, 'low', 13),
  ];
  const EDGES = [['t', 'main', 'ext'], ['ext', 'main', 'dir'], ['dir', 'main', 'mem'], ['mem', 'main', 'code'], ['code', 'main', 'prev'],
    ['prev', 'main', 'hr'], ['hr', 'main', 'log7'], ['hr', 'main', 'if1'], ['if1', 'false', 'log8'], ['if1', 'true', 'loop'],
    ['loop', 'main', 'emp'], ['emp', 'main', 'mgr'], ['mgr', 'main', 'if2'], ['if2', 'true', 'log12'], ['if2', 'false', 'log13']];
  const STICKIES = [
    { x: 20, w: 440, title: 'New hires: separate workflows', text: 'When the HRIS marks a new starter, separate workflows send a Slack welcome and an email, each logged.' },
    { x: 616, w: 340, title: 'HR approves every run', text: 'Nobody is messaged until HR sees who is skipped and picks send regular, send urgent or cancel.' },
    { x: 1096, w: 460, title: 'Personal, never broadcast', text: 'Each person sees only their own figures. Every DM is logged, and a failed one alerts HR to resend.' },
  ];

  window.WorkflowDemo.start({
    slug: 'hr-nudge-engine',
    recordLabel: 'Report',
    recordNoun: 'the report',
    decideNote: 'In the template HR picks in a Human in the Loop form, and the choice is saved with the run.',
    nodes: NODES, edges: EDGES, stickies: STICKIES, scenarios: SCENARIOS,
    run(sc) {
      const report = REPORTS[sc.report];
      const res = simulate(sc, report, RULES);
      return { ...res, record: `${report.label} · ${report.period} · ${report.rows.length} people · uploaded by ${RULES.uploader} to ${RULES.channel}` };
    },
  });
})();
