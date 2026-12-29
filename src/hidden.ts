// Pure hide logic with no VS Code dependency, so it can be unit tested.
import { TaskRecord } from "./model";

export interface HiddenEntry {
  kind: "folder" | "file";
  path: string;  // an empty folder path means files directly in the workspace folder
}

export function isHidden(task: TaskRecord, hidden: HiddenEntry[]): boolean {
  for (const entry of hidden) {
    if (entry.kind === "file" ? task.relativePath === entry.path : isInFolder(task.relativePath, entry.path)) {
      return true;
    }
  }
  return false;
}

function isInFolder(path: string, folder: string): boolean {
  if (folder.length === 0) {
    return !/[\\/]/.test(path);
  }
  return path.startsWith(folder) && /[\\/]/.test(path.charAt(folder.length));
}

export function withoutHidden<T extends TaskRecord>(tasks: T[], hidden: HiddenEntry[]): T[] {
  const result: T[] = [];
  for (const task of tasks) {
    if (!isHidden(task, hidden)) {
      result.push(task);
    }
  }
  return result;
}

export function addHidden(hidden: HiddenEntry[], added: HiddenEntry[]): HiddenEntry[] {
  const result = hidden.slice();
  for (const entry of added) {
    let known = false;
    for (const existing of result) {
      known = known || (existing.kind === entry.kind && existing.path === entry.path);
    }
    if (!known) {
      result.push(entry);
    }
  }
  return result;
}

export function removeHidden(hidden: HiddenEntry[], removed: HiddenEntry[]): HiddenEntry[] {
  const result: HiddenEntry[] = [];
  for (const existing of hidden) {
    let drop = false;
    for (const entry of removed) {
      drop = drop || (existing.kind === entry.kind && existing.path === entry.path);
    }
    if (!drop) {
      result.push(existing);
    }
  }
  return result;
}
