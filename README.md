# Code Tasks

Find `TODO`, `FIXME`, `BUG`, `HACK`, `NOTE`, and Markdown checkbox comments across your workspace. Browse them in a tree and see them highlighted in the editor.

[Install from the Visual Studio Marketplace](https://marketplace.visualstudio.com/items?itemName=bencoden.code-tasks)

## Features

- **Folder view** in the activity bar: folders, then files, then tasks, with a count on every row. You can also view by project, file, tag, or owner, or as a flat list.
- **Owners**: `TODO {OwnerA}`, `TODO(OwnerA)`, and `TODO @OwnerA` all assign a task to OwnerA. Upper and lower case count as the same person.
- **Priority markers**: `TODO!`, `P1`/`P2`/`P3`, or `[P1]`–`[P3]` mark high-priority tasks and sort them to the top of the tree while Next/Previous navigation still follows file and line order.
- **Solution**: click **Choose Solution...** in the **...** menu to show only the tasks in the projects of a `.sln`, `.slnx`, or `.slnf` file. Works with new-style projects and older ones that list their files.
- **Filter menu**: combine tag, owner, project, file extension, and text. The active filter shows above the tree, and each workspace remembers its filter and view.
- **Hide** a folder or file by hovering over it or right-clicking. Hidden items stay hidden in every view, the counts, and exports until you unhide them. Click **Unhide...** to choose which ones to show again, or **Unhide All** for everything.
- **Right-click a task** to copy its path and line, copy it as Markdown, change its tag, or assign an owner. Changing a tag or owner edits the comment in your file.
- **Follow the cursor**: the tree selects the task on the current line as you move in the editor.
- **Whole comment**: hover over a task to read the comment from the tag to its end, also when it goes on for more lines. It stops at code, at a blank line, and at the next task.
- **Age and author**: hovering also shows who wrote the task and when. **Sort by Oldest** in the **...** menu puts the oldest tasks first and shows this on every row. It uses git blame, and a line that was only indented keeps its age.
- **My Tasks**: one click shows only the tasks assigned to you.
- **Highlights** for each tag in open editors, with overview-ruler marks.
- **Go to Next/Previous Task** and **Export** to Markdown or JSON. Both follow the active filter.
- **New on this branch**: tasks you added since the branch split off, including uncommitted ones, get a green icon and a "new" label. The branch button shows only those, and the activity bar and status bar count only those.
- **Scope**: the whole workspace, open files only, or the current file.

## Settings

| Setting | Default | Purpose |
|---|---|---|
| `codeTasks.tags` | `TODO, FIXME, BUG, HACK, NOTE, [ ], [x]` | Tags to find |
| `codeTasks.regex` | comment-prefix pattern with `$TAGS` | Match pattern (JavaScript regex) |
| `codeTasks.caseSensitive` | `true` | Case-sensitive tag matching |
| `codeTasks.include` / `codeTasks.exclude` | `**/*` / build and dependency folders | File globs |
| `codeTasks.scope` | `workspace` | `workspace`, `openFiles`, `currentFile` |
| `codeTasks.groupBy` | `folder` | Default view: `folder`, `project`, `file`, `tag`, `owner`, `flat` |
| `codeTasks.ownerFormats` | `braces, parentheses, at` | Owner styles to read: `{Name}`, `(Name)`, `@Name` |
| `codeTasks.baseBranch` | detected | Branch to compare with, such as `develop` |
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
