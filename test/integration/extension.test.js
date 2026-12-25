const assert = require("node:assert");
const vscode = require("vscode");

async function exportJson() {
  const original = vscode.window.showQuickPick;
  vscode.window.showQuickPick = async function pick() { return "JSON"; };
  try {
    await vscode.commands.executeCommand("codeTasks.export");
  } finally {
    vscode.window.showQuickPick = original;
  }
  return JSON.parse(vscode.window.activeTextEditor.document.getText());
}

describe("extension", function () {
  before(async function () {
    await vscode.extensions.getExtension("bencoden.code-tasks").activate();
    await vscode.commands.executeCommand("codeTasks.refresh");
  });

  it("finds tasks across the workspace", async function () {
    const rows = await exportJson();
    assert.deepStrictEqual(rows.map(function (r) { return r.file + ":" + r.line + ":" + r.tag; }),
      ["a.js:1:TODO", "a.js:3:FIXME", "b.py:1:BUG"]);
  });

  it("jumps to the next task", async function () {
    const file = vscode.Uri.joinPath(vscode.workspace.workspaceFolders[0].uri, "a.js");
    const start = new vscode.Range(0, 0, 0, 0);
    await vscode.window.showTextDocument(file, { selection: start });
    await vscode.commands.executeCommand("codeTasks.next");
    assert.strictEqual(vscode.window.activeTextEditor.selection.active.line, 2);
  });

  it("opens the tasks view and switches grouping", async function () {
    await vscode.commands.executeCommand("codeTasks.tree.focus");
    await vscode.commands.executeCommand("codeTasks.groupByTag");
    assert.strictEqual(vscode.workspace.getConfiguration("codeTasks").get("groupBy"), "tag");
    await vscode.commands.executeCommand("codeTasks.groupByFile");
  });
});
