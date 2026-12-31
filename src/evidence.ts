import { citeHunk, linesOf, type DiffFile, type Hunk } from "./diff.ts";
import { definitionName, flagsIn } from "./symbols.ts";
import type { Citation, EvidenceKind } from "./types.ts";

export type Substitution = {
  token: string;
  replacement: string | null;
  kind: EvidenceKind;
  citations: Citation[];
};

type DefEvent = {
  name: string;
  file: DiffFile;
  hunk: Hunk;
  side: "add" | "del";
};

type Pair = {
  from: string;
  to: string;
  file: DiffFile;
  hunk: Hunk;
};

export function buildSubstitutions(files: DiffFile[]): Substitution[] {
  return [...pathSubs(files), ...symbolSubs(files), ...flagSubs(files)];
}

function pathSubs(files: DiffFile[]): Substitution[] {
  const subs: Substitution[] = [];
  for (const file of files) {
    if (file.status === "renamed" && file.oldPath && file.newPath) {
      subs.push({
        token: file.oldPath,
        replacement: file.newPath,
        kind: "path-renamed",
        citations: file.hunks.length ? file.hunks.map((hunk) => citeHunk(file, hunk)) : [citeHunk(file, undefined)],
      });
      continue;
    }
    if (file.status === "deleted" && file.oldPath) {
      const home = retarget(file, files);
      subs.push({
        token: file.oldPath,
        replacement: home,
        kind: home ? "path-retargeted" : "path-deleted",
        citations: file.hunks.length ? file.hunks.map((hunk) => citeHunk(file, hunk)) : [citeHunk(file, undefined)],
      });
    }
  }
  return subs;
}

function retarget(file: DiffFile, files: DiffFile[]): string | null {
  const removed = new Set<string>();
  for (const hunk of file.hunks) {
    for (const line of linesOf(hunk, "del")) {
      const name = definitionName(line);
      if (name) removed.add(name);
    }
  }
  if (removed.size === 0) return null;
  const homes = new Set<string>();
  for (const name of removed) {
    const found = addedHomes(files, name);
    if (found.length !== 1) return null;
    homes.add(found[0]);
  }
  return homes.size === 1 ? [...homes][0] : null;
}

function addedHomes(files: DiffFile[], name: string): string[] {
  const homes = new Set<string>();
  for (const file of files) {
    if (!file.newPath) continue;
    for (const hunk of file.hunks) {
      for (const line of linesOf(hunk, "add")) {
        if (definitionName(line) === name) homes.add(file.newPath);
      }
    }
  }
  return [...homes];
}

function collectDefs(files: DiffFile[]): DefEvent[] {
  const events: DefEvent[] = [];
  for (const file of files) {
    for (const hunk of file.hunks) {
      for (const line of linesOf(hunk, "del")) {
        const name = definitionName(line);
        if (name) events.push({ name, file, hunk, side: "del" });
      }
      for (const line of linesOf(hunk, "add")) {
        const name = definitionName(line);
        if (name) events.push({ name, file, hunk, side: "add" });
      }
    }
  }
  return events;
}

function subtract<T extends { name: string }>(left: T[], right: T[]): T[] {
  const counts = new Map<string, number>();
  for (const item of right) counts.set(item.name, (counts.get(item.name) ?? 0) + 1);
  const out: T[] = [];
  for (const item of left) {
    const count = counts.get(item.name) ?? 0;
    if (count > 0) counts.set(item.name, count - 1);
    else out.push(item);
  }
  return out;
}

