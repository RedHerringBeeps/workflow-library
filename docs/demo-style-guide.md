# Demo style guide

Every template gets the same two things: a live demo of the workflow and a simple template page. This guide is the spec for both, so the eight templates look and feel like one set. The reference is the Inbound Lead Qualifier: [`site/demo/inbound-lead-qualifier.js`](../site/demo/inbound-lead-qualifier.js) and its template page. When in doubt, do what it does.

## How a demo is built

All demos share one engine, [`site/demo/canvas.js`](../site/demo/canvas.js), and one stylesheet, [`site/demo/demo.css`](../site/demo/demo.css). The engine builds everything a visitor sees: the scenario buttons, legend, record line, canvas, toast, zoom buttons, results panel and step details. It also adds the shared error-watcher row. A demo supplies only data.

| File | What it holds |
|---|---|
| `site/demo/<slug>.js` | The data file: nodes, edges, sticky notes, scenarios and `run()`. The only file with demo-specific logic. |
| `site/demo/<slug>.html` | The full-screen page. Copy the reference page; change only the slug, name, department, record noun in the facts line, and the meta description. |
| `site/demo/<slug>-embed.html` | The frame shown at the top of the template page. Copy the reference embed page; change only the slug and title. |
| `templates/<slug>/template.json` | Add `"demo": "demo/<slug>.html"` and `"embed": "demo/<slug>-embed.html"` after `"lede"`. |

Never edit `canvas.js`, `demo.css`, `site/template.html`, `site/index.html` or `site/library.json` for a single demo. If the engine truly lacks something, write it down in your report instead.

Check your work with:

```
node scripts/check_demo.js <slug> --steps
python -I -X utf8 scripts/validate.py
```

## The data file

```js
(() => {
  'use strict';
  const { logNode, logStep, errorSteps, slugOf, listText, clock } = window.WorkflowDemo;
  const WORKFLOW = 'Template Name';
  // fixed sample records, the simulation, NODES, EDGES, STICKIES, SCENARIOS
  window.WorkflowDemo.start({
    slug: '<slug>',
    recordLabel: 'Lead',            // label before the record line: Lead, Invoice, Ticket, Employee...
    recordNoun: 'the lead',         // ends the alert's links line: "Links: the run · the audit row · the lead"
    decideNote: 'In the template the person does this in HubSpot, and the decision is saved on the task.',
    nodes: NODES, edges: EDGES, stickies: STICKIES, scenarios: SCENARIOS,
    run(scenario) { return { rec, record, steps, outcome }; },
  });
})();
```

`run()` must be deterministic: the same scenario always gives the same steps. The only thing that changes between runs is the record number, which counts up (`LEAD-1041`, `LEAD-1042`), and the clock time in audit rows.

## Canvas conventions

**Layout.** The canvas runs left to right on a fixed grid. Give every node a `col` (0 to 12, columns are 120 px apart) and a `row`:

| Row | y | Use |
|---|---|---|
| `main` (default) | 132 | The happy path, start to end. |
| sub-nodes | 240 | Placed for you under their agent. Don't give them col or row. |
| `low` | 352 | The other branch of a decision: the person, the manual path, the failure. |
| error row | 480 | Reserved for the shared error watcher, which the engine adds. |

- The trigger sits at col 0 on the main row.
- An agent is wider and takes two columns, so the next main-row node goes two columns on (agent at col 1, next node at col 3).
- A branch's lower path starts in the column after its decision. When the flow continues on the main row, the next main-row node also goes in that column.
- Two nodes can't share a cell; the checker catches this.
- **Width limit: 13 columns (col 0 to col 12), about 1600 px.** The graph never wraps onto a second line. If the template has more steps, fold the minor ones (formatters, lookups, filters with no visible effect) into the next node's note. If it has several zaps, show the main one and represent a follow-on zap as one node (for example "Weekly digest", sub "Separate workflow") or in a sticky note.
- **Mobile.** The canvas never reflows. It scales to fit down to 50%, then scrolls sideways, and touch scrolls natively. On a narrow screen the toast sits above the zoom buttons. You don't need to do anything for this.

