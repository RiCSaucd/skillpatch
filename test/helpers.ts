import { readFileSync } from "node:fs";
import path from "node:path";
import { fileURLToPath } from "node:url";
import { discoverSkillTexts } from "../src/skills.ts";
import { splitLines } from "../src/text.ts";
import type { SkillText } from "../src/types.ts";

export const root = path.resolve(path.dirname(fileURLToPath(import.meta.url)), "..");

export function fixtureSkills(): SkillText[] {
  return discoverSkillTexts(path.join(root, "fixtures/skills"), root);
}

export function fixtureDiff(): string {
  return readFileSync(path.join(root, "fixtures/v1.4.0...v1.5.0.diff"), "utf8");
}

export function lineNo(text: string, snippet: string): number {
  const index = splitLines(text).lines.findIndex((line) => line.includes(snippet));
  if (index < 0) throw new Error(`missing snippet: ${snippet}`);
  return index + 1;
}
