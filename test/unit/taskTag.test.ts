import * as assert from "node:assert/strict";
import { replaceTaskTag } from "../../src/taskTag";

describe("task tag replacement", () => {
  it("replaces a tag at the exact column while preserving comment syntax and owner", () => {
    const line = "  // TODO(OwnerA): fix retry backoff";
    const updated = replaceTaskTag(line, 5, "TODO", "FIXME");
    assert.equal(updated, "  // FIXME(OwnerA): fix retry backoff");
  });

  it("handles markdown checkbox tags and case-insensitive matches", () => {
    assert.equal(replaceTaskTag("- [ ] ship release", 2, "[ ]", "[x]"), "- [x] ship release");
    assert.equal(replaceTaskTag("# todo: check edge case", 2, "TODO", "BUG"), "# BUG: check edge case");
  });

  it("returns null for out-of-bounds, mismatched, or identical tags", () => {
    assert.equal(replaceTaskTag("// TODO: x", 3, "TODO", "TODO"), null);
    assert.equal(replaceTaskTag("// FIXME: x", 3, "TODO", "BUG"), null);
    assert.equal(replaceTaskTag("// TODO", 99, "TODO", "BUG"), null);
  });
});