**Node kinds and anatomy.** A node card is an icon in a rounded square. The label sits below in bold, with a small subtitle under it. An agent is the exception: its label and subtitle sit inside a wider card.

| kind | Looks like | Use for |
|---|---|---|
| `trigger` | Rounded left edge and a bolt mark, no input handle | The one event that starts the workflow. Exactly one per demo. |
| `node` | Square card, input handle on the left, output dot on the right (only if it has an outgoing connection) | Any app step: create, update, send, look up, log. |
| `agent` (tone `ai`) | Wide card with the label inside and a magenta icon | An AI step. Always 1 to 3 sub-nodes. |
| `sub` (tone `ai`) | Small circle under its agent on a dashed line, subtitle `Simulated` | The agent's model and tools: `Model` (icon `cpu`) plus any tool (`Web search` with `search`, `Knowledge base` with `book`, and so on). |
| `if` | Square card with `true` (top) and `false` (bottom) outputs | Every branch. Connect both ports. |
| `node` with tone `hu` | Blue icon; subtitle `Task: waits for a person` | Every human checkpoint: approvals, reviews, decisions. |

- **Labels:** at most 4 words is the target and 5 the hard limit, in sentence case, saying what happens ("Score fit against profile", "Rep approves the draft"). Decisions are short questions ("Task saved?", "Is the verdict clear?").
- **Subtitles:** `App: action` for app steps ("HubSpot: update lead"), `Agent: what it returns` for agents, `If` or `If: <what decides>` for decisions, `Task: waits for a person` for people.
- **Log & alert:** end every path with the shared Log & alert node. Use `logNode(id, col, row, n)` rather than writing one by hand.
- `n` is the step number in the template's own workflow, shown as "Template step n" in step details. Give it to every node that maps to a template step.
- `tl` is an optional longer title for step details, when the canvas label is shortened.

**Icons.** Only the Lucide set already in `canvas.js` (ISC licence): `inbox bot split flag log database user users alert cpu search check clock zap play mail send message bell calendar card receipt dollar table filter refresh repeat tag gift book link shield globe list clipboard trend timer`. No brand logos, no other icon sets, no colours of your own. Conventions: decisions use `split`, agents use `bot`, models use `cpu`, people use `user`, logs use `log`, and record updates use `database`.

**Connections.** `[from, port, to]` with port `main`, `true` or `false`. Connections are curves from the right edge of one node to the left edge of the next. When a run passes along one, it turns green and shows "1 item". Ports `true` and `false` are labelled for you.

**Sticky notes.** 0 to 3 of your own, plus the shared error-watcher note added for you. They sit in the top band (y 14, height 84) above the node they explain, each with a title of at most 6 words and a sentence of at most 22. Use them to explain the rules that make the workflow safe (who decides, what stops the flow), not to describe each step. Give an explicit `x` and `w` so they don't overlap; a sticky's right edge should stay inside the canvas.

**Grid and colour.** A dotted grid on a soft background, with light and dark versions from the shared tokens. Magenta means AI, blue means a person, green means ran, red means failed. All of this comes from `demo.css`.

## Run behaviour

**Scenarios.** Three or four, one click each, in this order:

1. **The normal case** (the first button, run when the page opens): the main path, ending at the human checkpoint if the workflow has one.
2. **An edge case that hits a human checkpoint or a manual path**, such as "Unsure lead", "Missing details" or "Needs review".
3. Optional: **a second distinct path**, such as "Nothing found", "Not eligible" or "No changes".
4. **"Something breaks"** (always last, always this title): one step fails, the run takes its failure branch or the shared error watcher catches it, and the alert fires.

Titles are at most 3 words and subtitles at most 4 ("Good lead / Asks for a demo"). Across the set, at least one scenario must stop at a waiting human step, and at least one must fire the alert.

**Timing.** The engine runs each step for 260 ms, then pauses 140 ms before the next. The canvas follows the running node and ends with the result in view. With reduced motion turned on, the run appears at once. Don't change the timing.

