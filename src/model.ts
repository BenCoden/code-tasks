import type * as vscode from "vscode";
import { TaskMatch } from "./parser";

export interface TaskRecord extends TaskMatch {
  relativePath: string;  // starts with the workspace folder name in multi-root workspaces
  isNew?: boolean;       // added on the current branch
}

export interface TaskItem extends TaskRecord {
  uri: vscode.Uri;
}

export type GroupBy = "folder" | "file" | "tag" | "owner" | "flat";
export type Scope = "workspace" | "openFiles" | "currentFile";

export interface TagStyle {
  foreground?: string;
  background?: string;
  rulerColor?: string;
  icon?: string;
}
