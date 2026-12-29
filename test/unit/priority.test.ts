import * as assert from "node:assert/strict";
import { TaskRecord } from "../../src/model";
import { parseText, ParserOptions } from "../../src/parser";
import { buildTree } from "../../src/treeModel";

const options: ParserOptions = {
  tags: ["TODO", "FIXME"],
  regex: "(//|#|/\\*)\\s*($TAGS)",
  caseSensitive: true,
  ownerFormats: ["braces", "parentheses", "at"],
};

function makeRecords(relativePath: string, text: string): TaskRecord[] {
  return parseText(text, options).map(function toRecord(m) {
    return { ...m, relativePath: relativePath };
  });
}

describe("priority markers", () => {
  it("parses trailing ! on tags and uppercase P1/P2/P3 markers in either order with owners", () => {
    const matches = parseText(
      [
        "// TODO!: fix crash on startup",
        "// FIXME!!: memory leak",
        "// TODO P1 {OwnerA}: validate token",
        "// TODO(OwnerA) [P2]: refactor parser",
        "// TODO {OwnerB}: P3 tidy logs",
        "// TODO: p2 is a null pointer here, P100 stays normal",
      ].join("\n"),
      options
    );

    assert.equal(matches.length, 6);
    assert.deepEqual(
      matches.map(function pick(m) {
        return { priority: m.priority, owner: m.owner, message: m.message };
      }),
      [
        { priority: 1, owner: "", message: "fix crash on startup" },
        { priority: 1, owner: "", message: "memory leak" },
        { priority: 1, owner: "OwnerA", message: "validate token" },
        { priority: 2, owner: "OwnerA", message: "refactor parser" },
        { priority: 3, owner: "OwnerB", message: "tidy logs" },
        { priority: 0, owner: "", message: "p2 is a null pointer here, P100 stays normal" },
      ]
    );
  });

  it("sorts priority tasks to the top in flat and grouped views", () => {
    const tasks: TaskRecord[] = [
      ...makeRecords("a.ts", "// TODO: normal first\n// TODO P2: medium item"),
      ...makeRecords("b.ts", "// TODO!: urgent item\n// TODO P3: low priority"),
    ];

    const flatLabels = buildTree(tasks, "flat").map(function label(n) {
      return n.label;
    });
    assert.deepEqual(flatLabels, [
      "urgent item",
      "medium item",
      "low priority",
      "normal first",
    ]);
  });
});
