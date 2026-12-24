import * as vscode from "vscode";
import * as path from "node:path";
import * as config from "./config";
import { formatLabel } from "./parser";
import { GroupBy, TaskItem } from "./model";

export class TaskNode extends vscode.TreeItem {
  children: TaskNode[] = [];
  task?: TaskItem;
}

export class TaskTreeProvider implements vscode.TreeDataProvider<TaskNode> {
  private readonly changed = new vscode.EventEmitter<void>();
  readonly onDidChangeTreeData = this.changed.event;
  private items: TaskItem[] = [];
  private filterText = "";

  setItems(items: TaskItem[]): void {
    this.items = items;
    this.changed.fire();
  }

  setFilter(text: string): void {
    this.filterText = text.toLowerCase();
    void vscode.commands.executeCommand("setContext", "codeTasks.filtered", text.length > 0);
    this.changed.fire();
  }

  refreshView(): void {
    this.changed.fire();
  }

  visibleItems(): TaskItem[] {
    const result: TaskItem[] = [];
    for (const item of this.items) {
      if (this.matchesFilter(item)) {
        result.push(item);
      }
    }
    result.sort(compareTasks);
    return result;
  }

  getTreeItem(node: TaskNode): vscode.TreeItem {
    return node;
  }

  getChildren(node?: TaskNode): TaskNode[] {
    if (node) {
      return node.children;
    }
    return this.buildRoots(config.groupBy());
  }

  private matchesFilter(item: TaskItem): boolean {
    if (this.filterText.length === 0) {
      return true;
    }
    const haystack = (item.tag + " " + item.after + " " + item.uri.fsPath).toLowerCase();
    return haystack.includes(this.filterText);
  }

  private buildRoots(groupBy: GroupBy): TaskNode[] {
    const items = this.visibleItems();
    if (groupBy === "flat") {
      const nodes: TaskNode[] = [];
      for (const item of items) {
        nodes.push(createTaskNode(item, true));
      }
      return nodes;
    }
    const groups = new Map<string, TaskNode>();
    for (const item of items) {
      const key = groupBy === "tag" ? item.tag : item.uri.toString();
      let group = groups.get(key);
      if (!group) {
        group = groupBy === "tag" ? createTagGroup(item.tag) : createFileGroup(item.uri);
        groups.set(key, group);
      }
      group.children.push(createTaskNode(item, groupBy === "tag"));
    }
    const roots = Array.from(groups.values());
    for (const root of roots) {
      root.description = String(root.children.length);
    }
    return roots;
  }
}

function compareTasks(a: TaskItem, b: TaskItem): number {
  const byPath = a.uri.fsPath.localeCompare(b.uri.fsPath);
  return byPath !== 0 ? byPath : a.line - b.line;
}

function createFileGroup(uri: vscode.Uri): TaskNode {
  const node = new TaskNode(uri, vscode.TreeItemCollapsibleState.Expanded);
  node.resourceUri = uri;
  node.iconPath = vscode.ThemeIcon.File;
  node.contextValue = "file";
  return node;
}

function createTagGroup(tag: string): TaskNode {
  const node = new TaskNode(tag, vscode.TreeItemCollapsibleState.Expanded);
  node.iconPath = iconFor(tag);
  node.contextValue = "tag";
  return node;
}

function createTaskNode(item: TaskItem, showFile: boolean): TaskNode {
  const filename = path.basename(item.uri.fsPath);
  const label = formatLabel(config.labelFormat(), {
    tag: item.tag,
    after: item.after,
    before: item.before,
    line: item.line,
    column: item.column,
    filename: filename
  });
  const node = new TaskNode(label.length > 0 ? label : item.tag, vscode.TreeItemCollapsibleState.None);
  node.task = item;
  node.iconPath = iconFor(item.tag);
  node.description = showFile ? filename + ":" + (item.line + 1) : "line " + (item.line + 1);
  node.tooltip = vscode.workspace.asRelativePath(item.uri) + ":" + (item.line + 1) + "\n" + item.lineText.trim();
  node.contextValue = "task";
  const position = new vscode.Position(item.line, item.column);
  node.command = {
    command: "vscode.open",
    title: "Open",
    arguments: [item.uri, { selection: new vscode.Range(position, position) }]
  };
  return node;
}

function iconFor(tag: string): vscode.ThemeIcon {
  const style = config.tagStyles()[tag];
  const name = style && style.icon ? style.icon : "circle-outline";
  return new vscode.ThemeIcon(name);
}
