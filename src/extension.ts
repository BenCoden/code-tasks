import * as vscode from "vscode";
import * as config from "./config";
import { relativePathOf, Scanner } from "./scanner";
import { Authors } from "./authors";
import { isProjectFile, ProjectLoader } from "./projectLoader";
import { HiddenEntry } from "./hidden";
import { TaskNode, TaskTreeProvider } from "./tree";
import { WorkspaceState } from "./state";
import { emptyFilter, isFiltered } from "./filter";
import { isBranchFile } from "./branch";
import { markNewTasks } from "./branchMarker";
import { chooseMyNames, showFilterMenu, toggleBranchOnly, toggleMyTasks } from "./filterMenu";
import { Highlighter } from "./highlighter";
import { SortBy, TaskItem } from "./model";
import { SearchBox } from "./searchBox";
import { findIssueLinks } from "./links";
import {
  collectOwnerNames,
  detectOwnerFormat,
  inferFileOwnerFormat,
  isValidOwnerForFormat,
  replaceTaskOwner,
} from "./owner";
import { parseText } from "./parser";
import { formatTasksAsLinks, formatTasksAsMarkdown } from "./taskFormat";
import { replaceTaskTag } from "./taskTag";

// Milliseconds before tasks are shown without waiting for their dates.
const LOOKUP_WAIT = 250;

let provider: TaskTreeProvider;
let state: WorkspaceState;
const projects = new ProjectLoader();
const scanner = new Scanner();
const authors = new Authors();
let view: vscode.TreeView<TaskNode>;
let searchBox: SearchBox;
let highlighter: Highlighter;
let statusBar: vscode.StatusBarItem;
let refreshTimer: ReturnType<typeof setTimeout> | undefined;
let scanSource: vscode.CancellationTokenSource | undefined;
let lastRevealedId: string | undefined;
let revealing = false;
let revealAgain = false;

interface TestApi {
  selectedTaskIds: () => string[];
  popupText: (relativePath: string, line: number) => Promise<unknown>;
  searchBox: SearchBox;
}

