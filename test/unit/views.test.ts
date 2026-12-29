import * as assert from "node:assert";
import { applyFilter, describeFilter, emptyFilter, extensionOf, facetValues } from "../../src/filter";
import { addHidden, HiddenEntry, removeHidden, withoutHidden } from "../../src/hidden";
import { TaskRecord } from "../../src/model";
import { OwnerFormat, parseOwner } from "../../src/owner";
import { parseText } from "../../src/parser";
import { buildParentMap, buildTree, findTaskNode, ModelNode } from "../../src/treeModel";

const formats: OwnerFormat[] = ["braces", "parentheses", "at"];

function records(path: string, text: string): TaskRecord[] {
  const options = { tags: ["TODO", "BUG"], regex: "//\\s*($TAGS)", caseSensitive: true, ownerFormats: formats };
  const result: TaskRecord[] = [];
  for (const match of parseText(text, options)) {
    result.push({ ...match, relativePath: path });
  }
  return result;
}

function outline(nodes: ModelNode<TaskRecord>[], indent = ""): string[] {
  const lines: string[] = [];
  for (const node of nodes) {
    lines.push(indent + node.label + (node.kind === "task" ? "" : " " + node.count));
    lines.push(...outline(node.children, indent + "  "));
  }
  return lines;
}

const tasks: TaskRecord[] = [
  ...records("src/Web/Controls/Card.cs", "// TODO {OwnerB} bind data\n// BUG {ownerb}: fix form"),
  ...records("src/Web/Controls/Header.cs", "// TODO {OWNERC} - Some additional"),
  ...records("src/Web/App.cs", "// TODO no owner"),
  ...records("Program.cs", "// TODO @OwnerA tighten"),
  ...records("db/init.sql", "// TODO(OwnerD): index")
];

describe("owners", function () {
  it("reads all three formats and removes separators", function () {
    assert.deepStrictEqual(parseOwner("{OWNERC}: This", formats), { owner: "OWNERC", message: "This" });
    assert.deepStrictEqual(parseOwner("(OwnerD) - this", formats), { owner: "OwnerD", message: "this" });
    assert.deepStrictEqual(parseOwner("@OwnerA we", formats), { owner: "OwnerA", message: "we" });
    assert.deepStrictEqual(parseOwner("{Owner One} x", formats), { owner: "Owner One", message: "x" });
  });

  it("leaves ordinary text alone", function () {
    for (const text of ["{0} is wrong", "(see the other file) x", "fix {OwnerB}", ""]) {
      assert.deepStrictEqual(parseOwner(text, formats), { owner: "", message: text });
    }
  });

  it("only reads enabled formats", function () {
    assert.strictEqual(parseOwner("(optional) x", ["braces"]).owner, "");
  });
});

describe("tree", function () {
  it("nests folders, joins single-child folders, and counts tasks", function () {
    assert.deepStrictEqual(outline(buildTree(tasks, "folder", "MyApp")), [
      "db 1", "  init.sql 1", "    index",
      "src/Web 4",
      "  Controls 3",
      "    Card.cs 2", "      bind data", "      fix form",
      "    Header.cs 1", "      Some additional",
      "  App.cs 1", "    no owner",
      "MyApp 1", "  Program.cs 1", "    tighten"
    ]);
  });

  it("groups owners without case and puts unassigned last", function () {
    const groups = buildTree(tasks, "owner").map(function (n) { return n.label + " " + n.count; });
    assert.deepStrictEqual(groups, ["OwnerA 1", "OwnerB 2", "OWNERC 1", "OwnerD 1", "Unassigned 1"]);
  });

  it("gives every node a unique id", function () {
    for (const mode of ["folder", "file", "tag", "owner", "flat"] as const) {
      const ids: string[] = [];
      const collect = function (nodes: ModelNode<TaskRecord>[]): void {
        for (const node of nodes) { ids.push(node.id); collect(node.children); }
      };
      collect(buildTree(tasks, mode));
      assert.strictEqual(new Set(ids).size, ids.length, mode);
    }
  });

  it("finds a task node by path and line and maps parents", function () {
    for (const mode of ["folder", "file", "tag", "owner", "flat"] as const) {
      const tree = buildTree(tasks, mode);
      const parents = buildParentMap(tree);
      const found = findTaskNode(tree, "src/Web/Controls/Card.cs", 1);
      assert.ok(found, mode);
      assert.strictEqual(found.task?.tag, "BUG");
      assert.strictEqual(parents.has(found.id), true, mode);
      assert.strictEqual(findTaskNode(tree, "src/Web/Controls/Card.cs", 99), undefined);
    }
  });
});

