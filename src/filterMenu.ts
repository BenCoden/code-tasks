import * as vscode from "vscode";
import * as config from "./config";
import { emptyFilter, Facet, facetValues, isFiltered, labelsFor, TaskFilter } from "./filter";
import { TaskTreeProvider } from "./tree";
import { ownerKey } from "./owner";

type MenuAction = Facet | "text" | "mine" | "branch" | "clear";

interface MenuItem extends vscode.QuickPickItem {
  action: MenuAction;
}

interface ValueItem extends vscode.QuickPickItem {
  key: string;
}

// Reopens after each choice, so several filters can be set in one visit. Escape closes it.
export async function showFilterMenu(provider: TaskTreeProvider): Promise<void> {
  for (;;) {
    const choice = await vscode.window.showQuickPick(menuItems(provider), {
      title: "Filter Tasks",
      placeHolder: "Choose what to filter by, or press Escape to close"
    });
    if (!choice) {
      return;
    }
    if (choice.action === "clear") {
      await provider.setFilter(emptyFilter());
      return;
    }
    if (choice.action === "text") {
      await promptText(provider);
    } else if (choice.action === "mine") {
      await toggleMyTasks(provider);
    } else if (choice.action === "branch") {
      await toggleBranchOnly(provider);
    } else {
      await pickValues(provider, choice.action);
    }
  }
}

function menuItems(provider: TaskTreeProvider): MenuItem[] {
  const filter = provider.filter();
  const items: MenuItem[] = [
    { label: "$(tag) Tag", description: summary(provider, "tags"), action: "tags" },
    { label: "$(person) Owner", description: summary(provider, "owners"), action: "owners" },
    ...(provider.hasProjects() ? [projectItem(provider)] : []),
    { label: "$(file-code) File extension", description: summary(provider, "extensions"), action: "extensions" },
    { label: "$(search) Text", description: filter.text.length > 0 ? "\"" + filter.text + "\"" : "Any", action: "text" },
    { label: "$(account) My tasks", description: filter.mine ? "On" : "Off", action: "mine" },
    { label: "$(git-branch) New on this branch", description: branchSummary(provider), action: "branch" }
  ];
  if (isFiltered(filter)) {
    items.push({ label: "$(clear-all) Clear all filters", action: "clear" });
  }
  return items;
}

function projectItem(provider: TaskTreeProvider): MenuItem {
  return { label: "$(project) Project", description: summary(provider, "projects"), action: "projects" };
}

function branchSummary(provider: TaskTreeProvider): string {
  const base = provider.baseBranch();
  return (provider.filter().branch ? "On" : "Off") + (base ? ", " + provider.newCount() + " since " + base : "");
}

function summary(provider: TaskTreeProvider, facet: Facet): string {
  const selected = provider.filter()[facet];
  return selected.length > 0 ? labelsFor(provider.allItems(), facet, selected).join(", ") : "All";
}

async function promptText(provider: TaskTreeProvider): Promise<void> {
  const filter = provider.filter();
  const text = await vscode.window.showInputBox({
    title: "Filter by Text",
    prompt: "Matches the tag, task text, or file path. Leave empty to clear.",
    value: filter.text
  });
  if (text !== undefined) {
    await provider.setFilter({ ...filter, text: text.trim() });
  }
}

async function pickValues(provider: TaskTreeProvider, facet: Facet): Promise<void> {
  const filter = provider.filter();
  const items: ValueItem[] = [];
  for (const value of facetValues(provider.allItems(), facet, filter, config.myNames())) {
    items.push({
      label: value.label,
      description: String(value.count),
      key: value.key,
      picked: filter[facet].includes(value.key)
    });
  }
  const picked = await vscode.window.showQuickPick(items, {
    title: titleFor(facet),
    placeHolder: "Check the ones to show. Check none to show all.",
    canPickMany: true
  });
  if (!picked) {
    return;
  }
  const keys: string[] = [];
  if (picked.length < items.length) {
    for (const item of picked) {
      keys.push(item.key);
    }
  }
  const updated: TaskFilter = { ...filter };
  updated[facet] = keys;
  await provider.setFilter(updated);
}

function titleFor(facet: Facet): string {
  if (facet === "tags") {
    return "Filter by Tag";
  }
  if (facet === "projects") {
    return "Filter by Project";
  }
  return facet === "owners" ? "Filter by Owner" : "Filter by File Extension";
}

export async function toggleBranchOnly(provider: TaskTreeProvider): Promise<void> {
  const filter = provider.filter();
  if (!filter.branch && !provider.baseBranch()) {
    void vscode.window.showInformationMessage(
      "Code Tasks couldn't find a branch to compare with. Check that this folder is in a git repository and that codeTasks.baseBranch, if set, exists."
    );
    return;
  }
  await provider.setFilter({ ...filter, branch: !filter.branch });
}

export async function toggleMyTasks(provider: TaskTreeProvider): Promise<void> {
  const filter = provider.filter();
  if (!filter.mine && config.myNames().length === 0 && !(await chooseMyNames(provider))) {
    return;
  }
  await provider.setFilter({ ...filter, mine: !filter.mine });
}

// Asks which owner names belong to the user and saves them. Returns false when cancelled.
export async function chooseMyNames(provider: TaskTreeProvider): Promise<boolean> {
  const current = config.myNames().map(ownerKey);
  const items: ValueItem[] = [];
  for (const value of facetValues(provider.allItems(), "owners", emptyFilter(), [])) {
    if (value.key.length > 0) {
      items.push({
        label: value.label,
        description: String(value.count),
        key: value.key,
        picked: current.includes(value.key)
      });
    }
  }
  const names: string[] = [];
  if (items.length === 0) {
    const typed = await vscode.window.showInputBox({ title: "Your Name", prompt: "The name used in your tasks, for example OwnerA" });
    if (typed && typed.trim().length > 0) {
      names.push(typed.trim());
    }
  } else {
    const picked = await vscode.window.showQuickPick(items, {
      title: "Which Names Are Yours?",
      placeHolder: "Check every name you use in tasks",
      canPickMany: true
    });
    for (const item of picked || []) {
      names.push(item.label);
    }
  }
  if (names.length === 0) {
    return false;
  }
  await config.setMyNames(names);
  return true;
}
