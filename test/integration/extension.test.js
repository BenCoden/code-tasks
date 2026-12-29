const assert = require("node:assert");
const fs = require("node:fs");
const os = require("node:os");
const path = require("node:path");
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

async function changeTag(uri, line, lineText) {
  const original = vscode.window.showQuickPick;
  vscode.window.showQuickPick = async function pick() { return "BUG"; };
  try {
    await vscode.commands.executeCommand("codeTasks.changeTag", { kind: "task", task: { tag: "TODO", uri: uri, line: line, column: 3, lineText: lineText } });
  } finally {
    vscode.window.showQuickPick = original;
  }
}

async function assignOwner(uri, line, lineText) {
  const original = vscode.window.showQuickPick;
  vscode.window.showQuickPick = async function pick() { return { action: "pick", ownerValue: "OwnerB" }; };
  try {
    const task = { tag: "TODO", owner: "", after: "", uri: uri, line: line, column: 3, lineText: lineText };
    await vscode.commands.executeCommand("codeTasks.assignOwner", { kind: "task", task: task });
  } finally {
    vscode.window.showQuickPick = original;
  }
}

function tempFile(name, text) {
  const file = path.join(fs.mkdtempSync(path.join(os.tmpdir(), "code-tasks-")), name);
  fs.writeFileSync(file, text);
  return file;
}

async function waitForSelection(api, fragment) {
  const deadline = Date.now() + 2000;
  while (Date.now() < deadline) {
    if (api.selectedTaskIds().some(function matches(id) { return id.includes(fragment); })) {
      return true;
    }
    await new Promise(function wait(resolve) { setTimeout(resolve, 50); });
  }
  return false;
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

  it("copies several tasks", async function () {
    const node = { kind: "task", task: { tag: "TODO", message: "msg", owner: "OwnerA", relativePath: "a.js", line: 0 } };
    await vscode.commands.executeCommand("codeTasks.copyLink", node, [node, node]);
    assert.strictEqual(await vscode.env.clipboard.readText(), "a.js:1\na.js:1");
  });

  it("changes a tag and saves a file that had no other edits", async function () {
    const file = tempFile("clean.js", "// TODO x\n");
    await changeTag(vscode.Uri.file(file), 0, "// TODO x");
    assert.strictEqual(fs.readFileSync(file, "utf8"), "// BUG x\n");
  });

  it("does not save other unsaved edits when changing a tag", async function () {
    const file = tempFile("dirty.js", "// TODO x\n");
    const document = await vscode.workspace.openTextDocument(file);
    const edit = new vscode.WorkspaceEdit();
    edit.insert(document.uri, new vscode.Position(1, 0), "half finished");
    await vscode.workspace.applyEdit(edit);
    await changeTag(document.uri, 0, "// TODO x");
    assert.strictEqual(document.getText(), "// BUG x\nhalf finished");
    assert.strictEqual(fs.readFileSync(file, "utf8"), "// TODO x\n");
  });

  it("does not change the tag of a different task that moved onto the line", async function () {
    const file = tempFile("moved-tag.js", "// TODO alpha\n// TODO beta\n");
    const document = await vscode.workspace.openTextDocument(file);
    const edit = new vscode.WorkspaceEdit();
    edit.insert(document.uri, new vscode.Position(0, 0), "// new line\n");
    await vscode.workspace.applyEdit(edit);
    await changeTag(document.uri, 1, "// TODO beta");
    assert.strictEqual(document.getText(), "// new line\n// TODO alpha\n// TODO beta\n");
  });

  it("leaves the file alone when the task's line is gone", async function () {
    const file = tempFile("short.js", "x");
    await changeTag(vscode.Uri.file(file), 9, "// TODO x");
    assert.strictEqual(fs.readFileSync(file, "utf8"), "x");
  });

  it("assigns an owner and saves a file that had no other edits", async function () {
    const file = tempFile("owner.js", "// TODO x\n");
    await assignOwner(vscode.Uri.file(file), 0, "// TODO x");
    assert.strictEqual(fs.readFileSync(file, "utf8"), "// TODO {OwnerB} x\n");
  });

  it("does not assign an owner to a different task that moved onto the line", async function () {
    const file = tempFile("moved.js", "// TODO alpha\n// TODO beta\n");
    const document = await vscode.workspace.openTextDocument(file);
    const edit = new vscode.WorkspaceEdit();
    edit.insert(document.uri, new vscode.Position(0, 0), "// new line\n");
    await vscode.workspace.applyEdit(edit);
    await assignOwner(document.uri, 1, "// TODO beta");
    assert.strictEqual(document.getText(), "// new line\n// TODO alpha\n// TODO beta\n");
  });

  it("opens the tasks view and switches between every view", async function () {
    await vscode.commands.executeCommand("codeTasks.tree.focus");
    for (const name of ["groupByFile", "groupByTag", "groupByOwner", "flat", "groupByFolder"]) {
      await vscode.commands.executeCommand("codeTasks." + name);
    }
  });

  it("highlights the matching task as the cursor moves", async function () {
    const api = await vscode.extensions.getExtension("bencoden.code-tasks").activate();
    await vscode.commands.executeCommand("codeTasks.tree.focus");
    const file = vscode.Uri.joinPath(vscode.workspace.workspaceFolders[0].uri, "a.js");
    await vscode.window.showTextDocument(file, { selection: new vscode.Range(0, 0, 0, 0) });
    assert.ok(await waitForSelection(api, "a.js|0|"));

    const editor = vscode.window.activeTextEditor;
    editor.selection = new vscode.Selection(2, 0, 2, 0);
    assert.ok(await waitForSelection(api, "a.js|2|"));
  });

  it("navigates Next and Previous in file and line order even when a task has priority", async function () {
    const folder = vscode.workspace.workspaceFolders[0].uri;
    const file = vscode.Uri.joinPath(folder, "priority-nav.js");
    fs.writeFileSync(
      file.fsPath,
      ["// TODO first", "// TODO second", "// TODO! third", "// TODO fourth"].join("\n") + "\n"
    );
    try {
      await vscode.commands.executeCommand("codeTasks.refresh");
      const deadline = Date.now() + 3000;
      while (Date.now() < deadline) {
        const rows = await exportJson();
        if (rows.some(function hasFile(r) { return r.file === "priority-nav.js"; })) {
          break;
        }
        await new Promise(function wait(resolve) { setTimeout(resolve, 50); });
      }
      await vscode.window.showTextDocument(file, { selection: new vscode.Range(0, 0, 0, 0) });

      await vscode.commands.executeCommand("codeTasks.next");
      assert.strictEqual(vscode.window.activeTextEditor.selection.active.line, 1);

      await vscode.commands.executeCommand("codeTasks.next");
      assert.strictEqual(vscode.window.activeTextEditor.selection.active.line, 2);

      await vscode.commands.executeCommand("codeTasks.next");
      assert.strictEqual(vscode.window.activeTextEditor.selection.active.line, 3);

      await vscode.commands.executeCommand("codeTasks.previous");
      assert.strictEqual(vscode.window.activeTextEditor.selection.active.line, 2);

      await vscode.commands.executeCommand("codeTasks.previous");
      assert.strictEqual(vscode.window.activeTextEditor.selection.active.line, 1);
    } finally {
      if (fs.existsSync(file.fsPath)) {
        fs.unlinkSync(file.fsPath);
      }
      await vscode.commands.executeCommand("codeTasks.refresh");
    }
  });
});
