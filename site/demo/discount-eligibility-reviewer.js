/* Discount Eligibility Reviewer: demo data for the shared engine in canvas.js.
 *
 * This file supplies only the canvas (nodes, edges, sticky notes), the scenarios and run(), which
 * turns a scenario into steps. Rules: docs/demo-style-guide.md. No eval, no new Function, no
 * string timers, no HTML strings, no network: plain values in, plain values out.
 */
(() => {
  'use strict';
  const { logNode, logStep, slugOf, listText, clock } = window.WorkflowDemo;
  const WORKFLOW = 'Discount Eligibility Reviewer';

  /* ---------- fixed choices ---------- */
  const ALLOWED = ['approved', 'declined', 'pending'];
  const RULES = {
    Startup: ['Founded in 2021 or later', 'Fewer than 50 employees', 'Independent, no parent company'],
    'Non-profit': ['Registered as a charity', 'Has a non-profit mission', 'Not a government body'],
    Education: ['Accredited school or college', 'Teaches enrolled students', 'Publicly funded or non-commercial'],
  };
  const SCENARIOS = [
    { id: 'eligible', title: 'Eligible startup', sub: 'Reviewer confirms approval', app: 'brightfern', fail: 'none' },
    { id: 'review', title: 'Unclear answer', sub: 'Sources disagree', app: 'harborlight', fail: 'none' },
    { id: 'pending', title: 'Missing proof', sub: 'Accreditation not found', app: 'westmere', fail: 'none' },
    { id: 'breaks', title: 'Something breaks', sub: 'Sheet update fails', app: 'brightfern', fail: 'save' },
  ];

  /* Fictional applicants. Evidence per rule, in rule order: [state, fact, where it was found].
   * state is yes, no, missing (nothing found) or conflict (two sources disagree); a missing rule also
   * says which proof to ask for. The path is
   * turned into a web address under the reserved .example domain; 'site' means the applicant's own. */
  const SAMPLES = [
    { id: 'brightfern', org: 'Brightfern Labs', type: 'Startup', contact: 'Jules Okafor', detail: 'Founded 2024, 12 staff',
      evidence: [['yes', 'Registered in 2024', 'registry.example/'], ['yes', 'About 12 employees listed', 'site/team'], ['yes', 'No parent company named', 'news.example/']] },
    { id: 'harborlight', org: 'Harborlight Pantry', type: 'Non-profit', contact: 'Sam Reyes', detail: 'Community food bank',
      evidence: [['conflict', 'Own site says registered; the charity register shows the entry removed in 2025', 'charities.example/'],
        ['yes', 'Runs free food parcels for local families', 'site/about'], ['yes', 'Run by volunteers, not a council service', 'site/about']] },
    { id: 'westmere', org: 'Westmere Community College', type: 'Education', contact: 'Dana Lindqvist', detail: 'Evening and weekend courses',
      evidence: [['missing', 'No accreditation listing found', null, 'Proof of accreditation, such as a certificate or the accrediting body’s listing'], ['yes', 'Course pages list enrolled cohorts', 'site/courses'],
        ['yes', 'Funded by the town council', 'site/about']] },
  ];

  /* ---------- the simulation (pure: values in, steps out) ---------- */
  let seq = 2040;

  const urlOf = (app, where) => (where.startsWith('site/') ? `https://${app.domain}/${where.slice(5)}` : `https://${where}${slugOf(app.org)}`);

  /* Stands in for ChatGPT with web search: fixed rules, so the same applicant always gives the same answer. */
  function research(app) {
    const rules = RULES[app.type];
    const checks = [], reasons = [], sources = [], missing = [];
    app.evidence.forEach(([state, fact, where, need], i) => {
      const src = where ? urlOf(app, where) : null;
      if (src && !sources.includes(src)) sources.push(src);
      if (state === 'missing') missing.push(need || `Proof for "${rules[i]}"`);
      reasons.push(`${rules[i]}: ${fact}`);
      checks.push([state === 'yes', `${rules[i]}: ${fact}${src ? '' : ' (no source)'}`, 0]);
    });
    const has = (s) => app.evidence.some(([state]) => state === s);
    let decision, rule;
    if (has('conflict')) { decision = 'likely eligible'; rule = 'Sources disagree, so the simulated model hedges and answers "likely eligible"'; }
    else if (has('no')) { decision = 'declined'; rule = 'A rule is clearly not met, so the answer is declined'; }
    else if (has('missing')) { decision = 'pending'; rule = 'A rule has no source, so the answer is pending with the missing proof listed'; }
    else { decision = 'approved'; rule = 'Every rule is backed by a source, so the answer is approved'; }
    checks.push([ALLOWED.includes(decision) && decision !== 'pending', rule, 0]);
    return { rules, decision, reasons, sources, missing, checks };
  }

  /* Stands in for the Code step: the fixed decision vocabulary and required fields. */
  function validate(r) {
    const allowed = ALLOWED.includes(r.decision);
    const fields = r.reasons.length > 0 && (r.sources.length > 0 || r.decision === 'pending');
    const status = !allowed || !fields ? 'Needs review' : r.decision === 'pending' ? 'Pending' : 'Awaiting sign-off';
    return { status, items: [
      [allowed, `Decision "${r.decision}" is ${allowed ? '' : 'not '}one of approved, declined or pending`, 0],
      [fields, 'Decision, reasons and sources are all present', 0],
      [true, `Status set to ${status.toLowerCase()}`, 0]] };
  }

  function simulate(app, fail) {
    const rec = 'APP-' + (++seq);
    const log = (node, outcome, alert) => logStep({ node, workflow: WORKFLOW, rec, outcome, alert });
    const steps = [];
    steps.push({ node: 't', role: 'trigger', status: 'done',
      input: [['Source', 'Applications sheet (made up)'], ['Status on the row', '(empty), so the row is picked up']],
      output: [['Record', rec], ['Organisation', app.org], ['Website', app.domain], ['Contact', app.contact],
        ['Discount type', app.type], ['Applicant says', app.detail]] });

    const r = research(app);
    steps.push({ node: 'check', role: 'ai', status: 'done',
      input: [['Organisation', app.org], ['Website', app.domain], ['Discount type', app.type], ['Eligibility rules', r.rules]],
      output: [['Decision', r.decision], ['Reasons', r.reasons], ['Sources', r.sources.length ? r.sources : '(none)'],
        ['Missing details', r.missing.length ? r.missing : 'None']],
      checks: { title: 'Reasoning (simulated rules: every rule needs a source)', items: r.checks } });
    steps.push({ node: 'ok1', role: 'branch', taken: 'true', paths: [['false', 'Failed'], ['true', 'Yes']], why: 'The research step returned a reply' });

    const v = validate(r);
    const at = clock();
    steps.push({ node: 'code', role: 'step', status: 'done',
      input: [['Decision', r.decision], ['Reasons', `${r.reasons.length}`], ['Sources', `${r.sources.length}`]],
      output: [['Status', v.status], ['Recommendation', r.decision], ['Review time', at]],
      checks: { title: 'Checks (fixed rules)', items: v.items } });

    const s6 = { node: 'save', role: 'step', input: [['Record', rec], ['Status', v.status]] };
    steps.push(s6);
    if (fail === 'save') {
      s6.status = 'failed';
      s6.output = [['Error', 'Google Sheets did not update the row (simulated)'], ['Status on the row', 'Still empty, so the row is retried']];
      steps.push({ node: 'ok2', role: 'branch', taken: 'false', paths: [['true', 'Yes'], ['false', 'Failed']], why: 'The row update failed' });
      steps.push(log('log7', 'Failed: row not updated',
        `The sheet update for ${rec} failed. AI recommendation: ${r.decision}, with ${r.sources.length} sources. The status stays empty, so the row is picked up again.`));
      return { rec, steps, outcome: { kind: 'error', title: 'Failed, owners alerted', text: 'The sheet update failed. The alert carries the AI recommendation, so nothing is lost, and the empty status means the row is retried.' } };
    }
    s6.status = 'done';
    s6.output = [['Row updated', [`Status: ${v.status}`, `${r.reasons.length} reasons`, `${r.sources.length} sources`,
      `Missing details: ${r.missing.length ? r.missing.length : 'none'}`, `Reviewed at ${at}`]]];
    steps.push({ node: 'ok2', role: 'branch', taken: 'true', paths: [['true', 'Yes'], ['false', 'Failed']], why: 'The row was updated' });

    const needsReview = v.status === 'Needs review';
    steps.push({ node: 'rev', role: 'branch', taken: needsReview ? 'true' : 'false', paths: [['true', 'Needs review'], ['false', 'Approved, declined or pending']],
      why: needsReview ? `"${r.decision}" did not pass the check` : `"${r.decision}" passed the check` });
    if (needsReview) {
      const s8 = log('log8', 'Needs review: reviewer alerted');
      s8.status = 'waiting';
      s8.focus = true;
      s8.output = [s8.output[0], ['Reviewer alert', 'Link to the row (simulated)']];
      s8.decide = { prompt: `You are the reviewer. The AI answered "${r.decision}", which is not an allowed decision, so you decide by hand.`,
        options: [['Approve', 'Reviewer set status: approved'], ['Decline', 'Reviewer set status: declined'], ['Mark pending', 'Reviewer set status: pending']] };
      steps.push(s8);
      return { rec, steps, outcome: { kind: 'person', title: 'Sent to a reviewer', text: `The answer "${r.decision}" is not an allowed decision, so the row was saved as needs review and a reviewer decides by hand. Nothing reached billing.` } };
    }

    const pending = r.decision === 'pending';
    steps.push({ node: 'pend', role: 'branch', taken: pending ? 'true' : 'false', paths: [['true', 'Pending'], ['false', 'Approved or declined']],
      why: pending ? 'The recommendation is pending' : `The recommendation is ${r.decision}` });
    if (pending) {
      const ask = r.missing.map((m) => '- ' + m).join('\n');
      steps.push({ node: 'draft', role: 'human', status: 'waiting',
        input: [['Record', rec], ['Missing details', r.missing]],
        output: [['Draft', `To ${app.contact}, the applicant`], ['Sent', 'No: a person reviews and sends it']],
        message: { label: 'Draft to the applicant · simulated · not sent', subject: `Your ${app.type.toLowerCase()} discount application (${rec})`,
          body: `Hi ${app.contact.split(' ')[0]},\n\nThank you for applying. To finish the review we need:\n\n${ask}\n\nReply to this email with the document or a link and we will pick your application up again.\n\nBest regards,\n[Reviewer name]` },
        decide: { prompt: 'You are the reviewer. The request stays a draft until you send it.',
          options: [['Send the request', 'Reviewer sent the request (simulated)'], ['Edit it first', 'Reviewer is editing the draft']] } });
      steps.push(log('logp', 'Pending: request drafted'));
      return { rec, steps, outcome: { kind: 'person', title: 'Request drafted for a person', text: 'Accreditation could not be found online, so the case is pending. A request listing the missing proof waits as a draft for a person to send.' } };
    }

    steps.push({ node: 'approve', role: 'human', status: 'done', focus: true,
      note: 'Posts the recommendation, reasons and sources in Slack and waits. In this scenario the reviewer confirms; until someone responds, nothing moves on.',
      input: [['Recommendation', r.decision], ['Reasons', r.reasons], ['Sources', r.sources]],
      output: [['Reviewer response', 'Confirmed (simulated)'], ['Reviewer', 'Kai Ostrander (made up)'], ['Responded at', clock()]] });
    const final = r.decision === 'approved' ? 'Approved' : 'Declined';
    steps.push({ node: 'record', role: 'step', status: 'done',
      input: [['Record', rec], ['Reviewer response', 'Confirmed']],
      output: [['Final status', final], ['Reviewer', 'Kai Ostrander'], ['Signed off', clock()], ['Goes to billing', 'Yes: the reviewer confirmed']] });
    steps.push({ node: 'billing', role: 'step', status: 'done',
      input: [['Final status', final], ['Discount type', app.type]],
      output: [['To', 'Billing team inbox'], ['Sent', 'No: simulated']],
      message: { label: 'Email to billing · simulated · not sent', subject: `Discount ${final.toLowerCase()}: ${app.org} (${rec})`,
        body: `Hello billing team,\n\n${app.org} is ${final.toLowerCase()} for the ${app.type.toLowerCase()} discount, confirmed by Kai Ostrander.\n\nEvidence:\n${r.reasons.map((x) => '- ' + x).join('\n')}\n\nSources: ${listText(r.sources)}\n\nThe full record is on the applications sheet.` } });
    steps.push(log('log13', `${final}, billing notified`));
    return { rec, steps, outcome: { kind: 'ok', title: 'Confirmed and billing notified', text: `The reviewer confirmed the ${r.decision === 'approved' ? 'approval' : 'decline'} with ${r.sources.length} sources in hand, the decision was recorded and billing was emailed. Nothing changed before sign-off.` } };
  }

  /* ---------- the canvas ---------- */
  const NODES = [
    { id: 't', kind: 'trigger', col: 0, icon: 'table', label: 'New application row', sub: 'Google Sheets: new row', tl: 'New or updated application', n: 1, app: 'Google Sheets', act: 'New or updated row', note: 'Starts on rows with an empty status, so each application is reviewed once. The filter that skips finished rows (template step 2) is folded in here.' },
    { id: 'check', kind: 'agent', tone: 'ai', col: 1, icon: 'bot', label: 'Check eligibility online', sub: 'Agent: decision and sources', tl: 'ChatGPT: check eligibility online', n: 3, app: 'ChatGPT', act: 'Conversation', note: 'Searches the web for proof of each rule, such as registration, accreditation or company stage. Returns decision, reasons, sources and missing details.' },
    { id: 'check_m', kind: 'sub', tone: 'ai', parent: 'check', icon: 'cpu', label: 'Model', sub: 'Simulated', note: 'Stands in for the language model. Fixed rules, so the same applicant always gives the same answer. No AI call is made.' },
    { id: 'check_t', kind: 'sub', tone: 'ai', parent: 'check', icon: 'search', label: 'Web search', sub: 'Simulated', note: 'Stands in for the web search tool. It returns made-up sources under the reserved .example domain; nothing is fetched.' },
    { id: 'ok1', kind: 'if', col: 3, icon: 'split', label: 'Research succeeded?', sub: 'If', tl: 'Succeeded?', note: 'False on a timeout, error or empty reply. The failure is logged and alerted, and the status stays empty for a retry.' },
    logNode('log4', 4, 'low', 4),
    { id: 'code', kind: 'node', col: 4, icon: 'shield', label: 'Check the recommendation', sub: 'Code: run code', tl: 'Code: check the recommendation', n: 5, app: 'Code', act: 'Run code', note: 'Confirms required fields and allowed decision values; anything else becomes needs review. Adds a review timestamp.' },
    { id: 'save', kind: 'node', col: 5, icon: 'database', label: 'Save recommendation and sources', sub: 'Google Sheets: update row', n: 6, app: 'Google Sheets', act: 'Update row', note: 'Writes status, reasons, sources, missing details and timestamp. Approvals and declines wait as awaiting sign-off.' },
    { id: 'ok2', kind: 'if', col: 6, icon: 'split', label: 'Row saved?', sub: 'If', tl: 'Succeeded?', note: 'True when the row was updated. False logs and alerts, and the alert carries the AI recommendation so nothing is lost.' },
    logNode('log7', 7, 'low', 7),
    { id: 'rev', kind: 'if', col: 7, icon: 'split', label: 'Needs review?', sub: 'If: which outcome', tl: 'Which outcome? Needs review', note: 'True when the AI output failed the check. A reviewer then decides by hand instead of the answer being guessed.' },
    { ...logNode('log8', 8, 'low', 8), label: 'Alert a reviewer', tl: 'Log & alert: reviewer needed', note: 'The shared building block writes the audit row and sends a reviewer a link to the row to decide by hand.' },
    { id: 'pend', kind: 'if', col: 8, icon: 'split', label: 'Pending?', sub: 'If: which outcome', tl: 'Which outcome? Pending', note: 'True when proof is missing. False means approved or declined, which go to a reviewer for sign-off.' },
    { id: 'draft', kind: 'node', tone: 'hu', col: 9, row: 'low', icon: 'user', label: 'Draft missing-details request', sub: 'Task: waits for a person', n: 14, app: 'Gmail', act: 'Create draft', note: 'Addressed to the applicant, listing exactly which proof is needed. A person reviews and sends it.' },
    { ...logNode('logp', 10, 'low'), tl: 'Log & alert (shared)', note: 'Writes the audit row for the pending case. The template’s pending path ends at the draft; the demo logs it so every path leaves a record.' },
    { id: 'approve', kind: 'node', tone: 'hu', col: 9, icon: 'user', label: 'Reviewer confirms or overrules', sub: 'Task: waits for a person', n: 9, app: 'Slack', act: 'Request approval', note: 'Shows the recommendation, reasons and sources. Nothing is final until a person responds.' },
    { id: 'record', kind: 'node', col: 10, icon: 'database', label: 'Record the final decision', sub: 'Google Sheets: update row', n: 10, app: 'Google Sheets', act: 'Update row', note: 'Writes final status, reviewer and sign-off time. Only a confirmed decision goes on to billing (template step 11); an overrule returns the row to needs review.' },
    { id: 'billing', kind: 'node', col: 11, icon: 'mail', label: 'Notify billing of decision', sub: 'Gmail: send email', n: 12, app: 'Gmail', act: 'Send email', note: 'Sends the confirmed decision, discount type and evidence so billing can apply or withhold the discount.' },
    logNode('log13', 12, 'main', 13),
  ];
  const EDGES = [['t', 'main', 'check'], ['check', 'main', 'ok1'], ['ok1', 'true', 'code'], ['ok1', 'false', 'log4'],
    ['code', 'main', 'save'], ['save', 'main', 'ok2'], ['ok2', 'true', 'rev'], ['ok2', 'false', 'log7'],
    ['rev', 'true', 'log8'], ['rev', 'false', 'pend'], ['pend', 'true', 'draft'], ['pend', 'false', 'approve'], ['draft', 'main', 'logp'],
    ['approve', 'main', 'record'], ['record', 'main', 'billing'], ['billing', 'main', 'log13']];
  const STICKIES = [
    { x: 140, w: 420, title: 'Evidence before opinion', text: 'Every rule needs a web source. Answers other than approved, declined or pending go to a reviewer.' },
    { x: 800, w: 340, title: 'Pending asks a precise question', text: 'The missing proof is listed, and the request is drafted for a person to send.' },
    { x: 1170, w: 400, title: 'A person signs off first', text: 'Billing hears nothing until a reviewer confirms. An overrule sends the row back to needs review.' },
  ];

  window.WorkflowDemo.start({
    slug: 'discount-eligibility-reviewer',
    recordLabel: 'Application',
    recordNoun: 'the application',
    decideNote: 'In the template the person does this in Slack, Gmail or the sheet, and the decision is saved on the row.',
    nodes: NODES, edges: EDGES, stickies: STICKIES, scenarios: SCENARIOS,
    run(sc) {
      const s0 = SAMPLES.find((x) => x.id === sc.app);
      const app = { ...s0, domain: slugOf(s0.org) + '.example' };
      const res = simulate(app, sc.fail);
      return { ...res, record: `${app.org} · ${app.type} discount · ${app.detail} · ${app.domain}` };
    },
  });
})();
