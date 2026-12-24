import * as vscode from "vscode";
import { ParserOptions } from "./parser";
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
    caseSensitive: config.get<boolean>("caseSensitive", true)
  };
}

export function include(): string { return section().get<string>("include", "**/*"); }
export function exclude(): string { return section().get<string>("exclude", ""); }
export function maxFileSizeKb(): number { return section().get<number>("maxFileSizeKb", 512); }
export function scope(): Scope { return section().get<Scope>("scope", "workspace"); }
export function groupBy(): GroupBy { return section().get<GroupBy>("groupBy", "file"); }
export function labelFormat(): string { return section().get<string>("labelFormat", "${tag} ${after}"); }
export function highlight(): boolean { return section().get<boolean>("highlight", true); }
export function highlightType(): string { return section().get<string>("highlightType", "tag"); }
export function highlightDelay(): number { return section().get<number>("highlightDelay", 500); }
export function showBadge(): boolean { return section().get<boolean>("showBadge", true); }
export function showStatusBar(): boolean { return section().get<boolean>("showStatusBar", true); }

export function tagStyles(): Record<string, TagStyle> {
  return section().get<Record<string, TagStyle>>("tagStyles", {});
}

export async function setGroupBy(value: GroupBy): Promise<void> {
  await section().update("groupBy", value, vscode.ConfigurationTarget.Global);
}
