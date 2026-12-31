# skillpatch

GitHub Action that runs on a release tag, diffs the previous tag against the new one, and opens a **draft pull request** revising or deleting only the `SKILL.md` lines and skill scripts the diff proves stale. Sections with no evidence stay byte-for-byte. A person merges.

Repository: https://github.com/RiCSaucd/skillpatch  
Landing: https://skillpatch.netlify.app/

[Repo2Skill-Evo](https://arxiv.org/abs/2608.21964) found that all 105 release transitions it studied invalidated part of the previous skill set, and that frontier agents asked to repair the skills scored 29.9–69.7% macro F1 because they either missed stale lines or rewrote guidance the patch did not touch. Detect-only tools such as skill-drift stop at a report. skillpatch writes the minimal draft.

v1 is the action and the matcher. An organization freshness dashboard is out of scope.

## Quickstart

Copy this workflow into the repository whose skills should stay current. `fetch-depth: 0` is required so the previous tag is in the clone.

```yaml
name: skillpatch

on:
  release:
    types: [published]
  push:
    tags: ["v*.*.*"]

permissions:
  contents: write
  pull-requests: write

jobs:
  patch-skills:
    runs-on: ubuntu-latest
    steps:
      - uses: actions/checkout@v4
        with:
          fetch-depth: 0
      - uses: RiCSaucd/skillpatch@v1
        with:
          token: ${{ secrets.GITHUB_TOKEN }}
```

The same file is `examples/workflow.yml`. This repository's own workflow, `.github/workflows/skillpatch.yml`, uses `./` so a tag runs the action from the checkout. Pin `RiCSaucd/skillpatch@v1` once that tag exists; until then pin `RiCSaucd/skillpatch@main`.

On a tag the action:

1. Resolves the previous tag with `git describe --tags --abbrev=0 <tag>^`, unless `from` is set.
2. Runs `git diff -M --unified=3 <from>...<to>`.
3. Maps deleted or renamed paths, removed or uniquely renamed definitions, and removed or uniquely renamed flags onto `SKILL.md` lines and scripts in each skill directory.
4. Revises a line when every stale token has one replacement. Deletes the line when a token has no safe replacement.
5. Leaves every other line unchanged, including whole sections with no stale line.
6. Pushes branch `skillpatch/<tag>` and opens a draft pull request whose body cites the hunks. A person merges it.

If no line is stale, the action opens nothing. Set `dry-run: "true"` to write the plan to the job summary without pushing a branch or opening a pull request.

| Input | Default | Role |
| --- | --- | --- |
| `token` | empty | Token for the pull request API. The checkout credential pushes the branch. |
| `skills` | repository root | Directory to scan for `SKILL.md` packages. |
| `from` | `git describe --tags --abbrev=0 <to>^` | Previous tag. |
| `to` | the tag that triggered the workflow | New tag. |
| `base` | the repository default branch | Base branch of the draft pull request. |
| `dry-run` | `false` | Report only. |

Outputs: `pull-request-url` and `plan`.

## What counts as stale

A line in `SKILL.md` or in a script next to it (`scripts/` and other code files in the skill directory) changes only when it contains:

- a **path** that was deleted, renamed, or whose every defined symbol moved to one new file
- a **defined symbol** (`function`, `class`, `const`, `def`, `fn`, `func`, and similar) that was removed, or renamed in a single unambiguous pair
- a **CLI flag** (`--net-30`) that was removed, or swapped with exactly one new flag in that file

A modified file is not enough. A symbol that still exists under the same name is not enough. If a line mixes a safe rename with a token that has no replacement, the whole line is deleted rather than half-rewritten. Identifiers must match as whole words, so `createInvoiceDraft` is not `createInvoice`.

The applier checks the result before anything is committed: unedited lines keep their text and order, and a markdown section with no stale line stays a contiguous copy of the original. A section is one ATX heading through the line before the next heading.

## CLI

Requires Node.js 22 or newer.

```bash
git clone https://github.com/RiCSaucd/skillpatch.git
cd skillpatch
npm install
npm test
npm run skillpatch -- plan \
  --diff fixtures/v1.4.0...v1.5.0.diff \
  --skills fixtures/skills \
  --from v1.4.0 \
  --to v1.5.0 \
  --format pr
```

`plan --format json` prints the patch plan. `--format both --out examples` rewrites `examples/sample-plan.json` and `examples/sample-pr.md`. `apply --out <dir>` writes the patched skill files and `pr.md` without opening a pull request.

`npm test` covers the matcher invariant, the draft-PR payload (draft flag, hunk citations, no publish when the plan is empty), skill discovery, and a real `git diff` between tags in a temporary repository. `npm run build` bundles the action to `dist/index.js`, which `action.yml` runs.

The landing page:

```bash
npm install --prefix site
npm run build --prefix site
npm run dev --prefix site -- --host 127.0.0.1 --port 43127
```

## Sample plan

Fixture: ledger skills at `v1.4.0`…`v1.5.0`. Eight lines. The balance section is not one of them.

| File | Line | Op | Result |
| --- | --- | --- | --- |
| `fixtures/skills/ledger/SKILL.md` | 3 | revise | `createInvoice` → `issueInvoice` |
| `fixtures/skills/ledger/SKILL.md` | 10 | revise | same symbol, path `src/cli/invoice.ts` kept |
| `fixtures/skills/ledger/SKILL.md` | 13 | revise | `--net-30` → `--terms` |
| `fixtures/skills/ledger/SKILL.md` | 18 | revise | `createInvoice` → `issueInvoice` |
| `fixtures/skills/ledger/SKILL.md` | 22 | revise | `scripts/reconcile.sh` → `scripts/reconcile-ledger.sh` |
| `fixtures/skills/ledger/SKILL.md` | 26 | delete | `closeBooks` and `src/legacy/close-books.ts` are gone |
| `fixtures/skills/ledger/scripts/issue.mjs` | 1, 5 | revise | `createInvoice` → `issueInvoice` |

`## Read a balance` still mentions `readBalance`, `formatCents`, and `src/reports/balance.ts`. The balance file changed, but those names still exist, so the section is byte-identical. `fixtures/skills/onboarding/SKILL.md` mentions `createInvoiceDraft` and the balance path and is left out of the pull request. The full body is `examples/sample-pr.md`.

## OpenSpec

OpenSpec is initialized for Cursor (`openspec/`, `.cursor/skills`, `.cursor/commands`). The v1 behavior contract is `openspec/specs/release-skill-patch/spec.md`.

```bash
npx openspec validate --strict --all
```

## Limits

Substitutions are tokens, not paraphrases. A renamed function updates the identifier and leaves the surrounding sentence alone, including argument shapes the hunk did not name as their own symbol. Prose that describes a behavior without naming a changed path, symbol, or flag is kept on purpose.
