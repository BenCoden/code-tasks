import type * as vscode from "vscode";
import { Authorship } from "./blame";
import { TaskMatch } from "./parser";

export interface ProjectRef {
  key: string;     // path of the project file
  label: string;
  folder: string;  // relative path, like relativePath below
}

export interface TaskRecord extends TaskMatch {
  relativePath: string;  // starts with the workspace folder name in multi-root workspaces
  isNew?: boolean;       // added on the current branch
  written?: Authorship;  // only after it was looked up
  projects?: ProjectRef[];  // a linked file can be in several
}

export interface TaskItem extends TaskRecord {
  uri: vscode.Uri;
}

export type GroupBy = "folder" | "project" | "file" | "tag" | "owner" | "flat";
export type SortBy = "priority" | "oldest";
export type Scope = "workspace" | "openFiles" | "currentFile";

export interface TagStyle {
  foreground?: string;
  background?: string;
  rulerColor?: string;
  icon?: string;
}
