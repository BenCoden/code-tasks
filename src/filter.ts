// Pure filter logic with no VS Code dependency, so it can be unit tested.
import { TaskRecord } from "./model";
import { ownerKey } from "./owner";

export type Facet = "tags" | "owners" | "extensions";

export interface TaskFilter {
  text: string;
  tags: string[];
  owners: string[];      // owner keys; an empty string means unassigned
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
  return { text: "", tags: [], owners: [], extensions: [], mine: false, branch: false };
}

export function isFiltered(filter: TaskFilter): boolean {
  return filter.text.length > 0 || filter.tags.length > 0 || filter.owners.length > 0
    || filter.extensions.length > 0 || filter.mine || filter.branch;
}

export function extensionOf(relativePath: string): string {
  const match = /[^\\/](\.[^.\\/]+)$/.exec(relativePath);
  return match === null ? "" : match[1].toLowerCase();
}

export function facetKey(task: TaskRecord, facet: Facet): string {
  if (facet === "tags") {
    return task.tag;
  }
  return facet === "owners" ? ownerKey(task.owner) : extensionOf(task.relativePath);
}

export function facetLabel(task: TaskRecord, facet: Facet): string {
  if (facet === "owners") {
    return task.owner;
  }
  return facetKey(task, facet);
}

export function emptyLabel(facet: Facet): string {
  return facet === "owners" ? "Unassigned" : "No extension";
}

export function matchesFilter(task: TaskRecord, filter: TaskFilter, myNames: string[], ignore?: Facet): boolean {
  if (filter.text.length > 0) {
    const haystack = (task.tag + " " + task.after + " " + task.relativePath).toLowerCase();
    if (!haystack.includes(filter.text.toLowerCase())) {
      return false;
    }
  }
  const facets: Facet[] = ["tags", "owners", "extensions"];
  for (const facet of facets) {
    const selected = filter[facet];
    if (facet !== ignore && selected.length > 0 && !selected.includes(facetKey(task, facet))) {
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
    const key = facetKey(task, facet);
    let value = values.get(key);
    if (!value) {
      value = { key: key, label: key, count: 0 };
      values.set(key, value);
    }
    if (!named.has(key)) {
      named.add(key);
      value.label = key.length > 0 ? facetLabel(task, facet) : emptyLabel(facet);
    }
    if (matchesFilter(task, filter, myNames, facet)) {
      value.count++;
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
  const facets: Facet[] = ["tags", "owners", "extensions"];
  for (const facet of facets) {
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
    let label = key.length > 0 ? key : emptyLabel(facet);
    if (key.length > 0) {
      for (const task of tasks) {
        if (facetKey(task, facet) === key) {
          label = facetLabel(task, facet);
          break;
        }
      }
    }
    labels.push(label);
  }
  return labels;
}
