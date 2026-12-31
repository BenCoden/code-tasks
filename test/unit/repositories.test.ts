import * as assert from "node:assert";
import { execFileSync } from "node:child_process";
import { existsSync, mkdirSync, mkdtempSync, readFileSync, writeFileSync } from "node:fs";
import { rm } from "node:fs/promises";
import { tmpdir } from "node:os";
import { dirname, join, relative } from "node:path";
import { isAdded } from "../../src/branch";
import { describeBases, readRepositories, Repository, repositoryOf } from "../../src/repositories";

function comparedWith(...bases: string[]): Repository[] {
  return bases.map(function (base) {
    return { folder: base, baseBranch: "", changes: { base: base, lines: new Map(), untracked: new Set<string>() } };
  });
}

describe("base branch names", function () {
  it("names each base once and counts the rest after three", function () {
    assert.strictEqual(describeBases([]), undefined);
    assert.strictEqual(describeBases([{ folder: "a", baseBranch: "" }]), undefined);
    assert.strictEqual(describeBases(comparedWith("main", "main")), "main");
    assert.strictEqual(describeBases(comparedWith("develop", "main", "develop", "trunk")), "develop, main, trunk");
    assert.strictEqual(describeBases(comparedWith("a", "b", "c", "d", "e")), "a, b, c and 2 more");
  });
});

describe("several repositories", function () {
  this.timeout(60000);
  let root = "";

  function git(folder: string, ...args: string[]): void {
    execFileSync("git", ["-c", "user.name=t", "-c", "user.email=t@t", "-c", "commit.gpgsign=false", "-c", "protocol.file.allow=always", ...args],
      { cwd: join(root, folder), stdio: "ignore" });
  }

  function write(path: string, text: string): void {
    mkdirSync(dirname(join(root, path)), { recursive: true });
    writeFileSync(join(root, path), text);
  }

  function commit(folder: string): void {
    git(folder, "add", "-A");
    git(folder, "commit", "-m", "x");
  }

  // A repository with an old task on its base branch and a new one on a feature branch.
  function create(folder: string, base: string): void {
    write(join(folder, "src/order.cs"), "// TODO old\n");
    git(folder, "init");
    git(folder, "checkout", "-b", base);
    commit(folder);
    git(folder, "checkout", "-b", "feature/x");
    write(join(folder, "src/order.cs"), "// TODO old\n// TODO new\n");
    commit(folder);
  }

  // Lists "base: new lines" for a file, read the way the extension does.
  async function check(path: string, workspaceFolder = "", baseBranch = ""): Promise<string> {
    const file = join(root, path);
    const folder = await repositoryOf(dirname(file), join(root, workspaceFolder), new Map());
    const repository: Repository = { folder: folder, baseBranch: baseBranch };
    await readRepositories([repository], "git");
    const changes = repository.changes;
    if (!changes) {
      return "no repository";
    }
    const added: string[] = [];
    for (const [line, text] of readFileSync(file, "utf8").split(/\r?\n/).entries()) {
      if (text.length > 0 && isAdded(changes, relative(folder, file), line, text)) {
        added.push(text.replace("// TODO ", ""));
      }
    }
    return changes.base + ": " + added.join(", ");
  }

  beforeEach(function () {
    root = mkdtempSync(join(tmpdir(), "code-tasks-"));
  });

  // On Windows a git that is still ending keeps its folder in use. Only rm tries again then, rmSync doesn't.
  afterEach(async function () {
    await rm(root, { recursive: true, force: true, maxRetries: 10 });
  });

  it("compares each file inside its own repository", async function () {
    create("orders", "develop");
    create("group/invoices", "main");
    write("group/invoices/src/draft.cs", "// TODO untracked\r\n");
    write("loose.cs", "// TODO loose\n");
    assert.strictEqual(await check("orders/src/order.cs"), "develop: new");
    assert.strictEqual(await check("group/invoices/src/order.cs"), "main: new");
    assert.strictEqual(await check("group/invoices/src/draft.cs"), "main: untracked");
    assert.strictEqual(await check("loose.cs"), "no repository");
  });

  it("uses the configured branch only where it exists", async function () {
    create("orders", "develop");
    git("orders", "branch", "release", "HEAD");
    create("invoices", "main");
    assert.strictEqual(await check("orders/src/order.cs", "", "release"), "release: ");
    assert.strictEqual(await check("invoices/src/order.cs", "", "release"), "main: new");
  });

  it("doesn't count the files of a nested repository as untracked in the outer one", async function () {
    create("", "main");
    create("invoices", "develop");
    assert.strictEqual(await check("src/order.cs"), "main: new");
    assert.strictEqual(await check("invoices/src/order.cs"), "develop: new");
    git("invoices", "checkout", "develop");
    assert.strictEqual(await check("invoices/src/order.cs"), "the last commit: ");
  });

  it("works for submodules and worktrees", async function () {
    create("library", "main");
    git("library", "checkout", "main");
    create("shop", "develop");
    git("shop", "submodule", "add", join(root, "library"), "library");
    commit("shop");
    git("shop", "worktree", "add", "-b", "hotfix", "trees/hotfix", "develop");
    write("shop/library/src/order.cs", "// TODO old\n// TODO in submodule\n");
    write("shop/trees/hotfix/src/order.cs", "// TODO old\n// TODO in worktree\n");
    assert.strictEqual(existsSync(join(root, "shop/library/.git/HEAD")), false);
    assert.match(await check("shop/library/src/order.cs", "shop"), /^origin\/(main|feature\/x): in submodule$/);
    assert.strictEqual(await check("shop/trees/hotfix/src/order.cs", "shop"), "develop: in worktree");
    assert.strictEqual(await check("shop/src/order.cs", "shop"), "develop: new");
  });

  it("works when the workspace folder is inside a repository and holds another", async function () {
    create("", "main");
    create("src/invoices", "develop");
    assert.strictEqual(await check("src/order.cs", "src"), "main: new");
    assert.strictEqual(await check("src/invoices/src/order.cs", "src"), "develop: new");
  });

  it("doesn't look above the workspace folder and checks each folder once", async function () {
    create("", "main");
    mkdirSync(join(root, "src/a/b"), { recursive: true });
    const known = new Map<string, Promise<string>>();
    const top = join(root, "src");
    const first = repositoryOf(join(top, "a", "b"), top, known);
    assert.strictEqual(await first, top);
    assert.strictEqual(repositoryOf(join(top, "a", "b"), top, known), first);
    assert.deepStrictEqual(Array.from(known.keys()), [join(top, "a", "b"), join(top, "a"), top]);
  });

  it("reads more repositories than it reads at once", async function () {
    const repositories: Repository[] = [];
    for (let i = 0; i < 9; i++) {
      create("r" + i, i % 2 === 0 ? "main" : "develop");
      repositories.push({ folder: join(root, "r" + i), baseBranch: "" });
    }
    await readRepositories(repositories, "git");
    assert.ok(repositories.every(function (repository) { return repository.changes !== undefined; }));
    assert.strictEqual(describeBases(repositories), "main, develop");
  });
});
