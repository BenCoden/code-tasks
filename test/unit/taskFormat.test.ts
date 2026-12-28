import * as assert from "node:assert/strict";
import { formatTaskLink, formatTaskMarkdown, formatTasksAsLinks, formatTasksAsMarkdown } from "../../src/taskFormat";

describe("task formatting", () => {
  it("formats a task link with 1-based line number", () => {
    assert.equal(formatTaskLink({ relativePath: "src/app.ts", line: 41 }), "src/app.ts:42");
  });

  it("formats a task as a Markdown list item with owner and checkbox state", () => {
    assert.equal(
      formatTaskMarkdown({
        tag: "TODO",
        message: "handle timeout",
        owner: "OwnerA",
        relativePath: "src/client.ts",
        line: 9,
      }),
      "- [ ] **TODO** (OwnerA): handle timeout (`src/client.ts:10`)"
    );

    assert.equal(
      formatTaskMarkdown({
        tag: "[x]",
        message: "shipped",
        relativePath: "README.md",
        line: 2,
      }),
      "- [x] shipped (`README.md:3`)"
    );
  });

  it("joins multiple tasks with newlines", () => {
    const tasks = [
      { tag: "TODO", message: "first", relativePath: "a.ts", line: 0 },
      { tag: "FIXME", message: "second", relativePath: "b.ts", line: 4 },
    ];
    assert.equal(formatTasksAsLinks(tasks), "a.ts:1\nb.ts:5");
    assert.equal(
      formatTasksAsMarkdown(tasks),
      "- [ ] **TODO**: first (`a.ts:1`)\n- [ ] **FIXME**: second (`b.ts:5`)"
    );
  });
});
