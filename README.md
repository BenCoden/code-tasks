# Code Tasks

Find `TODO`, `FIXME`, `BUG`, `HACK`, `NOTE`, and Markdown checkbox comments across your workspace. Browse them in a tree and see them highlighted in the editor.

[Install from the Visual Studio Marketplace](https://marketplace.visualstudio.com/items?itemName=bencoden.code-tasks)

## Features

- **Tasks tree** in the activity bar. You can group it by file or by tag, or show a flat list. Click an item to jump to its line.
- **Highlights** for each tag in open editors, with overview-ruler marks.
- **Filter** the tree by tag, text, or path.
- **Go to Next/Previous Task** commands.
- **Export** the task list to Markdown or JSON.
- **Counts** on the activity-bar badge and in the status bar.
- **Scope**: the whole workspace, open files only, or the current file.

## Settings

| Setting | Default | Purpose |
|---|---|---|
| `codeTasks.tags` | `TODO, FIXME, BUG, HACK, NOTE, [ ], [x]` | Tags to find |
| `codeTasks.regex` | comment-prefix pattern with `$TAGS` | Match pattern (JavaScript regex) |
| `codeTasks.caseSensitive` | `true` | Case-sensitive tag matching |
| `codeTasks.include` / `codeTasks.exclude` | `**/*` / build and dependency folders | File globs |
| `codeTasks.scope` | `workspace` | `workspace`, `openFiles`, `currentFile` |
| `codeTasks.groupBy` | `file` | `file`, `tag`, `flat` |
| `codeTasks.labelFormat` | `${tag} ${after}` | Placeholders: `${tag}`, `${after}`, `${before}`, `${line}`, `${column}`, `${filename}` |
| `codeTasks.highlight` / `highlightType` / `highlightDelay` | `true` / `tag` / `500` | Editor highlighting |
| `codeTasks.tagStyles` | colors and icons for each tag | `foreground`, `background`, `rulerColor`, `icon` (codicon) |
| `codeTasks.showBadge` / `showStatusBar` | `true` | Counts |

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
