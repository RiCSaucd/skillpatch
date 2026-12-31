const STOP = new Set([
  "if",
  "for",
  "while",
  "switch",
  "catch",
  "return",
  "else",
  "elif",
  "do",
  "function",
  "class",
  "def",
  "func",
  "foreach",
]);

const DEF_PATTERNS = [
  /^(?:export\s+)?(?:default\s+)?(?:async\s+)?function\s+\*?\s*([A-Za-z_$][\w$]*)\b/,
  /^(?:export\s+)?(?:default\s+)?class\s+([A-Za-z_$][\w$]*)\b/,
  /^(?:export\s+)?(?:const|let|var)\s+([A-Za-z_$][\w$]*)\b\s*=/,
  /^(?:export\s+)?(?:interface|type|enum)\s+([A-Za-z_$][\w$]*)\b/,
  /^(?:pub(?:\([^)]*\))?\s+)?(?:async\s+)?fn\s+([A-Za-z_][\w]*)\b/,
  /^(?:pub(?:\([^)]*\))?\s+)?(?:struct|enum|trait|type)\s+([A-Za-z_][\w]*)\b/,
  /^(?:async\s+)?def\s+([A-Za-z_][\w]*)\b/,
  /^class\s+([A-Za-z_][\w]*)\b/,
  /^func\s+(?:\([^)]*\)\s*)?([A-Za-z_][\w]*)\b/,
];

const METHOD =
  /^(?:(?:public|private|protected|static|async|export|pub)\s+)*([A-Za-z_$][\w$]*)\s*\([^;]*\)\s*(?::\s*[^{=]+)?\{\s*$/;

const FLAG = /(?<![\w-])(--[A-Za-z][\w-]*)/g;

export function definitionName(line: string): string | null {
  const trimmed = line.trim();
  if (!trimmed || trimmed.startsWith("//") || trimmed.startsWith("#") || trimmed.startsWith("*") || trimmed.startsWith("/*")) {
    return null;
  }
  for (const pattern of DEF_PATTERNS) {
    const match = trimmed.match(pattern);
    if (match) return match[1];
  }
  const method = trimmed.match(METHOD);
  if (method && !STOP.has(method[1])) return method[1];
  return null;
}

export function flagsIn(line: string): string[] {
  return [...line.matchAll(FLAG)].map((match) => match[1]);
}
