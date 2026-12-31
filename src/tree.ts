import * as vscode from "vscode";
import { Authors } from "./authors";
import { describeAuthorship } from "./blame";
import { closed, commentFrom } from "./commentText";
import * as config from "./config";
import { applyFilter, describeFilter, isFiltered, TaskFilter } from "./filter";
import { addHidden, HiddenEntry, removeHidden, withoutHidden } from "./hidden";
import { formatLabel, parseText } from "./parser";
import { GroupBy, SortBy, TaskItem } from "./model";
import { readCurrentText } from "./scanner";
import { WorkspaceState } from "./state";
import { buildParentMap, buildTree, comparerFor, compareTasksByLocation, findTaskNode, isEmptyGroup, ModelNode } from "./treeModel";

export type TaskNode = ModelNode<TaskItem>;

export class TaskTreeProvider implements vscode.TreeDataProvider<TaskNode> {
  private readonly changed = new vscode.EventEmitter<void>();
  readonly onDidChangeTreeData = this.changed.event;
  private items: TaskItem[] = [];
  private base: string | undefined;
  private projects = false;
  private solutionMessage: string | undefined;
  private rootNodes: TaskNode[] = [];
  private parents: Map<string, TaskNode | undefined> = new Map();

  constructor(private readonly state: WorkspaceState, private readonly authors: Authors) {}

  private fireChanged(): void {
    this.rootNodes = [];
    this.parents.clear();
    this.changed.fire();
  }

  setItems(items: TaskItem[], base: string | undefined): void {
    this.items = items;
    this.base = base;
    this.fireChanged();
  }

  // Every task except those in hidden folders and files.
  allItems(): TaskItem[] {
    return withoutHidden(this.items, this.state.hidden());
  }

  // Whether the workspace has projects, and what to show about the chosen solution.
  setProjects(hasProjects: boolean, solutionMessage: string | undefined): void {
    this.projects = hasProjects;
    this.solutionMessage = solutionMessage;
  }

  hasProjects(): boolean {
    return this.projects;
  }

  // The branch that new tasks are measured against, or undefined without git.
  baseBranch(): string | undefined {
    return this.base;
  }

  newCount(): number {
    let count = 0;
    for (const item of this.allItems()) {
      count += item.isNew ? 1 : 0;
    }
    return count;
  }

  hiddenCount(): number {
    return this.state.hidden().length;
  }

  hiddenEntries(): HiddenEntry[] {
    return this.state.hidden().slice();
  }

  async hide(nodes: TaskNode[]): Promise<void> {
    const added: HiddenEntry[] = [];
    for (const node of nodes) {
      if (node.kind === "folder" || node.kind === "file") {
        added.push({ kind: node.kind, path: node.path });
      } else if (node.kind === "task") {
        // Hides the whole file of the task, the same as on the file row.
        added.push({ kind: "file", path: node.path });
      }
    }
    await this.state.setHidden(addHidden(this.state.hidden(), added));
    this.fireChanged();
  }

  async unhide(entries: HiddenEntry[]): Promise<void> {
    await this.state.setHidden(removeHidden(this.state.hidden(), entries));
    this.fireChanged();
  }

  async unhideAll(): Promise<void> {
    await this.state.setHidden([]);
    this.fireChanged();
  }

  visibleItems(): TaskItem[] {
    return applyFilter(this.allItems(), this.state.filter(), config.myNames()).sort(comparerFor(this.state.sortBy()));
  }

  navigationItems(): TaskItem[] {
    return applyFilter(this.allItems(), this.state.filter(), config.myNames()).sort(compareTasksByLocation);
  }

  filter(): TaskFilter {
    return this.state.filter();
  }

  async setFilter(filter: TaskFilter): Promise<void> {
    await this.state.setFilter(filter);
    this.fireChanged();
  }

  // Shown above the tree while a solution or filter is active or something is hidden.
  statusMessage(): string | undefined {
    const parts: string[] = this.solutionMessage ? [this.solutionMessage] : [];
    const filter = this.state.filter();
    if (isFiltered(filter)) {
      parts.push(describeFilter(this.allItems(), filter, this.visibleItems().length));
    }
    if (this.hiddenCount() > 0) {
      parts.push(this.hiddenCount() + " hidden");
    }
    return parts.length > 0 ? parts.join(" · ") : undefined;
  }

  groupBy(): GroupBy {
    return this.state.groupBy();
  }

  async setGroupBy(value: GroupBy | undefined): Promise<void> {
    await this.state.setGroupBy(value);
    this.fireChanged();
  }

  sortBy(): SortBy {
    return this.state.sortBy();
  }

  // Called when the pointer rests on a task, so its author and the rest of its comment are only looked up then.
  async resolveTreeItem(item: vscode.TreeItem, node: TaskNode): Promise<vscode.TreeItem> {
    const task = node.task;
    if (node.kind === "task" && task) {
      if (!task.written) {
        await this.authors.addTo(this.tasksIn(task));
      }
      item.tooltip = tooltipOf(task, await commentOf(task));
    }
    return item;
  }

  // Looking up all tasks of the file at once keeps them together in memory.
  private tasksIn(task: TaskItem): TaskItem[] {
    const result: TaskItem[] = [];
    for (const item of this.items) {
      if (item.uri.toString() === task.uri.toString()) {
        result.push(item);
      }
    }
    return result;
  }

