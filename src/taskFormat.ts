import { TaskRecord } from "./model";

export type FormattableTask = Pick<TaskRecord, "tag" | "message" | "relativePath" | "line"> & {
  owner?: string;
};

export function formatTaskLink(task: Pick<TaskRecord, "relativePath" | "line">): string {
  return `${task.relativePath}:${task.line + 1}`;
}

export function formatTaskMarkdown(task: FormattableTask): string {
  const isCheckbox = task.tag === "[ ]" || task.tag === "[x]";
  const checked = task.tag === "[x]" ? "x" : " ";
  const tagPart = isCheckbox ? "" : ` **${task.tag}**`;
  const ownerPart = task.owner ? ` (${task.owner})` : "";
  const body = task.message ? (isCheckbox && !ownerPart ? ` ${task.message}` : `: ${task.message}`) : "";
  return `- [${checked}]${tagPart}${ownerPart}${body} (\`${formatTaskLink(task)}\`)`;
}

export function formatTasksAsLinks(tasks: ReadonlyArray<Pick<TaskRecord, "relativePath" | "line">>): string {
  return tasks.map(formatTaskLink).join("\n");
}

export function formatTasksAsMarkdown(tasks: ReadonlyArray<FormattableTask>): string {
  return tasks.map(formatTaskMarkdown).join("\n");
}
