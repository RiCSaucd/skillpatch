import type { Citation } from "./types.ts";

export type HunkLine = {
  kind: "context" | "add" | "del";
  text: string;
};

export type Hunk = {
  header: string;
  lines: HunkLine[];
};

export type DiffStatus = "added" | "deleted" | "modified" | "renamed";

export type DiffFile = {
  oldPath: string | null;
  newPath: string | null;
  status: DiffStatus;
  hunks: Hunk[];
};

type Working = {
  header: string;
  deleted: boolean;
  added: boolean;
  renameFrom: string | null;
  renameTo: string | null;
  minus: string | null;
  plus: string | null;
  hunks: Hunk[];
};

export function parseDiff(input: string): DiffFile[] {
  const rows = input.split(/\r?\n/);
  const files: DiffFile[] = [];
  let current: Working | null = null;

  const flush = () => {
    if (!current) return;
    const file = finalize(current);
    if (file) files.push(file);
    current = null;
  };

  for (const line of rows) {
    if (line.startsWith("diff --git ")) {
      flush();
      current = {
        header: line,
        deleted: false,
        added: false,
        renameFrom: null,
        renameTo: null,
        minus: null,
        plus: null,
        hunks: [],
      };
      continue;
    }
    if (!current) continue;
    if (line.startsWith("deleted file mode")) {
      current.deleted = true;
      continue;
    }
    if (line.startsWith("new file mode")) {
      current.added = true;
      continue;
    }
    if (line.startsWith("rename from ")) {
      current.renameFrom = line.slice("rename from ".length).trim();
      continue;
    }
    if (line.startsWith("rename to ")) {
      current.renameTo = line.slice("rename to ".length).trim();
      continue;
    }
    if (
      line.startsWith("old mode ") ||
      line.startsWith("new mode ") ||
      line.startsWith("index ") ||
      line.startsWith("similarity index ") ||
      line.startsWith("dissimilarity index ") ||
      line.startsWith("copy ") ||
      line.startsWith("Binary files ")
    ) {
      continue;
    }
    if (line.startsWith("--- ")) {
      current.minus = parseFileMarker(line);
      continue;
    }
    if (line.startsWith("+++ ")) {
      current.plus = parseFileMarker(line);
      continue;
    }
    if (line.startsWith("@@")) {
      current.hunks.push({ header: line, lines: [] });
      continue;
    }
    const hunk = current.hunks[current.hunks.length - 1];
    if (!hunk) continue;
    if (line.startsWith("\\")) continue;
    if (line.startsWith("+")) hunk.lines.push({ kind: "add", text: line.slice(1) });
    else if (line.startsWith("-")) hunk.lines.push({ kind: "del", text: line.slice(1) });
    else if (line.startsWith(" ")) hunk.lines.push({ kind: "context", text: line.slice(1) });
    else if (line === "") continue;
  }
  flush();
  return files;
}

function parseFileMarker(line: string): string {
  let rest = line.slice(4);
  if (rest.startsWith('"')) {
    const end = rest.indexOf('"', 1);
    rest = end === -1 ? rest.slice(1) : rest.slice(1, end);
  }
  const tab = rest.indexOf("\t");
  if (tab !== -1) rest = rest.slice(0, tab);
  if (rest === "/dev/null") return "/dev/null";
  if (rest.startsWith("a/") || rest.startsWith("b/")) return rest.slice(2);
  return rest;
}

function headerPaths(header: string): { oldPath: string; newPath: string } | null {
  const rest = header.slice("diff --git ".length);
  if (rest.startsWith('"')) return null;
  if (!rest.startsWith("a/")) return null;
  const marker = " b/";
  const idx = rest.lastIndexOf(marker);
  if (idx < 2) return null;
  return { oldPath: rest.slice(2, idx), newPath: rest.slice(idx + marker.length) };
}

function finalize(working: Working): DiffFile | null {
  const fromHeader = headerPaths(working.header);
  const oldPath =
    working.renameFrom ??
    (working.minus && working.minus !== "/dev/null" ? working.minus : null) ??
    fromHeader?.oldPath ??
    null;
  const newPath =
    working.renameTo ??
    (working.plus && working.plus !== "/dev/null" ? working.plus : null) ??
    fromHeader?.newPath ??
    null;
  if (!oldPath && !newPath) return null;

  let status: DiffStatus;
  if (working.deleted || working.plus === "/dev/null") status = "deleted";
  else if (working.added || working.minus === "/dev/null") status = "added";
  else if ((working.renameFrom && working.renameTo) || (oldPath && newPath && oldPath !== newPath)) {
    status = "renamed";
  } else status = "modified";

  return {
    oldPath: status === "added" ? null : oldPath,
    newPath: status === "deleted" ? null : newPath,
    status,
    hunks: working.hunks,
  };
}

export function displayFile(file: DiffFile): string {
  if (file.status === "renamed" && file.oldPath && file.newPath) return `${file.oldPath} -> ${file.newPath}`;
  if (file.status === "deleted") return file.oldPath ?? "(deleted)";
  return file.newPath ?? file.oldPath ?? "(unknown)";
}

export function citeHunk(file: DiffFile, hunk: Hunk | undefined): Citation {
  if (!hunk) {
    const label =
      file.status === "deleted" ? "deleted file" : file.status === "renamed" ? "rename" : "diff";
    return { file: displayFile(file), hunk: label, proof: [] };
  }
  const proof: string[] = [];
  for (const line of hunk.lines) {
    if (line.kind === "context") continue;
    proof.push(`${line.kind === "del" ? "-" : "+"}${line.text}`);
    if (proof.length >= 12) break;
  }
  return { file: displayFile(file), hunk: hunk.header, proof };
}

export function linesOf(hunk: Hunk, kind: HunkLine["kind"]): string[] {
  return hunk.lines.filter((line) => line.kind === kind).map((line) => line.text);
}