export function activate(context: vscode.ExtensionContext): TestApi {
  state = new WorkspaceState(context.workspaceState);
  provider = new TaskTreeProvider(state, authors);
  view = vscode.window.createTreeView("codeTasks.tree", { treeDataProvider: provider, showCollapseAll: true, canSelectMany: true });
  searchBox = new SearchBox(provider);
  context.subscriptions.push(vscode.window.registerWebviewViewProvider("codeTasks.search", searchBox));
  context.subscriptions.push(provider.onDidChangeTreeData(onTreeChanged));
  highlighter = new Highlighter();
  highlighter.rebuildStyles();
  statusBar = vscode.window.createStatusBarItem(vscode.StatusBarAlignment.Left, 50);
  statusBar.command = "codeTasks.tree.focus";

  context.subscriptions.push(view, highlighter, statusBar);
  context.subscriptions.push(
    vscode.commands.registerCommand("codeTasks.refresh", refreshAll),
    vscode.commands.registerCommand("codeTasks.groupByFolder", groupByFolder),
    vscode.commands.registerCommand("codeTasks.groupByProject", groupByProject),
    vscode.commands.registerCommand("codeTasks.sortByOldest", sortByOldest),
    vscode.commands.registerCommand("codeTasks.sortByPriority", sortByPriority),
    vscode.commands.registerCommand("codeTasks.chooseSolution", chooseSolution),
    vscode.commands.registerCommand("codeTasks.groupByOwner", groupByOwner),
    vscode.commands.registerCommand("codeTasks.myTasks", toggleMine),
    vscode.commands.registerCommand("codeTasks.branchOnly", toggleBranch),
    vscode.commands.registerCommand("codeTasks.setMyNames", editMyNames),
    vscode.commands.registerCommand("codeTasks.groupByFile", groupByFile),
    vscode.commands.registerCommand("codeTasks.groupByTag", groupByTag),
    vscode.commands.registerCommand("codeTasks.flat", groupFlat),
    vscode.commands.registerCommand("codeTasks.filter", promptFilter),
    vscode.commands.registerCommand("codeTasks.clearFilter", clearFilter),
    vscode.commands.registerCommand("codeTasks.showSearchBox", showSearchBox),
    vscode.commands.registerCommand("codeTasks.hide", hideNodes),
    // The same, with a name that fits a task row.
    vscode.commands.registerCommand("codeTasks.hideFile", hideNodes),
    vscode.commands.registerCommand("codeTasks.unhide", unhideSelected),
    vscode.commands.registerCommand("codeTasks.unhideAll", unhideAll),
    vscode.commands.registerCommand("codeTasks.next", goNext),
    vscode.commands.registerCommand("codeTasks.previous", goPrevious),
    vscode.commands.registerCommand("codeTasks.export", exportTasks),
    vscode.commands.registerCommand("codeTasks.copyLink", copyTaskLink),
    vscode.commands.registerCommand("codeTasks.copyMarkdown", copyTaskMarkdown),
    vscode.commands.registerCommand("codeTasks.changeTag", changeTaskTag),
    vscode.commands.registerCommand("codeTasks.assignOwner", assignTaskOwner),
    vscode.languages.registerDocumentLinkProvider({ scheme: "file" }, { provideDocumentLinks: provideTaskLinks })
  );

  const watcher = vscode.workspace.createFileSystemWatcher("**/*");
  watcher.onDidCreate(onFileListed);
  watcher.onDidDelete(onFileListed);
  watcher.onDidChange(onFileChanged);
  context.subscriptions.push(
    watcher,
    vscode.workspace.onDidChangeWorkspaceFolders(onFoldersChanged),
    vscode.workspace.onDidSaveTextDocument(onDocumentSaved),
    vscode.workspace.onDidChangeTextDocument(onDocumentChanged),
    vscode.window.onDidChangeActiveTextEditor(onActiveEditorChanged),
    vscode.window.onDidChangeTextEditorSelection(onEditorSelectionChanged),
    vscode.window.onDidChangeVisibleTextEditors(onVisibleEditorsChanged),
    vscode.workspace.onDidChangeConfiguration(onConfigurationChanged),
    view.onDidChangeVisibility(onViewVisibilityChanged)
  );

  highlighter.applyAll();
  void config.clearLegacyGroupBy(context.globalState);
  void refreshNow();
  return {
    searchBox: searchBox,
    selectedTaskIds: function selectedTaskIds(): string[] {
      return view.selection.map(function nodeId(node: TaskNode): string {
        return node.id;
      });
    },
    // What the pop-up of a task shows. For tests, which can't hover.
    popupText: async function popupText(relativePath: string, line: number): Promise<unknown> {
      const node = provider.findTaskNodeAt(relativePath, line);
      return node && (await provider.resolveTreeItem(provider.getTreeItem(node), node)).tooltip;
    }
  };
}

export function deactivate(): void {
  if (scanSource) {
    scanSource.cancel();
  }
}

async function refreshNow(): Promise<void> {
  if (scanSource) {
    scanSource.cancel();
  }
  const source = new vscode.CancellationTokenSource();
  scanSource = source;
  const solution = state.solution();
  const loaded = await projects.load(solution);
  const result = await markNewTasks(scanner.scan(loaded.index, source.token));
  if (source.token.isCancellationRequested) {
    return;
  }
  const name = solution && solution.substring(solution.lastIndexOf("/") + 1);
  provider.setProjects(loaded.index.projects.length > 0, name && loaded.missingSolution ? name + " not found, showing all files" : name);
  void vscode.commands.executeCommand("setContext", "codeTasks.hasProjects", loaded.index.projects.length > 0);
  void vscode.commands.executeCommand("setContext", "codeTasks.hasSolutions", loaded.solutions.length > 0 || solution !== undefined);
  if (state.sortBy() === "oldest") {
    authors.addKnown(result.items);
    const lookup = authors.addTo(result.items, source.token);
    if (!(await isDoneSoon(lookup)) && !source.token.isCancellationRequested) {
      provider.setItems(result.items, result.base);
      await vscode.window.withProgress({ location: { viewId: "codeTasks.tree" } }, function waitForDates() { return lookup; });
    }
    if (source.token.isCancellationRequested) {
      return;
    }
  }
  provider.setItems(result.items, result.base);
}

