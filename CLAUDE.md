# Gilgit Wheels

@AGENTS.md

## Keeping the spec in sync

- `spec.md` is the product spec and the source of truth: scope, site map, feature specs, data model, acceptance criteria and build order.
- The spec is edited in claude.ai and pushed to this repo. **At the start of every task, run `git pull` first** so you work from the latest `spec.md`.
- If the pull brings a change to `spec.md`, read the diff (`git diff HEAD@{1} -- spec.md`) and tell the user what changed in the spec before you start coding.
- Don't edit `spec.md` here unless the user asks; suggest the change instead, so the spec stays the same in both places.
