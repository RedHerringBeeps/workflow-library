/* Referral Loop: demo data for the shared engine in canvas.js.
 *
 * This file supplies only the canvas (nodes, edges, sticky notes), the scenarios and run(), which
 * turns a scenario into steps. Rules: docs/demo-style-guide.md. No eval, no new Function, no
 * string timers, no HTML strings, no network: plain values in, plain values out.
 *
 * The template's daily run goes through every referred candidate; the demo follows one candidate
 * per scenario. The template has no AI steps, so nothing here is simulated AI: the stage lookup
 * and the filters are the template's own fixed rules.
 */
(() => {
  'use strict';
  const { logNode, logStep, errorSteps, slugOf, clock } = window.WorkflowDemo;
  const WORKFLOW = 'Referral Loop';

  /* ---------- fixed choices ---------- */
  /* Your mapping from ATS stage to the bucket referrers may see. Anything not listed is hidden. */
  const STAGE_MAP = {
    'Application review': 'screening', 'Recruiter screen': 'screening',
    'Technical interview': 'interviewing', 'Final interview': 'interviewing',
    'Offer extended': 'offer', 'Hired': 'closed', 'Rejected': 'closed', 'Withdrawn': 'closed',
  };
  const MAP_TEXT = ['Application review, Recruiter screen → screening', 'Technical interview, Final interview → interviewing',
    'Offer extended → offer', 'Hired, Rejected, Withdrawn → closed', 'Any other stage → hidden'];
  const RECRUITER = { 'Backend engineer': 'Noa Brenner', 'Product designer': 'Eitan Vale', 'Data analyst': 'Rina Castell' };
  const SCENARIOS = [
    { id: 'moved', title: 'Bucket moved', sub: 'Screening to interviewing', cand: 'tomas', fail: 'none' },
    { id: 'noemail', title: 'Email missing', sub: 'No company email', cand: 'ines', fail: 'none' },
    { id: 'noslack', title: 'Not in Slack', sub: 'Referrer not matched', cand: 'arjun', fail: 'none' },
    { id: 'breaks', title: 'Something breaks', sub: 'ATS does not answer', cand: 'tomas', fail: 'ats' },
  ];

  /* Fictional candidates and referrers. Company emails are built from the name under example.com. */
  const SAMPLES = [
    { id: 'tomas', candidate: 'Tomas Ferreira', role: 'Backend engineer', stage: 'Technical interview', saved: 'screening',
      referrer: 'Maya Lindqvist', hasEmail: true, inSlack: true },
    { id: 'ines', candidate: 'Ines Moreau', role: 'Product designer', stage: 'Recruiter screen', saved: null,
      referrer: 'Sam Okoro', hasEmail: false, inSlack: true },
    { id: 'arjun', candidate: 'Arjun Mehta', role: 'Data analyst', stage: 'Offer extended', saved: 'interviewing',
      referrer: 'Lea Novak', hasEmail: true, inSlack: false },
  ];
  const emailOf = (name) => slugOf(name).replace(/-/g, '.') + '@example.com';
  const first = (name) => name.split(' ')[0];

  /* ---------- the simulation (pure: values in, steps out) ---------- */
  let seq = 1040;

  function dmText(c, bucket) {
    const hi = `Hi ${first(c.referrer)},`;
    const who = `Questions? Your recruiter for this role is ${RECRUITER[c.role]}.`;
    if (!c.saved) {
      return { subject: `Referral received: ${c.candidate}`,
        body: `${hi}\n\nThanks for referring ${c.candidate} for the ${c.role} role. Their application is now in: ${bucket}.\n\nYou will get a message here each time it moves on. ${who}` };
    }
    return { subject: `Referral update: ${c.candidate}`,
      body: `${hi}\n\nAn update on your referral ${c.candidate} (${c.role}): ${c.saved} → ${bucket}.\n\n${who}` };
  }

  function simulate(c, fail) {
    const rec = 'CAND-' + (++seq);
    const steps = [];
    const bucket = STAGE_MAP[c.stage] || 'hidden';
    const change = c.saved ? `${c.saved} → ${bucket}` : `new referral → ${bucket}`;

    steps.push({ node: 't', role: 'trigger', status: 'done',
      input: [['Schedule', 'Every day at 07:00']], output: [['Run', 'Daily referral check'], ['Started', clock()]] });
    steps.push({ node: 'pull', role: 'step', status: 'done',
      input: [['Reads', 'Open referrals, plus those closed in the last 14 days']],
      output: [['Referred candidates', '3 (made up)'], ['This demo follows', `${c.candidate} · ${rec}`]] });
    steps.push({ node: 'read', role: 'step', status: 'done',
      input: [['Candidate ID', rec]],
      output: c.saved ? [['Saved row', 'Found'], ['Last bucket', c.saved], ['HR asked about email', 'No']]
        : [['Saved row', 'None: first sighting'], ['Last bucket', '(none)'], ['HR asked about email', 'No']] });
    steps.push({ node: 'map', role: 'step', status: 'done',
      input: [['ATS stage', c.stage], ['Your mapping', MAP_TEXT]], output: [['Bucket', bucket], ['Internal stage shown to referrer', 'Never']] });
    steps.push({ node: 'chg', role: 'step', status: 'done',
      input: [['Last bucket', c.saved || '(none)'], ['New bucket', bucket]], output: [['Result', 'Continues'], ['Change', change]],
      checks: { title: 'Filter rules', items: [[bucket !== 'hidden', `Bucket ${bucket} is not hidden`, 0],
        [true, c.saved ? `Bucket moved: ${c.saved} → ${bucket}` : 'First sighting: no saved row yet', 0]] } });

    const email = c.hasEmail ? emailOf(c.referrer) : '';
    steps.push({ node: 'ifm', role: 'branch', taken: c.hasEmail ? 'true' : 'false',
      paths: [['true', 'Company email present'], ['false', 'Company email missing']],
      why: c.hasEmail ? `The ATS lists ${email} for ${c.referrer}` : `No company email for ${c.referrer} in the ATS` });

    if (!c.hasEmail) {
      steps.push({ node: 'hrf', role: 'step', status: 'done',
        input: [['HR asked flag', 'Empty']], output: [['Result', 'Continues: first request for this candidate']] });
      steps.push({ node: 'hr', role: 'human', status: 'waiting',
        input: [['Referrer', c.referrer], ['Candidate', `${c.candidate} · ${rec}`]],
        output: [['Sent to', 'HR team (Slack)'], ['Asks for', `${c.referrer}'s company email in the ATS`], ['Referrer messaged', 'No: no verified address']],
        message: { label: 'Slack message to HR · simulated · not sent', subject: 'Company email missing for a referrer',
          body: `Hi HR team,\n\n${c.referrer} referred ${c.candidate} (${c.role}), but the ATS has no company email for ${first(c.referrer)}, so referral updates cannot be sent.\n\nPlease add it in the ATS. The next daily run sends the update. You will get this request only once.` },
        decide: { prompt: `You are HR. Add ${first(c.referrer)}'s company email in the ATS so the referral updates can start.`,
          options: [['Add email in the ATS', `HR added the company email; the next daily run updates ${first(c.referrer)}`],
            ['Leave it for now', 'No change; the flag stops repeat requests and the update waits']] } });
      steps.push({ node: 'hrmark', role: 'step', status: 'done',
        input: [['Candidate ID', rec]], output: [['Saved', ['HR asked: yes', 'Asked on: today', 'Bucket: not saved, so the update goes out once the email exists']]] });
      steps.push({ node: 'hrhist', role: 'log', status: 'done',
        input: [['Candidate ID', rec], ['Event', 'HR asked for referrer email']],
        output: [['History row', `${clock()} · ${rec} · HR asked for ${c.referrer}'s company email`], ['Alert', 'None: nothing failed']] });
      return { rec, steps, outcome: { kind: 'person', title: 'HR asked to add the email',
        text: `No company email for ${first(c.referrer)}, so nothing was sent to a guessed address. HR is asked once; the update goes out on the next run after the fix.` } };
    }

    steps.push({ node: 'slack', role: 'step', status: 'done',
      input: [['Email', email]], output: [['Slack user', c.inSlack ? c.referrer : 'No match'], ['Run continues', c.inSlack ? 'Yes' : 'Yes, so the delivery check can flag it']] });

    const s8 = { node: 'rcr', role: 'step', input: [['Role', c.role], ['Candidate', `${c.candidate} · ${rec}`]] };
    steps.push(s8);
    if (fail === 'ats') {
      s8.status = 'failed';
      s8.output = [['Error', 'The ATS did not answer (simulated)'], ['Bucket', 'Not saved, so tomorrow\'s run retries']];
      steps.push(...errorSteps({ workflow: WORKFLOW, zap: 'Referrer updates', step: "8. Code: find role's recruiter", rec,
        outcome: 'Failed: ATS did not answer', alert: `Step 8 (find the role's recruiter) stopped: the ATS did not answer. Nothing was sent for ${rec} and its bucket is unsaved, so tomorrow's run retries.` }));
      return { rec, steps, outcome: { kind: 'error', title: 'Failed, owners alerted',
        text: 'The ATS did not answer during the recruiter lookup. The error watcher logged it and alerted the owners; nothing was sent, and tomorrow\'s run retries.' } };
    }
    s8.status = 'done';
    s8.output = [['Recruiter', RECRUITER[c.role]], ['Found in Slack', 'Yes']];

    const d = dmText(c, bucket);
    steps.push({ node: 'dm', role: 'step', status: 'done',
      input: [['To', c.inSlack ? c.referrer : '(no Slack user)'], ['Kind', c.saved ? 'Bucket move' : 'New referral'], ['Mentions', RECRUITER[c.role]]],
      output: c.inSlack ? [['Delivered', 'Yes (simulated)'], ['Shows', `Bucket names only: ${change}`]]
        : [['Delivered', 'No: no Slack user to message'], ['Error', 'Recipient not found (simulated)']],
      message: c.inSlack ? { label: 'Slack message to the referrer · simulated · not sent', ...d } : undefined });

    steps.push({ node: 'ifd', role: 'branch', taken: c.inSlack ? 'true' : 'false', paths: [['true', 'Yes'], ['false', 'Failed']],
      why: c.inSlack ? 'Slack confirmed the message went out' : 'No Slack match for the referrer, so the message did not go through' });

    if (!c.inSlack) {
      steps.push(logStep({ node: 'log12', workflow: WORKFLOW, rec, outcome: 'Failed: referrer not found in Slack',
        alert: `No Slack user matches ${email}, so ${c.referrer} was not told about ${c.candidate} (${change}). The bucket is unsaved; tomorrow's run tries again.` }));
      return { rec, steps, outcome: { kind: 'manual', title: 'Referrer not in Slack, HR alerted',
        text: 'No Slack account matched the referrer\'s email, so nothing was delivered. HR got the reason, and the bucket stays unsaved so tomorrow\'s run tries again.' } };
    }

    steps.push({ node: 'save', role: 'step', status: 'done',
      input: [['Candidate ID', rec], ['Delivered', 'Yes']], output: [['Saved', [`Bucket: ${bucket}`, 'HR asked flag: cleared']]] });
    steps.push({ node: 'hist', role: 'log', status: 'done',
      input: [['Candidate ID', rec], ['Change', change], ['Referrer', c.referrer], ['Delivery', 'Delivered']],
      output: [['History row', `${clock()} · ${rec} · ${change} · delivered`], ['Edits', 'None: rows are only ever added']] });
    return { rec, steps, outcome: { kind: 'ok', title: 'Referrer updated in Slack',
      text: `${first(c.referrer)} heard that ${first(c.candidate)} moved from ${c.saved} to ${bucket}, with no internal stage name. The new bucket was saved only after the message went out.` } };
  }

  /* ---------- the canvas ---------- */
  const NODES = [
    { id: 't', kind: 'trigger', col: 0, icon: 'calendar', label: 'Run once a day', sub: 'Schedule: every day', n: 1, app: 'Schedule', act: 'Every day', note: 'Kicks off the daily referral check.' },
    { id: 'pull', kind: 'node', col: 1, icon: 'list', label: 'Pull referred candidates', sub: 'Code: read the ATS', tl: 'Code: pull referred candidates', n: 2, app: 'Code', act: 'Run code', note: 'Reads open referrals plus those closed within a window you set, then runs the next steps once per candidate (template step 3). This demo follows one.' },
    { id: 'read', kind: 'node', col: 2, icon: 'table', label: 'Read saved bucket', sub: 'Zapier Tables: find row', n: 4, app: 'Zapier Tables', act: 'Find record', note: "Looks up the candidate's last bucket and whether HR was already asked about the referrer's email." },
    { id: 'map', kind: 'node', col: 3, icon: 'tag', label: 'Translate stage to bucket', sub: 'Formatter: lookup table', n: 5, app: 'Formatter', act: 'Lookup table', note: 'Each ATS stage becomes screening, interviewing, offer or closed. Internal and unmapped stages become hidden.' },
    { id: 'chg', kind: 'node', col: 4, icon: 'filter', label: 'Only new or moved', sub: 'Filter: only continue if', tl: 'New referral or bucket moved', n: 6, app: 'Filter', act: 'Only continue if…', note: 'Lets through only first sightings and real bucket changes. Hidden buckets never pass; anything else ends here quietly, with no message and no row.' },
    { id: 'ifm', kind: 'if', col: 5, icon: 'split', label: 'Company email on file?', sub: 'If: referrer email', tl: 'Referrer email known?', note: "True when the ATS has the referrer's company email. False goes to HR instead of guessing an address." },
    { id: 'slack', kind: 'node', col: 6, icon: 'search', label: 'Match referrer in Slack', sub: 'Slack: find user by email', n: 7, app: 'Slack', act: 'Find user by email', note: 'Continues even with no match, so the delivery check below can flag it.' },
    { id: 'rcr', kind: 'node', col: 7, icon: 'users', label: "Find role's recruiter", sub: 'Code: read the ATS', tl: "Code: find role's recruiter", n: 8, app: 'Code', act: 'Run code', note: 'Reads the open role from the ATS and finds its recruiter in Slack to mention in the message.' },
    { id: 'dm', kind: 'node', col: 8, icon: 'message', label: 'DM the referrer', sub: 'Slack: direct message', n: 9, app: 'Slack', act: 'Direct message', note: 'One template for a new referral or a bucket move. Shows bucket names only and mentions the recruiter.' },
    { id: 'ifd', kind: 'if', col: 9, icon: 'split', label: 'Message delivered?', sub: 'If', note: 'True when the message went out. False covers no Slack match or a message that did not go through.' },
    { id: 'save', kind: 'node', col: 10, icon: 'database', label: 'Store latest bucket', sub: 'Zapier Tables: update row', n: 10, app: 'Zapier Tables', act: 'Update record', note: "Creates or updates the candidate's row with the new bucket and clears the HR asked flag. Runs only after delivery." },
    { id: 'hist', kind: 'node', col: 11, icon: 'log', label: 'Add history row', sub: 'Zapier Tables: add row', n: 11, app: 'Zapier Tables', act: 'Create record', note: 'The audit trail: candidate, previous and new bucket, referrer, delivery result and time. Rows are never edited.' },
    logNode('log12', 10, 'low', 12),
    { id: 'hrf', kind: 'node', col: 6, row: 'low', icon: 'filter', label: 'HR not asked yet', sub: 'Filter: only continue if', tl: 'HR not yet asked', n: 13, app: 'Filter', act: 'Only continue if…', note: 'Ends here quietly if HR already received a request for this candidate, so HR is never asked twice.' },
    { id: 'hr', kind: 'node', tone: 'hu', col: 7, row: 'low', icon: 'user', label: 'HR adds the email', sub: 'Task: waits for a person', tl: 'Ask HR for the email', n: 14, app: 'Slack', act: 'Direct message', note: "Asks HR to add the referrer's company email in the ATS. The referrer hears nothing until a verified email exists." },
    { id: 'hrmark', kind: 'node', col: 8, row: 'low', icon: 'database', label: 'Mark HR as asked', sub: 'Zapier Tables: update row', n: 15, app: 'Zapier Tables', act: 'Update record', note: 'Stores the flag and date but not the bucket, so the referrer is updated once the email exists.' },
    { id: 'hrhist', kind: 'node', col: 9, row: 'low', icon: 'log', label: 'Add history row', sub: 'Zapier Tables: add row', n: 16, app: 'Zapier Tables', act: 'Create record', note: 'The audit trail: records the HR request with candidate ID and time.' },
  ];
  const EDGES = [['t', 'main', 'pull'], ['pull', 'main', 'read'], ['read', 'main', 'map'], ['map', 'main', 'chg'], ['chg', 'main', 'ifm'],
    ['ifm', 'true', 'slack'], ['ifm', 'false', 'hrf'], ['slack', 'main', 'rcr'], ['rcr', 'main', 'dm'], ['dm', 'main', 'ifd'],
    ['ifd', 'true', 'save'], ['ifd', 'false', 'log12'], ['save', 'main', 'hist'],
    ['hrf', 'main', 'hr'], ['hr', 'main', 'hrmark'], ['hrmark', 'main', 'hrhist']];
  const STICKIES = [
    { x: 270, w: 330, title: 'Buckets, not raw stages', text: 'Internal or unknown stages become hidden. Hidden or unchanged candidates stop here quietly: no message, no row.' },
    { x: 620, w: 300, title: 'No guessing at addresses', text: 'Messages go only to a company email. Without one, HR is asked once to add it.' },
    { x: 1100, w: 330, title: 'Save only after delivery', text: 'The new bucket is stored only once the message goes out, so a failed message is retried tomorrow.' },
  ];

  window.WorkflowDemo.start({
    slug: 'referral-loop',
    recordLabel: 'Candidate',
    recordNoun: 'the candidate',
    decideNote: 'In the template HR gets this as a Slack message and fixes the email in the ATS; the next daily run updates the referrer.',
    nodes: NODES, edges: EDGES, stickies: STICKIES, scenarios: SCENARIOS,
    run(sc) {
      const c = SAMPLES.find((x) => x.id === sc.cand);
      const res = simulate(c, sc.fail);
      const extra = c.hasEmail ? '' : ' · no company email on file';
      return { ...res, record: `${c.candidate} · ${c.role} · referred by ${c.referrer} · ATS stage: ${c.stage}${extra}` };
    },
  });
})();
