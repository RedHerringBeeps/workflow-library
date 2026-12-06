# Architecture

```mermaid
flowchart LR
  T[templates/*/template.json] --> V[validate.py]
  S[shared/shared.json] --> V
  C[catalog.json] --> V
  V --> D[build_docs.py] --> R[README.md files with Mermaid]
  V --> B[build_site.py] --> H[site/index.html + library.json]
  H --> P[GitHub Pages]
```

## Data model

Each template holds its business case (`case`), a high-level route (`stations`), design `decisions`, production-grade `highlights`, the core workflow (`zaps`) and optional `addons` (ideas, trend sources and add-on zaps).

A zap is a tree of nodes:

| Field | Meaning |
|---|---|
| `kind` | `step`, `filter`, `branch`, `path` or `stub` |
| `app`, `action` | The Zapier app and action key |
| `label`, `note` | Short label (max 8 words) and why the step exists |
| `ai`, `human` | Marks AI steps and human checkpoints |
| `new` | Add-on steps only |
| `similar` | Collapses repeated branches into one with a count |
| `children` | Steps that run after this one |

## Why generated files are committed

The READMEs render on GitHub without a build, and the site deploys straight from the repository. CI rebuilds both and fails if the committed copies differ, so the JSON stays the single source of truth.

## Privacy scan

`validate.py` blocks emails, ID-like tokens, phone numbers, links inside zap trees, history words and business figures. Names that must never appear are never committed: CI reads them from the `BANNED_TERMS` secret, and locally from the git-ignored `banned-terms.local.txt`. Matches are printed masked so logs never reveal the list. A pre-push hook (`scripts/hooks/pre-push`, enabled with `git config core.hooksPath scripts/hooks`) runs the same check on every commit being pushed, so nothing reaches GitHub without passing it.