describe("filter", function () {
  it("combines facets, text, and my tasks", function () {
    const base = emptyFilter();
    assert.strictEqual(applyFilter(tasks, base, []).length, 6);
    assert.strictEqual(applyFilter(tasks, { ...base, tags: ["TODO"], owners: ["ownerb"] }, []).length, 1);
    assert.strictEqual(applyFilter(tasks, { ...base, extensions: [".sql"] }, []).length, 1);
    assert.strictEqual(applyFilter(tasks, { ...base, owners: [""] }, []).length, 1);
    assert.strictEqual(applyFilter(tasks, { ...base, mine: true }, ["OWNERB"]).length, 2);
    assert.strictEqual(applyFilter(tasks, { ...base, text: "CONTROLS" }, []).length, 3);
  });

  it("counts values using the other filters and keeps selected ones", function () {
    const filter = { ...emptyFilter(), tags: ["BUG"], extensions: [".sql"] };
    const values = facetValues(tasks, "extensions", filter, []);
    assert.deepStrictEqual(values, [
      { key: ".cs", label: ".cs", count: 1 }, { key: ".sql", label: ".sql", count: 0 }
    ]);
  });

  it("describes the active filter", function () {
    const filter = { ...emptyFilter(), tags: ["TODO"], owners: ["ownerb"], extensions: [".cs"] };
    assert.strictEqual(describeFilter(tasks, filter, 1), "TODO · OwnerB · .cs · 1 of 6");
  });

  it("reads extensions", function () {
    assert.deepStrictEqual(["a/B.CS", ".gitignore", "a.b/Makefile", "x.designer.cs"].map(extensionOf), [".cs", "", "", ".cs"]);
  });
});

describe("hidden", function () {
  function left(hidden: HiddenEntry[]): string[] {
    return withoutHidden(tasks, hidden).map(function (t) { return t.relativePath; });
  }

  it("hides a file, a folder with its subfolders, and root files", function () {
    assert.strictEqual(left([{ kind: "file", path: "src/Web/Controls/Card.cs" }]).length, 4);
    assert.deepStrictEqual(left([{ kind: "folder", path: "src/Web" }]), ["Program.cs", "db/init.sql"]);
    assert.ok(!left([{ kind: "folder", path: "" }]).includes("Program.cs"));
    assert.strictEqual(left([{ kind: "folder", path: "" }]).length, 5);
  });

  it("does not hide folders that only share a prefix", function () {
    assert.strictEqual(left([{ kind: "folder", path: "src/We" }]).length, 6);
  });

  it("does not add the same entry twice", function () {
    const entry: HiddenEntry = { kind: "file", path: "a" };
    assert.strictEqual(addHidden([entry], [entry, { kind: "folder", path: "a" }]).length, 2);
  });

  it("removes only the specified entries matching kind and path", function () {
    const fileA: HiddenEntry = { kind: "file", path: "a" };
    const folderA: HiddenEntry = { kind: "folder", path: "a" };
    const fileB: HiddenEntry = { kind: "file", path: "b" };
    assert.deepStrictEqual(removeHidden([fileA, folderA, fileB], [fileA]), [folderA, fileB]);
    assert.deepStrictEqual(removeHidden([fileA, folderA, fileB], [folderA, fileB]), [fileA]);
    assert.deepStrictEqual(removeHidden([fileA], [{ kind: "file", path: "missing" }]), [fileA]);
  });
});
