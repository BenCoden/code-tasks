# Publishing to the VS Code Marketplace

Status: published as a pre-release at https://marketplace.visualstudio.com/items?itemName=bencoden.code-tasks. CI runs the unit tests and an integration test inside VS Code on every push.

## 1. Local Test (before anything else)

1. Download the `code-tasks-vsix` artifact from the latest CI run and unzip it.
2. `code --install-extension code-tasks.vsix`
3. Open a folder with `// TODO` comments and click the Code Tasks icon in the activity bar.
4. Pass = tasks appear in the tree, clicking one jumps to the line, and tags are highlighted.

## 2. Publisher (already exists)

1. Sign in at https://marketplace.visualstudio.com/manage/publishers with your Microsoft account.
2. Create publisher:
   - ID: `bencoden` (must match `publisher` in package.json)
   - Name: your display name

## 3. Create the Trusted Publishing Policy

On the `bencoden` publisher, open Trusted Publishing, expand Create, and enter:

| Field | Value |
|--|--|
| Policy name | `Release workflow` |
| Repository owner | `BenCoden` |
| Repository | `code-tasks` |
| Workflow | `publish.yml` |
| Environment | leave empty |

The policy for this repo is already created and active.

## 4. Publish

GitHub → Actions → Publish → Run workflow. Leave "Publish as a pre-release" checked for the first release.

Reference: https://code.visualstudio.com/api/working-with-extensions/publishing-extension
