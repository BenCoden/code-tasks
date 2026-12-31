import { dirname, relative } from "node:path";
import * as vscode from "vscode";
import * as config from "./config";
import { isAdded } from "./branch";
import { TaskItem } from "./model";
import { describeBases, readRepositories, Repository, repositoryOf } from "./repositories";

// Marks tasks added on the current branch of the repository their file is in.
// Returns the branches compared with, or undefined without git.
export async function markNewTasks(scan: Promise<TaskItem[]>): Promise<{ items: TaskItem[]; base: string | undefined }> {
  const repositories = new Map<string, Repository>();
  for (const { uri } of vscode.workspace.workspaceFolders || []) {
    if (uri.scheme === "file") {
      repositories.set(uri.fsPath, { folder: uri.fsPath, baseBranch: config.baseBranch(uri) });
    }
  }
  // Most workspace folders are a repository, so these are read during the scan.
  const reading = readRepositories(Array.from(repositories.values()), config.gitPath());
  const items = await scan;

  const known = new Map<string, Promise<string>>();
  const nested: Repository[] = [];

  async function findRepository(item: TaskItem): Promise<Repository | undefined> {
    const workspaceFolder = vscode.workspace.getWorkspaceFolder(item.uri)?.uri;
    if (workspaceFolder?.scheme !== "file") {
      return undefined;
    }
    const folder = await repositoryOf(dirname(item.uri.fsPath), workspaceFolder.fsPath, known);
    let repository = repositories.get(folder);
    if (!repository) {
      repository = { folder: folder, baseBranch: config.baseBranch(workspaceFolder) };
      repositories.set(folder, repository);
      nested.push(repository);
    }
    return repository;
  }

  const found = await Promise.all(items.map(findRepository));
  await Promise.all([reading, readRepositories(nested, config.gitPath())]);
  const used = new Set<Repository>();
  for (const [index, item] of items.entries()) {
    const repository = found[index];
    if (repository) {
      used.add(repository);
    }
    item.isNew = repository?.changes !== undefined
      && isAdded(repository.changes, relative(repository.folder, item.uri.fsPath), item.line, item.lineText);
  }
  return { items: items, base: describeBases(used) || describeBases(repositories.values()) };
}
