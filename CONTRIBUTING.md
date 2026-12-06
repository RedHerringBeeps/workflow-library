# Contributing

## One-time setup

Turn on the pre-push safety net, which blocks any push whose commits contain a private term or fail validation:

```
git config core.hooksPath scripts/hooks
```

Private terms live in `banned-terms.local.txt` (git-ignored, one per line) and in the `BANNED_TERMS` Actions secret. Matches are always printed masked.

## Workflow

1. Branch from `main`: `feat/<slug>-<topic>`, `fix/<slug>-<topic>` or `docs/<topic>`.
2. Edit the JSON only: `templates/<slug>/template.json`, `shared/shared.json` or `catalog.json`. Never edit generated files by hand.
3. Rebuild and check:
   ```
   python -I -X utf8 scripts/validate.py
   python -I -X utf8 scripts/build_docs.py
   python -I -X utf8 scripts/build_site.py
   ```
4. Commit with [Conventional Commits](https://www.conventionalcommits.org): `feat(stripe-netsuite-invoice-sync): add dunning add-on`.
5. Open a pull request. CI must pass before merge.

## Pull request checklist

- [ ] `validate.py` passes, including the privacy scan.
- [ ] Generated READMEs and `site/` are rebuilt and committed.
- [ ] Labels stay under eight words; notes explain why a step exists, not just what it does.
- [ ] No real names, emails, IDs, internal channel or table names, or business figures.
- [ ] CHANGELOG.md updated for anything user-visible.

## Adding a template

1. Create `templates/<slug>/template.json` (copy an existing one for the shape).
2. Add the slug to `catalog.json` where it should appear.
3. Rebuild, then release with a minor version tag.

## Releasing

Update CHANGELOG.md, commit, then tag: `git tag -a v1.1.0 -m "v1.1.0"` and `git push --follow-tags`.
