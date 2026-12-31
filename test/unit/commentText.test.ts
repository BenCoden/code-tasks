import * as assert from "node:assert";
import { closed, commentFrom } from "../../src/commentText";
import { parseText } from "../../src/parser";

const options = {
  tags: ["TODO", "FIXME", "[ ]"],
  regex: "(//|#|<!--|;|/\\*|^|^[ \\t]*(-|\\d+\\.))\\s*($TAGS)",
  caseSensitive: true
};

// The comments of all tasks in a text.
function comments(...lines: string[]): string[] {
  return commentsIn("Order.cs", ...lines);
}

function commentsIn(path: string, ...lines: string[]): string[] {
  const result: string[] = [];
  for (const task of parseText(lines.join("\n"), options, path)) {
    result.push(commentFrom(lines, task.line, task.column, function isTask(line) { return parseText(line, options, path).length > 0; }, path));
  }
  return result;
}

describe("the whole comment", function () {
  it("continues on the next // lines", function () {
    assert.deepStrictEqual(comments(
      "    // TODO(OwnerA): Move the totals to the service.",
      "    // The grid and the report both calculate them now,",
      "    //and they round differently.",
      "    public void Save() { }",
      "    // not part of it"
    ), ["TODO(OwnerA): Move the totals to the service.\nThe grid and the report both calculate them now,\nand they round differently."]);
  });

  it("keeps lists and empty comment lines, and drops a shared indent", function () {
    assert.deepStrictEqual(comments("// TODO: check", "//       - one", "//         more", "//", "//       - two", "//"), ["TODO: check\n- one\n  more\n\n- two"]);
  });

  it("stops at code, a blank line, and the next task", function () {
    assert.deepStrictEqual(comments("// TODO a", "// more", "", "// other"), ["TODO a\nmore"]);
    assert.deepStrictEqual(comments("// TODO a", "// more", "// FIXME b", "// even more"), ["TODO a\nmore", "FIXME b\neven more"]);
    assert.deepStrictEqual(comments("// TODO a", "int x; // other"), ["TODO a"]);
  });

  it("works after code, and leaves the code out", function () {
    assert.deepStrictEqual(comments("int x = 1; // TODO: rename", "           // to count", "int y;"), ["TODO: rename\nto count"]);
    assert.deepStrictEqual(comments("var all = \"src/*\"; // TODO: rename", "Run();", "/* x */"), ["TODO: rename"]);
  });

  it("keeps // and /// apart", function () {
    assert.deepStrictEqual(comments("/// TODO: explain", "/// the result", "// not this", "////////"), ["TODO: explain\nthe result"]);
    assert.deepStrictEqual(comments("// TODO: explain", "//////////", "// not this"), ["TODO: explain"]);
  });

  it("reads /* */ blocks to their end", function () {
    assert.deepStrictEqual(comments("/* TODO: one", "   two", "", "     three", "   four */ Run();", "// other"), ["TODO: one\ntwo\n\n  three\nfour"]);
    assert.deepStrictEqual(comments("/* TODO: one", " * two", " *", " * three", " */", "Run();"), ["TODO: one\ntwo\n\nthree"]);
    assert.deepStrictEqual(comments("/* TODO: one */ Run();", "// other"), ["TODO: one"]);
  });

  it("finds the block when it starts on an earlier line", function () {
    assert.deepStrictEqual(comments("/*", "  Notes", "  TODO: one", "  two", "*/", "Run();"), ["TODO: one\ntwo"]);
    assert.deepStrictEqual(comments("<!--", "  TODO: one", "  two", "-->", "<Order />"), ["TODO: one\ntwo"]);
    assert.deepStrictEqual(comments("/* done */", "TODO: plain text", "more"), ["TODO: plain text"]);
  });

  it("reads XML comments", function () {
    assert.deepStrictEqual(comments("  <!-- TODO: one", "       two", "", "       three -->", "  <Order />"), ["TODO: one\ntwo\n\nthree"]);
    assert.deepStrictEqual(comments("<Order /> <!-- TODO: one -->", "<!-- other -->"), ["TODO: one"]);
  });

  it("reads -- comments in SQL", function () {
    assert.deepStrictEqual(commentsIn("orders.sql", "  -- TODO: add an index", "  -- on the date", "CREATE TABLE x ();", "-- other"), ["TODO: add an index\non the date"]);
    assert.deepStrictEqual(commentsIn("orders.sql", "SELECT 1; -- TODO: one", "-- FIXME: two", "----------", "-- other"), ["TODO: one", "FIXME: two"]);
    assert.deepStrictEqual(commentsIn("orders.sql", "/* TODO: one", "   -- two */", "SELECT 1;"), ["TODO: one\n-- two"]);
  });

  it("reads @* *@ comments in Razor", function () {
    assert.deepStrictEqual(commentsIn("Cart.razor", "<p>@* TODO: one *@</p>", "@* other *@"), ["TODO: one"]);
    assert.deepStrictEqual(commentsIn("Cart.cshtml", "@* TODO: one", "   two", "*@", "<p></p>"), ["TODO: one\ntwo"]);
    assert.deepStrictEqual(commentsIn("Cart.cshtml", "@*", "  Notes", "  TODO: one", "  two *@", "<p></p>"), ["TODO: one\ntwo"]);
    assert.deepStrictEqual(commentsIn("Cart.cshtml", "<!-- TODO: one", "     two -->", "<p></p>"), ["TODO: one\ntwo"]);
  });

  it("does not see *@ as an end in other files", function () {
    assert.deepStrictEqual(comments("/** *@param x", " TODO: one", " two */"), ["TODO: one\ntwo"]);
  });

  it("stays one line outside of comments", function () {
    assert.deepStrictEqual(comments("- [ ] write tests", "- other"), ["[ ] write tests"]);
  });

  it("is cut after 20 lines", function () {
    const lines = ["// TODO 1"];
    for (let i = 2; i <= 20; i++) {
      lines.push("// " + i);
    }
    assert.strictEqual(comments(...lines)[0].split("\n").length, 20);
    assert.ok(comments(...lines)[0].endsWith("\n20"));
    assert.ok(comments(...lines, "// 21")[0].endsWith("\n20\n..."));
    assert.ok(comments("/* TODO 1", ...new Array<string>(30).fill("x"), "*/")[0].endsWith("\nx\n..."));
  });

  it("drops the end of a block when only the line is known", function () {
    assert.strictEqual(closed("TODO: one --> <a/>"), "TODO: one");
    assert.strictEqual(closed("TODO: one */"), "TODO: one");
    assert.strictEqual(closed("TODO: one *@</p>"), "TODO: one");
  });
});
