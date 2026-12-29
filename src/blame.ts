// Finds who wrote a line and when. Uses git but not VS Code, so it can be unit tested.
import { runGit } from "./branch";

export interface Authorship {
  author: string;
  time: number;  // milliseconds, or Infinity for a line that isn't committed yet
  summary: string;
}

export interface Line {
  line: number;  // zero-based
  text: string;
}

// Reads `git blame --line-porcelain`. A line whose text is different by now is left out.
export function parseBlame(output: string, lines: Line[]): Map<number, Authorship> {
  const wanted = new Map<number, string>();
  for (const { line, text } of lines) {
    wanted.set(line, text.trim());
  }
  const found = new Map<number, Authorship>();
  let line = 0;
  let current: Authorship = { author: "", time: 0, summary: "" };
  for (const raw of output.split("\n")) {
    const header = /^([0-9a-f]{40,64}) \d+ (\d+)/.exec(raw);
    if (header) {
      line = Number(header[2]) - 1;
      current = { author: "", time: /^0+$/.test(header[1]) ? Infinity : 0, summary: "" };
    } else if (raw.startsWith("author ")) {
      current.author = raw.substring(7).trim();
    } else if (raw.startsWith("author-time ") && current.time !== Infinity) {
      current.time = Number(raw.substring(12)) * 1000;
    } else if (raw.startsWith("summary ")) {
      current.summary = raw.substring(8).trim();
    } else if (raw.startsWith("\t") && wanted.get(line) === raw.substring(1).trim()) {
      found.set(line, current);
    }
  }
  return found;
}

// Pass the content of a file with unsaved edits. Returns nothing for a file git doesn't track.
export async function blameLines(gitPath: string, folder: string, name: string, lines: Line[], content?: string): Promise<Map<number, Authorship>> {
  const args = ["blame", "--line-porcelain", "-w"];
  for (const { line } of lines) {
    args.push("-L", (line + 1) + "," + (line + 1));
  }
  if (content !== undefined) {
    args.push("--contents", "-");
  }
  try {
    return parseBlame(await runGit(gitPath, folder, [...args, "--", name], content), lines);
  } catch {
    return new Map();
  }
}

export function describeAge(time: number, now: number): string {
  if (time === Infinity) {
    return "not committed yet";
  }
  const days = Math.floor(Math.max(now - time, 0) / 86400000);
  if (days < 1) {
    return "today";
  }
  if (days < 31) {
    return count(days, "day");
  }
  return days < 365 ? count(Math.floor(days / 30.44), "month") : count(Math.floor(days / 365.25) || 1, "year");
}

function count(value: number, unit: string): string {
  return value + " " + unit + (value === 1 ? "" : "s") + " ago";
}

export function describeAuthorship(written: Authorship, now: number): string {
  const age = describeAge(written.time, now);
  return written.time === Infinity ? age : age + " by " + written.author;
}
