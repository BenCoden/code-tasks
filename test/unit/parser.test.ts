import * as assert from "node:assert";
import { parseText, formatLabel, buildRegex, ParserOptions } from "../../src/parser";

const options: ParserOptions = {
  tags: ["TODO", "FIXME", "BUG", "[ ]", "[x]"],
  regex: "(//|#|<!--|;|/\\*|^|^[ \\t]*(-|\\d+\\.))\\s*($TAGS)",
  caseSensitive: true
};

describe("parser", function () {
  it("finds a C-style TODO", function () {
    const result = parseText("int x; // TODO: rename x", options);
    assert.strictEqual(result.length, 1);
    assert.strictEqual(result[0].tag, "TODO");
    assert.strictEqual(result[0].after, "rename x");
    assert.strictEqual(result[0].column, 10);
  });

  it("finds hash and block comments and strips closers", function () {
    const result = parseText("# FIXME later\n/* BUG crash */\n<!-- TODO doc -->", options);
    assert.deepStrictEqual(result.map(function (m) { return m.tag; }), ["FIXME", "BUG", "TODO"]);
    assert.strictEqual(result[1].after, "crash");
    assert.strictEqual(result[2].after, "doc");
  });

  it("ignores tags outside comments", function () {
    assert.strictEqual(parseText("const TODO = 1;", options).length, 0);
  });

  it("respects case sensitivity", function () {
    assert.strictEqual(parseText("// todo lower", options).length, 0);
    const insensitive = parseText("// todo lower", { ...options, caseSensitive: false });
    assert.strictEqual(insensitive[0].tag, "TODO");
  });

  it("matches markdown checkboxes", function () {
    const result = parseText("- [ ] write tests\n- [x] done", options);
    assert.deepStrictEqual(result.map(function (m) { return m.tag; }), ["[ ]", "[x]"]);
  });

  it("escapes special characters in tags", function () {
    assert.ok(buildRegex(options).source.includes("\\[ \\]"));
  });

  it("formats labels", function () {
    const label = formatLabel("${tag} ${after} (${filename}:${line})", {
      tag: "TODO", after: "x", message: "x", owner: "", before: "", line: 4, column: 0, filename: "a.ts"
    });
    assert.strictEqual(label, "TODO x (a.ts:5)");
  });
});
