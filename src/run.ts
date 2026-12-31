import { discoverSkillTexts } from "./skills.ts";
import { planRelease } from "./pr.ts";
import type { PatchPlan, PullRequestDraft, SkillText } from "./types.ts";

export type ActionInputs = {
  token: string;
  skills: string;
  from: string;
  to: string;
  base: string;
  dryRun: boolean;
};

export type ActionIO = {
  inputs: ActionInputs;
  repoRoot: string;
  tagFromContext: () => string | null;
  defaultBranch: () => string;
  git: (args: string[]) => Promise<string>;
  readSkills: (scan: string) => SkillText[];
  writeFile: (path: string, content: string) => void;
  createPull: (pull: PullRequestDraft) => Promise<{ url: string; number: number }>;
  info: (message: string) => void;
  notice: (message: string) => void;
  setOutput: (name: string, value: string) => void;
  writeSummary?: (markdown: string) => Promise<void> | void;
};

export type ActionResult = {
  url: string;
  plan: PatchPlan;
  opened: boolean;
};

const TAG = /^[\w.\-+/]+$/;

export function assertTag(tag: string): void {
  if (!TAG.test(tag)) throw new Error(`Refusing to use tag ${JSON.stringify(tag)}`);
}

export async function runSkillpatch(io: ActionIO): Promise<ActionResult> {
  const to = io.inputs.to || io.tagFromContext() || "";
  if (!to) throw new Error("No release tag. Pass the to input, or run from a tag push or a published release.");
  assertTag(to);
  const from = io.inputs.from || (await io.git(["describe", "--tags", "--abbrev=0", `${to}^`])).trim();
  if (!from) throw new Error(`No previous tag before ${to}. Pass the from input.`);
  assertTag(from);
  if (from === to) throw new Error(`Previous tag and new tag are both ${to}.`);

  const diff = await io.git(["diff", "-M", "--unified=3", `${from}...${to}`]);
  const files = io.readSkills(io.inputs.skills);
  const base = io.inputs.base || io.defaultBranch();
  const { plan, pull } = planRelease({ from, to, diff, files, baseBranch: base });
  io.setOutput("plan", JSON.stringify(plan));
  io.info(`${from}…${to}: ${plan.edits.length} stale skill lines across ${files.length} skill files.`);
  await io.writeSummary?.(
    pull ? pull.body : `No stale skill lines between \`${from}\` and \`${to}\`.`,
  );

  if (!pull) {
    io.notice(`No stale skill lines between ${from} and ${to}.`);
    io.setOutput("pull-request-url", "");
    return { url: "", plan, opened: false };
  }
  if (pull.draft !== true) throw new Error("skillpatch refuses to open a pull request that is not a draft");

  if (io.inputs.dryRun) {
    io.info(pull.body);
    io.notice(`Dry run: ${plan.edits.length} stale lines. No pull request opened.`);
    io.setOutput("pull-request-url", "");
    return { url: "", plan, opened: false };
  }

  await io.git(["config", "user.email", "skillpatch@users.noreply.github.com"]);
  await io.git(["config", "user.name", "skillpatch"]);
  await io.git(["checkout", "-b", pull.branch]);
  for (const file of pull.files) io.writeFile(file.path, file.content);
  await io.git(["add", "--", ...pull.files.map((file) => file.path)]);
  await io.git(["commit", "-m", pull.commitMessage]);
  await io.git(["push", "origin", `HEAD:${pull.branch}`]);
  const created = await io.createPull(pull);
  io.setOutput("pull-request-url", created.url);
  io.info(`Opened draft pull request ${created.url}`);
  return { url: created.url, plan, opened: true };
}

export function readSkillsFromDisk(scan: string, repoRoot: string): SkillText[] {
  return discoverSkillTexts(scan || repoRoot, repoRoot);
}
