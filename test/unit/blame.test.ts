import * as assert from "node:assert";
import { execFileSync } from "node:child_process";
import * as fs from "node:fs";
import * as os from "node:os";
import * as path from "node:path";
import { blameLines, describeAge, describeAuthorship } from "../../src/blame";
import { TaskRecord } from "../../src/model";
import { buildTree } from "../../src/treeModel";

const DAY = 86400000;

describe("blame", function () {
  let repo = "";

  function commit(author: string, date: string, text: string): void {
    fs.writeFileSync(path.join(repo, "a.cs"), text);
    const env = { ...process.env, GIT_AUTHOR_DATE: date, GIT_COMMITTER_DATE: date, GIT_AUTHOR_NAME: author, GIT_AUTHOR_EMAIL: "a@example.com" };
    execFileSync("git", ["add", "-A"], { cwd: repo });
    execFileSync("git", ["-c", "user.name=OwnerA", "-c", "user.email=a@example.com", "commit", "-m", "By " + author], { cwd: repo, env: env });
  }

  before(function () {
    repo = fs.mkdtempSync(path.join(os.tmpdir(), "code-tasks-blame-"));
    execFileSync("git", ["init"], { cwd: repo });
    commit("OwnerA", "2024-01-02T12:00:00Z", "// TODO old\n");
    commit("OwnerB", "2025-03-04T12:00:00Z", "if (x)\n    // TODO old\n// TODO newer\n");
    fs.appendFileSync(path.join(repo, "a.cs"), "// TODO now\n");
  });

  after(function () {
    fs.rmSync(repo, { recursive: true, force: true });
  });

  it("finds the author and date of each line, also when it was only indented later", async function () {
    const found = await blameLines("git", repo, "a.cs", [
      { line: 1, text: "    // TODO old" }, { line: 2, text: "// TODO newer" }, { line: 3, text: "// TODO now" }
    ]);
    assert.deepStrictEqual(found.get(1), { author: "OwnerA", time: Date.UTC(2024, 0, 2, 12), summary: "By OwnerA" });
    assert.deepStrictEqual(found.get(2), { author: "OwnerB", time: Date.UTC(2025, 2, 4, 12), summary: "By OwnerB" });
    assert.strictEqual(found.get(3)?.time, Infinity);
  });

  it("reads unsaved edits and leaves out lines that moved", async function () {
    const text = "// first\n" + fs.readFileSync(path.join(repo, "a.cs"), "utf8");
    const found = await blameLines("git", repo, "a.cs", [{ line: 2, text: "// TODO old" }, { line: 1, text: "// TODO old" }], text);
    assert.deepStrictEqual(Array.from(found.keys()), [2]);
    assert.strictEqual(found.get(2)?.author, "OwnerA");
  });

  it("finds nothing for a file git doesn't track or without git", async function () {
    fs.writeFileSync(path.join(repo, "new.cs"), "// TODO x\n");
    assert.strictEqual((await blameLines("git", repo, "new.cs", [{ line: 0, text: "// TODO x" }])).size, 0);
    assert.strictEqual((await blameLines("no-such-git", repo, "a.cs", [{ line: 0, text: "x" }], "x")).size, 0);
  });

  it("describes ages", function () {
    const now = Date.UTC(2026, 11, 29);
    const ages = [0.5, 1, 30, 31, 364, 365, 800].map(function (days) { return describeAge(now - days * DAY, now); });
    assert.deepStrictEqual(ages, ["today", "1 day ago", "30 days ago", "1 month ago", "11 months ago", "1 year ago", "2 years ago"]);
    assert.strictEqual(describeAuthorship({ author: "OwnerA", time: now - DAY, summary: "" }, now), "1 day ago by OwnerA");
    assert.strictEqual(describeAuthorship({ author: "Not Committed Yet", time: Infinity, summary: "" }, now), "not committed yet");
  });

  it("sorts the oldest first, then uncommitted, then unknown", function () {
    function task(name: string, time?: number, priority = 0): TaskRecord {
      const written = time === undefined ? undefined : { author: "", time: time, summary: "" };
      return { tag: "TODO", after: name, message: name, before: "", owner: "", priority: priority, line: 0, column: 0, lineText: "", relativePath: name, written: written } as TaskRecord;
    }
    const tasks = [task("unknown"), task("now", Infinity), task("new", 20, 1), task("old", 10)];
    const labels = buildTree(tasks, "flat", "", "oldest").map(function (node) { return node.label; });
    assert.deepStrictEqual(labels, ["old", "new", "now", "unknown"]);
    assert.strictEqual(buildTree(tasks, "flat")[0].label, "new");
  });
});
