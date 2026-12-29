// Pure tree building with no VS Code dependency, so it can be unit tested.
import { GroupBy, ProjectRef, SortBy, TaskRecord } from "./model";
import { ownerKey } from "./owner";
import { priorityRank } from "./priority";

export type GroupKind = "folder" | "project" | "file" | "tag" | "owner" | "task";

export interface ModelNode<T extends TaskRecord> {
  kind: GroupKind;
  id: string;
  label: string;
  path: string;     // relative path for folders and files
  count: number;    // number of tasks at or below this node
  newCount: number; // how many of those were added on the current branch
  children: ModelNode<T>[];
  task?: T;         // the task, or any task in the file for file nodes
}

export function buildTree<T extends TaskRecord>(tasks: T[], groupBy: GroupBy, rootName = "Workspace", sortBy: SortBy = "priority"): ModelNode<T>[] {
  const sorted = tasks.slice().sort(comparerFor(sortBy));
  if (groupBy === "flat") {
    return taskNodes(sorted, "flat");
  }
  if (groupBy === "tag" || groupBy === "owner") {
    return buildGroups(sorted, groupBy);
  }
  if (groupBy === "project") {
    return buildProjects(sorted);
  }
  const files = buildFiles(sorted, groupBy);
  return groupBy === "folder" ? groupRootFiles(buildFolders(files, "folder|"), rootName) : files;
}

export function compareTasksByLocation(a: TaskRecord, b: TaskRecord): number {
  const byPath = a.relativePath.localeCompare(b.relativePath);
  return byPath !== 0 ? byPath : a.line - b.line;
}

export function compareTasks(a: TaskRecord, b: TaskRecord): number {
  const byPriority = priorityRank(a.priority) - priorityRank(b.priority);
  return byPriority !== 0 ? byPriority : compareTasksByLocation(a, b);
}

// Tasks without a known date come last, after the ones that aren't committed yet.
function compareOldest(a: TaskRecord, b: TaskRecord): number {
  if (!a.written || !b.written) {
    return a.written ? -1 : b.written ? 1 : compareTasksByLocation(a, b);
  }
  return a.written.time === b.written.time ? compareTasksByLocation(a, b) : a.written.time - b.written.time;
}

export function comparerFor(sortBy: SortBy): (a: TaskRecord, b: TaskRecord) => number {
  return sortBy === "oldest" ? compareOldest : compareTasks;
}

function createNode<T extends TaskRecord>(kind: GroupKind, id: string, label: string, path: string): ModelNode<T> {
  return { kind: kind, id: id, label: label, path: path, count: 0, newCount: 0, children: [] };
}

function countNew(tasks: TaskRecord[]): number {
  let count = 0;
  for (const task of tasks) {
    count += task.isNew ? 1 : 0;
  }
  return count;
}

function taskNodes<T extends TaskRecord>(tasks: T[], prefix: string): ModelNode<T>[] {
  const nodes: ModelNode<T>[] = [];
  for (const task of tasks) {
    const id = prefix + "|" + task.relativePath + "|" + task.line + "|" + task.column;
    const node = createNode<T>("task", id, task.message, task.relativePath);
    node.count = 1;
    node.newCount = task.isNew ? 1 : 0;
    node.task = task;
    nodes.push(node);
  }
  return nodes;
}

function buildGroups<T extends TaskRecord>(tasks: T[], kind: "tag" | "owner"): ModelNode<T>[] {
  const groups = new Map<string, T[]>();
  for (const task of tasks) {
    const key = kind === "tag" ? task.tag : ownerKey(task.owner);
    const list = groups.get(key);
    if (list) {
      list.push(task);
    } else {
      groups.set(key, [task]);
    }
  }
  const nodes: ModelNode<T>[] = [];
  for (const [key, list] of groups) {
    const label = kind === "tag" ? key : list[0].owner || "Unassigned";
    const node = createNode<T>(kind, kind + "|" + key, label, "");
    node.children = taskNodes(list, node.id);
    node.count = list.length;
    node.newCount = countNew(list);
    node.task = list[0];
    nodes.push(node);
  }
  return nodes.sort(compareGroups);
}

// Alphabetical, with the group for tasks without a value last.
function compareGroups<T extends TaskRecord>(a: ModelNode<T>, b: ModelNode<T>): number {
  const aLast = isEmptyGroup(a);
  const bLast = isEmptyGroup(b);
  if (aLast !== bLast) {
    return aLast ? 1 : -1;
  }
  return a.label.localeCompare(b.label);
}

export function isEmptyGroup<T extends TaskRecord>(node: ModelNode<T>): boolean {
  return node.id === "owner|" || node.id === "project|";
}

function buildFiles<T extends TaskRecord>(tasks: T[], prefix: string): ModelNode<T>[] {
  const files = new Map<string, T[]>();
  for (const task of tasks) {
    const list = files.get(task.relativePath);
    if (list) {
      list.push(task);
    } else {
      files.set(task.relativePath, [task]);
    }
  }
  const nodes: ModelNode<T>[] = [];
  for (const [path, list] of files) {
    const node = createNode<T>("file", prefix + "|file|" + path, lastSegment(path), path);
    node.children = taskNodes(list, node.id);
    node.count = list.length;
    node.newCount = countNew(list);
    node.task = list[0];
    nodes.push(node);
  }
  return nodes;
}