// A short wait, so the list doesn't change order twice when only a few files are looked up.
function isDoneSoon(work: Promise<void>): Promise<boolean> {
  return new Promise(function start(resolve, reject) {
    const timer = setTimeout(function onTimeout() { resolve(false); }, LOOKUP_WAIT);
    work.then(function onDone() {
      clearTimeout(timer);
      resolve(true);
    }, reject);
  });
}

async function sortBy(value: SortBy): Promise<void> {
  await state.setSortBy(value);
  await vscode.window.withProgress({ location: { viewId: "codeTasks.tree" } }, refreshNow);
}

function sortByOldest(): Promise<void> { return sortBy("oldest"); }
function sortByPriority(): Promise<void> { return sortBy("priority"); }

function refreshAll(): Promise<void> {
  projects.clear();
  scanner.clear();
  authors.clear();
  return refreshNow();
}

function onFoldersChanged(): void {
  projects.clear();
  scanner.listAgain();
  scheduleRefresh();
}

// Inside .git, only a commit, fetch, or branch switch can change which tasks are new.
// Returns true when the file is inside .git.
function onGitEvent(uri: vscode.Uri): boolean {
  const inside = /[\\/]\.git[\\/](.*)$/.exec(uri.fsPath);
  if (inside !== null && isBranchFile(inside[1])) {
    authors.clear();
    scheduleRefresh();
  }
  return inside !== null;
}

function onFileListed(uri: vscode.Uri): void {
  if (onGitEvent(uri)) {
    return;
  }
  // It can be a folder with projects in it.
  projects.clear();
  scanner.listAgain(uri);
  scheduleRefresh();
}

// Files that aren't scanned, such as build output, don't cause a refresh.
function onFileChanged(uri: vscode.Uri): void {
  if (onGitEvent(uri)) {
    return;
  }
  const isProject = isProjectFile(uri.path);
  if (isProject) {
    projects.clear();
  }
  if (scanner.forget(uri) || isProject) {
    scheduleRefresh();
  }
}

function onDocumentSaved(document: vscode.TextDocument): void {
  scanner.forget(document.uri);
  scheduleRefresh();
}

function scheduleRefresh(): void {
  if (refreshTimer) {
    clearTimeout(refreshTimer);
  }
  refreshTimer = setTimeout(onRefreshTimer, 750);
}

function onRefreshTimer(): void {
  void refreshNow();
}

function onDocumentChanged(event: vscode.TextDocumentChangeEvent): void {
  if (isVisible(event.document)) {
    highlighter.schedule();
  }
  if (config.scope() !== "workspace") {
    scheduleRefresh();
  }
}

function onActiveEditorChanged(): void {
  highlighter.schedule();
  revealActiveTask();
  if (config.scope() !== "workspace") {
    scheduleRefresh();
  }
}

function onEditorSelectionChanged(): void {
  revealActiveTask();
}

function onViewVisibilityChanged(event: vscode.TreeViewVisibilityChangeEvent): void {
  if (event.visible) {
    lastRevealedId = undefined;
    revealing = false;
    revealActiveTask();
  }
}

// VS Code can drop a row asked for while it still shows an earlier one, so rows are shown one at a time.
// When the cursor moved meanwhile, the row it is on now is shown next.
function onRevealed(): void {
  revealing = false;
  if (revealAgain) {
    revealAgain = false;
    revealActiveTask();
  }
}

