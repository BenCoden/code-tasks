// Pure parsing logic with no VS Code dependency, so it can be unit tested.

import { extraSign } from "./commentSigns";
import { OwnerFormat, parseOwner } from "./owner";
import { parseBangPriority, parsePriorityMarker, TaskPriority } from "./priority";

export interface TaskMatch {
  line: number;      // zero-based
  column: number;    // zero-based start of the tag
  tag: string;       // canonical tag as configured
  before: string;    // text on the line before the tag
  after: string;     // text after the tag, trimmed
  owner: string;     // empty when no owner is named
  message: string;   // "after" without the owner
  priority: TaskPriority; // 0 = normal, 1 = highest (TODO! / P1)
  lineText: string;
}

export interface ParserOptions {
  tags: string[];
  regex: string;
  caseSensitive: boolean;
  ownerFormats?: OwnerFormat[];
}

export function escapeRegex(value: string): string {
  return value.replace(/[.*+?^${}()|[\]\\]/g, "\\$&");
}

export function buildRegex(options: ParserOptions, path = ""): RegExp {
  const sorted = options.tags.slice().sort(compareByLengthDesc);
  const escaped: string[] = [];
  for (const tag of sorted) {
    escaped.push(escapeRegex(tag));
  }
  const tags = escaped.join("|");
  const sign = extraSign(path);
  const source = options.regex.split("$TAGS").join(tags) + (sign ? "|" + sign + "\\s*(" + tags + ")" : "");
  const flags = options.caseSensitive ? "gm" : "gim";
  return new RegExp(source, flags);
}

function compareByLengthDesc(a: string, b: string): number {
  return b.length - a.length;
}

export function canonicalTag(found: string, tags: string[], caseSensitive: boolean): string {
  for (const tag of tags) {
    if (caseSensitive ? tag === found : tag.toLowerCase() === found.toLowerCase()) {
      return tag;
    }
  }
  return found;
}

// Removes trailing comment closers and leading separators such as ":" or "-".
export function cleanAfter(text: string): string {
  let result = text.replace(/\s*(\*\/|-->|\*@)\s*$/, "");
  result = result.replace(/^\s*[:\-]?\s*/, "");
  return result.trim();
}

// The path tells which comment signs the file has besides the ones in the regex setting.
export function parseText(text: string, options: ParserOptions, path = ""): TaskMatch[] {
  const results: TaskMatch[] = [];
  if (options.tags.length === 0) {
    return results;
  }
  const regex = buildRegex(options, path);
  const lines = text.split(/\r?\n/);
  for (let lineIndex = 0; lineIndex < lines.length; lineIndex++) {
    const lineText = lines[lineIndex];
    regex.lastIndex = 0;
    const match = regex.exec(lineText);
    if (match === null) {
      continue;
    }
    const tagText = findTagInMatch(match[0], options);
    if (tagText === undefined) {
      continue;
    }
    const tagOffset = match[0].lastIndexOf(tagText);
    const column = match.index + tagOffset;
    const tag = canonicalTag(tagText, options.tags, options.caseSensitive);
    const bang = parseBangPriority(lineText.substring(column + tagText.length));
    const after = cleanAfter(bang.text);
    const ownerFormats = options.ownerFormats || [];
    const leadingMarker = parsePriorityMarker(after);
    const owned = parseOwner(leadingMarker.priority > 0 ? leadingMarker.text : after, ownerFormats);
    const trailingMarker = leadingMarker.priority > 0
      ? { priority: 0 as TaskPriority, text: owned.message }
      : parsePriorityMarker(owned.message);
    const priority: TaskPriority =
      bang.priority > 0
        ? bang.priority
        : leadingMarker.priority > 0
          ? leadingMarker.priority
          : trailingMarker.priority;
    results.push({
      line: lineIndex,
      column: column,
      tag: tag,
      before: lineText.substring(0, column).trim(),
      after: after,
      owner: owned.owner,
      message: trailingMarker.text,
      priority: priority,
      lineText: lineText
    });
  }
  return results;
}

function findTagInMatch(matched: string, options: ParserOptions): string | undefined {
  const sorted = options.tags.slice().sort(compareByLengthDesc);
  let best: string | undefined;
  let bestIndex = -1;
  const haystack = options.caseSensitive ? matched : matched.toLowerCase();
  for (const tag of sorted) {
    const needle = options.caseSensitive ? tag : tag.toLowerCase();
    const index = haystack.lastIndexOf(needle);
    if (index > bestIndex) {
      bestIndex = index;
      best = matched.substring(index, index + tag.length);
    }
  }
  return best;
}

export interface LabelValues {
  tag: string;
  after: string;
  message: string;
  owner: string;
  before: string;
  line: number;
  column: number;
  filename: string;
}

export function formatLabel(format: string, values: LabelValues): string {
  let label = format;
  label = label.split("${tag}").join(values.tag);
  label = label.split("${after}").join(values.after);
  label = label.split("${message}").join(values.message);
  label = label.split("${owner}").join(values.owner);
  label = label.split("${before}").join(values.before);
  label = label.split("${line}").join(String(values.line + 1));
  label = label.split("${column}").join(String(values.column + 1));
  label = label.split("${filename}").join(values.filename);
  return label.trim();
}
