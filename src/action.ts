import * as core from "@actions/core";
import * as exec from "@actions/exec";
import * as github from "@actions/github";
import { mkdirSync, writeFileSync } from "node:fs";
import path from "node:path";
import { readSkillsFromDisk, runSkillpatch } from "./run.ts";

const repoRoot = process.env.GITHUB_WORKSPACE || process.cwd();

async function git(args: string[]): Promise<string> {
  let stdout = "";
  let stderr = "";
  const code = await exec.exec("git", args, {
    cwd: repoRoot,
    ignoreReturnCode: true,
    listeners: {
      stdout: (data) => {
        stdout += data.toString();
      },
      stderr: (data) => {
        stderr += data.toString();
      },
    },
  });
  if (code !== 0) throw new Error(`git ${args.join(" ")} failed (${code}): ${stderr.trim()}`);
  return stdout;
}

async function main(): Promise<void> {
  const token = core.getInput("token") || process.env.GITHUB_TOKEN || "";
  const octokit = token ? github.getOctokit(token) : null;
  const result = await runSkillpatch({
    inputs: {
      token,
      skills: core.getInput("skills"),
      from: core.getInput("from"),
      to: core.getInput("to"),
      base: core.getInput("base"),
      dryRun: core.getInput("dry-run") === "true",
    },
    repoRoot,
    tagFromContext: () => {
      const release = github.context.payload.release as { tag_name?: string } | undefined;
      if (release?.tag_name) return release.tag_name;
      const ref = github.context.ref || "";
      return ref.startsWith("refs/tags/") ? ref.slice("refs/tags/".length) : null;
    },
    defaultBranch: () => {
      const repo = github.context.payload.repository as { default_branch?: string } | undefined;
      return repo?.default_branch || "main";
    },
    git,
    readSkills: (scan) => readSkillsFromDisk(scan, repoRoot),
    writeFile: (rel, content) => {
      const abs = path.join(repoRoot, rel);
      mkdirSync(path.dirname(abs), { recursive: true });
      writeFileSync(abs, content);
    },
    createPull: async (pull) => {
      if (!octokit) throw new Error("A token is required to open the draft pull request. Pass the token input.");
      const { owner, repo } = github.context.repo;
      if (pull.draft !== true) throw new Error("skillpatch refuses to open a pull request that is not a draft");
      const response = await octokit.rest.pulls.create({
        owner,
        repo,
        title: pull.title,
        body: pull.body,
        head: pull.branch,
        base: pull.base,
        draft: true,
      });
      return { url: response.data.html_url, number: response.data.number };
    },
    info: (message) => core.info(message),
    notice: (message) => core.notice(message),
    setOutput: (name, value) => core.setOutput(name, value),
    writeSummary: async (markdown) => {
      await core.summary.addRaw(markdown).write();
    },
  });
  if (result.url) core.info(`Draft pull request: ${result.url}`);
}

main().catch((error: unknown) => {
  core.setFailed(error instanceof Error ? error.message : String(error));
});
