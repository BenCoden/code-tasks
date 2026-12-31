import * as assert from "node:assert";
import { execFileSync } from "node:child_process";
import { existsSync, mkdirSync, mkdtempSync, rmSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { BranchChanges, isAdded, isBranchFile, parseAddedLines, readBranchChanges } from "../../src/branch";

describe("diff parsing", function () {
  it("reads added lines and ignores moved or re-indented ones", function () {
    const diff = [
      "diff --git a/x y.cs b/x y.cs", "--- a/x y.cs\t", "+++ b/x y.cs\t",
      "@@ -2 +1,0 @@", "-// TODO moved",
      "@@ -5,0 +5,3 @@ class A", "+// TODO new", "+  // TODO moved\r", "+++ counter",
      "diff --git a/gone.cs b/gone.cs", "--- a/gone.cs", "+++ /dev/null", "@@ -1 +0,0 @@", "-bye"
    ].join("\n");
    const lines = parseAddedLines(diff).lines;
    assert.deepStrictEqual(Array.from(lines.keys()), ["x y.cs"]);
    assert.deepStrictEqual(Array.from(lines.get("x y.cs") || []), [[4, "// TODO new"], [6, "++ counter"]]);
  });
});

describe("branch files", function () {
  it("notices commits and branch switches, also in submodules and worktrees", function () {
    for (const path of ["HEAD", "packed-refs", "refs/heads/feature/x", "refs\\heads\\main", "modules/libs/pay/HEAD",
      "modules\\pay\\refs\\heads\\main", "modules/pay/modules/tax/packed-refs", "worktrees/hotfix/HEAD"]) {
      assert.strictEqual(isBranchFile(path), true, path);
    }
    for (const path of ["index", "FETCH_HEAD", "HEAD.lock", "objects/ab/HEAD", "modules/pay/index", "worktrees/hotfix/index"]) {
      assert.strictEqual(isBranchFile(path), false, path);
    }
  });
});

describe("branch changes", function () {
  this.timeout(30000);
  let repo = "";

  function git(...args: string[]): void {
    execFileSync("git", ["-c", "user.name=t", "-c", "user.email=t@t", "-c", "commit.gpgsign=false", ...args], { cwd: repo, stdio: "ignore" });
  }

  function commit(path: string, text: string): void {
    writeFileSync(join(repo, path), text);
    git("add", "-A");
    git("commit", "-m", path);
  }

  async function read(base = "", folder = repo): Promise<BranchChanges> {
    const changes = await readBranchChanges(folder, base, "git");
    assert.ok(changes);
    return changes;
  }

  before(function () {
    repo = mkdtempSync(join(tmpdir(), "code-tasks-"));
    git("init");
    git("checkout", "-b", "main");
    mkdirSync(join(repo, "src"));
    commit("src/a.cs", "// TODO old\n");
    git("checkout", "-b", "develop");
    commit("src/dev.cs", "// TODO from develop\n");
    git("checkout", "-b", "feature/x");
    commit("src/a.cs", "// TODO old\n// TODO committed\n");
    writeFileSync(join(repo, "src/a.cs"), "// TODO old\n// TODO committed\n// TODO unsaved\n");
    writeFileSync(join(repo, "src/new.cs"), "// TODO untracked\n");
  });

  after(function () {
    rmSync(repo, { recursive: true, force: true, maxRetries: 5 });
  });

  it("compares with the nearest main branch, including uncommitted and untracked work", async function () {
    const changes = await read();
    assert.strictEqual(changes.base, "develop");
    assert.strictEqual(isAdded(changes, "src/a.cs", 0, "// TODO old"), false);
    assert.strictEqual(isAdded(changes, "src/a.cs", 1, "// TODO committed"), true);
    assert.strictEqual(isAdded(changes, "src\\a.cs", 2, "// TODO unsaved"), true);
    assert.strictEqual(isAdded(changes, "src/new.cs", 0, "// TODO untracked"), true);
    assert.strictEqual(isAdded(changes, "src/dev.cs", 0, "// TODO from develop"), false);
  });

  it("uses the configured branch", async function () {
    const changes = await read("main");
    assert.strictEqual(isAdded(changes, "src/dev.cs", 0, "// TODO from develop"), true);
    assert.strictEqual((await read("missing")).base, "develop");
  });

  it("works when a subfolder of the repository is open", async function () {
    assert.strictEqual(isAdded(await read("", join(repo, "src")), "a.cs", 1, "// TODO committed"), true);
  });

  it("finds the base again after a branch moved", async function () {
    assert.strictEqual((await read()).base, "develop");
    git("branch", "trunk");
    assert.strictEqual((await read()).base, "trunk");
    git("branch", "-D", "trunk");
    assert.strictEqual((await read()).base, "develop");
  });

  it("doesn't start a file monitor", async function () {
    const marker = join(repo, ".git/monitor-ran");
    writeFileSync(join(repo, ".git/monitor.sh"), "#!/bin/sh\necho ran > .git/monitor-ran\n", { mode: 0o755 });
    git("config", "core.fsmonitor", ".git/monitor.sh");
    try {
      git("status");
      if (process.platform === "win32" && !existsSync(marker)) {
        this.skip();  // the script can't run here
      }
      assert.ok(existsSync(marker), "plain git runs the script");
      rmSync(marker);
      await read();
      assert.strictEqual(existsSync(marker), false);
    } finally {
      git("config", "--unset", "core.fsmonitor");
    }
  });

  it("returns nothing outside a repository or without git", async function () {
    assert.strictEqual(await readBranchChanges(tmpdir(), "", "git"), undefined);
    assert.strictEqual(await readBranchChanges(repo, "", "no-such-git"), undefined);
  });
});
