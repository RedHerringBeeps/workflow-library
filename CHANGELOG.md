# Changelog

All notable changes to this library. Versions follow [Semantic Versioning](https://semver.org):
a new template or add-on is a minor release, wording and diagram fixes are patches, and a schema change is a major release.

## [Unreleased]

### Added
- An interactive demo of the Inbound Lead Qualifier: pick one of four one-click scenarios (good lead, unsure lead, nothing found, something breaks) and watch the workflow run on a made-up lead, with each step's input and output, the routing decision, the human checkpoints and the error alert. There is no free-text input. The AI steps are simulated with fixed rules; nothing is sent, stored or fetched.
- The demo draws the workflow as a left-to-right canvas: nodes light up in run order with item counts on connections, success, error and waiting states, labelled true/false outputs, agent sub-nodes and sticky notes. Click a node for its input and output.
- An optional `demo` field in `template.json`, checked by the validator and linked from the template page, the library card and the README.
- A simpler template page, used by the Inbound Lead Qualifier first: the workflow demo at the top, then "What it does" in plain words and three one-line safety points. The business case, steps, design decisions and add-ons fold into a Details section that starts closed.
- Optional `summary`, `safety` and `embed` fields in `template.json` that switch a template to the simpler page, checked by the validator (summary at most 45 words, three safety lines of at most 14 words each).
- A framed version of the demo for the template page, with fewer words: no sticky notes or node subtitles, and step details open only when a step is clicked.

## [1.1.0] - 2026-12-06

### Added
- Licences: CC BY 4.0 for the templates and their documentation, MIT for the scripts, site code and CI.
- A pre-push hook that blocks a push containing a private term or failing validation.
- The library website at polishuk.net, linked from the README.

### Fixed
- The validator masks private terms in its output and accepts newline-separated term lists.

## [1.0.0] - 2026-12-06

### Added
- Eight templates: Partner Inbox Agent, Self-Learning IT Helpdesk, Customer Pulse Briefings, Stripe to NetSuite Invoice Sync, Inbound Lead Qualifier, Discount Eligibility Reviewer, HR Nudge Engine and Referral Loop.
- Shared logging and alerting building blocks used by every template.
- Generated READMEs with Mermaid diagrams, a single-page website and a JSON export.
- CI that validates the data, runs a privacy scan and fails when generated files are out of date.
- GitHub Pages deploy from `main`.
