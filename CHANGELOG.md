# Changelog

## Unreleased
- The task pop-up now follows the up and down arrow keys. Turn it off with `codeTasks.keyboardHover`.
## 0.6.7
- A search box above the tree filters the tasks while you type. It is off at first: click **Show Search Box** in the **...** menu. It is the same text filter as in the filter menu, so both always show the same text. Escape or the clear button empties it.
- With the box on, VS Code keeps some empty space under it, and shows the buttons of **Tasks** only when you point at **Tasks**. To hide the box again, right-click its **Search** header.
- Git commands don't start a file monitor.

## 0.6.6
- New on This Branch works when a folder holds several repositories, also submodules and worktrees. Each task is compared inside the repository its file is in, with that repository's own base branch.
- When a repository doesn't have the branch in `codeTasks.baseBranch`, the branch to compare with is detected. Before, no task was marked as new.
- The row of the task at the cursor is highlighted right away when you open the panel. When the cursor moved in the same moment, the row could stay unmarked or the wrong one stayed marked.

## 0.6.5
- Task rows have a **Hide File** button and right-click item, in every view. It hides the task's whole file, and works with several tasks selected. Before, there was no way to hide anything from the tag, owner, and flat views.

## 0.6.4
- Tasks in SQL and Razor comments are found: `-- TODO` in `.sql`, `.pgsql`, and `.psql` files, and `@* TODO *@` in `.razor` and `.cshtml` files. Hovering shows the whole comment there too. In other files these signs mean nothing, so `i--` in C# is left alone.

## 0.6.3
- The README has pictures and answers to common questions. Nothing changed in the extension itself.

## 0.6.2
- Hover over a task to see its whole comment, not only the line with the tag. It works for `//`, `///`, and `/* */` comments in C#, `<!-- -->` in XML, and comments with the same signs in other languages. After 20 lines it is cut off.

## 0.6.1
- With Sort by Oldest on, tasks now show right away and are sorted once their dates are in. The list used to stay empty until every date was found, also each time VS Code opened. A progress bar shows meanwhile.

## 0.6.0
- Hover over a task to see who wrote it, when, and in which commit. The author comes from git blame, so it can differ from the owner of the task.
- Added Sort by Oldest to the **...** menu. It puts the oldest tasks first and shows the age and author on each row. Sort by Priority switches back.

## 0.5.1
- Faster on large codebases. After a save, only the files that changed are read again, not the whole workspace. In a folder of 12,653 files, that went from about 4 seconds to 0.1.
- Build output and other files that aren't scanned no longer cause a refresh.
- The first scan reads several files at once.
- Fixed the tree sometimes not selecting the task under the cursor after a refresh.

## 0.5.0
- Added Choose Solution... to show only the tasks in the projects of a `.sln`, `.slnx`, or `.slnf` file. The choice is remembered for the workspace and applies to the counts, export, and Next and Previous too.
- Added View by Project, which groups project, then folder, then file. A linked file is listed under every project that uses it.
- Added Project to the filter menu.
- Reads new-style projects, older projects that list their files, linked files, shared projects, and files that come from `Directory.Build.props` and other imports.

## 0.4.4
Thanks to @elmehdibajji45-lang for priority markers and @Akash-C17 for Unhide.
- Added priority marker support (`TODO!`, `P1`, `P2`, `P3`), sorting priority tasks to the top.
- Added Unhide... to pick specific hidden folders and files to show again, while keeping Unhide All.
- Fixed Change Tag... changing the wrong task when unsaved edits had moved another task onto its line.

## 0.4.3
Thanks to @elmehdibajji45-lang for this feature.
- Added clickable `AB#1234` and `#1234` work item / issue links in task comments via `codeTasks.azureDevOpsUrl` and `codeTasks.issueUrl`.

## 0.4.2
Thanks to @elmehdibajji45-lang for both features.
- Added `codeTasks.followCursor` to highlight the matching task in the tree as the editor cursor moves.
- Added Assign Owner... to the task context menu, updating or adding the owner in the format the file uses.

## 0.4.1
Thanks to @elmehdibajji45-lang for both features.
- Added Copy Path & Line and Copy as Markdown to the task context menu. Both work with several tasks selected.
- Added Change Tag... to the task context menu.

## 0.4.0
- Tasks added on the current branch are marked "new" with a green icon, and folders and files show how many they contain.
- Added Toggle New on This Branch to show only those tasks.
- The activity bar badge and status bar now count only tasks added on the current branch, and disappear when there are none.
- Added `codeTasks.baseBranch` for choosing the branch to compare with.

## 0.3.0
- Added Hide for folders and files, on hover or by right-click. Select several rows to hide them together.
- Added an Unhide All button, shown while anything is hidden. Hidden items are remembered for each workspace.
- Files directly in the workspace folder now sit under a folder row in the folder view.
- Fixed the old file view staying on after updating from 0.1.

## 0.2.0
- Added a folder view with task counts. It is the new default view.
- Added owners, read from `{Name}`, `(Name)`, and `@Name`, with a view by owner.
- Added a filter menu for tag, owner, file extension, and text, with the active filter shown above the tree.
- Added Toggle My Tasks.
- Each workspace now remembers its filter and view.
- Rows now show the task text first, with the owner and line number dimmed. Set `codeTasks.labelFormat` to `${tag} ${after}` for the old look.

## 0.1.1
- Added the Marketplace install link to the README.

## 0.1.0
- First pre-release: tasks tree (file, tag, or flat grouping), editor highlights, filter, next/previous, export, badge, and status bar counts.
