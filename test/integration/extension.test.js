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
    await vscode.commands.executeCommand("codeTasks.clearFilter");
    await vscode.commands.executeCommand("codeTasks.unhideAll");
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

  it("filters by extension from the menu, applies it to export, and clears it", async function () {
    const picks = [
      function (items) { return items.find(function (i) { return i.action === "extensions"; }); },
      function (items) { return items.filter(function (i) { return i.key === ".py"; }); },
      function () { return undefined; }
    ];
    const original = vscode.window.showQuickPick;
    vscode.window.showQuickPick = async function pick(items) { return picks.shift()(items); };
    try {
      await vscode.commands.executeCommand("codeTasks.filter");
    } finally {
      vscode.window.showQuickPick = original;
    }
    assert.strictEqual(picks.length, 0);
    assert.deepStrictEqual((await exportJson()).map(function (r) { return r.file; }), ["b.py"]);
    await vscode.commands.executeCommand("codeTasks.clearFilter");
    assert.strictEqual((await exportJson()).length, 3);
  });

  it("hides a file, keeps it hidden after a refresh, and unhides all", async function () {
    await vscode.commands.executeCommand("codeTasks.hide", { kind: "file", path: "a.js" });
    await vscode.commands.executeCommand("codeTasks.refresh");
    assert.deepStrictEqual((await exportJson()).map(function (r) { return r.file; }), ["b.py"]);
    await vscode.commands.executeCommand("codeTasks.unhideAll");
    assert.strictEqual((await exportJson()).length, 3);
  });

  it("opens the tasks view and switches between every view", async function () {
    await vscode.commands.executeCommand("codeTasks.tree.focus");
    for (const name of ["groupByFile", "groupByTag", "groupByOwner", "flat", "groupByFolder"]) {
      await vscode.commands.executeCommand("codeTasks." + name);
    }
  });
});
