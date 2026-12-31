## skillpatch draft

Release `v1.4.0`…`v1.5.0`. 8 lines are stale (7 revised, 1 deleted). A line is revised or deleted only when a hunk proves the path, symbol, or flag it names is gone or renamed. Every other line stays, and any section with no stale line stays byte-identical. This pull request is a draft for a person to merge.

### Edits

#### `fixtures/skills/ledger/SKILL.md:3` revise

symbol-renamed `createInvoice` → `issueInvoice`

```diff
-description: Issue invoices with createInvoice and reconcile the books.
+description: Issue invoices with issueInvoice and reconcile the books.
```

Cited hunks:

- `src/cli/invoice.ts` `@@ -10,8 +10,8 @@ import { Client } from "../types";`

#### `fixtures/skills/ledger/SKILL.md:10` revise

symbol-renamed `createInvoice` → `issueInvoice`

```diff
-Call `createInvoice` in `src/cli/invoice.ts`. Pass the client file and terms.
+Call `issueInvoice` in `src/cli/invoice.ts`. Pass the client file and terms.
```

Cited hunks:

- `src/cli/invoice.ts` `@@ -10,8 +10,8 @@ import { Client } from "../types";`

#### `fixtures/skills/ledger/SKILL.md:13` revise

flag-renamed `--net-30` → `--terms`

```diff
-ledger invoice --net-30 ./client.yml
+ledger invoice --terms ./client.yml
```

Cited hunks:

- `scripts/reconcile.sh -> scripts/reconcile-ledger.sh` `@@ -1,3 +1,3 @@`
- `src/cli/flags.ts` `@@ -1,4 +1,4 @@`

#### `fixtures/skills/ledger/SKILL.md:18` revise

symbol-renamed `createInvoice` → `issueInvoice`

```diff
-Never rename createInvoice lightly.
+Never rename issueInvoice lightly.
```

Cited hunks:

- `src/cli/invoice.ts` `@@ -10,8 +10,8 @@ import { Client } from "../types";`

#### `fixtures/skills/ledger/SKILL.md:22` revise

path-renamed `scripts/reconcile.sh` → `scripts/reconcile-ledger.sh`

```diff
-Run `scripts/reconcile.sh` after close.
+Run `scripts/reconcile-ledger.sh` after close.
```

Cited hunks:

- `scripts/reconcile.sh -> scripts/reconcile-ledger.sh` `@@ -1,3 +1,3 @@`

#### `fixtures/skills/ledger/SKILL.md:26` delete

path-deleted `src/legacy/close-books.ts`, symbol-removed `closeBooks`

```diff
-Finish the month with `closeBooks` from `src/legacy/close-books.ts`.
```

Cited hunks:

- `src/legacy/close-books.ts` `@@ -1,5 +0,0 @@`

#### `fixtures/skills/ledger/scripts/issue.mjs:1` revise

symbol-renamed `createInvoice` → `issueInvoice`

```diff
-import { createInvoice } from "../../../src/cli/invoice.ts";
+import { issueInvoice } from "../../../src/cli/invoice.ts";
```

Cited hunks:

- `src/cli/invoice.ts` `@@ -10,8 +10,8 @@ import { Client } from "../types";`

#### `fixtures/skills/ledger/scripts/issue.mjs:5` revise

symbol-renamed `createInvoice` → `issueInvoice`

```diff
-  return createInvoice(client);
+  return issueInvoice(client);
```

Cited hunks:

- `src/cli/invoice.ts` `@@ -10,8 +10,8 @@ import { Client } from "../types";`

### Proof

#### `src/cli/invoice.ts` `@@ -10,8 +10,8 @@ import { Client } from "../types";`

```diff
-export function createInvoice(client: Client, opts: { net: number }) {
-  return db.insert({ client, net: opts.net });
+export function issueInvoice(client: Client, opts: { terms: string }) {
+  return db.insert({ client, terms: opts.terms });
```

#### `scripts/reconcile.sh -> scripts/reconcile-ledger.sh` `@@ -1,3 +1,3 @@`

```diff
-ledger close --net-30
+ledger close --terms
```

#### `src/cli/flags.ts` `@@ -1,4 +1,4 @@`

```diff
-  "--net-30",
+  "--terms",
```

#### `src/legacy/close-books.ts` `@@ -1,5 +0,0 @@`

```diff
-export function closeBooks(month: string) {
-  return archive(month);
-}
-
-export const LEGACY = true;
```

### Untouched

Sections and files with no evidence, copied through:

- `fixtures/skills/ledger/SKILL.md` — `# Ledger close`
- `fixtures/skills/ledger/SKILL.md` — `## Read a balance`
- `fixtures/skills/onboarding/SKILL.md` — entire file
