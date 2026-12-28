import * as vscode from "vscode";
import * as config from "./config";
import { applyFilter, describeFilter, isFiltered, TaskFilter } from "./filter";
import { formatLabel } from "./parser";
import { GroupBy, TaskItem } from "./model";
import { WorkspaceState } from "./state";
import { buildTree, compareTasks, ModelNode } from "./treeModel";

export type TaskNode = ModelNode<TaskItem>;

export class TaskTreeProvider implements vscode.TreeDataProvider<TaskNode> {
  private readonly changed = new vscode.EventEmitter<void>();
  readonly onDidChangeTreeData = this.changed.event;
  private items: TaskItem[] = [];

  constructor(private readonly state: WorkspaceState) {}

  setItems(items: TaskItem[]): void {
    this.items = items;
    this.changed.fire();
  }

  allItems(): TaskItem[] {
    return this.items;
  }

  visibleItems(): TaskItem[] {
    return applyFilter(this.items, this.state.filter(), config.myNames()).sort(compareTasks);
  }

  filter(): TaskFilter {
    return this.state.filter();
  }

  async setFilter(filter: TaskFilter): Promise<void> {
    await this.state.setFilter(filter);
    this.changed.fire();
  }

  // Shown above the tree while a filter is active.
  filterMessage(): string | undefined {
    const filter = this.state.filter();
    return isFiltered(filter) ? describeFilter(this.items, filter, this.visibleItems().length) : undefined;
  }

  groupBy(): GroupBy {
    return this.state.groupBy();
  }

  async setGroupBy(value: GroupBy | undefined): Promise<void> {
    await this.state.setGroupBy(value);
    this.changed.fire();
  }

  getTreeItem(node: TaskNode): vscode.TreeItem {
    return node.kind === "task" ? createTaskItem(node, this.groupBy()) : createGroupItem(node, this.groupBy());
  }

  getChildren(node?: TaskNode): TaskNode[] {
    return node ? node.children : buildTree(this.visibleItems(), this.groupBy());
  }
}

function createGroupItem(node: TaskNode, groupBy: GroupBy): vscode.TreeItem {
  // Files start closed in the folder view so the folder structure is easy to scan.
  const closed = node.kind === "file" && groupBy === "folder";
  const item = new vscode.TreeItem(
    node.label,
    closed ? vscode.TreeItemCollapsibleState.Collapsed : vscode.TreeItemCollapsibleState.Expanded
  );
  item.id = node.id;
  item.description = String(node.count);
  item.contextValue = node.kind;
  if (node.kind === "file" && node.task) {
    item.resourceUri = node.task.uri;
    item.iconPath = vscode.ThemeIcon.File;
    item.tooltip = node.path;
  } else if (node.kind === "folder") {
    item.iconPath = vscode.ThemeIcon.Folder;
    item.tooltip = node.path;
  } else if (node.kind === "tag") {
    item.iconPath = iconFor(node.label);
  } else {
    item.iconPath = new vscode.ThemeIcon(node.id === "owner|" ? "question" : "person");
  }
  return item;
}

function createTaskItem(node: TaskNode, groupBy: GroupBy): vscode.TreeItem {
  const task = node.task as TaskItem;
  const filename = task.relativePath.replace(/^.*[\\/]/, "");
  const label = formatLabel(config.labelFormat(), {
    tag: task.tag,
    after: task.after,
    message: task.message,
    owner: task.owner,
    before: task.before,
    line: task.line,
    column: task.column,
    filename: filename
  });
  const item = new vscode.TreeItem(label.length > 0 ? label : task.tag, vscode.TreeItemCollapsibleState.None);
  item.id = node.id;
  item.iconPath = iconFor(task.tag);
  item.description = describeTask(task, groupBy, filename);
  item.tooltip = task.relativePath + ":" + (task.line + 1) + "\n" + task.lineText.trim();
  item.accessibilityInformation = { label: task.tag + " " + label + ", " + item.description };
  item.contextValue = "task";
  const position = new vscode.Position(task.line, task.column);
  item.command = {
    command: "vscode.open",
    title: "Open",
    arguments: [task.uri, { selection: new vscode.Range(position, position) }]
  };
  return item;
}

function describeTask(task: TaskItem, groupBy: GroupBy, filename: string): string {
  const parts: string[] = [];
  if (task.owner.length > 0 && groupBy !== "owner") {
    parts.push(task.owner);
  }
  const line = String(task.line + 1);
  parts.push(groupBy === "folder" || groupBy === "file" ? "line " + line : filename + ":" + line);
  return parts.join(" · ");
}

function iconFor(tag: string): vscode.ThemeIcon {
  const style = config.tagStyles()[tag];
  if (style && style.icon) {
    return new vscode.ThemeIcon(style.icon);
  }
  return new vscode.ThemeIcon(tag === "[x]" ? "pass" : "circle-outline");
}
