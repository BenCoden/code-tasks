// Finds lines added on the current branch. Uses git but not VS Code, so it can be unit tested.
import { execFile } from "node:child_process";

export interface AddedLines {
  lines: Map<string, Map<number, string>>;  // file path to zero-based line and trimmed text
}

export interface BranchChanges extends AddedLines {
  base: string;            // branch compared with, for example origin/develop
  untracked: Set<string>;  // files git doesn't track yet, where every line is new
}

const COMMON_BASES = ["develop", "development", "dev", "main", "master", "trunk"];

export function pathKey(path: string): string {
  const slashed = path.replace(/\\/g, "/");
  return process.platform === "win32" ? slashed.toLowerCase() : slashed;
}

// Reads a zero-context diff. A line that was only moved or re-indented isn't counted as added.
export function parseAddedLines(diff: string): AddedLines {
  const lines = new Map<string, Map<number, string>>();
  const removed = new Map<string, number>();
  let file: Map<number, string> | undefined;
  let removedLeft = 0;
  let addedLeft = 0;
  let nextLine = 0;
  for (const raw of diff.split("\n")) {
    if (removedLeft > 0 && raw.startsWith("-")) {
      const text = raw.substring(1).trim();
      removed.set(text, (removed.get(text) || 0) + 1);
      removedLeft--;
      continue;
    }
    if (addedLeft > 0 && raw.startsWith("+")) {
      if (file) {
        file.set(nextLine, raw.substring(1).trim());
      }
      nextLine++;
      addedLeft--;
      continue;
    }
    if (raw.startsWith("+++ ")) {
      const path = raw.substring(4).replace(/[\t\r]+$/, "");
      file = undefined;
      if (path.startsWith("b/")) {
        file = new Map<number, string>();
        lines.set(pathKey(path.substring(2)), file);
      }
      continue;
    }
    const hunk = /^@@ -\d+(?:,(\d+))? \+(\d+)(?:,(\d+))? @@/.exec(raw);
    if (hunk !== null) {
      removedLeft = hunk[1] === undefined ? 1 : Number(hunk[1]);
      addedLeft = hunk[3] === undefined ? 1 : Number(hunk[3]);
      nextLine = Number(hunk[2]) - 1;
    }
  }
  dropMovedLines(lines, removed);
  return { lines: lines };
}

function dropMovedLines(lines: Map<string, Map<number, string>>, removed: Map<string, number>): void {
  for (const file of lines.values()) {
    for (const [line, text] of Array.from(file)) {
      const count = removed.get(text) || 0;
      if (count > 0) {
        removed.set(text, count - 1);
        file.delete(line);
      }
    }
  }
}

export function isAdded(changes: BranchChanges, path: string, line: number, lineText: string): boolean {
  const key = pathKey(path);
  if (changes.untracked.has(key)) {
    return true;
  }
  const file = changes.lines.get(key);
  return file !== undefined && file.get(line) === lineText.trim();
}

// True for a file in .git that changes with a commit, fetch, or branch switch.
// Submodules and worktrees keep theirs in folders of the outer repository.
export function isBranchFile(pathInGit: string): boolean {
  return /^((modules|worktrees)[\\/].+[\\/])?(HEAD|packed-refs|refs[\\/].*)$/.test(pathInGit);
}

// Returns undefined when the folder isn't in a git repository or has no commits.
export async function readBranchChanges(folder: string, baseBranch: string, gitPath: string): Promise<BranchChanges | undefined> {
  const git = function run(args: string[]): Promise<string> { return runGit(gitPath, folder, args); };
  try {
    const base = await knownBase(git, folder, baseBranch);
    const diff = await git(["-c", "core.quotepath=off", "diff", "--no-ext-diff", "--no-textconv", "--no-color", "--unified=0",
      "-M", "--relative", "--src-prefix=a/", "--dst-prefix=b/", base.commit, "--"]);
    const untracked = new Set<string>();
    for (const path of (await git(["ls-files", "--others", "--exclude-standard", "-z"])).split("\0")) {
      if (path.length > 0) {
        untracked.add(pathKey(path));
      }
    }
    return { base: base.name, lines: parseAddedLines(diff).lines, untracked: untracked };
  } catch {
    return undefined;
  }
}

