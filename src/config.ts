import * as vscode from "vscode";
import { ParserOptions } from "./parser";
import { OwnerFormat } from "./owner";
import { GroupBy, Scope, TagStyle } from "./model";

export const SECTION = "codeTasks";

function section(): vscode.WorkspaceConfiguration {
  return vscode.workspace.getConfiguration(SECTION);
}

export function parserOptions(): ParserOptions {
  const config = section();
  return {
    tags: config.get<string[]>("tags", ["TODO", "FIXME", "BUG"]),
    regex: config.get<string>("regex", "(//|#|<!--|;|/\\*|^)\\s*($TAGS)"),
    caseSensitive: config.get<boolean>("caseSensitive", true),
    ownerFormats: config.get<OwnerFormat[]>("ownerFormats", ["braces", "parentheses", "at"])
  };
}

export function include(): string { return section().get<string>("include", "**/*"); }
export function exclude(): string { return section().get<string>("exclude", ""); }
export function maxFileSizeKb(): number { return section().get<number>("maxFileSizeKb", 512); }
export function scope(): Scope { return section().get<Scope>("scope", "workspace"); }
export function groupBy(): GroupBy { return section().get<GroupBy>("groupBy", "folder"); }
export function labelFormat(): string { return section().get<string>("labelFormat", "${message}"); }
export function highlight(): boolean { return section().get<boolean>("highlight", true); }
export function highlightType(): string { return section().get<string>("highlightType", "tag"); }
export function highlightDelay(): number { return section().get<number>("highlightDelay", 500); }
export function followCursor(): boolean { return section().get<boolean>("followCursor", true); }
export function showBadge(): boolean { return section().get<boolean>("showBadge", true); }
export function showStatusBar(): boolean { return section().get<boolean>("showStatusBar", true); }
export function azureDevOpsUrl(): string { return section().get<string>("azureDevOpsUrl", "").trim(); }
export function issueUrl(): string { return section().get<string>("issueUrl", "").trim(); }

export function tagStyles(): Record<string, TagStyle> {
  return section().get<Record<string, TagStyle>>("tagStyles", {});
}

export function myNames(): string[] { return section().get<string[]>("myNames", []); }

export async function setMyNames(names: string[]): Promise<void> {
  await section().update("myNames", names, vscode.ConfigurationTarget.Global);
}

// Version 0.1 wrote the old default view, "file", into user settings when its button was clicked.
// That value hides the folder view, so it is removed once.
export async function clearLegacyGroupBy(memory: vscode.Memento): Promise<void> {
  const key = "legacyGroupByCleared";
  if (memory.get<boolean>(key, false)) {
    return;
  }
  const inspected = section().inspect<GroupBy>("groupBy");
  if (inspected && inspected.globalValue === "file") {
    await section().update("groupBy", undefined, vscode.ConfigurationTarget.Global);
  }
  await memory.update(key, true);
}

export function baseBranch(folder: vscode.Uri): string {
  return vscode.workspace.getConfiguration(SECTION, folder).get<string>("baseBranch", "").trim();
}

// Uses the same git as VS Code when a path is set.
export function gitPath(): string {
  const value = vscode.workspace.getConfiguration("git").get<string | string[] | null>("path");
  return typeof value === "string" && value.length > 0 ? value : "git";
}
