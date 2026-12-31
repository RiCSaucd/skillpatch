import { parseDiff } from "./diff.ts";
import { buildSubstitutions, type Substitution } from "./evidence.ts";
import { joinLines, splitLines, splitSections } from "./text.ts";
import { escapeRegExp } from "./text.ts";
import type { Evidence, LineEdit, PatchPlan, SkillText } from "./types.ts";

export function buildPlan(input: { from: string; to: string; diff: string; files: SkillText[] }): PatchPlan {
  const subs = buildSubstitutions(parseDiff(input.diff));
  const edits: LineEdit[] = [];
  for (const file of input.files) {
    const { lines } = splitLines(file.text);
    for (let i = 0; i < lines.length; i++) {
      const edit = editLine(file.path, i + 1, lines[i], subs);
      if (edit) edits.push(edit);
    }
  }
  edits.sort((a, b) => compareText(a.file, b.file) || a.line - b.line);
  return { from: input.from, to: input.to, edits };
}

export function applyPlan(files: SkillText[], plan: PatchPlan): { path: string; content: string }[] {
  const byFile = new Map<string, LineEdit[]>();
  for (const edit of plan.edits) {
    const list = byFile.get(edit.file) ?? [];
    if (list.some((item) => item.line === edit.line)) {
      throw new Error(`duplicate edit for ${edit.file}:${edit.line}`);
    }
    list.push(edit);
    byFile.set(edit.file, list);
  }

  const applied: { path: string; content: string }[] = [];
  for (const [filePath, edits] of byFile) {
    const original = files.find((file) => file.path === filePath);
    if (!original) throw new Error(`patch plan names a skill file that was not scanned: ${filePath}`);
    const split = splitLines(original.text);
    const byLine = new Map(edits.map((edit) => [edit.line, edit]));
    const next: string[] = [];
    for (let i = 0; i < split.lines.length; i++) {
      const edit = byLine.get(i + 1);
      if (!edit) {
        next.push(split.lines[i]);
        continue;
      }
      if (edit.before !== split.lines[i]) {
        throw new Error(`edit ${filePath}:${edit.line} does not match the current line`);
      }
      if (edit.operation === "delete") continue;
      if (edit.after == null) throw new Error(`revise edit ${filePath}:${edit.line} has no replacement`);
      next.push(edit.after);
    }
    for (const edit of edits) {
      if (edit.line < 1 || edit.line > split.lines.length) {
        throw new Error(`edit ${filePath}:${edit.line} is outside the file`);
      }
    }
    const content = joinLines(next, split.newline, split.trailingNewline && next.length > 0);
    assertUntouchedInvariant(original.text, content, edits);
    applied.push({ path: filePath, content });
  }
  return applied.sort((a, b) => compareText(a.path, b.path));
}

export function assertUntouchedInvariant(original: string, patched: string, edits: LineEdit[]): void {
  const orig = splitLines(original);
  const next = splitLines(patched);
  const byLine = new Map(edits.map((edit) => [edit.line, edit]));
  const expected: string[] = [];
  for (let i = 0; i < orig.lines.length; i++) {
    const edit = byLine.get(i + 1);
    if (!edit) expected.push(orig.lines[i]);
    else if (edit.operation === "revise") expected.push(edit.after ?? "");
  }
  if (expected.join("\n") !== next.lines.join("\n")) {
    throw new Error("patched text changed a line the plan does not list");
  }
  for (const section of splitSections(orig.lines)) {
    let touched = false;
    for (let n = section.start; n <= section.end; n++) if (byLine.has(n)) touched = true;
    if (touched) continue;
    const block = orig.lines.slice(section.start - 1, section.end);
    if (!containsBlock(next.lines, block)) {
      throw new Error(`untouched section changed: ${section.heading}`);
    }
  }
}

function compareText(a: string, b: string): number {
  if (a < b) return -1;
  if (a > b) return 1;
  return 0;
}

function containsBlock(lines: string[], block: string[]): boolean {
  if (block.length === 0) return true;
  outer: for (let i = 0; i <= lines.length - block.length; i++) {
    for (let j = 0; j < block.length; j++) {
      if (lines[i + j] !== block[j]) continue outer;
    }
    return true;
  }
  return false;
}

function editLine(file: string, lineNo: number, line: string, subs: Substitution[]): LineEdit | null {
  const hits = subs.filter((sub) => tokenInLine(line, sub));
  if (hits.length === 0) return null;
  if (hits.some((hit) => hit.replacement === null)) {
    return {
      file,
      line: lineNo,
      operation: "delete",
      before: line,
      after: null,
      evidence: hits.map(toEvidence),
    };
  }
  let next = line;
  const used: Substitution[] = [];
  const ordered = [...hits].sort((a, b) => b.token.length - a.token.length);
  for (const hit of ordered) {
    const replaced = replaceToken(next, hit);
    if (replaced !== next) {
      next = replaced;
      used.push(hit);
    }
  }
  if (used.length === 0 || next === line) return null;
  return {
    file,
    line: lineNo,
    operation: "revise",
    before: line,
    after: next,
    evidence: used.map(toEvidence),
  };
}

function toEvidence(sub: Substitution): Evidence {
  return {
    kind: sub.kind,
    token: sub.token,
    replacement: sub.replacement,
    citations: sub.citations,
  };
}

function tokenInLine(line: string, sub: Substitution): boolean {
  if (sub.kind.startsWith("path")) return pathOccurs(line, sub.token);
  if (sub.kind.startsWith("flag")) return flagOccurs(line, sub.token);
  return identOccurs(line, sub.token);
}

function replaceToken(line: string, sub: Substitution): string {
  if (sub.replacement == null) return line;
  if (sub.kind.startsWith("path")) return replacePath(line, sub.token, sub.replacement);
  if (sub.kind.startsWith("flag")) {
    const re = new RegExp(`(?<![\\w-])${escapeRegExp(sub.token)}(?![\\w-])`, "g");
    return line.replace(re, sub.replacement);
  }
  const re = new RegExp(`(?<![A-Za-z0-9_$])${escapeRegExp(sub.token)}(?![A-Za-z0-9_$])`, "g");
  return line.replace(re, sub.replacement);
}

function identOccurs(line: string, token: string): boolean {
  return new RegExp(`(?<![A-Za-z0-9_$])${escapeRegExp(token)}(?![A-Za-z0-9_$])`).test(line);
}

function flagOccurs(line: string, token: string): boolean {
  return new RegExp(`(?<![\\w-])${escapeRegExp(token)}(?![\\w-])`).test(line);
}

function pathOccurs(line: string, token: string): boolean {
  let from = 0;
  while (from < line.length) {
    const index = line.indexOf(token, from);
    if (index < 0) return false;
    if (pathBounded(line, index, token)) return true;
    from = index + 1;
  }
  return false;
}

function replacePath(line: string, token: string, replacement: string): string {
  let out = "";
  let from = 0;
  while (from < line.length) {
    const index = line.indexOf(token, from);
    if (index < 0) return out + line.slice(from);
    if (!pathBounded(line, index, token)) {
      out += line.slice(from, index + 1);
      from = index + 1;
      continue;
    }
    out += line.slice(from, index) + replacement;
    from = index + token.length;
  }
  return out;
}

function pathBounded(line: string, index: number, token: string): boolean {
  const before = index === 0 ? "" : line[index - 1];
  const after = line[index + token.length] ?? "";
  if (before !== "" && /[A-Za-z0-9_~@-]/.test(before)) return false;
  if (after !== "" && /[A-Za-z0-9_~@/-]/.test(after)) return false;
  return true;
}
