import * as vscode from "vscode";
import { TaskMatch } from "./parser";

export interface TaskItem extends TaskMatch {
  uri: vscode.Uri;
}

export type GroupBy = "file" | "tag" | "flat";
export type Scope = "workspace" | "openFiles" | "currentFile";

export interface TagStyle {
  foreground?: string;
  background?: string;
  rulerColor?: string;
  icon?: string;
}
