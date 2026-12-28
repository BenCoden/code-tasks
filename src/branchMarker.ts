import * as vscode from "vscode";
import * as config from "./config";
import { BranchChanges, isAdded, readBranchChanges } from "./branch";
import { TaskItem } from "./model";

// Marks tasks added on the current branch. Returns the branch compared with, or undefined without git.
export async function markNewTasks(scan: Promise<TaskItem[]>): Promise<{ items: TaskItem[]; base: string | undefined }> {
  const pending: Promise<BranchChanges | undefined>[] = [];
  const folders = vscode.workspace.workspaceFolders || [];
  for (const folder of folders) {
    pending.push(folder.uri.scheme === "file"
      ? readBranchChanges(folder.uri.fsPath, config.baseBranch(folder.uri), config.gitPath())
      : Promise.resolve(undefined));
  }
  const items = await scan;
  const changes = await Promise.all(pending);
  const bases: string[] = [];
  for (const change of changes) {
    if (change && !bases.includes(change.base)) {
      bases.push(change.base);
    }
  }
  for (const item of items) {
    const folder = vscode.workspace.getWorkspaceFolder(item.uri);
    const change = folder ? changes[folder.index] : undefined;
    item.isNew = change !== undefined
      && isAdded(change, vscode.workspace.asRelativePath(item.uri, false), item.line, item.lineText);
  }
  return { items: items, base: bases.length > 0 ? bases.join(", ") : undefined };
}
