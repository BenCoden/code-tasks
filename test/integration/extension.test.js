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

// Outside the workspace but on the same drive, so a folder can be moved there.
function outsideFolder() {
  return fs.mkdtempSync(path.join(vscode.workspace.workspaceFolders[0].uri.fsPath, "..", "outside-"));
}

async function waitForSelection(api, fragment) {
  const deadline = Date.now() + 10000;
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

  it("keeps the search box and the text filter the same", async function () {
    const box = vscode.extensions.getExtension("bencoden.code-tasks").exports.searchBox;
    await vscode.commands.executeCommand("codeTasks.showSearchBox");
    // Only set once the script of the real page has run.
    const deadline = Date.now() + 10000;
    while (box.shownText() === undefined && Date.now() < deadline) {
      await new Promise(function wait(resolve) { setTimeout(resolve, 50); });
    }
    assert.strictEqual(box.shownText(), "");

    await box.receive({ type: "search", text: " b.py " });
    assert.deepStrictEqual((await exportJson()).map(function (r) { return r.file; }), ["b.py"]);
    await vscode.commands.executeCommand("codeTasks.clearFilter");
    assert.strictEqual(box.shownText(), "");
    assert.strictEqual((await exportJson()).length, 3);

    const picks = [
      function (items) { return items.find(function (i) { return i.action === "text"; }); },
      function () { return undefined; }
    ];
    const originalPick = vscode.window.showQuickPick;
    const originalInput = vscode.window.showInputBox;
    vscode.window.showQuickPick = async function pick(items) { return picks.shift()(items); };
    vscode.window.showInputBox = async function input() { return "a.js"; };
    try {
      await vscode.commands.executeCommand("codeTasks.filter");
    } finally {
      vscode.window.showQuickPick = originalPick;
      vscode.window.showInputBox = originalInput;
    }
    assert.strictEqual(box.shownText(), "a.js");
    await vscode.commands.executeCommand("codeTasks.clearFilter");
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

  it("hides the files of selected tasks, but nothing for a group row", async function () {
    const tasks = [{ kind: "task", path: "a.js" }, { kind: "task", path: "a.js" }, { kind: "tag", path: "" }];
    await vscode.commands.executeCommand("codeTasks.hideFile", tasks[0], tasks);
    assert.deepStrictEqual((await exportJson()).map(function (r) { return r.file; }), ["b.py"]);
    await vscode.commands.executeCommand("codeTasks.unhideAll");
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

  it("notices files that another program adds, changes, and deletes", async function () {
    const folder = path.join(vscode.workspace.workspaceFolders[0].uri.fsPath, "watched");
    const file = path.join(folder, "one.js");

    async function waitForText(expected) {
      const deadline = Date.now() + 10000;
      let texts;
      do {
        await new Promise(function wait(resolve) { setTimeout(resolve, 100); });
        texts = (await exportJson()).filter(function (r) { return r.file.startsWith("watched"); }).map(function (r) { return r.text; });
      } while (Date.now() < deadline && JSON.stringify(texts) !== JSON.stringify(expected));
      assert.deepStrictEqual(texts, expected);
    }

    fs.mkdirSync(folder);
    try {
      fs.writeFileSync(file, "// TODO first\n");
      await waitForText(["first"]);
      fs.writeFileSync(file, "// TODO second\n");
      await waitForText(["second"]);
      // The watcher reports a moved folder as one change, without the files in it.
      const away = outsideFolder();
      fs.renameSync(folder, path.join(away, "watched"));
      await waitForText([]);
      fs.writeFileSync(path.join(away, "watched", "one.js"), "// TODO third\n");
      fs.renameSync(path.join(away, "watched"), folder);
      await waitForText(["third"]);
      fs.rmSync(away, { recursive: true });
    } finally {
      fs.rmSync(folder, { recursive: true });
    }
    await waitForText([]);
  });

  it("shows the whole comment in the pop-up, with unsaved edits", async function () {
    const api = vscode.extensions.getExtension("bencoden.code-tasks").exports;
    const file = path.join(vscode.workspace.workspaceFolders[0].uri.fsPath, "comment.cs");
    fs.writeFileSync(file, "int x;\r\n// TODO(OwnerA): one\r\n// two\r\nint y;\r\n");
    try {
      await vscode.commands.executeCommand("codeTasks.refresh");
      assert.strictEqual(await api.popupText("comment.cs", 1), "comment.cs:2\nTODO(OwnerA): one\ntwo");
      const editor = await vscode.window.showTextDocument(vscode.Uri.file(file));
      await editor.edit(function insert(edit) { edit.insert(new vscode.Position(2, 6), "\n// three"); });
      assert.strictEqual(await api.popupText("comment.cs", 1), "comment.cs:2\nTODO(OwnerA): one\ntwo\nthree");
      await vscode.commands.executeCommand("workbench.action.revertAndCloseActiveEditor");
    } finally {
      fs.rmSync(file);
      await vscode.commands.executeCommand("codeTasks.refresh");
    }
  });

  it("finds tasks in SQL and Razor comments", async function () {
    const api = vscode.extensions.getExtension("bencoden.code-tasks").exports;
    const folder = vscode.workspace.workspaceFolders[0].uri.fsPath;
    fs.writeFileSync(path.join(folder, "orders.sql"), "SELECT 1;\n-- TODO(OwnerA): add an index\n-- on the date\n");
    fs.writeFileSync(path.join(folder, "Cart.razor"), "<p>@* TODO: show the total\n      in the cart *@</p>\n");
    try {
      await vscode.commands.executeCommand("codeTasks.refresh");
      const rows = (await exportJson()).map(function (r) { return r.file + ":" + r.line + ":" + r.tag; });
      assert.ok(rows.includes("orders.sql:2:TODO") && rows.includes("Cart.razor:1:TODO"), rows.join());
      assert.strictEqual(await api.popupText("orders.sql", 1), "orders.sql:2\nTODO(OwnerA): add an index\non the date");
      assert.strictEqual(await api.popupText("Cart.razor", 0), "Cart.razor:1\nTODO: show the total\nin the cart");
    } finally {
      fs.rmSync(path.join(folder, "orders.sql"));
      fs.rmSync(path.join(folder, "Cart.razor"));
      await vscode.commands.executeCommand("codeTasks.refresh");
    }
  });

  it("sorts by oldest and back", async function () {
    const before = await exportJson();
    await vscode.commands.executeCommand("codeTasks.sortByOldest");
    assert.strictEqual((await exportJson()).length, before.length);
    await vscode.commands.executeCommand("codeTasks.sortByPriority");
    assert.deepStrictEqual(await exportJson(), before);
  });

  it("keeps the task selected when the order changes", async function () {
    const file = path.join(vscode.workspace.workspaceFolders[0].uri.fsPath, "zz-keep.js");
    fs.writeFileSync(file, "// TODO: keep me selected\n");
    try {
      await vscode.window.showTextDocument(vscode.Uri.file(file));
      await vscode.commands.executeCommand("codeTasks.tree.focus");
      const api = vscode.extensions.getExtension("bencoden.code-tasks").exports;
      assert.ok(await waitForSelection(api, "zz-keep.js"));
      await vscode.commands.executeCommand("codeTasks.sortByOldest");
      assert.ok(await waitForSelection(api, "zz-keep.js"));
      await vscode.commands.executeCommand("codeTasks.sortByPriority");
      assert.ok(await waitForSelection(api, "zz-keep.js"));
    } finally {
      fs.rmSync(file);
      await vscode.commands.executeCommand("workbench.action.closeActiveEditor");
      await vscode.commands.executeCommand("codeTasks.refresh");
    }
  });

  describe("with a solution", function () {
    const folder = function () { return path.join(vscode.workspace.workspaceFolders[0].uri.fsPath, "shop"); };

    function write(name, text) {
      const file = path.join(folder(), name);
      fs.mkdirSync(path.dirname(file), { recursive: true });
      fs.writeFileSync(file, text);
    }

    async function shownFiles() {
      return (await exportJson()).map(function (r) { return r.file; });
    }

    async function waitForFiles(expected) {
      const deadline = Date.now() + 10000;
      let files = await shownFiles();
      while (Date.now() < deadline && JSON.stringify(files) !== JSON.stringify(expected)) {
        await new Promise(function wait(resolve) { setTimeout(resolve, 100); });
        files = await shownFiles();
      }
      assert.deepStrictEqual(files, expected);
    }

    async function choose(name) {
      const original = vscode.window.showQuickPick;
      vscode.window.showQuickPick = async function pick(items) {
        return items.find(function (i) { return i.label.endsWith(name); });
      };
      try {
        await vscode.commands.executeCommand("codeTasks.chooseSolution");
      } finally {
        vscode.window.showQuickPick = original;
      }
    }

    before(async function () {
      write("Shop.sln", 'Project("{FAE04EC0-301F-11D3-BF4B-00C04F79EFBC}") = "Web", "Web\\Web.csproj", "{1}"\r\nEndProject\r\n');
      write("Web/Web.csproj", '<Project Sdk="Microsoft.NET.Sdk" />');
      write("Web/Home.cs", "// TODO page\n");
      write("Old/Old.csproj", '<Project><ItemGroup><Compile Include="Tax.cs" /></ItemGroup></Project>');
      write("Old/Tax.cs", "// TODO tax\n");
      await vscode.commands.executeCommand("codeTasks.refresh");
    });

    after(async function () {
      await choose("All files");
      await vscode.commands.executeCommand("codeTasks.groupByFolder");
      fs.rmSync(folder(), { recursive: true });
      await vscode.commands.executeCommand("codeTasks.refresh");
    });

    it("shows only its tasks, and all of them again after choosing All files", async function () {
      await choose("Shop.sln");
      await waitForFiles(["shop/Web/Home.cs"]);
      await vscode.commands.executeCommand("codeTasks.groupByProject");
      await choose("All files");
      await waitForFiles(["a.js", "a.js", "b.py", "shop/Old/Tax.cs", "shop/Web/Home.cs"]);
    });

    it("notices when a project is added to it", async function () {
      await choose("Shop.sln");
      fs.appendFileSync(path.join(folder(), "Shop.sln"), 'Project("{FAE04EC0-301F-11D3-BF4B-00C04F79EFBC}") = "Old", "Old\\Old.csproj", "{2}"\r\nEndProject\r\n');
      await waitForFiles(["shop/Old/Tax.cs", "shop/Web/Home.cs"]);
    });

    it("notices when a folder with a project is replaced", async function () {
      const outside = outsideFolder();
      const away = path.join(outside, "Old");
      fs.renameSync(path.join(folder(), "Old"), away);
      await waitForFiles(["shop/Web/Home.cs"]);
      fs.writeFileSync(path.join(away, "Old.csproj"), '<Project><ItemGroup><Compile Include="Other.cs" /></ItemGroup></Project>');
      fs.writeFileSync(path.join(away, "Other.cs"), "// TODO other\n");
      fs.renameSync(away, path.join(folder(), "Old"));
      await waitForFiles(["shop/Old/Other.cs", "shop/Web/Home.cs"]);
      fs.rmSync(outside, { recursive: true });
    });
  });
});