  getTreeItem(node: TaskNode): vscode.TreeItem {
    if (node.kind === "task") {
      return createTaskItem(node, this.groupBy(), this.filter().branch, this.sortBy());
    }
    return createGroupItem(node, this.groupBy(), this.filter().branch);
  }

  getChildren(node?: TaskNode): TaskNode[] {
    if (node) {
      return node.children;
    }
    this.rootNodes = buildTree(this.visibleItems(), this.groupBy(), rootName(), this.sortBy());
    this.parents = buildParentMap(this.rootNodes);
    return this.rootNodes;
  }

  getParent(node: TaskNode): TaskNode | undefined {
    return this.parents.get(node.id);
  }

  findTaskNodeAt(relativePath: string, line: number): TaskNode | undefined {
    if (this.rootNodes.length === 0) {
      this.getChildren();
    }
    return findTaskNode(this.rootNodes, relativePath, line);
  }
}

function rootName(): string {
  const folders = vscode.workspace.workspaceFolders || [];
  return folders.length === 1 ? folders[0].name : "Other files";
}

function createGroupItem(node: TaskNode, groupBy: GroupBy, branchOnly: boolean): vscode.TreeItem {
  // Files start closed in the folder view so the folder structure is easy to scan.
  // Tasks new on the branch are few, so everything starts open when only those are shown.
  const closed = node.kind === "file" && (groupBy === "folder" || groupBy === "project") && !branchOnly;
  const item = new vscode.TreeItem(
    node.label,
    closed ? vscode.TreeItemCollapsibleState.Collapsed : vscode.TreeItemCollapsibleState.Expanded
  );
  item.id = branchOnly ? "branch|" + node.id : node.id;
  item.description = String(node.count) + (node.newCount > 0 && !branchOnly ? " · " + node.newCount + " new" : "");
  item.contextValue = node.kind;
  if (node.kind === "file" && node.task) {
    item.resourceUri = node.task.uri;
    item.iconPath = vscode.ThemeIcon.File;
    item.tooltip = node.path;
  } else if (node.kind === "folder") {
    item.iconPath = vscode.ThemeIcon.Folder;
    item.tooltip = node.path || node.label;
  } else if (node.kind === "tag") {
    item.iconPath = iconFor(node.label);
  } else if (node.kind === "project") {
    item.iconPath = new vscode.ThemeIcon(isEmptyGroup(node) ? "question" : "project");
    item.tooltip = node.path || node.label;
  } else {
    item.iconPath = new vscode.ThemeIcon(isEmptyGroup(node) ? "question" : "person");
  }
  return item;
}

// Reads the file again, because a scan only keeps the line with the tag.
async function commentOf(task: TaskItem): Promise<string> {
  const lines = (await readCurrentText(task.uri))?.split(/\r?\n/);
  // The task can have moved since the scan.
  if (lines?.[task.line] !== task.lineText) {
    return closed(task.lineText.substring(task.column));
  }
  const options = config.parserOptions();
  const path = task.uri.path;
  return commentFrom(lines, task.line, task.column, function isTask(line) { return parseText(line, options, path).length > 0; }, path);
}

function tooltipOf(task: TaskItem, comment: string): string {
  const place = task.relativePath + ":" + (task.line + 1) + "\n" + comment;
  const written = task.written;
  if (!written) {
    return place;
  }
  const text = describeAuthorship(written, Date.now());
  if (written.time === Infinity) {
    return place + "\n\nThis line is " + text;
  }
  const date = new Date(written.time).toLocaleDateString(undefined, { dateStyle: "medium" });
  return place + "\n\nWritten " + text + " (" + date + ")\n" + written.summary;
}

function createTaskItem(node: TaskNode, groupBy: GroupBy, branchOnly: boolean, sortBy: SortBy): vscode.TreeItem {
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
  item.iconPath = iconFor(task.tag, task.isNew);
  item.description = describeTask(task, groupBy, filename, branchOnly);
  if (sortBy === "oldest" && task.written) {
    // First, because the end of a row is cut off in a narrow panel.
    item.description = describeAuthorship(task.written, Date.now()) + " \u00B7 " + item.description;
  }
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

function describeTask(task: TaskItem, groupBy: GroupBy, filename: string, branchOnly: boolean): string {
  const parts: string[] = [];
  if (task.priority && task.priority > 0) {
    parts.push("P" + task.priority);
  }
  if (task.isNew && !branchOnly) {
    parts.push("new");
  }
  if (task.owner.length > 0 && groupBy !== "owner") {
    parts.push(task.owner);
  }
  const line = String(task.line + 1);
  parts.push(groupBy === "folder" || groupBy === "project" || groupBy === "file" ? "line " + line : filename + ":" + line);
  return parts.join(" · ");
}

function iconFor(tag: string, isNew = false): vscode.ThemeIcon {
  // The same green that VS Code uses for added files.
  const color = isNew ? new vscode.ThemeColor("gitDecoration.addedResourceForeground") : undefined;
  const style = config.tagStyles()[tag];
  if (style && style.icon) {
    return new vscode.ThemeIcon(style.icon, color);
  }
  return new vscode.ThemeIcon(tag === "[x]" ? "pass" : "circle-outline", color);
}
