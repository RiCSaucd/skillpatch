import assert from "node:assert/strict";
import { test } from "node:test";
import { parseDiff } from "../src/diff.ts";
import { buildSubstitutions } from "../src/evidence.ts";
import { applyPlan, assertUntouchedInvariant, buildPlan } from "../src/plan.ts";
import { planRelease } from "../src/pr.ts";
import { definitionName } from "../src/symbols.ts";
import { splitLines, splitSections } from "../src/text.ts";
import type { SkillText } from "../src/types.ts";
import { fixtureDiff, fixtureSkills, lineNo } from "./helpers.ts";

test("parser records renames, deletions, and modifications", () => {
  const files = parseDiff(fixtureDiff());
  const byOld = new Map(files.map((file) => [file.oldPath ?? file.newPath, file]));
  assert.equal(byOld.get("scripts/reconcile.sh")?.status, "renamed");
  assert.equal(byOld.get("scripts/reconcile.sh")?.newPath, "scripts/reconcile-ledger.sh");
  assert.equal(byOld.get("src/legacy/close-books.ts")?.status, "deleted");
  assert.equal(byOld.get("src/cli/invoice.ts")?.status, "modified");
  assert.equal(byOld.get("src/reports/balance.ts")?.status, "modified");
});

test("binary diffs and control-flow lines are not symbols", () => {
  const files = parseDiff("diff --git a/assets/logo.png b/assets/logo.png\nindex 111..222\nBinary files a/assets/logo.png and b/assets/logo.png differ\n");
  assert.equal(files.length, 1);
  assert.equal(files[0].hunks.length, 0);
  assert.deepEqual(buildSubstitutions(files), []);
  assert.equal(definitionName("if (ready) {"), null);
  assert.equal(definitionName("for (const item of items) {"), null);
  assert.equal(definitionName("def close_books(month):"), "close_books");
});