// The tree can change before the row is shown. Then the next cursor move or refresh tries again.
function onRevealError(): void {
  lastRevealedId = undefined;
  onRevealed();
}

function revealActiveTask(): void {
  if (revealing) {
    revealAgain = true;
    return;
  }
  if (!view.visible || !config.followCursor()) {
    return;
  }
  const editor = vscode.window.activeTextEditor;
  if (!editor) {
    lastRevealedId = undefined;
    return;
  }
  const relativePath = relativePathOf(editor.document.uri);
  const line = editor.selection.active.line;
  const node = provider.findTaskNodeAt(relativePath, line);
  if (!node || !node.task || line >= editor.document.lineCount || node.task.lineText !== editor.document.lineAt(line).text) {
    lastRevealedId = undefined;
    return;
  }
  if (node.id === lastRevealedId) {
    return;
  }
  lastRevealedId = node.id;
  revealing = true;
  void view.reveal(node, { select: true, focus: false }).then(onRevealed, onRevealError);
}

function onVisibleEditorsChanged(): void {
  highlighter.schedule();
}

function onConfigurationChanged(event: vscode.ConfigurationChangeEvent): void {
  if (!event.affectsConfiguration(config.SECTION)) {
    return;
  }
  if (event.affectsConfiguration(config.SECTION + ".groupBy")) {
    // A new default in settings replaces the view remembered for this workspace.
    void provider.setGroupBy(undefined);
  }
  highlighter.rebuildStyles();
  highlighter.applyAll();
  void refreshAll();
}

function isVisible(document: vscode.TextDocument): boolean {
  for (const editor of vscode.window.visibleTextEditors) {
    if (editor.document === document) {
      return true;
    }
  }
  return false;
}

// The badge and status bar count only tasks added on the current branch.
function updateCounts(): void {
  const count = provider.newCount();
  const summary = count + (count === 1 ? " task" : " tasks") + " new since " + provider.baseBranch();
  view.badge = config.showBadge() && count > 0 ? { value: count, tooltip: summary } : undefined;
  if (!config.showStatusBar() || count === 0) {
    statusBar.hide();
    return;
  }
  statusBar.text = "$(checklist) " + count + " new";
  statusBar.tooltip = "Code Tasks: " + summary;
  statusBar.show();
}

function onTreeChanged(): void {
  searchBox.update();
  updateCounts();
  view.message = provider.statusMessage();
  void vscode.commands.executeCommand("setContext", "codeTasks.hasHidden", provider.hiddenCount() > 0);
  void vscode.commands.executeCommand("setContext", "codeTasks.filtered", isFiltered(provider.filter()));
  void vscode.commands.executeCommand("setContext", "codeTasks.sortBy", provider.sortBy());
  revealActiveTask();
}

function groupByFolder(): Promise<void> { return provider.setGroupBy("folder"); }
function groupByProject(): Promise<void> { return provider.setGroupBy("project"); }
function groupByFile(): Promise<void> { return provider.setGroupBy("file"); }
function groupByTag(): Promise<void> { return provider.setGroupBy("tag"); }
function groupByOwner(): Promise<void> { return provider.setGroupBy("owner"); }
function groupFlat(): Promise<void> { return provider.setGroupBy("flat"); }

async function chooseSolution(): Promise<void> {
  const { solutions } = await projects.load(state.solution());
  if (solutions.length === 0 && !state.solution()) {
    void vscode.window.showInformationMessage("There is no .sln, .slnx, or .slnf file in this workspace.");
    return;
  }
  interface SolutionItem extends vscode.QuickPickItem {
    path: string | undefined;
  }
  const items: SolutionItem[] = [{ label: "$(files) All files", description: "No solution", path: undefined }];
  for (const uri of solutions) {
    const relative = relativePathOf(uri);
    const name = relative.replace(/^.*[\\/]/, "");
    items.push({ label: "$(project) " + name, description: relative === name ? "" : relative, path: uri.path });
  }
  for (const item of items) {
    if (item.path === state.solution()) {
      item.description = [item.description, "Current"].filter(Boolean).join(" \u00B7 ");
    }
  }
  const picked = await vscode.window.showQuickPick(items, {
    title: "Choose Solution",
    placeHolder: "Show only tasks in the projects of a solution",
    matchOnDescription: true
  });
  if (!picked || picked.path === state.solution()) {
    return;
  }
  await state.setSolution(picked.path);
  // Projects picked in the filter may not be in this solution.
  await provider.setFilter({ ...provider.filter(), projects: [] });
  await refreshAll();
}