function lastSegment(path: string): string {
  return path.substring(Math.max(path.lastIndexOf("/"), path.lastIndexOf("\\")) + 1);
}

// Project, then folder, then file. A linked file is listed under every project it is in.
function buildProjects<T extends TaskRecord>(tasks: T[]): ModelNode<T>[] {
  const none: ProjectRef = { key: "", label: "No project", folder: "" };
  const groups = new Map<string, { project: ProjectRef; tasks: T[] }>();
  for (const task of tasks) {
    for (const project of task.projects && task.projects.length > 0 ? task.projects : [none]) {
      const group = groups.get(project.key);
      if (group) {
        group.tasks.push(task);
      } else {
        groups.set(project.key, { project: project, tasks: [task] });
      }
    }
  }
  const nodes: ModelNode<T>[] = [];
  for (const { project, tasks: list } of groups.values()) {
    const node = createNode<T>("project", "project|" + project.key, project.label, project.folder);
    node.children = buildFolders(buildFiles(list, node.id), node.id + "|folder|", project.folder);
    node.count = list.length;
    node.newCount = countNew(list);
    node.task = list[0];
    nodes.push(node);
  }
  return nodes.sort(compareGroups);
}

// Folders above the base folder are left out. Files outside it keep their full path.
function buildFolders<T extends TaskRecord>(files: ModelNode<T>[], prefix: string, base = ""): ModelNode<T>[] {
  const root = createNode<T>("folder", prefix, "", "");
  const folders = new Map<string, ModelNode<T>>();
  for (const file of files) {
    let parent = root;
    const separator = /[\\/]/g;
    let start = base.length > 0 && /^[\\/]/.test(file.path.substring(base.length)) && file.path.startsWith(base) ? base.length + 1 : 0;
    separator.lastIndex = start;
    let match = separator.exec(file.path);
    while (match !== null) {
      const path = file.path.substring(0, match.index);
      const name = file.path.substring(start, match.index);
      if (name.length > 0) {
        let folder = folders.get(path);
        if (!folder) {
          folder = createNode<T>("folder", prefix + path, name, path);
          folder.task = file.task;
          folders.set(path, folder);
          parent.children.push(folder);
        }
        folder.count += file.count;
        folder.newCount += file.newCount;
        parent = folder;
      }
      start = match.index + 1;
      match = separator.exec(file.path);
    }
    parent.children.push(file);
  }
  return finishFolder(root).children;
}

// Files directly in the workspace folder get a folder row too, so every file sits under a folder.
function groupRootFiles<T extends TaskRecord>(nodes: ModelNode<T>[], rootName: string): ModelNode<T>[] {
  const result: ModelNode<T>[] = [];
  const group = createNode<T>("folder", "folder|.", rootName, "");
  for (const node of nodes) {
    if (node.kind === "folder") {
      result.push(node);
    } else {
      group.children.push(node);
      group.count += node.count;
      group.newCount += node.newCount;
    }
  }
  if (group.children.length > 0) {
    result.push(group);
  }
  return result;
}

// Collapses single-child folder chains into one row and puts folders before files.
function finishFolder<T extends TaskRecord>(folder: ModelNode<T>): ModelNode<T> {
  const children: ModelNode<T>[] = [];
  for (let child of folder.children) {
    while (child.kind === "folder" && child.children.length === 1 && child.children[0].kind === "folder") {
      const only = child.children[0];
      only.label = child.label + "/" + only.label;
      child = only;
    }
    children.push(child.kind === "folder" ? finishFolder(child) : child);
  }
  folder.children = children.sort(compareExplorer);
  return folder;
}

function compareExplorer<T extends TaskRecord>(a: ModelNode<T>, b: ModelNode<T>): number {
  if (a.kind !== b.kind) {
    return a.kind === "folder" ? -1 : 1;
  }
  return a.label.localeCompare(b.label);
}

export function findTaskNode<T extends TaskRecord>(
  nodes: ModelNode<T>[],
  relativePath: string,
  line: number
): ModelNode<T> | undefined {
  for (const node of nodes) {
    if (node.kind === "task" && node.task) {
      if (node.task.relativePath === relativePath && node.task.line === line) {
        return node;
      }
      continue;
    }
    const found = findTaskNode(node.children, relativePath, line);
    if (found) {
      return found;
    }
  }
  return undefined;
}

export function buildParentMap<T extends TaskRecord>(
  nodes: ModelNode<T>[],
  parent?: ModelNode<T>,
  map: Map<string, ModelNode<T> | undefined> = new Map()
): Map<string, ModelNode<T> | undefined> {
  for (const node of nodes) {
    map.set(node.id, parent);
    if (node.children.length > 0) {
      buildParentMap(node.children, node, map);
    }
  }
  return map;
}
