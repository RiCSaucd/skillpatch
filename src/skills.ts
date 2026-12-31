import { readdirSync, readFileSync, statSync } from "node:fs";
import path from "node:path";
import type { SkillText } from "./types.ts";

const SKIP = new Set(["node_modules", ".git", "dist", "coverage", ".astro", "site"]);
const SCRIPT_EXT = new Set([
  ".mjs",
  ".cjs",
  ".js",
  ".jsx",
  ".ts",
  ".tsx",
  ".py",
  ".sh",
  ".bash",
  ".rb",
  ".go",
  ".rs",
  ".ps1",
  ".lua",
]);

export function discoverSkillTexts(scanRoot: string, repoRoot = scanRoot): SkillText[] {
  const skillFiles: string[] = [];
  walkSkills(path.resolve(scanRoot), skillFiles);
  const texts: SkillText[] = [];
  for (const skillMd of skillFiles) {
    texts.push(readSkill(repoRoot, skillMd));
    walkScripts(path.dirname(skillMd), path.resolve(repoRoot), texts);
  }
  return texts.sort((a, b) => (a.path < b.path ? -1 : a.path > b.path ? 1 : 0));
}

function walkSkills(dir: string, out: string[]) {
  let entries: string[];
  try {
    entries = readdirSync(dir);
  } catch {
    return;
  }
  for (const entry of entries) {
    if (SKIP.has(entry)) continue;
    const full = path.join(dir, entry);
    let info;
    try {
      info = statSync(full);
    } catch {
      continue;
    }
    if (info.isDirectory()) walkSkills(full, out);
    else if (entry === "SKILL.md") out.push(full);
  }
}

function walkScripts(dir: string, repoRoot: string, out: SkillText[]) {
  let entries: string[];
  try {
    entries = readdirSync(dir);
  } catch {
    return;
  }
  for (const entry of entries) {
    if (SKIP.has(entry) || entry === "SKILL.md") continue;
    const full = path.join(dir, entry);
    let info;
    try {
      info = statSync(full);
    } catch {
      continue;
    }
    if (info.isDirectory()) {
      if (readdirSync(full).includes("SKILL.md")) continue;
      walkScripts(full, repoRoot, out);
      continue;
    }
    if (!SCRIPT_EXT.has(path.extname(entry))) continue;
    const text = readFileSync(full);
    if (text.includes(0)) continue;
    out.push({ path: rel(repoRoot, full), text: text.toString("utf8") });
  }
}

function readSkill(repoRoot: string, file: string): SkillText {
  const text = readFileSync(file);
  if (text.includes(0)) throw new Error(`SKILL.md is not UTF-8 text: ${file}`);
  return { path: rel(repoRoot, file), text: text.toString("utf8") };
}

function rel(root: string, file: string): string {
  return path.relative(path.resolve(root), file).split(path.sep).join("/");
}
