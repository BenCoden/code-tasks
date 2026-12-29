import * as vscode from "vscode";
import * as config from "./config";
import { parseText } from "./parser";
import { ProjectRef, TaskItem } from "./model";
import { ProjectIndex } from "./projects";

const decoder = new TextDecoder("utf-8");

export async function scan(projects: ProjectIndex, token?: vscode.CancellationToken): Promise<TaskItem[]> {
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
  return scanWorkspace(projects, token);
}

function scanDocument(document: vscode.TextDocument, projects: ProjectIndex): TaskItem[] {
  const found = projects.projectsOf(document.uri.path);
  if (projects.isScoped() && found.length === 0) {
    return [];
  }
  return attachUri(parseText(document.getText(), config.parserOptions()), document.uri, found);
}

async function scanWorkspace(projects: ProjectIndex, token?: vscode.CancellationToken): Promise<TaskItem[]> {
  const exclude = config.exclude();
  const uris = await vscode.workspace.findFiles(config.include(), exclude.length > 0 ? exclude : undefined, undefined, token);
  const options = config.parserOptions();
  const maxBytes = config.maxFileSizeKb() * 1024;
  const openDocuments = new Map<string, vscode.TextDocument>();
  for (const document of vscode.workspace.textDocuments) {
    openDocuments.set(document.uri.toString(), document);
  }
  const results: TaskItem[] = [];
  for (const uri of uris) {
    if (token && token.isCancellationRequested) {
      break;
    }
    const found = projects.projectsOf(uri.path);
    if (projects.isScoped() && found.length === 0) {
      continue;
    }
    const open = openDocuments.get(uri.toString());
    if (open) {
      results.push(...attachUri(parseText(open.getText(), options), uri, found));
      continue;
    }
    const text = await readText(uri, maxBytes);
    if (text !== undefined) {
      results.push(...attachUri(parseText(text, options), uri, found));
    }
  }
  return results;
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

function attachUri(matches: ReturnType<typeof parseText>, uri: vscode.Uri, projects: ProjectRef[]): TaskItem[] {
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
