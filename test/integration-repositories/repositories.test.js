const assert = require("node:assert");
const { execFileSync } = require("node:child_process");
const fs = require("node:fs");
const path = require("node:path");
const vscode = require("vscode");

// The workspace is made by create.mjs.
describe("a folder with several repositories", function () {
  const workspace = vscode.workspace.workspaceFolders[0].uri.fsPath;

  async function newTasks() {
    const original = vscode.window.showQuickPick;
    vscode.window.showQuickPick = async function pick() { return "JSON"; };
    try {
      await vscode.commands.executeCommand("codeTasks.export");
    } finally {
      vscode.window.showQuickPick = original;
    }
    return JSON.parse(vscode.window.activeTextEditor.document.getText()).map(function (r) { return r.file + ":" + r.text; });
  }

  async function waitForNew(expected) {
    const deadline = Date.now() + 15000;
    let found = await newTasks();
    while (Date.now() < deadline && JSON.stringify(found) !== JSON.stringify(expected)) {
      await new Promise(function wait(resolve) { setTimeout(resolve, 200); });
      found = await newTasks();
    }
    assert.deepStrictEqual(found, expected);
  }

  // Changes which tasks are new without changing a file.
  function moveMain(folder) {
    execFileSync("git", ["branch", "-f", "main", "HEAD"], { cwd: path.join(workspace, folder), stdio: "ignore" });
  }

  before(async function () {
    await vscode.extensions.getExtension("bencoden.code-tasks").activate();
    await vscode.commands.executeCommand("codeTasks.refresh");
    await vscode.commands.executeCommand("codeTasks.branchOnly");
  });

  after(function () {
    try {
      fs.rmSync(path.dirname(workspace), { recursive: true, force: true, maxRetries: 5 });
    } catch {
      // Windows can refuse while the folder is open in VS Code. It is a temporary folder.
    }
  });

  it("finds the new tasks of each, and notices a moved branch, also in a submodule", async function () {
    this.timeout(60000);
    await waitForNew(["invoices/order.js:new", "shop/library/order.js:new", "shop/order.js:new"]);
    moveMain("invoices");
    await waitForNew(["shop/library/order.js:new", "shop/order.js:new"]);
    moveMain("shop/library");
    await waitForNew(["shop/order.js:new"]);
  });
});
