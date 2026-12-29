// Pure filter logic with no VS Code dependency, so it can be unit tested.
import { TaskRecord } from "./model";
import { ownerKey } from "./owner";

export type Facet = "tags" | "owners" | "projects" | "extensions";

const FACETS: Facet[] = ["tags", "owners", "projects", "extensions"];

export interface TaskFilter {
  text: string;
  tags: string[];
  owners: string[];      // owner keys; an empty string means unassigned
  projects: string[];    // project keys; an empty string means no project
  extensions: string[];  // lower case with the dot; an empty string means no extension
  mine: boolean;
  branch: boolean;       // only tasks added on the current branch
}

export interface FacetValue {
  key: string;
  label: string;
  count: number;
}

export function emptyFilter(): TaskFilter {
  return { text: "", tags: [], owners: [], projects: [], extensions: [], mine: false, branch: false };
}

export function isFiltered(filter: TaskFilter): boolean {
  return filter.text.length > 0 || filter.tags.length > 0 || filter.owners.length > 0
    || filter.projects.length > 0 || filter.extensions.length > 0 || filter.mine || filter.branch;
}

export function extensionOf(relativePath: string): string {
  const match = /[^\\/](\.[^.\\/]+)$/.exec(relativePath);
  return match === null ? "" : match[1].toLowerCase();
}

interface FacetEntry {
  key: string;
  label: string;
}

// The values a task has for a facet. Only projects can give more than one.
function facetEntries(task: TaskRecord, facet: Facet): FacetEntry[] {
  if (facet === "projects") {
    return task.projects && task.projects.length > 0 ? task.projects : [{ key: "", label: "" }];
  }
  if (facet === "owners") {
    return [{ key: ownerKey(task.owner), label: task.owner }];
  }
  const key = facet === "tags" ? task.tag : extensionOf(task.relativePath);
  return [{ key: key, label: key }];
}

function hasSelected(task: TaskRecord, facet: Facet, selected: string[]): boolean {
  for (const entry of facetEntries(task, facet)) {
    if (selected.includes(entry.key)) {
      return true;
    }
  }
  return false;
}

export function emptyLabel(facet: Facet): string {
  if (facet === "projects") {
    return "No project";
  }
  return facet === "owners" ? "Unassigned" : "No extension";
}

export function matchesFilter(task: TaskRecord, filter: TaskFilter, myNames: string[], ignore?: Facet): boolean {
  if (filter.text.length > 0) {
    const haystack = (task.tag + " " + task.after + " " + task.relativePath).toLowerCase();
    if (!haystack.includes(filter.text.toLowerCase())) {
      return false;
    }
  }
  for (const facet of FACETS) {
    const selected = filter[facet];
    if (facet !== ignore && selected.length > 0 && !hasSelected(task, facet, selected)) {
      return false;
    }
  }
  if (filter.branch && !task.isNew) {
    return false;
  }
  return !filter.mine || isMine(task, myNames);
}

export function isMine(task: TaskRecord, myNames: string[]): boolean {
  if (task.owner.length === 0) {
    return false;
  }
  for (const name of myNames) {
    if (ownerKey(name) === ownerKey(task.owner)) {
      return true;
    }
  }
  return false;
}

export function applyFilter<T extends TaskRecord>(tasks: T[], filter: TaskFilter, myNames: string[]): T[] {
  const result: T[] = [];
  for (const task of tasks) {
    if (matchesFilter(task, filter, myNames)) {
      result.push(task);
    }
  }
  return result;
}

// Lists the values for one facet. Counts respect the other active filters.
// Selected values are always listed, so they can be cleared even when nothing matches.
export function facetValues(tasks: TaskRecord[], facet: Facet, filter: TaskFilter, myNames: string[]): FacetValue[] {
  const values = new Map<string, FacetValue>();
  for (const key of filter[facet]) {
    values.set(key, { key: key, label: key.length > 0 ? key : emptyLabel(facet), count: 0 });
  }
  const named = new Set<string>();
  for (const task of tasks) {
    const matches = matchesFilter(task, filter, myNames, facet);
    for (const { key, label } of facetEntries(task, facet)) {
      let value = values.get(key);
      if (!value) {
        value = { key: key, label: key, count: 0 };
        values.set(key, value);
      }
      if (!named.has(key)) {
        named.add(key);
        value.label = key.length > 0 ? label : emptyLabel(facet);
      }
      if (matches) {
        value.count++;
      }
    }
  }
  return Array.from(values.values()).sort(compareFacetValues);
}

function compareFacetValues(a: FacetValue, b: FacetValue): number {
  return b.count !== a.count ? b.count - a.count : a.label.localeCompare(b.label);
}

export function describeFilter(tasks: TaskRecord[], filter: TaskFilter, visible: number): string {
  const parts: string[] = [];
  if (filter.branch) {
    parts.push("New on this branch");
  }
  if (filter.mine) {
    parts.push("My tasks");
  }
  for (const facet of FACETS) {
    if (filter[facet].length > 0) {
      parts.push(labelsFor(tasks, facet, filter[facet]).join(", "));
    }
  }
  if (filter.text.length > 0) {
    parts.push("\"" + filter.text + "\"");
  }
  parts.push(visible + " of " + tasks.length);
  return parts.join(" · ");
}

export function labelsFor(tasks: TaskRecord[], facet: Facet, keys: string[]): string[] {
  const labels: string[] = [];
  for (const key of keys) {
    labels.push(key.length > 0 ? labelFor(tasks, facet, key) : emptyLabel(facet));
  }
  return labels;
}

function labelFor(tasks: TaskRecord[], facet: Facet, key: string): string {
  for (const task of tasks) {
    for (const entry of facetEntries(task, facet)) {
      if (entry.key === key) {
        return entry.label;
      }
    }
  }
  return key;
}
