import * as vscode from "vscode";
import * as config from "./config";
import { emptyFilter, TaskFilter } from "./filter";
import { HiddenEntry } from "./hidden";
import { GroupBy, SortBy } from "./model";

const FILTER_KEY = "filter";
const GROUP_KEY = "groupBy";
const SORT_KEY = "sortBy";
const HIDDEN_KEY = "hidden";
const SOLUTION_KEY = "solution";

// Remembers the filter, view, solution, and hidden items for each workspace.
export class WorkspaceState {
  constructor(private readonly memento: vscode.Memento) {}

  filter(): TaskFilter {
    return { ...emptyFilter(), ...this.memento.get<Partial<TaskFilter>>(FILTER_KEY, {}) };
  }

  async setFilter(filter: TaskFilter): Promise<void> {
    await this.memento.update(FILTER_KEY, filter);
  }

  hidden(): HiddenEntry[] {
    return this.memento.get<HiddenEntry[]>(HIDDEN_KEY, []);
  }

  async setHidden(hidden: HiddenEntry[]): Promise<void> {
    await this.memento.update(HIDDEN_KEY, hidden);
  }

  // The path of the solution whose tasks are shown, or undefined for all files.
  solution(): string | undefined {
    return this.memento.get<string>(SOLUTION_KEY);
  }

  async setSolution(path: string | undefined): Promise<void> {
    await this.memento.update(SOLUTION_KEY, path);
  }

  sortBy(): SortBy {
    return this.memento.get<SortBy>(SORT_KEY, "priority");
  }

  async setSortBy(value: SortBy): Promise<void> {
    await this.memento.update(SORT_KEY, value);
  }

  groupBy(): GroupBy {
    return this.memento.get<GroupBy>(GROUP_KEY) || config.groupBy();
  }

  async setGroupBy(value: GroupBy | undefined): Promise<void> {
    await this.memento.update(GROUP_KEY, value);
  }
}
