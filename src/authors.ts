import { dirname, basename } from "node:path";
import * as vscode from "vscode";
import { Authorship, blameLines, Line } from "./blame";
import * as config from "./config";
import { TaskItem } from "./model";

// How many files are looked up at the same time.
const READERS = 8;

// Looks up who wrote tasks, and remembers it until a task moves or changes or something is committed.
export class Authors {
  private readonly known = new Map<string, { key: string; lines: Map<number, Authorship> }>();

  // Call after a commit or branch switch.
  clear(): void {
    this.known.clear();
  }

  async addTo(items: TaskItem[], token?: vscode.CancellationToken): Promise<void> {
    const files = Array.from(byFile(items).values());
    const readers: Promise<void>[] = [];
    for (let i = 0; i < READERS; i++) {
      readers.push(this.readFiles(files, token));
    }
    await Promise.all(readers);
  }

  private async readFiles(files: TaskItem[][], token?: vscode.CancellationToken): Promise<void> {
    for (let tasks = files.pop(); tasks && !token?.isCancellationRequested; tasks = files.pop()) {
      const written = await this.read(tasks);
      for (const task of tasks) {
        task.written = written.get(task.line);
      }
    }
  }

  private async read(tasks: TaskItem[]): Promise<Map<number, Authorship>> {
    const uri = tasks[0].uri;
    if (uri.scheme !== "file") {
      return new Map();
    }
    const lines: Line[] = [];
    for (const task of tasks) {
      lines.push({ line: task.line, text: task.lineText });
    }
    const key = JSON.stringify(lines);
    const known = this.known.get(uri.toString());
    if (known && known.key === key) {
      return known.lines;
    }
    const found = await blameLines(config.gitPath(), dirname(uri.fsPath), basename(uri.fsPath), lines, unsavedText(uri));
    // A commit in a repository above the workspace isn't noticed, so uncommitted lines are looked up each time.
    if (Array.from(found.values()).every(isCommitted)) {
      this.known.set(uri.toString(), { key: key, lines: found });
    }
    return found;
  }
}

function isCommitted(written: Authorship): boolean {
  return written.time !== Infinity;
}

function byFile(items: TaskItem[]): Map<string, TaskItem[]> {
  const files = new Map<string, TaskItem[]>();
  for (const item of items) {
    const tasks = files.get(item.uri.toString());
    if (tasks) {
      tasks.push(item);
    } else {
      files.set(item.uri.toString(), [item]);
    }
  }
  return files;
}

function unsavedText(uri: vscode.Uri): string | undefined {
  for (const document of vscode.workspace.textDocuments) {
    if (document.isDirty && document.uri.toString() === uri.toString()) {
      return document.getText();
    }
  }
  return undefined;
}