function promptFilter(): Promise<void> { return showFilterMenu(provider); }
// VS Code passes the clicked row, plus every selected row when several are selected.
async function hideNodes(node?: TaskNode, selected?: TaskNode[]): Promise<void> {
  if (node) {
    await provider.hide(selected && selected.length > 0 ? selected : [node]);
  }
}

async function unhideSelected(): Promise<void> {
  const hidden = provider.hiddenEntries();
  if (hidden.length === 0) {
    return;
  }
  interface HiddenPickItem extends vscode.QuickPickItem {
    entry: HiddenEntry;
  }
  const items: HiddenPickItem[] = hidden.map(function (entry) {
    const isFolder = entry.kind === "folder";
    const labelPath = entry.path.length > 0 ? entry.path : "(root files)";
    return {
      label: (isFolder ? "$(folder) " : "$(file) ") + labelPath,
      description: isFolder ? "folder" : "file",
      entry
    };
  });
  const picked = await vscode.window.showQuickPick(items, {
    title: "Unhide Folders & Files",
    placeHolder: "Check the hidden folders or files to show again",
    canPickMany: true
  });
  if (!picked || picked.length === 0) {
    return;
  }
  await provider.unhide(picked.map(function (item) { return item.entry; }));
}

function unhideAll(): Promise<void> { return provider.unhideAll(); }

function toTaskItem(node: TaskNode): TaskItem[] {
  return node.kind === "task" && node.task ? [node.task] : [];
}

function selectedTasks(node?: TaskNode, selected?: TaskNode[]): TaskItem[] {
  const nodes = selected && selected.length > 0 ? selected : node ? [node] : [];
  return nodes.flatMap(toTaskItem);
}

async function copyTaskLink(node?: TaskNode, selected?: TaskNode[]): Promise<void> {
  const tasks = selectedTasks(node, selected);
  if (tasks.length === 0) return;
  await vscode.env.clipboard.writeText(formatTasksAsLinks(tasks));
}

async function copyTaskMarkdown(node?: TaskNode, selected?: TaskNode[]): Promise<void> {
  const tasks = selectedTasks(node, selected);
  if (tasks.length === 0) return;
  await vscode.env.clipboard.writeText(formatTasksAsMarkdown(tasks));
}

async function changeTaskTag(node?: TaskNode): Promise<void> {
  if (!node || node.kind !== "task" || !node.task) {
    return;
  }
  const task = node.task;
  const currentLower = task.tag.toLowerCase();
  function isOtherTag(tag: string): boolean {
    return tag.toLowerCase() !== currentLower;
  }
  const choices = config.parserOptions().tags.filter(isOtherTag);
  if (choices.length === 0) {
    return;
  }
  const picked = await vscode.window.showQuickPick(choices, {
    placeHolder: `Change tag from ${task.tag} to...`,
  });
  if (!picked) {
    return;
  }
  const document = await vscode.workspace.openTextDocument(task.uri);
  if (task.line < 0 || task.line >= document.lineCount) {
    void vscode.window.showWarningMessage("Task tag has moved; refreshing tasks.");
    void refreshNow();
    return;
  }
  const line = document.lineAt(task.line);
  // Unsaved edits can move another task onto this line before the tree refreshes.
  if (line.text !== task.lineText) {
    void vscode.window.showWarningMessage("Task tag has moved; refreshing tasks.");
    void refreshNow();
    return;
  }
  const updated = replaceTaskTag(line.text, task.column, task.tag, picked);
  if (updated === null) {
    void vscode.window.showWarningMessage("Task tag has moved; refreshing tasks.");
    void refreshNow();
    return;
  }
  const wasClean = !document.isDirty;
  const edit = new vscode.WorkspaceEdit();
  edit.replace(task.uri, line.range, updated);
  const applied = await vscode.workspace.applyEdit(edit);
  if (!applied) {
    return;
  }
  if (wasClean) {
    await document.save();
  }
  void refreshNow();
}

