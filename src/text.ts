export type SplitText = {
  lines: string[];
  newline: "\n" | "\r\n";
  trailingNewline: boolean;
};

export function splitLines(text: string): SplitText {
  const newline = text.includes("\r\n") ? "\r\n" : "\n";
  const trailingNewline = text.endsWith("\n");
  const parts = text.split(/\r?\n/);
  if (trailingNewline && parts[parts.length - 1] === "") parts.pop();
  return { lines: parts, newline, trailingNewline };
}

export function joinLines(lines: string[], newline: string, trailingNewline: boolean): string {
  if (lines.length === 0) return "";
  return lines.join(newline) + (trailingNewline ? newline : "");
}

export type Section = {
  heading: string;
  start: number;
  end: number;
};

const HEADING = /^#{1,6}\s+\S/;

/** A section runs from one ATX heading up to, but not including, the next heading of any level. */
export function splitSections(lines: string[]): Section[] {
  const heads: number[] = [];
  for (let i = 0; i < lines.length; i++) {
    if (HEADING.test(lines[i])) heads.push(i + 1);
  }
  if (heads.length === 0) {
    return lines.length ? [{ heading: "(preamble)", start: 1, end: lines.length }] : [];
  }
  const sections: Section[] = [];
  if (heads[0] > 1) sections.push({ heading: "(preamble)", start: 1, end: heads[0] - 1 });
  for (let h = 0; h < heads.length; h++) {
    const start = heads[h];
    const end = h + 1 < heads.length ? heads[h + 1] - 1 : lines.length;
    sections.push({ heading: lines[start - 1], start, end });
  }
  return sections;
}

export function escapeRegExp(value: string): string {
  return value.replace(/[.*+?^${}()|[\]\\]/g, "\\$&");
}
