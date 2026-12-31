import { applyPlan, buildPlan } from "./plan.ts";
import { splitLines, splitSections } from "./text.ts";
import type { LineEdit, PatchPlan, PullRequestDraft, SkillText } from "./types.ts";

export function planRelease(input: {
  from: string;
  to: string;
  diff: string;
  files: SkillText[];
  baseBranch: string;
}): { plan: PatchPlan; pull: PullRequestDraft | null } {
  const plan = buildPlan(input);
  const applied = applyPlan(input.files, plan);
  if (plan.edits.length === 0) return { plan, pull: null };
  return { plan, pull: buildPullRequest(plan, input.files, applied, input.baseBranch) };
}

export function buildPullRequest(
  plan: PatchPlan,
  files: SkillText[],
  applied: { path: string; content: string }[],
  base: string,
): PullRequestDraft {
  const title = `skillpatch: revise stale skill lines for ${plan.to}`;
  return {
    title,
    body: renderBody(plan, files),
    branch: branchFor(plan.to),
    base,
    draft: true,
    commitMessage: title,
    files: applied,
  };
}

export function branchFor(tag: string): string {
  const safe = tag.replace(/[^\w.\-]+/g, "-").replace(/^-+|-+$/g, "");
  return `skillpatch/${safe || "release"}`;
}

export function renderBody(plan: PatchPlan, files: SkillText[]): string {
  const revised = plan.edits.filter((edit) => edit.operation === "revise").length;
  const deleted = plan.edits.length - revised;
  const parts: string[] = [
    "## skillpatch draft",
    "",
    `Release \`${plan.from}\`…\`${plan.to}\`. ${plan.edits.length} lines are stale (${revised} revised, ${deleted} deleted). A line is revised or deleted only when a hunk proves the path, symbol, or flag it names is gone or renamed. Every other line stays, and any section with no stale line stays byte-identical. This pull request is a draft for a person to merge.`,
    "",
    "### Edits",
    "",
  ];

  for (const edit of plan.edits) {
    parts.push(`#### \`${edit.file}:${edit.line}\` ${edit.operation}`, "");
    parts.push(edit.evidence.map(describeEvidence).join(", "), "");
    if (edit.operation === "delete") {
      parts.push("```diff", `-${edit.before}`, "```", "");
    } else {
      parts.push("```diff", `-${edit.before}`, `+${edit.after ?? ""}`, "```", "");
    }
    parts.push("Cited hunks:", "");
    for (const citation of uniqueCitations(edit)) {
      parts.push(`- \`${citation.file}\` \`${citation.hunk}\``);
    }
    parts.push("");
  }

  parts.push("### Proof", "");
  const seen = new Set<string>();
  for (const edit of plan.edits) {
    for (const citation of uniqueCitations(edit)) {
      const key = `${citation.file}\0${citation.hunk}`;
      if (seen.has(key)) continue;
      seen.add(key);
      parts.push(`#### \`${citation.file}\` \`${citation.hunk}\``, "");
      if (citation.proof.length) {
        parts.push("```diff", ...citation.proof, "```", "");
      }
    }
  }

  parts.push("### Untouched", "", ...untouchedLines(plan, files), "");
  return parts.join("\n");
}

function describeEvidence(evidence: LineEdit["evidence"][number]): string {
  if (evidence.replacement) return `${evidence.kind} \`${evidence.token}\` → \`${evidence.replacement}\``;
  return `${evidence.kind} \`${evidence.token}\``;
}

function uniqueCitations(edit: LineEdit) {
  const seen = new Set<string>();
  const out = [];
  for (const evidence of edit.evidence) {
    for (const citation of evidence.citations) {
      const key = `${citation.file}\0${citation.hunk}`;
      if (seen.has(key)) continue;
      seen.add(key);
      out.push(citation);
    }
  }
  return out;
}

function untouchedLines(plan: PatchPlan, files: SkillText[]): string[] {
  const lines: string[] = ["Sections and files with no evidence, copied through:", ""];
  const untouchedFiles: string[] = [];
  for (const file of files) {
    const edits = plan.edits.filter((edit) => edit.file === file.path);
    if (edits.length === 0) {
      untouchedFiles.push(file.path);
      continue;
    }
    const source = splitLines(file.text).lines;
    const edited = new Set(edits.map((edit) => edit.line));
    for (const section of splitSections(source)) {
      let touched = false;
      for (let n = section.start; n <= section.end; n++) if (edited.has(n)) touched = true;
      if (!touched) lines.push(`- \`${file.path}\` — \`${section.heading}\``);
    }
  }
  const shown = untouchedFiles.slice(0, 20);
  for (const file of shown) lines.push(`- \`${file}\` — entire file`);
  if (untouchedFiles.length > shown.length) {
    lines.push(`- and ${untouchedFiles.length - shown.length} more untouched skill files`);
  }
  if (lines.length === 2) lines.push("- none");
  return lines;
}
