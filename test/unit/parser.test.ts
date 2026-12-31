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

  it("finds -- comments in SQL only", function () {
    const text = "-- TODO: add an index\nSELECT 1; --FIXME check\n--- BUG three dashes\n# TODO hash";
    assert.deepStrictEqual(parseText(text, options, "/db/Orders.SQL").map(function (m) { return m.line + ":" + m.column + ":" + m.tag + ":" + m.after; }),
      ["0:3:TODO:add an index", "1:12:FIXME:check", "2:4:BUG:three dashes", "3:2:TODO:hash"]);
    assert.strictEqual(parseText("i-- TODO;\nx = i --TODO;", options, "/src/Order.cs").length, 0);
    assert.strictEqual(parseText("-- TODO: add an index", options).length, 0);
    assert.strictEqual(parseText("SELECT a - TODO, TODO FROM x", options, "a.sql").length, 0);
  });

  it("finds @* *@ comments in Razor only", function () {
    for (const path of ["/Pages/Cart.razor", "/Views/Cart.cshtml"]) {
      const result = parseText("<p>@* TODO {OwnerA}: show the total *@</p>\n@* BUG crash *@\n@*FIXME*@", options, path);
      assert.deepStrictEqual(result.map(function (m) { return m.column + ":" + m.tag; }), ["6:TODO", "3:BUG", "2:FIXME"]);
      assert.strictEqual(result[1].after, "crash");
      assert.strictEqual(result[2].after, "");
    }
    assert.strictEqual(parseText("@* TODO *@", options, "/src/Order.cs").length, 0);
  });

  it("adds the signs to a regex of your own", function () {
    const own = { ...options, regex: "%\\s*($TAGS)" };
    assert.strictEqual(parseText("% TODO a\n-- TODO b\n// TODO c", own, "a.sql").length, 2);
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
