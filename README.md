# Code Tasks

Code Tasks is a VS Code extension that finds the `TODO`, `FIXME`, `BUG`, `HACK`, and `NOTE` comments in your workspace and shows them in a tree. It highlights them in the editor, and shows who each task is for, how old it is, and which ones are new on your branch. Markdown checkboxes count too.

![Code Tasks in VS Code: a tree of folders, files, and tasks with counts, owners, and priorities, next to C# code with highlighted TODO, FIXME, NOTE, and HACK tags](docs/images/overview-dark.png)

The same in a light theme:

![The tree of tasks and the highlighted tags in a light theme](docs/images/overview-light.png)

[Install from the Visual Studio Marketplace](https://marketplace.visualstudio.com/items?itemName=bencoden.code-tasks)

## Features

- **Folder view** in the activity bar: folders, then files, then tasks, with a count on every row. You can also view by project, file, tag, or owner, or as a flat list.
- **Owners**: `TODO {OwnerA}`, `TODO(OwnerA)`, and `TODO @OwnerA` all assign a task to OwnerA. Upper and lower case count as the same person.
- **Priority markers**: `TODO!`, `P1`/`P2`/`P3`, or `[P1]`–`[P3]` mark high-priority tasks and sort them to the top of the tree while Next/Previous navigation still follows file and line order.
- **Solution**: click **Choose Solution...** in the **...** menu to show only the tasks in the projects of a `.sln`, `.slnx`, or `.slnf` file. Works with new-style projects and older ones that list their files.
- **Search box**: click **Show Search Box** in the **...** menu to get a field above the tree that filters by tag, task text, or path while you type. Escape clears it. With the box on, VS Code keeps some empty space under it, and shows the buttons of **Tasks** only when you point at **Tasks**. To hide the box again, right-click its **Search** header.
- **Filter menu**: combine tag, owner, project, file extension, and text. The active filter shows above the tree, and each workspace remembers its filter and view.
- **Hide** a folder or file by hovering over it or right-clicking. On a task, **Hide File** hides its whole file, in every view and for several selected tasks at once. Hidden items stay hidden in every view, the counts, and exports until you unhide them. Click **Unhide...** to choose which ones to show again, or **Unhide All** for everything.
- **Right-click a task** to copy its path and line, copy it as Markdown, change its tag, or assign an owner. Changing a tag or owner edits the comment in your file.
- **Follow the cursor**: the tree selects the task on the current line as you move in the editor.
- **Whole comment**: hover over a task to read the comment from the tag to its end, also when it goes on for more lines. It stops at code, at a blank line, and at the next task.
- **Age and author**: hovering also shows who wrote the task and when. **Sort by Oldest** in the **...** menu puts the oldest tasks first and shows this on every row. It uses git blame, and a line that was only indented keeps its age.
- **My Tasks**: one click shows only the tasks assigned to you.
- **Highlights** for each tag in open editors, with overview-ruler marks.
- **Go to Next/Previous Task** and **Export** to Markdown or JSON. Both follow the active filter.
- **New on this branch**: tasks you added since the branch split off, including uncommitted ones, get a green icon and a "new" label. The branch button shows only those, and the activity bar and status bar count only those. When a folder holds several repositories, each task is compared inside its own.
- **Scope**: the whole workspace, open files only, or the current file.

Hover over a task to read the whole comment, who wrote it, and when:

![A pop-up on a task with its three lines of comment, written 3 months ago by OwnerA, and the commit message](docs/images/whole-comment.png)

## Questions

**How do I see all TODO comments in VS Code?**
Install Code Tasks and click its icon in the activity bar. It searches the workspace and lists every `TODO`, `FIXME`, `BUG`, `HACK`, and `NOTE` comment by folder and file. Click one to go to its line.

**Which languages does it work with?**
Any text file with comments that start with `//`, `/*`, `#`, `;`, or `<!--`, such as C#, TypeScript, Python, YAML, XML, and HTML. It also finds `--` comments in SQL files and `@* *@` comments in Razor files. Markdown checkboxes work too. For other comment signs, change the setting `codeTasks.regex`.

**Is it free, and does it send my code anywhere?**
It is free and open source. It reads your files on your own computer, and sends nothing. It works offline.

**Can I see only the TODOs of my branch, or of one solution?**
Yes. The branch button shows only the tasks added since your branch split off. **Choose Solution...** shows only the tasks in the projects of a `.sln`, `.slnx`, or `.slnf` file.

**How is it different from searching for TODO?**
A search gives you lines of text. Code Tasks also reads the owner, priority, age, and author of each task, and lets you filter and sort by them, or export the list to Markdown or JSON.

## Settings

| Setting | Default | Purpose |
|---|---|---|
| `codeTasks.tags` | `TODO, FIXME, BUG, HACK, NOTE, [ ], [x]` | Tags to find |
| `codeTasks.regex` | comment-prefix pattern with `$TAGS` | Match pattern (JavaScript regex). `--` in SQL and `@*` in Razor are always found |
| `codeTasks.caseSensitive` | `true` | Case-sensitive tag matching |
| `codeTasks.include` / `codeTasks.exclude` | `**/*` / build and dependency folders | File globs |
| `codeTasks.scope` | `workspace` | `workspace`, `openFiles`, `currentFile` |
| `codeTasks.groupBy` | `folder` | Default view: `folder`, `project`, `file`, `tag`, `owner`, `flat` |
| `codeTasks.ownerFormats` | `braces, parentheses, at` | Owner styles to read: `{Name}`, `(Name)`, `@Name` |
| `codeTasks.baseBranch` | detected | Branch to compare with, such as `develop`. Detected in repositories without it |
| `codeTasks.myNames` | empty | Your names in tasks, used by My Tasks |
| `codeTasks.labelFormat` | `${message}` | Placeholders: `${message}`, `${owner}`, `${tag}`, `${after}`, `${before}`, `${line}`, `${column}`, `${filename}` |
| `codeTasks.highlight` / `highlightType` / `highlightDelay` | `true` / `tag` / `500` | Editor highlighting |
| `codeTasks.tagStyles` | colors and icons for each tag | `foreground`, `background`, `rulerColor`, `icon` (codicon) |
| `codeTasks.followCursor` | `true` | Select the task on the current line in the tree |
| `codeTasks.azureDevOpsUrl` | empty | Base Azure DevOps project URL (`https://...`) for clickable `AB#1234` work item links |
| `codeTasks.issueUrl` | empty | Base GitHub repository or Azure DevOps URL (`https://...`) for clickable `#1234` links (numeric hex colors inside a task, like `#123456`, are also linked) |
| `codeTasks.showBadge` / `showStatusBar` | `true` | Count of tasks new on this branch |

## Roadmap

See [ROADMAP.md](https://github.com/BenCoden/code-tasks/blob/master/ROADMAP.md) for what is planned.

## Development

```
npm install
npm run typecheck
npm run test:unit
npm run build
```

Press F5 to launch an Extension Development Host. See [docs/publishing.md](docs/publishing.md) for releases.

## Support

Code Tasks is free and open source. If it saves you time, you can [buy me a coffee](https://buymeacoffee.com/bencoden) or [sponsor me on GitHub](https://github.com/sponsors/BenCoden).

## License

MIT
