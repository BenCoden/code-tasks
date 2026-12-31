// Finds the repositories of files with tasks. Uses git but not VS Code, so it can be unit tested.
import { access } from "node:fs/promises";
import { dirname, join } from "node:path";
import { BranchChanges, pathKey, readBranchChanges } from "./branch";

// How many repositories are read at the same time.
const READERS = 6;

// How many base branches are named before the rest is only counted.
const NAMED_BASES = 3;

export interface Repository {
  folder: string;
  baseBranch: string;  // the setting, or "" to detect it
  changes?: BranchChanges;
}

// The nearest folder with a .git, not looking above the workspace folder. Without one it is the workspace folder,
// where git itself looks further up. Pass the same map for every file, so each folder is checked once.
export function repositoryOf(folder: string, workspaceFolder: string, known: Map<string, Promise<string>>): Promise<string> {
  let found = known.get(folder);
  if (!found) {
    found = findRepository(folder, workspaceFolder, known);
    known.set(folder, found);
  }
  return found;
}

async function findRepository(folder: string, workspaceFolder: string, known: Map<string, Promise<string>>): Promise<string> {
  const parent = dirname(folder);
  if (parent === folder || pathKey(folder) === pathKey(workspaceFolder)) {
    return workspaceFolder;
  }
  return await hasGit(folder) ? folder : repositoryOf(parent, workspaceFolder, known);
}

// It is a file in a submodule or worktree.
async function hasGit(folder: string): Promise<boolean> {
  try {
    await access(join(folder, ".git"));
    return true;
  } catch {
    return false;
  }
}

export async function readRepositories(repositories: Repository[], gitPath: string): Promise<void> {
  const waiting = repositories.slice();

  async function readNext(): Promise<void> {
    for (let repository = waiting.shift(); repository; repository = waiting.shift()) {
      repository.changes = await readBranchChanges(repository.folder, repository.baseBranch, gitPath);
    }
  }

  const readers: Promise<void>[] = [];
  for (let i = 0; i < READERS; i++) {
    readers.push(readNext());
  }
  await Promise.all(readers);
}

// Names what the repositories are compared with, or returns undefined when none could be read.
export function describeBases(repositories: Iterable<Repository>): string | undefined {
  const names = new Set<string>();
  for (const repository of repositories) {
    if (repository.changes) {
      names.add(repository.changes.base);
    }
  }
  if (names.size === 0) {
    return undefined;
  }
  const named = Array.from(names).slice(0, NAMED_BASES).join(", ");
  return names.size > NAMED_BASES ? named + " and " + (names.size - NAMED_BASES) + " more" : named;
}
