import { mkdirSync, readFileSync, writeFileSync } from "node:fs";
import path from "node:path";
import { pathToFileURL } from "node:url";
import { planRelease } from "./pr.ts";
import { discoverSkillTexts } from "./skills.ts";

const USAGE = `skillpatch — draft a pull request for skill lines a release diff proves stale

Usage:
  skillpatch plan --diff <file> --skills <dir> --from <tag> --to <tag> [--format json|pr|both] [--out <dir>] [--base <branch>]
  skillpatch apply --diff <file> --skills <dir> --from <tag> --to <tag> --out <dir> [--base <branch>]

plan --format json prints the patch plan. --format pr prints the draft pull request body.
--format both --out writes sample-plan.json and sample-pr.md.
apply writes the patched skill files plus pr.md and does not open a pull request.
`;

export function main(argv: string[]): number {
  const [cmd, ...rest] = argv;
  if (!cmd || cmd === "--help" || cmd === "-h" || cmd === "help") {
    console.log(USAGE.trim());
    return cmd ? 0 : 2;
  }
  if (cmd !== "plan" && cmd !== "apply") {
    console.error(`Unknown command ${cmd}`);
    console.error(USAGE.trim());
    return 2;
  }
  const diffPath = option(rest, "diff");
  const skills = option(rest, "skills");
  const from = option(rest, "from");
  const to = option(rest, "to");
  const format = option(rest, "format") ?? "json";
  const out = option(rest, "out");
  const base = option(rest, "base") ?? "main";
  if (!diffPath || !skills || !from || !to) {
    console.error("plan and apply require --diff, --skills, --from, and --to");
    return 2;
  }
  if (cmd === "apply" && !out) {
    console.error("apply requires --out");
    return 2;
  }
  if (!["json", "pr", "both"].includes(format)) {
    console.error("--format must be json, pr, or both");
    return 2;
  }

  const diff = readFileSync(diffPath, "utf8");
  const files = discoverSkillTexts(path.resolve(skills), process.cwd());
  const { plan, pull } = planRelease({ from, to, diff, files, baseBranch: base });
  const body = pull?.body ?? `No stale skill lines between ${from} and ${to}.\n`;

  if (cmd === "apply" && out) {
    mkdirSync(out, { recursive: true });
    for (const file of pull?.files ?? []) {
      const dest = path.join(out, file.path);
      mkdirSync(path.dirname(dest), { recursive: true });
      writeFileSync(dest, file.content);
    }
    writeFileSync(path.join(out, "pr.md"), body);
    writeFileSync(path.join(out, "plan.json"), `${JSON.stringify(plan, null, 2)}\n`);
    console.error(`wrote ${pull?.files.length ?? 0} patched skill files to ${out}`);
    return 0;
  }

  if (format === "both" && out) {
    mkdirSync(out, { recursive: true });
    writeFileSync(path.join(out, "sample-plan.json"), `${JSON.stringify(plan, null, 2)}\n`);
    writeFileSync(path.join(out, "sample-pr.md"), body.endsWith("\n") ? body : `${body}\n`);
    console.error(`wrote sample-plan.json and sample-pr.md to ${out}`);
    return 0;
  }
  if (format === "pr" || format === "both") {
    process.stdout.write(body.endsWith("\n") ? body : `${body}\n`);
    if (format === "both") process.stdout.write(`\n${JSON.stringify(plan, null, 2)}\n`);
    return 0;
  }
  process.stdout.write(`${JSON.stringify(plan, null, 2)}\n`);
  console.error(`${plan.edits.length} stale lines`);
  return 0;
}

function option(argv: string[], name: string): string | undefined {
  const index = argv.indexOf(`--${name}`);
  if (index === -1) return undefined;
  const value = argv[index + 1];
  if (!value || value.startsWith("--")) return undefined;
  return value;
}

const entry = process.argv[1];
if (entry && import.meta.url === pathToFileURL(entry).href) {
  process.exit(main(process.argv.slice(2)));
}
