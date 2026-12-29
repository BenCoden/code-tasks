// Pure priority parsing with no VS Code dependency, so it can be unit tested.

export type TaskPriority = 0 | 1 | 2 | 3;

export interface PriorityResult {
  priority: TaskPriority;
  text: string;
}

const LEADING_BANGS = /^!+/;
const LEADING_P_MARKER = /^(?:\[\s*P([1-3])\s*\]|P([1-3])\b)/;

export function parseBangPriority(rawAfterTag: string): PriorityResult {
  const match = LEADING_BANGS.exec(rawAfterTag);
  if (match === null) {
    return { priority: 0, text: rawAfterTag };
  }
  return {
    priority: 1,
    text: rawAfterTag.slice(match[0].length),
  };
}

export function parsePriorityMarker(message: string): PriorityResult {
  const match = LEADING_P_MARKER.exec(message);
  if (match === null) {
    return { priority: 0, text: message };
  }
  const digit = Number(match[1] ?? match[2]) as 1 | 2 | 3;
  const rest = message.slice(match[0].length).replace(/^[\s:\-–—.,]+/, "").trim();
  return {
    priority: digit,
    text: rest,
  };
}

/** Length of a priority in front of the text, such as "P1 " or "[P2]: ". 0 when there is none. */
export function leadingPriorityLength(text: string): number {
  const match = LEADING_P_MARKER.exec(text);
  if (match === null) {
    return 0;
  }
  const rest = text.slice(match[0].length);
  return text.length - rest.replace(/^[\s:\-–—.,]+/, "").length;
}

export function priorityRank(priority?: TaskPriority): number {
  return priority && priority > 0 ? priority : 99;
}
