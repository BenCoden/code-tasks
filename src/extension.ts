import * as vscode from "vscode";
import * as config from "./config";
import { relativePathOf, scan } from "./scanner";
import { TaskNode, TaskTreeProvider } from "./tree";
import { WorkspaceState } from "./state";
import { emptyFilter, isFiltered } from "./filter";
import { chooseMyNames, showFilterMenu, toggleMyTasks } from "./filterMenu";
import { Highlighter } from "./highlighter";
import { TaskItem } from "./model";

let provider: TaskTreeProvider;
let view: vscode.TreeView<TaskNode>;
let highlighter: Highlighter;
let statusBar: vscode.StatusBarItem;
let refreshTimer: ReturnType<typeof setTimeout> | undefined;
let scanSource: vscode.CancellationTokenSource | undefined;

export function activate(context: vscode.ExtensionContext): void {
  provider = new TaskTreeProvider(new WorkspaceState(context.workspaceState));
  view = vscode.window.createTreeView("codeTasks.tree", { treeDataProvider: provider, showCollapseAll: true, canSelectMany: true });
  context.subscriptions.push(provider.onDidChangeTreeData(onTreeChanged));
  highlighter = new Highlighter();
  highlighter.rebuildStyles();
  statusBar = vscode.window.createStatusBarItem(vscode.StatusBarAlignment.Left, 50);
  statusBar.command = "codeTasks.tree.focus";

  context.subscriptions.push(view, highlighter, statusBar);
  context.subscriptions.push(
    vscode.commands.registerCommand("codeTasks.refresh", refreshNow),
    vscode.commands.registerCommand("codeTasks.groupByFolder", groupByFolder),
    vscode.commands.registerCommand("codeTasks.groupByOwner", groupByOwner),
    vscode.commands.registerCommand("codeTasks.myTasks", toggleMine),
    vscode.commands.registerCommand("codeTasks.setMyNames", editMyNames),
    vscode.commands.registerCommand("codeTasks.groupByFile", groupByFile),
    vscode.commands.registerCommand("codeTasks.groupByTag", groupByTag),
    vscode.commands.registerCommand("codeTasks.flat", groupFlat),
    vscode.commands.registerCommand("codeTasks.filter", promptFilter),
    vscode.commands.registerCommand("codeTasks.clearFilter", clearFilter),
    vscode.commands.registerCommand("codeTasks.hide", hideNodes),
    vscode.commands.registerCommand("codeTasks.unhideAll", unhideAll),
    vscode.commands.registerCommand("codeTasks.next", goNext),
    vscode.commands.registerCommand("codeTasks.previous", goPrevious),
    vscode.commands.registerCommand("codeTasks.export", exportTasks)
  );

  const watcher = vscode.workspace.createFileSystemWatcher("**/*");
  watcher.onDidCreate(scheduleRefresh);
  watcher.onDidDelete(scheduleRefresh);
  watcher.onDidChange(scheduleRefresh);
  context.subscriptions.push(
    watcher,
    vscode.workspace.onDidSaveTextDocument(scheduleRefresh),
    vscode.workspace.onDidChangeTextDocument(onDocumentChanged),
    vscode.window.onDidChangeActiveTextEditor(onActiveEditorChanged),
    vscode.window.onDidChangeVisibleTextEditors(onVisibleEditorsChanged),
    vscode.workspace.onDidChangeConfiguration(onConfigurationChanged)
  );

  highlighter.applyAll();
  void config.clearLegacyGroupBy(context.globalState);
  void refreshNow();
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
  const items = await scan(source.token);
  if (source.token.isCancellationRequested) {
    return;
  }
  provider.setItems(items);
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
  if (config.scope() !== "workspace") {
    scheduleRefresh();
  }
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
  void refreshNow();
}

function isVisible(document: vscode.TextDocument): boolean {
  for (const editor of vscode.window.visibleTextEditors) {
    if (editor.document === document) {
      return true;
    }
  }
  return false;
}

function updateCounts(items: TaskItem[]): void {
  view.badge = config.showBadge() && items.length > 0
    ? { value: items.length, tooltip: items.length + " tasks" }
    : undefined;
  if (!config.showStatusBar() || items.length === 0) {
    statusBar.hide();
    return;
  }
  const counts = new Map<string, number>();
  for (const item of items) {
    counts.set(item.tag, (counts.get(item.tag) || 0) + 1);
  }
  const parts: string[] = [];
  for (const [tag, count] of counts) {
    parts.push(tag + ": " + count);
  }
  statusBar.text = "$(checklist) " + parts.join("  ");
  statusBar.tooltip = "Code Tasks";
  statusBar.show();
}

function onTreeChanged(): void {
  updateCounts(provider.allItems());
  view.message = provider.statusMessage();
  void vscode.commands.executeCommand("setContext", "codeTasks.hasHidden", provider.hiddenCount() > 0);
  void vscode.commands.executeCommand("setContext", "codeTasks.filtered", isFiltered(provider.filter()));
}

function groupByFolder(): Promise<void> { return provider.setGroupBy("folder"); }
function groupByFile(): Promise<void> { return provider.setGroupBy("file"); }
function groupByTag(): Promise<void> { return provider.setGroupBy("tag"); }
function groupByOwner(): Promise<void> { return provider.setGroupBy("owner"); }
function groupFlat(): Promise<void> { return provider.setGroupBy("flat"); }

function promptFilter(): Promise<void> { return showFilterMenu(provider); }
// VS Code passes the clicked row, plus every selected row when several are selected.
async function hideNodes(node?: TaskNode, selected?: TaskNode[]): Promise<void> {
  if (node) {
    await provider.hide(selected && selected.length > 0 ? selected : [node]);
  }
}

function unhideAll(): Promise<void> { return provider.unhideAll(); }

function clearFilter(): Promise<void> { return provider.setFilter(emptyFilter()); }
function toggleMine(): Promise<void> { return toggleMyTasks(provider); }

async function editMyNames(): Promise<void> {
  await chooseMyNames(provider);
}

function goNext(): Promise<void> { return jump(1); }
function goPrevious(): Promise<void> { return jump(-1); }

async function jump(direction: number): Promise<void> {
  const items = provider.visibleItems();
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
