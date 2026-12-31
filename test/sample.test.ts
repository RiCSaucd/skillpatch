import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import path from "node:path";
import { test } from "node:test";
import { planRelease } from "../src/pr.ts";
import { fixtureDiff, fixtureSkills, root } from "./helpers.ts";

test("the committed sample plan and pull request match the planner", () => {
  const { plan, pull } = planRelease({
    from: "v1.4.0",
    to: "v1.5.0",
    diff: fixtureDiff(),
    files: fixtureSkills(),
    baseBranch: "main",
  });
  assert.ok(pull);
  const planPath = path.join(root, "examples/sample-plan.json");
  const prPath = path.join(root, "examples/sample-pr.md");
  assert.deepEqual(JSON.parse(readFileSync(planPath, "utf8")), plan);
  const body = pull.body.endsWith("\n") ? pull.body : `${pull.body}\n`;
  assert.equal(readFileSync(prPath, "utf8"), body);
});