async function assignTaskOwner(node?: TaskNode): Promise<void> {
  if (!node || node.kind !== "task" || !node.task) {
    return;
  }
  const task = node.task;
  const nextOwner = await pickOwnerName(task.owner);
  if (nextOwner === undefined) {
    return;
  }
  const document = await vscode.workspace.openTextDocument(task.uri);
  if (task.line < 0 || task.line >= document.lineCount) {
    void vscode.window.showWarningMessage("Task has moved; refreshing tasks.");
    void refreshNow();
    return;
  }
  const line = document.lineAt(task.line);
  // Unsaved edits can move another task onto this line before the tree refreshes.
  if (line.text !== task.lineText) {
    void vscode.window.showWarningMessage("Task has moved; refreshing tasks.");
    void refreshNow();
    return;
  }
  const formats = config.parserOptions().ownerFormats || ["braces", "parentheses", "at"];
  const fileTasks = tasksInSameFile(task.relativePath);
  const targetFormat =
    (task.owner ? detectOwnerFormat(task.after, formats) : null) ??
    inferFileOwnerFormat(fileTasks, formats);
  if (nextOwner && !isValidOwnerForFormat(nextOwner, targetFormat)) {
    void vscode.window.showWarningMessage(
      `Owner "${nextOwner}" cannot be represented in ${targetFormat} format.`
    );
    return;
  }
  const updated = replaceTaskOwner(line.text, task.column, task.tag, nextOwner, formats, targetFormat);
  if (updated === null) {
    void vscode.window.showWarningMessage("Task has moved; refreshing tasks.");
    void refreshNow();
    return;
  }
  if (updated === line.text) {
    return;
  }
  const wasClean = !document.isDirty;
  const edit = new vscode.WorkspaceEdit();
  edit.replace(task.uri, line.range, updated);
  const applied = await vscode.workspace.applyEdit(edit);
  if (!applied) {
    return;
  }
  if (wasClean) {
    await document.save();
  }
  void refreshNow();
}

function tasksInSameFile(relativePath: string): TaskItem[] {
  const result: TaskItem[] = [];
  for (const item of provider.allItems()) {
    if (item.relativePath === relativePath) {
      result.push(item);
    }
  }
  return result;
}

async function pickOwnerName(currentOwner: string): Promise<string | undefined> {
  const knownOwners: string[] = [];
  for (const item of provider.allItems()) {
    if (item.owner) {
      knownOwners.push(item.owner);
    }
  }
  const names = collectOwnerNames(knownOwners, config.myNames());
  interface OwnerPickItem extends vscode.QuickPickItem {
    action: "pick" | "custom" | "clear";
    ownerValue?: string;
  }
  const items: OwnerPickItem[] = [];
  for (const name of names) {
    if (name.toLowerCase() !== currentOwner.toLowerCase()) {
      items.push({ label: name, action: "pick", ownerValue: name });
    }
  }
  items.push({ label: "$(edit) Enter another name...", action: "custom" });
  if (currentOwner) {
    items.push({ label: "$(close) Clear owner", action: "clear", ownerValue: "" });
  }
  const picked = await vscode.window.showQuickPick(items, {
    placeHolder: currentOwner ? `Change owner from ${currentOwner} to...` : "Assign owner...",
  });
  if (!picked) {
    return undefined;
  }
  if (picked.action === "custom") {
    const typed = await vscode.window.showInputBox({
      prompt: "Owner name",
      value: currentOwner,
      placeHolder: "e.g. OwnerA",
    });
    const trimmed = typed === undefined ? "" : typed.trim();
    return trimmed.length > 0 ? trimmed : undefined;
  }
  return picked.ownerValue;
}

