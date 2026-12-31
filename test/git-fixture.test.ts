import assert from "node:assert/strict";
import { execFileSync } from "node:child_process";
import { cpSync, mkdtempSync, mkdirSync, rmSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import path from "node:path";
import { test } from "node:test";
import { planRelease } from "../src/pr.ts";
import { discoverSkillTexts } from "../src/skills.ts";
import { splitLines, splitSections } from "../src/text.ts";
import { root } from "./helpers.ts";

test("a real git tag range produces a draft plan that leaves the balance section intact", () => {
  const repo = mkdtempSync(path.join(tmpdir(), "skillpatch-git-"));
  const git = (...args: string[]) => execFileSync("git", args, { cwd: repo, encoding: "utf8" });
  try {
    git("init", "-b", "main");
    git("config", "user.email", "test@example.com");
    git("config", "user.name", "skillpatch test");
    write(repo, "src/cli/invoice.ts", invoice(true));
    write(repo, "src/cli/flags.ts", flags(true));
    write(repo, "src/legacy/close-books.ts", "export function closeBooks(month: string) {\n  return archive(month);\n}\n\nexport const LEGACY = true;\n");
    write(repo, "src/reports/balance.ts", balance(true));
    write(repo, "scripts/reconcile.sh", "#!/bin/sh\nledger close --net-30\necho ok\n");
    cpSync(path.join(root, "fixtures/skills"), path.join(repo, "fixtures/skills"), { recursive: true });
    git("add", ".");
    git("commit", "-m", "v1.4.0");
    git("tag", "v1.4.0");

    write(repo, "src/cli/invoice.ts", invoice(false));
    write(repo, "src/cli/flags.ts", flags(false));
    rmSync(path.join(repo, "src/legacy/close-books.ts"));
    write(repo, "src/reports/balance.ts", balance(false));
    git("mv", "scripts/reconcile.sh", "scripts/reconcile-ledger.sh");
    write(repo, "scripts/reconcile-ledger.sh", "#!/bin/sh\nledger close --terms\necho ok\n");
    git("add", "-A");
    git("commit", "-m", "v1.5.0");
    git("tag", "v1.5.0");

    assert.equal(git("describe", "--tags", "--abbrev=0", "v1.5.0^").trim(), "v1.4.0");
    const diff = git("diff", "-M", "--unified=3", "v1.4.0...v1.5.0");
    const files = discoverSkillTexts(path.join(repo, "fixtures/skills"), repo);
    const { plan, pull } = planRelease({ from: "v1.4.0", to: "v1.5.0", diff, files, baseBranch: "main" });
    const ledger = files.find((file) => file.path.endsWith("ledger/SKILL.md"));
    assert.ok(ledger && pull);
    assert.equal(pull.draft, true);
    const applied = pull.files.find((file) => file.path === ledger.path);
    assert.ok(applied);
    const original = splitLines(ledger.text).lines;
    const section = splitSections(original).find((item) => item.heading === "## Read a balance");
    assert.ok(section);
    const block = original.slice(section.start - 1, section.end);
    const patched = splitLines(applied.content).lines;
    assert.deepEqual(patched.slice(patched.length - block.length), block);
    assert.equal(plan.edits.some((edit) => edit.before.includes("createInvoice") && edit.after?.includes("issueInvoice")), true);
    assert.equal(plan.edits.some((edit) => edit.operation === "delete" && edit.before.includes("closeBooks")), true);
    assert.equal(plan.edits.some((edit) => edit.file.endsWith("onboarding/SKILL.md")), false);
    assert.match(pull.body, /@@ /);
  } finally {
    rmSync(repo, { recursive: true, force: true });
  }
});

function write(repo: string, rel: string, text: string) {
  const dest = path.join(repo, rel);
  mkdirSync(path.dirname(dest), { recursive: true });
  writeFileSync(dest, text);
}

function invoice(v1: boolean): string {
  const name = v1 ? "createInvoice" : "issueInvoice";
  const field = v1 ? "net: opts.net" : "terms: opts.terms";
  const opts = v1 ? "opts: { net: number }" : "opts: { terms: string }";
  return `import { Client } from "../types";\n\nexport function formatCents(value: number) {\n  return (value / 100).toFixed(2);\n}\n\nexport function ${name}(client: Client, ${opts}) {\n  return db.insert({ client, ${field} });\n}\n\nexport function readDraft(id: string) {\n  return db.find(id);\n}\n`;
}

function flags(v1: boolean): string {
  return `export const invoiceFlags = [\n  "${v1 ? "--net-30" : "--terms"}",\n  "--json",\n];\n`;
}

function balance(v1: boolean): string {
  const body = v1 ? "cents.toFixed(2)" : "(cents / 100).toFixed(2)";
  return `export function readBalance(id: string) {\n  return store.get(id);\n}\n\nfunction formatCents(cents: number) {\n  return ${body};\n}\n`;
}