const bases = new Map<string, { refs: string; base: Base }>();

// Finding the base takes many git commands, so it is only done again after a branch moved.
async function knownBase(git: Git, folder: string, configured: string): Promise<Base> {
  const [head, all] = await Promise.all([
    git(["rev-parse", "HEAD", "--symbolic-full-name", "HEAD"]),
    git(["for-each-ref", "--format=%(refname) %(objectname)", "refs/heads", "refs/remotes/origin"])
  ]);
  const refs = [configured, head, all].join("\n");
  const known = bases.get(folder);
  if (known && known.refs === refs) {
    return known.base;
  }
  const base = await findBase(git, configured);
  bases.set(folder, { refs: refs, base: base });
  return base;
}

type Git = (args: string[]) => Promise<string>;

interface Base {
  name: string;
  commit: string;
}

// Uses the configured branch, or without it the usual main branch that this branch split from most recently.
async function findBase(git: Git, configured: string): Promise<Base> {
  if (configured.length > 0) {
    const commit = await mergeBase(git, "origin/" + configured) || await mergeBase(git, configured);
    if (commit) {
      return { name: configured, commit: commit };
    }
  }
  const current = (await git(["rev-parse", "--abbrev-ref", "HEAD"])).trim();
  let best: Base | undefined;
  let bestDistance = Number.MAX_SAFE_INTEGER;
  for (const name of await candidates(git, current)) {
    const commit = await mergeBase(git, name);
    if (!commit) {
      continue;
    }
    const distance = Number((await git(["rev-list", "--count", commit + "..HEAD"])).trim());
    if (distance < bestDistance) {
      best = { name: name, commit: commit };
      bestDistance = distance;
    }
  }
  // With nothing to compare to, uncommitted changes still count as new.
  return best || { name: "the last commit", commit: (await git(["rev-parse", "--verify", "HEAD"])).trim() };
}

async function candidates(git: Git, current: string): Promise<string[]> {
  const known = new Set((await git(["for-each-ref", "--format=%(refname:short)", "refs/heads", "refs/remotes/origin"])).split(/\r?\n/));
  const names: string[] = [];
  const remoteHead = await tryGit(git, ["symbolic-ref", "--short", "refs/remotes/origin/HEAD"]);
  if (remoteHead) {
    names.push(remoteHead);
  }
  for (const name of COMMON_BASES) {
    names.push("origin/" + name);
  }
  for (const name of COMMON_BASES) {
    if (name !== current) {
      names.push(name);
    }
  }
  const result: string[] = [];
  for (const name of names) {
    if (known.has(name) && !result.includes(name)) {
      result.push(name);
    }
  }
  return result;
}

function mergeBase(git: Git, name: string): Promise<string | undefined> {
  // A leading dash would be read as an option.
  return name.startsWith("-") ? Promise.resolve(undefined) : tryGit(git, ["merge-base", "HEAD", name]);
}

async function tryGit(git: Git, args: string[]): Promise<string | undefined> {
  try {
    return (await git(args)).trim() || undefined;
  } catch {
    return undefined;
  }
}

export function runGit(gitPath: string, folder: string, args: string[], input?: string): Promise<string> {
  return new Promise(function start(resolve, reject) {
    const options = {
      cwd: folder,
      maxBuffer: 256 * 1024 * 1024,
      timeout: 20000,
      windowsHide: true,
      // Stops git from rewriting its index, which would trigger another refresh.
      env: { ...process.env, GIT_OPTIONAL_LOCKS: "0" }
    };
    const child = execFile(gitPath, ["-c", "core.fsmonitor=false", ...args], options, function done(error, stdout) {
      if (error) {
        reject(error);
      } else {
        resolve(stdout);
      }
    });
    if (input !== undefined && child.stdin) {
      // Git closes its input early when it can't use the file. The error above tells why.
      child.stdin.on("error", function ignore() {});
      child.stdin.end(input);
    }
  });
}