test("matcher invariant: only proven-stale lines change, and untouched sections stay contiguous", () => {
  const files = fixtureSkills();
  const diff = fixtureDiff();
  const { plan, pull } = planRelease({
    from: "v1.4.0",
    to: "v1.5.0",
    diff,
    files,
    baseBranch: "main",
  });
  const ledger = files.find((file) => file.path.endsWith("ledger/SKILL.md"));
  const script = files.find((file) => file.path.endsWith("issue.mjs"));
  const onboarding = files.find((file) => file.path.endsWith("onboarding/SKILL.md"));
  assert.ok(ledger && script && onboarding);

  const expected = [
    lineNo(ledger.text, "description: Issue invoices with createInvoice"),
    lineNo(ledger.text, "Call `createInvoice`"),
    lineNo(ledger.text, "ledger invoice --net-30"),
    lineNo(ledger.text, "Never rename createInvoice"),
    lineNo(ledger.text, "scripts/reconcile.sh"),
    lineNo(ledger.text, "closeBooks"),
    lineNo(script.text, "import { createInvoice }"),
    lineNo(script.text, "return createInvoice"),
  ];
  assert.deepEqual(
    plan.edits.map((edit) => `${edit.file}:${edit.line}`),
    [
      ...expected.slice(0, 6).map((line) => `${ledger.path}:${line}`),
      ...expected.slice(6).map((line) => `${script.path}:${line}`),
    ],
  );

  const byLine = new Map(plan.edits.map((edit) => [`${edit.file}:${edit.line}`, edit]));
  const description = byLine.get(`${ledger.path}:${expected[0]}`);
  assert.equal(description?.operation, "revise");
  assert.match(description?.after ?? "", /issueInvoice/);
  assert.doesNotMatch(description?.after ?? "", /(?<![A-Za-z0-9_$])createInvoice(?![A-Za-z0-9_$])/);

  const call = byLine.get(`${ledger.path}:${expected[1]}`);
  assert.equal(call?.after, "Call `issueInvoice` in `src/cli/invoice.ts`. Pass the client file and terms.");
  assert.equal(call?.evidence.some((item) => item.kind === "symbol-renamed" && item.token === "createInvoice"), true);

  const flag = byLine.get(`${ledger.path}:${expected[2]}`);
  assert.equal(flag?.after, "ledger invoice --terms ./client.yml");
  assert.equal(flag?.evidence[0]?.kind, "flag-renamed");

  const renamed = byLine.get(`${ledger.path}:${expected[4]}`);
  assert.equal(renamed?.after, "Run `scripts/reconcile-ledger.sh` after close.");
  assert.equal(renamed?.evidence[0]?.kind, "path-renamed");

  const removed = byLine.get(`${ledger.path}:${expected[5]}`);
  assert.equal(removed?.operation, "delete");
  assert.equal(removed?.evidence.some((item) => item.kind === "symbol-removed"), true);
  assert.equal(removed?.evidence.some((item) => item.kind === "path-deleted"), true);

  const applied = applyPlan(files, plan);
  const patchedLedger = applied.find((file) => file.path === ledger.path);
  const patchedScript = applied.find((file) => file.path === script.path);
  assert.ok(patchedLedger && patchedScript);
  assert.equal(applied.some((file) => file.path === onboarding.path), false);

  const originalLines = splitLines(ledger.text).lines;
  const section = splitSections(originalLines).find((item) => item.heading === "## Read a balance");
  assert.ok(section);
  const block = originalLines.slice(section.start - 1, section.end);
  const patchedLines = splitLines(patchedLedger.content).lines;
  assert.deepEqual(patchedLines.slice(patchedLines.length - block.length), block);
  assert.equal(patchedLines.includes("Do not call `formatCents`; it is internal."), true);
  assert.equal(patchedLines.includes("Balances live in `src/reports/balance.ts` and use `readBalance`."), true);
  assert.equal(patchedScript.content.includes('import { readBalance } from "../../../src/reports/balance.ts";'), true);
  assert.equal(patchedScript.content.includes("return readBalance(id);"), true);
  assert.match(patchedScript.content, /import \{ issueInvoice \}/);

  assert.equal(plan.edits.some((edit) => edit.file === onboarding.path), false);
  assert.match(onboarding.text, /createInvoiceDraft/);
  assert.match(onboarding.text, /src\/reports\/balance\.ts/);

  assert.ok(pull);
  assert.equal(pull.draft, true);
  assert.equal(pull.branch, "skillpatch/v1.5.0");
  assert.match(pull.body, /@@ -10,8 \+10,8 @@/);
  assert.match(pull.body, /src\/legacy\/close-books\.ts/);
  assert.match(pull.body, /## Read a balance/);
  assert.match(pull.body, /onboarding\/SKILL\.md` — entire file/);
  assert.equal(pull.files.length, 2);
});

test("a hard delete wins when the same line also has a safe rename", () => {
  const files: SkillText[] = [
    ...fixtureSkills(),
    { path: "fixtures/skills/mixed/SKILL.md", text: "Call createInvoice then closeBooks.\n" },
  ];
  const plan = buildPlan({ from: "v1.4.0", to: "v1.5.0", diff: fixtureDiff(), files });
  const edit = plan.edits.find((item) => item.file.endsWith("mixed/SKILL.md"));
  assert.equal(edit?.operation, "delete");
});

test("ambiguous symbol replacements are not guessed", () => {
  const diff = [
    "diff --git a/src/api.ts b/src/api.ts",
    "--- a/src/api.ts",
    "+++ b/src/api.ts",
    "@@ -1,3 +1,4 @@",
    "-export function loadUser(id) {",
    "-  return id;",
    "+export function fetchUser(id) {",
    "+export function fetchAccount(id) {",
    "+  return id;",
  ].join("\n");
  const files = [{ path: "skills/api/SKILL.md", text: "Call `loadUser` with the id.\n## Still true\n\nKeep the timeout at 30 seconds.\n" }];
  const plan = buildPlan({ from: "v1", to: "v2", diff, files });
  assert.equal(plan.edits.length, 1);
  assert.equal(plan.edits[0].operation, "delete");
  assert.equal(plan.edits[0].evidence.some((item) => item.replacement), false);
  const applied = applyPlan(files, plan);
  assert.match(applied[0].content, /## Still true\n\nKeep the timeout at 30 seconds\./);
});

test("a removed flag with two new flags is deleted instead of rewritten", () => {
  const diff = [
    "diff --git a/src/cli.ts b/src/cli.ts",
    "--- a/src/cli.ts",
    "+++ b/src/cli.ts",
    "@@ -1,2 +1,3 @@",
    "-const flags = ['--dry-run']",
    "+const flags = ['--apply', '--check']",
  ].join("\n");
  const files = [{ path: "skills/cli/SKILL.md", text: "Run `tool --dry-run` before shipping.\n" }];
  const plan = buildPlan({ from: "v1", to: "v2", diff, files });
  assert.equal(plan.edits[0].operation, "delete");
  assert.equal(plan.edits[0].evidence[0].kind, "flag-removed");
});

test("a deleted path retargets when every symbol moves to one new file", () => {
  const diff = [
    "diff --git a/src/legacy/close-books.ts b/src/legacy/close-books.ts",
    "deleted file mode 100644",
    "--- a/src/legacy/close-books.ts",
    "+++ /dev/null",
    "@@ -1,3 +0,0 @@",
    "-export function closeBooks(month: string) {",
    "-  return archive(month);",
    "-}",
    "diff --git a/src/close.ts b/src/close.ts",
    "new file mode 100644",
    "--- /dev/null",
    "+++ b/src/close.ts",
    "@@ -0,0 +1,3 @@",
    "+export function closeBooks(month: string) {",
    "+  return archive(month);",
    "+}",
  ].join("\n");
  const files = [{ path: "skills/close/SKILL.md", text: "Finish with `closeBooks` from `src/legacy/close-books.ts`.\n" }];
  const plan = buildPlan({ from: "v1", to: "v2", diff, files });
  assert.equal(plan.edits.length, 1);
  assert.equal(plan.edits[0].operation, "revise");
  assert.equal(plan.edits[0].after, "Finish with `closeBooks` from `src/close.ts`.");
  assert.equal(plan.edits[0].evidence[0].kind, "path-retargeted");
});

test("a rename split across hunks still substitutes the single pair", () => {
  const diff = [
    "diff --git a/src/invoice.ts b/src/invoice.ts",
    "--- a/src/invoice.ts",
    "+++ b/src/invoice.ts",
    "@@ -1,2 +1 @@",
    "-export function createInvoice(client) {",
    "-  return client;",
    "@@ -8,0 +7,2 @@",
    "+export function issueInvoice(client) {",
    "+  return client;",
  ].join("\n");
  const files = [{ path: "skills/invoice/SKILL.md", text: "# Issue\n\nCall createInvoice.\n" }];
  const plan = buildPlan({ from: "v1", to: "v2", diff, files });
  assert.equal(plan.edits.length, 1);
  assert.equal(plan.edits[0].line, 3);
  assert.equal(plan.edits[0].after, "Call issueInvoice.");
  const applied = applyPlan(files, plan);
  assert.match(applied[0].content, /^# Issue\n\nCall issueInvoice\.\n$/);
});

test("an empty diff opens nothing and does not rewrite surviving guidance", () => {
  const files = fixtureSkills();
  const { plan, pull } = planRelease({
    from: "v1.4.0",
    to: "v1.5.0",
    diff: "",
    files,
    baseBranch: "main",
  });
  assert.equal(plan.edits.length, 0);
  assert.equal(pull, null);
  assert.equal(applyPlan(files, plan).length, 0);
});

test("the invariant rejects a patch that rewrites an unlisted line", () => {
  const original = "# Keep\n\nLeave this sentence alone.\n";
  assert.throws(
    () => assertUntouchedInvariant(original, "# Keep\n\nLeave this sentence changed.\n", []),
    /untouched section changed|patched text changed/,
  );
});
