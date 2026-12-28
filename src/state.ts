import * as vscode from "vscode";
import * as config from "./config";
import { emptyFilter, TaskFilter } from "./filter";
import { HiddenEntry } from "./hidden";
import { GroupBy } from "./model";

const FILTER_KEY = "filter";
const GROUP_KEY = "groupBy";
const HIDDEN_KEY = "hidden";

// Remembers the filter, view, and hidden items for each workspace.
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

  groupBy(): GroupBy {
    return this.memento.get<GroupBy>(GROUP_KEY) || config.groupBy();
  }

  async setGroupBy(value: GroupBy | undefined): Promise<void> {
    await this.memento.update(GROUP_KEY, value);
  }
}
