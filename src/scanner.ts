import * as vscode from "vscode";
import * as config from "./config";
import { ParserOptions, parseText, TaskMatch } from "./parser";
import { ProjectRef, TaskItem } from "./model";
import { ProjectIndex } from "./projects";

const decoder = new TextDecoder("utf-8");

// How many files are read at the same time.
const READERS = 16;

// Keeps the tasks of every file, so a scan only reads files that changed since the last one.
export class Scanner {
  // Promises, so a file that changes while it is read is read again by the next scan.
  private files: Thenable<vscode.Uri[]> | undefined;
  private readonly tasks = new Map<string, Promise<TaskMatch[]>>();

  // Reads everything again, for example after the tags or the include pattern changed.
  clear(): void {
    this.files = undefined;
    this.tasks.clear();
  }

  // Call when a file or folder was added or deleted. A folder gives one event for everything in it.
  listAgain(uri?: vscode.Uri): void {
    this.files = undefined;
    if (!uri) {
      return;
    }
    const path = uri.toString();
    for (const key of this.tasks.keys()) {
      if (key === path || key.startsWith(path + "/")) {
        this.tasks.delete(key);
      }
    }
  }

  // Call when a file changed. Returns false for a file that isn't part of the scan.
  forget(uri: vscode.Uri): boolean {
    return this.tasks.delete(uri.toString());
  }

  async scan(projects: ProjectIndex, token: vscode.CancellationToken): Promise<TaskItem[]> {
    const mode = config.scope();
    if (mode === "currentFile") {
      const editor = vscode.window.activeTextEditor;
      return editor ? scanDocument(editor.document, projects) : [];
    }
    if (mode === "openFiles") {
      const results: TaskItem[] = [];
      for (const document of vscode.workspace.textDocuments) {
        if (document.uri.scheme === "file" || document.uri.scheme === "untitled") {
          results.push(...scanDocument(document, projects));
        }
      }
      return results;
    }
    return this.scanWorkspace(projects, token);
  }

  private async list(): Promise<vscode.Uri[]> {
    if (!this.files) {
      const exclude = config.exclude();
      this.files = vscode.workspace.findFiles(config.include(), exclude.length > 0 ? exclude : undefined);
    }
    const files = this.files;
    try {
      return await files;
    } catch (error) {
      // The next scan tries again.
      if (this.files === files) {
        this.files = undefined;
      }
      throw error;
    }
  }

  private async scanWorkspace(projects: ProjectIndex, token: vscode.CancellationToken): Promise<TaskItem[]> {
    const uris = await this.list();
    const openDocuments = new Map<string, vscode.TextDocument>();
    for (const document of vscode.workspace.textDocuments) {
      openDocuments.set(document.uri.toString(), document);
    }
    const options = config.parserOptions();
    const maxBytes = config.maxFileSizeKb() * 1024;
    // One list for each file, so the order doesn't depend on which file is read first.
    const results: TaskItem[][] = [];
    const tasks = this.tasks;
    let next = 0;

    async function readNext(): Promise<void> {
      while (next < uris.length && !token.isCancellationRequested) {
        const index = next++;
        const uri = uris[index];
        const owners = projects.projectsOf(uri.path);
        if (projects.isScoped() && owners.length === 0) {
          continue;
        }
        const key = uri.toString();
        let found = tasks.get(key);
        if (!found) {
          found = readTasks(uri, maxBytes, options);
          tasks.set(key, found);
        }
        // An open file can have edits that aren't saved.
        const open = openDocuments.get(key);
        const matches = open ? parseText(open.getText(), options, uri.path) : await found;
        if (matches.length > 0) {
          results[index] = attachUri(matches, uri, owners);
        }
      }
    }

    const readers: Promise<void>[] = [];
    for (let i = 0; i < READERS; i++) {
      readers.push(readNext());
    }
    await Promise.all(readers);
    return results.flat();
  }
}

async function readTasks(uri: vscode.Uri, maxBytes: number, options: ParserOptions): Promise<TaskMatch[]> {
  const text = await readText(uri, maxBytes);
  return text === undefined ? [] : parseText(text, options, uri.path);
}

function scanDocument(document: vscode.TextDocument, projects: ProjectIndex): TaskItem[] {
  const found = projects.projectsOf(document.uri.path);
  if (projects.isScoped() && found.length === 0) {
    return [];
  }
  return attachUri(parseText(document.getText(), config.parserOptions(), document.uri.path), document.uri, found);
}

// The text of a file, with edits that aren't saved. Undefined when it can't be read.
export async function readCurrentText(uri: vscode.Uri): Promise<string | undefined> {
  for (const document of vscode.workspace.textDocuments) {
    if (document.uri.toString() === uri.toString()) {
      return document.getText();
    }
  }
  return readText(uri, config.maxFileSizeKb() * 1024);
}

async function readText(uri: vscode.Uri, maxBytes: number): Promise<string | undefined> {
  try {
    const stat = await vscode.workspace.fs.stat(uri);
    if (stat.size > maxBytes) {
      return undefined;
    }
    const bytes = await vscode.workspace.fs.readFile(uri);
    if (looksBinary(bytes)) {
      return undefined;
    }
    return decoder.decode(bytes);
  } catch {
    return undefined;
  }
}

function looksBinary(bytes: Uint8Array): boolean {
  const limit = Math.min(bytes.length, 8000);
  for (let i = 0; i < limit; i++) {
    if (bytes[i] === 0) {
      return true;
    }
  }
  return false;
}

function attachUri(matches: TaskMatch[], uri: vscode.Uri, projects: ProjectRef[]): TaskItem[] {
  const items: TaskItem[] = [];
  const relativePath = relativePathOf(uri);
  for (const match of matches) {
    items.push({ ...match, uri: uri, relativePath: relativePath, projects: projects });
  }
  return items;
}

export function relativePathOf(uri: vscode.Uri): string {
  const folders = vscode.workspace.workspaceFolders || [];
  return vscode.workspace.asRelativePath(uri, folders.length > 1);
}
