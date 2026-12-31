// Finds the rest of a comment. No VS Code dependency, so it can be unit tested.

import { isRazor } from "./commentSigns";

const MAX_LINES = 20;

// The comment from the tag to its end, without the comment signs in front of each line.
export function commentFrom(lines: string[], line: number, column: number, isTask: (lineText: string) => boolean, path = ""): string {
  const before = lines[line].substring(0, column);
  const first = lines[line].substring(column);
  const sign = /(\/{2,}|(?<![!-])-{2,}|#|;)\s*$/.exec(before);
  if (sign) {
    return join(first, linesAfter(lines, line, sign[1], isTask));
  }
  const end = closerOf(lines, line, before, isRazor(path));
  if (!end) {
    return closed(first);
  }
  return first.includes(end) ? first.substring(0, first.indexOf(end)).trim() : join(first, blockAfter(lines, line, end, isTask));
}

// Without the end of a block comment. For when the rest of the file can't be read.
export function closed(text: string): string {
  return text.replace(/\s*(\*\/|-->|\*@).*$/, "").trim();
}

// The next lines that start with the same sign.
function linesAfter(lines: string[], line: number, sign: string, isTask: (lineText: string) => boolean): string[] {
  const result: string[] = [];
  for (let i = line + 1; i < lines.length && result.length < MAX_LINES; i++) {
    const text = lines[i].trimStart();
    // A row of more slashes or dashes is a divider or another kind of comment.
    if (!text.startsWith(sign) || (sign.length > 1 && text[sign.length] === sign[0]) || isTask(lines[i])) {
      break;
    }
    result.push(text.substring(sign.length).replace(/^ /, ""));
  }
  return result;
}

// The next lines up to the end of a block comment.
function blockAfter(lines: string[], line: number, end: string, isTask: (lineText: string) => boolean): string[] {
  const result: string[] = [];
  for (let i = line + 1; i < lines.length && result.length < MAX_LINES; i++) {
    const last = lines[i].indexOf(end);
    if (isTask(lines[i])) {
      break;
    }
    const text = last < 0 ? lines[i] : lines[i].substring(0, last);
    result.push(end === "*/" ? text.replace(/^\s*\*/, "") : text);
    if (last >= 0) {
      break;
    }
  }
  return result;
}

// What ends the block comment that the tag is in. Undefined when it isn't in one.
function closerOf(lines: string[], line: number, before: string, razor: boolean): string | undefined {
  let text = before;
  for (let i = line; i >= 0; i--) {
    // A path such as "src/*" doesn't start a comment.
    const signs = text.match(razor ? /@\*|\*@|(?<=^|\s)\/\*|\*\/|<!--|-->/g : /(?<=^|\s)\/\*|\*\/|<!--|-->/g);
    if (signs) {
      const last = signs[signs.length - 1];
      return last === "/*" ? "*/" : last === "<!--" ? "-->" : last === "@*" ? "*@" : undefined;
    }
    if (i === line && before.trim().length > 0) {
      return undefined;
    }
    text = i > 0 ? lines[i - 1] : "";
  }
  return undefined;
}

function join(first: string, next: string[]): string {
  let indent = Infinity;
  for (const text of next) {
    if (text.trim().length > 0) {
      indent = Math.min(indent, text.length - text.trimStart().length);
    }
  }
  const result = [first.trimEnd()];
  for (const text of next) {
    result.push(text.trim().length > 0 ? text.substring(indent).trimEnd() : "");
  }
  const isCut = result.length > MAX_LINES;
  const shown = result.slice(0, MAX_LINES).join("\n").trimEnd();
  return isCut ? shown + "\n..." : shown;
}