**Node states.** The engine shows idle, running (spinner), success (green tick), error (red), waiting for a person (blue clock) and skipped (faded, for nodes the path didn't reach). You choose a step's state with `status`:

| status | Shows | Use |
|---|---|---|
| `done` | success | A step that ran. |
| `waiting` | waiting | A human checkpoint where the run stops. It needs a `decide` box. |
| `failed` | error | The step that broke in "Something breaks". |
| `alert` | success, "alert sent" | Set for you by `logStep` when you pass an alert text. |

**Steps.** `run()` returns steps in run order. Each one names its canvas node, and each consecutive pair must be joined by a connection on the right port; the checker verifies this.

```js
{ node: 'fit', role: 'ai', status: 'done',             // role: trigger | ai | human | step | log
  input: [['Field', 'value'], ...], output: [['Field', 'value' or ['list', 'items']], ...],
  note: '...',                                          // optional; defaults to the node's note
  checks: { title: 'Reasoning (simulated rules, starting from 50)', items: [[ok, 'text', points], ...] },  // optional
  meter: { value: 82, threshold: 70, label: 'Confidence' },          // optional
  message: { label: 'Draft for the rep · simulated · not sent', subject, body },  // optional
  decide: { prompt: 'You are the rep. ...', options: [['Approve and send', 'what is recorded'], ['Reject', '...']] },
  focus: true }                                          // optional: the step the full page selects at the end
{ node: 'if2', role: 'branch', taken: 'true', paths: [['false', 'Unsure'], ['true', 'Clear verdict']], why: 'Confidence 82 is at or above 70' }
logStep({ node: 'log11', workflow: WORKFLOW, rec, outcome: 'Draft waiting for rep', alert })   // alert text only on failure
...errorSteps({ workflow, zap, step, rec, outcome, alert })   // an unhandled error: shared error watcher row
```

- Every run ends with a Log & alert step: the audit-trail entry.
- `role` must match the node: `ai` on agents, `human` on `hu` nodes, `branch` on decisions.
- `ai` steps should show simple, readable rules (`checks`) instead of pretend reasoning.

**Results panel.** The engine shows the outcome card and toast, then step details for the selected node: input, output, and whichever extras the step carries (the decision with its paths and "Because", the approval checkpoint with its buttons, the error alert, the audit row). The outcome you return:

| kind | Colour | Use |
|---|---|---|
| `person` | blue | The run waits for a person (approval, review, owner decides). |
| `manual` | amber | Flagged for someone to handle by hand. |
| `error` | red | Failed, owners alerted. |
| `ok` | green | Finished with no person needed (for example "No changes, nothing sent"). |

Outcome title: at most 6 words. Text: at most 30 words, saying what happened and why it is safe.

**Record line.** One line above the canvas: the sample record in plain words, at most 25 words, for example `Lumen Robotics · Manufacturing · 201–1000 employees · "We run three warehouses…"`.

## Copy rules

**Template page order** (applied in the simplification phase):

1. A slim title band: department, template name, then "What it does": one or two plain sentences (the `summary` field, at most 45 words).
2. The demo canvas with the scenarios.
3. "Built safely": exactly three one-line bullets (the `safety` field, at most 14 words each), always these three in this order: **Human approval**, **Error alerts**, **Audit trail**. Each says concretely what happens in this workflow. Three across on wide screens, stacked on narrow ones.
4. Details: closed by default, holding everything else.
5. Previous and next.

**Moving between templates.** The sticky header has no horizontal scrolling. It holds "All templates" (the library), a switcher button showing the current template and its department, and previous and next buttons with the neighbouring names (arrows only below 1000 px). The switcher opens a menu of all templates, each labelled with its department, plus "All templates". It is a disclosure of plain links, not inputs: `aria-expanded` on the button, arrow keys, Home and End move through the links, Escape closes and returns focus to the button, and clicking or tabbing away closes it. Links are `#slug` hashes, so the URL stays the source of truth. On phones the menu spans the full width, with tap targets of at least 56 px.

**Word budget.** 150 to 250 visible words on the template page before Details is opened, counting the page text and the demo frame. The page text itself (title, caption, summary, safety, Details label, previous and next) should stay around 120 words. The demo frame should stay around 150: keep node labels short and the record line brief. In the frame, sticky notes and node subtitles are hidden and step details open only on click; the engine handles this.

**Plain-language test.** Someone who has never automated anything should understand the summary and safety lines on first read. Name the people and things they know (salesperson, invoice, new hire, customer), not the machinery (webhook, trigger, sub-Zap, payload, API, LLM, CRM). On the canvas, app names and step types are fine, but node labels still say what happens.

**Banned words in visible text:** production-grade, in production, proven, powerful, seamless, cutting-edge, best-in-class, revolutionary, game-changing, effortless, supercharge, blazing, world-class, robust, and any claim that the workflow runs somewhere or for someone. Templates are designs, not case studies. Never name or hint at an employer, never say the workflow is an n8n or Zapier export, and never use n8n's name or logo on the canvas.

**"Simulated" wording.** The full page uses the facts line `A simulation: the AI steps are fixed rules, nothing is sent or stored, and every <record noun> here is made up.` A template with no AI steps says `A simulation: every step follows fixed rules, nothing is sent or stored, and every <record noun> here is made up.` The template page caption reads `Pick a scenario to watch it run. Simulated with made-up data: nothing is sent.` Agent sub-nodes say `Simulated`. Message boxes say `<what it is> · simulated · not sent`. The alert box says `Slack · owners channel · simulated`.

## Fake data

- Every name, company, person and address is invented and clearly fictional. Web addresses use the reserved `.example` domain (`lumen-robotics.example`, `news.example/…`), and emails use `@example.com`. The validator allows addresses on example domains in demo files and rejects every other address.
- No real companies, products of real companies, people, employers or customers. App names (HubSpot, Slack, Stripe, NetSuite, Zapier) appear only as the tools the template uses.
- Keep sample records small: 3 or 4, one per scenario.

## Safety rules (no code execution)

These are enforced by the page's Content-Security-Policy and by `scripts/validate.py`:

- No `eval`, `new Function`, string timers, `innerHTML`, `outerHTML`, `insertAdjacentHTML` or `document.write`. Text reaches the page only through `textContent`, and you build no DOM yourself: the engine does that from your data.
- No network (`fetch`, XHR, WebSocket, beacons), no storage (cookies, localStorage, IndexedDB), nothing read from the URL, and no real AI or LLM calls.
- No inputs, forms, uploads or free text. Visitors only click buttons.
- Both HTML pages carry the standard CSP meta tag, load `canvas.js` before the data file, and have an empty `<main id="demo"></main>`.

## Accessibility and dark mode

The engine handles these, so don't work around it:

- Every node is a button with a spoken label (name, kind and state), the canvas has a label, scenario buttons use `aria-pressed`, the toast is a status region, and focus rings are visible.
- Keyboard: Tab through the scenarios, the nodes and Previous / Next.
- Colours come from the shared light and dark tokens. Don't add colours, and check both modes.
- Content must not depend on colour alone: states also have icons and spoken text.

## Checklist

Tick every item before handing a demo over:

- [ ] `node scripts/check_demo.js <slug> --steps` passes, and every scenario's path matches the template's real logic.
- [ ] `python -I -X utf8 scripts/validate.py` shows no problems in your files.
- [ ] 3 or 4 scenarios, normal case first, "Something breaks" last; one stops at a person and one fires the alert.
- [ ] Canvas is at most 13 columns, nodes sit on the grid, every branch has both ports connected, and every path ends in Log & alert.
- [ ] Node labels are at most 5 words (target 4); agents have sub-nodes labelled `Simulated`; only Lucide icons from `canvas.js`.
- [ ] At most 3 sticky notes of your own, explaining safety rules, not overlapping.
- [ ] All data is fictional: `.example` domains, `@example.com` emails, invented names.
- [ ] No banned words, no employer, no "n8n" or "export", nothing implying the workflow runs in production.
- [ ] Both HTML pages copied from the reference with only the allowed changes; `template.json` has `demo` and `embed`.
- [ ] You edited only your own files.