function clearFilter(): Promise<void> { return provider.setFilter(emptyFilter()); }
function showSearchBox(): Thenable<unknown> { return vscode.commands.executeCommand("codeTasks.search.focus"); }
function toggleBranch(): Promise<void> { return toggleBranchOnly(provider); }
function toggleMine(): Promise<void> { return toggleMyTasks(provider); }

async function editMyNames(): Promise<void> {
  await chooseMyNames(provider);
}

function goNext(): Promise<void> { return jump(1); }
function goPrevious(): Promise<void> { return jump(-1); }

async function jump(direction: number): Promise<void> {
  const items = provider.navigationItems();
  if (items.length === 0) {
    return;
  }
  const editor = vscode.window.activeTextEditor;
  let index = direction > 0 ? 0 : items.length - 1;
  if (editor) {
    const current = relativePathOf(editor.document.uri);
    const line = editor.selection.active.line;
    index = findNeighbor(items, current, line, direction);
  }
  const target = items[index];
  const position = new vscode.Position(target.line, target.column);
  await vscode.window.showTextDocument(target.uri, { selection: new vscode.Range(position, position) });
}

function findNeighbor(items: TaskItem[], file: string, line: number, direction: number): number {
  if (direction > 0) {
    for (let i = 0; i < items.length; i++) {
      const compare = items[i].relativePath.localeCompare(file);
      if (compare > 0 || (compare === 0 && items[i].line > line)) {
        return i;
      }
    }
    return 0;
  }
  for (let i = items.length - 1; i >= 0; i--) {
    const compare = items[i].relativePath.localeCompare(file);
    if (compare < 0 || (compare === 0 && items[i].line < line)) {
      return i;
    }
  }
  return items.length - 1;
}

async function exportTasks(): Promise<void> {
  const choice = await vscode.window.showQuickPick(["Markdown", "JSON"], { placeHolder: "Export format" });
  if (!choice) {
    return;
  }
  const items = provider.visibleItems();
  let content: string;
  let language: string;
  if (choice === "JSON") {
    const rows: object[] = [];
    for (const item of items) {
      rows.push({
        file: vscode.workspace.asRelativePath(item.uri),
        line: item.line + 1,
        column: item.column + 1,
        tag: item.tag,
        owner: item.owner,
        text: item.after
      });
    }
    content = JSON.stringify(rows, null, 2);
    language = "json";
  } else {
    const lines: string[] = ["# Code Tasks", ""];
    for (const item of items) {
      lines.push("- **" + item.tag + "** " + item.after + " — `" + vscode.workspace.asRelativePath(item.uri) + ":" + (item.line + 1) + "`");
    }
    content = lines.join("\n");
    language = "markdown";
  }
  const document = await vscode.workspace.openTextDocument({ content: content, language: language });
  await vscode.window.showTextDocument(document);
}

function provideTaskLinks(document: vscode.TextDocument): vscode.DocumentLink[] {
  const azureDevOpsUrl = config.azureDevOpsUrl();
  const issueUrl = config.issueUrl();
  if (!azureDevOpsUrl && !issueUrl) {
    return [];
  }
  const matches = parseText(document.getText(), config.parserOptions(), document.uri.path);
  const links: vscode.DocumentLink[] = [];
  for (const match of matches) {
    const lineLinks = findIssueLinks(match.lineText, { azureDevOpsUrl, issueUrl }, match.column);
    for (const found of lineLinks) {
      const range = new vscode.Range(match.line, found.start, match.line, found.end);
      const link = new vscode.DocumentLink(range, vscode.Uri.parse(found.targetUrl));
      link.tooltip = found.label;
      links.push(link);
    }
  }
  return links;
}
