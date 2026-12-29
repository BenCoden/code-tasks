// Pure owner parsing with no VS Code dependency, so it can be unit tested.

import { leadingPriorityLength } from "./priority";

export type OwnerFormat = "braces" | "parentheses" | "at";

export interface OwnedText {
  owner: string;    // empty when the task has no owner
  message: string;  // text with the owner and its separators removed
}

const NAME = "[A-Za-z][\\w.\\-]*";
const FULL_NAME = NAME + "(?: " + NAME + ")?";

const PATTERNS: Record<OwnerFormat, RegExp> = {
  braces: new RegExp("^\\{\\s*(" + FULL_NAME + ")\\s*\\}"),
  parentheses: new RegExp("^\\(\\s*(" + NAME + ")\\s*\\)"),
  at: new RegExp("^@(" + NAME + ")")
};

export function parseOwner(text: string, formats: OwnerFormat[]): OwnedText {
  for (const format of formats) {
    const pattern = PATTERNS[format];
    if (!pattern) {
      continue;
    }
    const match = pattern.exec(text);
    if (match !== null) {
      const owner = match[1].replace(/[.\-]+$/, "");
      const message = text.substring(match[0].length).replace(/^[\s:\-–—.,]+/, "").trim();
      return { owner: owner, message: message };
    }
  }
  return { owner: "", message: text };
}

// Owners are compared without case, so {OwnerA} and {ownera} are one person.
export function ownerKey(owner: string): string {
  return owner.toLowerCase();
}

export function detectOwnerFormat(afterTag: string, formats: OwnerFormat[]): OwnerFormat | null {
  // The owner can follow a priority, as in "P1 {OwnerA}: fix".
  const text = afterTag.slice(leadingPriorityLength(afterTag));
  for (const format of formats) {
    const pattern = PATTERNS[format];
    if (pattern && pattern.test(text)) {
      return format;
    }
  }
  return null;
}

export function inferFileOwnerFormat(
  tasksInFile: { after: string; owner: string }[],
  formats: OwnerFormat[]
): OwnerFormat {
  for (const task of tasksInFile) {
    if (!task.owner) {
      continue;
    }
    const detected = detectOwnerFormat(task.after, formats);
    if (detected !== null) {
      return detected;
    }
  }
  return formats.length > 0 ? formats[0] : "braces";
}

export function formatOwnerToken(owner: string, format: OwnerFormat): string {
  if (format === "parentheses") {
    return "(" + owner + ")";
  }
  if (format === "at") {
    return "@" + owner;
  }
  return "{" + owner + "}";
}

export function isValidOwnerForFormat(owner: string, format: OwnerFormat): boolean {
  const trimmed = owner.trim();
  if (!trimmed) {
    return false;
  }
  const parsed = parseOwner(formatOwnerToken(trimmed, format) + " x", [format]);
  return parsed.owner === trimmed;
}

export function collectOwnerNames(existingOwners: string[], myNames: string[]): string[] {
  const byKey = new Map<string, string>();
  for (const raw of existingOwners.concat(myNames)) {
    const name = raw.trim();
    if (!name) {
      continue;
    }
    const key = ownerKey(name);
    if (!byKey.has(key)) {
      byKey.set(key, name);
    }
  }
  return Array.from(byKey.values()).sort(compareIgnoreCase);
}

function compareIgnoreCase(a: string, b: string): number {
  return a.toLowerCase().localeCompare(b.toLowerCase());
}

export function replaceTaskOwner(
  lineText: string,
  column: number,
  tag: string,
  newOwner: string,
  formats: OwnerFormat[],
  preferredFormat?: OwnerFormat
): string | null {
  if (column < 0 || !tag) {
    return null;
  }
  const end = column + tag.length;
  if (end > lineText.length) {
    return null;
  }
  const slice = lineText.slice(column, end);
  if (slice.toLowerCase() !== tag.toLowerCase()) {
    return null;
  }
  const trimmedOwner = newOwner.trim();
  const bangMatch = /^(!+)/.exec(lineText.slice(end));
  const bang = bangMatch ? bangMatch[1] : "";
  let prefix = lineText.slice(0, end) + bang;
  let rest = lineText.slice(end + bang.length);
  let sep = separatorOf(rest);
  const priorityLength = leadingPriorityLength(rest.slice(sep.length));
  const afterPriority = rest.slice(sep.length + priorityLength);
  if (priorityLength > 0 && detectOwnerFormat(afterPriority, formats) !== null) {
    // The owner comes after the priority, so keep the priority in front of it.
    const beforeOwner = rest.slice(0, sep.length + priorityLength);
    const kept = beforeOwner.trimEnd();
    prefix += kept;
    sep = beforeOwner.slice(kept.length);
    rest = sep + afterPriority;
  }
  const afterSep = rest.slice(sep.length);

  for (const format of formats) {
    const pattern = PATTERNS[format];
    if (!pattern) {
      continue;
    }
    const ownerMatch = pattern.exec(afterSep);
    if (ownerMatch !== null) {
      const tail = afterSep.slice(ownerMatch[0].length);
      if (trimmedOwner) {
        if (!isValidOwnerForFormat(trimmedOwner, format)) {
          return null;
        }
        return prefix + sep + formatOwnerToken(trimmedOwner, format) + tail;
      }
      return removeOwnerFromLine(prefix, sep, tail);
    }
  }

  if (!trimmedOwner) {
    return lineText;
  }
  const targetFormat = preferredFormat ?? (formats.length > 0 ? formats[0] : "braces");
  if (!isValidOwnerForFormat(trimmedOwner, targetFormat)) {
    return null;
  }
  const token = formatOwnerToken(trimmedOwner, targetFormat);
  const insertion = targetFormat === "parentheses" && !tag.endsWith("]") ? token : " " + token;
  return prefix + insertion + rest;
}

function separatorOf(text: string): string {
  const match = /^(\s*[:\-]?\s*)/.exec(text);
  return match ? match[1] : "";
}

function removeOwnerFromLine(prefix: string, sep: string, tail: string): string {
  if (!tail) {
    return prefix;
  }
  if (/^[:\-]/.test(tail)) {
    return prefix + tail;
  }
  if (/^\s/.test(tail)) {
    return prefix + sep.trimEnd() + tail;
  }
  return prefix + sep + tail;
}
