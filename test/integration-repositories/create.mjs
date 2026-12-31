import { execFileSync } from "node:child_process";
import { appendFileSync, mkdirSync, mkdtempSync, realpathSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";

// Makes a folder with several repositories. They have to exist before VS Code starts,
// because its watcher can miss changes in folders that were just added.
export function createRepositories() {
  const root = realpathSync.native(mkdtempSync(join(tmpdir(), "code-tasks-")));
  const workspace = join(root, "workspace");

  function git(folder, ...args) {
    execFileSync("git", ["-c", "user.name=t", "-c", "user.email=t@t", "-c", "commit.gpgsign=false", "-c", "protocol.file.allow=always", ...args],
      { cwd: folder, stdio: "ignore" });
  }

  function create(folder, base) {
    mkdirSync(folder, { recursive: true });
    writeFileSync(join(folder, "order.js"), "// TODO old\n");
    git(folder, "init");
    git(folder, "checkout", "-b", base);
    git(folder, "add", "-A");
    git(folder, "commit", "-m", "old");
  }

  function addTask(folder) {
    git(folder, "checkout", "-b", "feature/x");
    appendFileSync(join(folder, "order.js"), "// TODO new\n");
    git(folder, "commit", "-a", "-m", "new");
  }

  create(join(root, "library"), "main");
  create(join(workspace, "invoices"), "main");
  create(join(workspace, "shop"), "develop");
  git(join(workspace, "shop"), "submodule", "add", join(root, "library"), "library");
  git(join(workspace, "shop"), "commit", "-m", "library");
  addTask(join(workspace, "invoices"));
  addTask(join(workspace, "shop"));
  addTask(join(workspace, "shop", "library"));
  return workspace;
}
