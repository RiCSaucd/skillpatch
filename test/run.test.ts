import assert from "node:assert/strict";
import { mkdtempSync, mkdirSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import path from "node:path";
import { test } from "node:test";
import { discoverSkillTexts } from "../src/skills.ts";
import { runSkillpatch, type ActionIO } from "../src/run.ts";
import type { PullRequestDraft } from "../src/types.ts";
import { fixtureDiff, fixtureSkills, root } from "./helpers.ts";

test("discovery skips node_modules and includes skill scripts", () => {
  const dir = mkdtempSync(path.join(tmpdir(), "skillpatch-skills-"));
  mkdirSync(path.join(dir, "node_modules/pkg"), { recursive: true });
  mkdirSync(path.join(dir, "skills/ledger/scripts"), { recursive: true });
  writeFileSync(path.join(dir, "node_modules/pkg/SKILL.md"), "# hidden\n");
  writeFileSync(path.join(dir, "skills/ledger/SKILL.md"), "# ledger\n");
  writeFileSync(path.join(dir, "skills/ledger/scripts/run.sh"), "#!/bin/sh\n");
  writeFileSync(path.join(dir, "skills/ledger/README.md"), "not a script\n");
  const found = discoverSkillTexts(dir).map((file) => file.path);
  assert.deepEqual(found, ["skills/ledger/SKILL.md", "skills/ledger/scripts/run.sh"]);
});

function io(overrides: Partial<ActionIO> & { diff?: string; dryRun?: boolean; to?: string }): {
  io: ActionIO;
  calls: string[][];
  pulls: PullRequestDraft[];
} {
  const calls: string[][] = [];
  const pulls: PullRequestDraft[] = [];
  const skills = overrides.readSkills ? undefined : fixtureSkills();
  const action: ActionIO = {
    inputs: {
      token: "token",
      skills: "",
      from: "",
      to: overrides.to ?? "",
      base: "",
      dryRun: overrides.dryRun ?? false,
    },
    repoRoot: root,
    tagFromContext: () => "v1.5.0",
    defaultBranch: () => "main",
    git: async (args) => {
      calls.push(args);
      if (args[0] === "describe") return "v1.4.0\n";
      if (args[0] === "diff") return overrides.diff ?? fixtureDiff();
      return "";
    },
    readSkills: () => skills ?? [],
    writeFile: () => {},
    createPull: async (pull) => {
      pulls.push(pull);
      return { url: "https://example.test/pull/7", number: 7 };
    },
    info: () => {},
    notice: () => {},
    setOutput: () => {},
    ...overrides,
  };
  return { io: action, calls, pulls };
}

test("dry-run reports the plan and does not push or open a pull request", async () => {
  const harness = io({ dryRun: true });
  const result = await runSkillpatch(harness.io);
  assert.equal(result.opened, false);
  assert.equal(result.url, "");
  assert.ok(result.plan.edits.length > 0);
  assert.equal(harness.pulls.length, 0);
  assert.equal(harness.calls.some((args) => args[0] === "checkout"), false);
  assert.deepEqual(
    harness.calls.find((args) => args[0] === "diff"),
    ["diff", "-M", "--unified=3", "v1.4.0...v1.5.0"],
  );
});

test("a release with stale lines opens a draft pull request and nothing else", async () => {
  const harness = io({ dryRun: false });
  const result = await runSkillpatch(harness.io);
  assert.equal(result.opened, true);
  assert.equal(result.url, "https://example.test/pull/7");
  assert.equal(harness.pulls.length, 1);
  assert.equal(harness.pulls[0].draft, true);
  assert.equal(harness.pulls[0].base, "main");
  assert.equal(harness.pulls[0].branch, "skillpatch/v1.5.0");
  assert.match(harness.pulls[0].body, /@@ /);
  assert.equal(harness.calls.some((args) => args[0] === "push"), true);
  assert.equal(
    harness.pulls[0].files.some((file) => file.path.endsWith("onboarding/SKILL.md")),
    false,
  );
});

test("no stale lines skips the pull request", async () => {
  const harness = io({ diff: "" });
  const result = await runSkillpatch(harness.io);
  assert.equal(result.opened, false);
  assert.equal(harness.pulls.length, 0);
  assert.equal(harness.calls.some((args) => args[0] === "commit"), false);
});

test("a tag with shell metacharacters is refused before git runs", async () => {
  const harness = io({ to: "v1;rm" });
  harness.io.tagFromContext = () => null;
  await assert.rejects(() => runSkillpatch(harness.io), /Refusing to use tag/);
  assert.equal(harness.calls.length, 0);
});
