export type Citation = {
  file: string;
  hunk: string;
  proof: string[];
};

export type EvidenceKind =
  | "symbol-renamed"
  | "symbol-removed"
  | "flag-renamed"
  | "flag-removed"
  | "path-renamed"
  | "path-deleted"
  | "path-retargeted";

export type Evidence = {
  kind: EvidenceKind;
  token: string;
  replacement: string | null;
  citations: Citation[];
};

export type LineEdit = {
  file: string;
  line: number;
  operation: "revise" | "delete";
  before: string;
  after: string | null;
  evidence: Evidence[];
};

export type PatchPlan = {
  from: string;
  to: string;
  edits: LineEdit[];
};

export type SkillText = {
  path: string;
  text: string;
};

export type PullRequestDraft = {
  title: string;
  body: string;
  branch: string;
  base: string;
  draft: true;
  commitMessage: string;
  files: { path: string; content: string }[];
};