function symbolSubs(files: DiffFile[]): Substitution[] {
  const events = collectDefs(files);
  const paired = new Set<DefEvent>();
  const pairs: Pair[] = [];

  const consider = (rem: DefEvent[], add: DefEvent[]) => {
    const remU = subtract(rem, add);
    const addU = subtract(add, rem);
    if (remU.length === 1 && addU.length === 1 && remU[0].name !== addU[0].name) {
      pairs.push({ from: remU[0].name, to: addU[0].name, file: remU[0].file, hunk: remU[0].hunk });
      paired.add(remU[0]);
      paired.add(addU[0]);
    }
  };

  for (const file of files) {
    for (const hunk of file.hunks) {
      consider(
        events.filter((event) => event.file === file && event.hunk === hunk && event.side === "del"),
        events.filter((event) => event.file === file && event.hunk === hunk && event.side === "add"),
      );
    }
    consider(
      events.filter((event) => event.file === file && event.side === "del" && !paired.has(event)),
      events.filter((event) => event.file === file && event.side === "add" && !paired.has(event)),
    );
  }

  const addedNames = new Set(events.filter((event) => event.side === "add").map((event) => event.name));
  const byFrom = new Map<string, Pair[]>();
  for (const pair of pairs) {
    const list = byFrom.get(pair.from) ?? [];
    list.push(pair);
    byFrom.set(pair.from, list);
  }

  const subs: Substitution[] = [];
  const renamed = new Set<string>();
  for (const [from, list] of byFrom) {
    if (addedNames.has(from)) continue;
    const targets = new Set(list.map((pair) => pair.to));
    if (targets.size !== 1) continue;
    renamed.add(from);
    subs.push({
      token: from,
      replacement: [...targets][0],
      kind: "symbol-renamed",
      citations: dedupeCitations(list.map((pair) => citeHunk(pair.file, pair.hunk))),
    });
  }

  const removed = new Map<string, DefEvent>();
  for (const event of events) {
    if (event.side !== "del") continue;
    if (addedNames.has(event.name) || renamed.has(event.name)) continue;
    if (!removed.has(event.name)) removed.set(event.name, event);
  }
  for (const [name, event] of removed) {
    const citations = events
      .filter((item) => item.side === "del" && item.name === name)
      .map((item) => citeHunk(item.file, item.hunk));
    subs.push({
      token: name,
      replacement: null,
      kind: "symbol-removed",
      citations: dedupeCitations(citations),
    });
  }
  return subs;
}

type FlagHit = { flag: string; file: DiffFile; hunk: Hunk; side: "add" | "del" | "context" };

function flagSubs(files: DiffFile[]): Substitution[] {
  const hits: FlagHit[] = [];
  for (const file of files) {
    for (const hunk of file.hunks) {
      for (const line of hunk.lines) {
        const side = line.kind === "add" ? "add" : line.kind === "del" ? "del" : "context";
        for (const flag of flagsIn(line.text)) hits.push({ flag, file, hunk, side });
      }
    }
  }
  const survived = new Set(hits.filter((hit) => hit.side !== "del").map((hit) => hit.flag));
  const dead = hits.filter((hit) => hit.side === "del" && !survived.has(hit.flag));
  const fresh = hits.filter(
    (hit) => hit.side === "add" && !hits.some((other) => other.flag === hit.flag && other.side !== "add"),
  );
  const consumed = new Set<FlagHit>();
  const pairs: { from: string; to: string; file: DiffFile; hunk: Hunk }[] = [];

  const consider = (deadHits: FlagHit[], freshHits: FlagHit[]) => {
    const deadNames = [...new Set(deadHits.map((hit) => hit.flag))];
    const freshNames = [...new Set(freshHits.map((hit) => hit.flag))];
    if (deadNames.length === 1 && freshNames.length === 1 && deadNames[0] !== freshNames[0]) {
      const sample = deadHits[0];
      pairs.push({ from: deadNames[0], to: freshNames[0], file: sample.file, hunk: sample.hunk });
      for (const hit of deadHits) consumed.add(hit);
      for (const hit of freshHits) consumed.add(hit);
    }
  };

  for (const file of files) {
    for (const hunk of file.hunks) {
      consider(
        dead.filter((hit) => hit.file === file && hit.hunk === hunk),
        fresh.filter((hit) => hit.file === file && hit.hunk === hunk),
      );
    }
    consider(
      dead.filter((hit) => hit.file === file && !consumed.has(hit)),
      fresh.filter((hit) => hit.file === file && !consumed.has(hit)),
    );
  }

  const deadNames = [...new Set(dead.map((hit) => hit.flag))];
  const subs: Substitution[] = [];
  for (const flag of deadNames) {
    const related = pairs.filter((pair) => pair.from === flag);
    const targets = new Set(related.map((pair) => pair.to));
    const citations = dedupeCitations([
      ...related.map((pair) => citeHunk(pair.file, pair.hunk)),
      ...dead.filter((hit) => hit.flag === flag).map((hit) => citeHunk(hit.file, hit.hunk)),
    ]);
    if (related.length > 0 && targets.size === 1) {
      subs.push({ token: flag, replacement: [...targets][0], kind: "flag-renamed", citations });
    } else {
      subs.push({ token: flag, replacement: null, kind: "flag-removed", citations });
    }
  }
  return subs;
}

function dedupeCitations(citations: Citation[]): Citation[] {
  const seen = new Set<string>();
  const out: Citation[] = [];
  for (const citation of citations) {
    const key = `${citation.file}\0${citation.hunk}`;
    if (seen.has(key)) continue;
    seen.add(key);
    out.push(citation);
  }
  return out;
}
