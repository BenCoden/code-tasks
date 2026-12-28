import * as assert from "node:assert/strict";
import {
  collectOwnerNames,
  detectOwnerFormat,
  inferFileOwnerFormat,
  isValidOwnerForFormat,
  OwnerFormat,
  replaceTaskOwner,
} from "../../src/owner";

const allFormats: OwnerFormat[] = ["braces", "parentheses", "at"];

describe("task owner assignment", () => {
  it("detects owner format and infers file format from sibling tasks", () => {
    assert.equal(detectOwnerFormat("{OwnerA}: fix", allFormats), "braces");
    assert.equal(detectOwnerFormat("(OwnerA) fix", allFormats), "parentheses");
    assert.equal(detectOwnerFormat("@OwnerA fix", allFormats), "at");
    assert.equal(detectOwnerFormat("no owner here", allFormats), null);

    const inferred = inferFileOwnerFormat(
      [
        { after: "unowned task", owner: "" },
        { after: "(OwnerA): owned task", owner: "OwnerA" },
      ],
      allFormats
    );
    assert.equal(inferred, "parentheses");
    assert.equal(inferFileOwnerFormat([{ after: "plain", owner: "" }], ["at", "braces"]), "at");
  });

  it("replaces an existing owner while preserving its format and comment syntax", () => {
    assert.equal(
      replaceTaskOwner("  // TODO(OwnerA): fix retry", 5, "TODO", "OwnerB", allFormats),
      "  // TODO(OwnerB): fix retry"
    );
    assert.equal(
      replaceTaskOwner("  // TODO {OwnerA}: fix retry", 5, "TODO", "OwnerB", allFormats),
      "  // TODO {OwnerB}: fix retry"
    );
    assert.equal(
      replaceTaskOwner("  # TODO @OwnerA fix retry", 4, "TODO", "OwnerB", allFormats),
      "  # TODO @OwnerB fix retry"
    );
    assert.equal(
      replaceTaskOwner("/* TODO(OwnerA): fix */", 3, "TODO", "OwnerB", allFormats),
      "/* TODO(OwnerB): fix */"
    );
  });

  it("adds an owner to an unowned task using the preferred format", () => {
    assert.equal(
      replaceTaskOwner("// TODO: fix retry", 3, "TODO", "OwnerB", allFormats, "parentheses"),
      "// TODO(OwnerB): fix retry"
    );
    assert.equal(
      replaceTaskOwner("// TODO: fix retry", 3, "TODO", "OwnerB", allFormats, "braces"),
      "// TODO {OwnerB}: fix retry"
    );
    assert.equal(
      replaceTaskOwner("// TODO fix retry", 3, "TODO", "OwnerB", allFormats, "at"),
      "// TODO @OwnerB fix retry"
    );
    assert.equal(
      replaceTaskOwner("- [ ] ship it", 2, "[ ]", "OwnerB", allFormats, "parentheses"),
      "- [ ] (OwnerB) ship it"
    );
  });

  it("removes an existing owner cleanly", () => {
    assert.equal(replaceTaskOwner("// TODO(OwnerA): fix", 3, "TODO", "", allFormats), "// TODO: fix");
    assert.equal(replaceTaskOwner("// TODO {OwnerA}: fix", 3, "TODO", "", allFormats), "// TODO: fix");
    assert.equal(replaceTaskOwner("// TODO {OwnerA} fix", 3, "TODO", "", allFormats), "// TODO fix");
    assert.equal(replaceTaskOwner("// TODO: {OwnerA} fix", 3, "TODO", "", allFormats), "// TODO: fix");
    assert.equal(replaceTaskOwner("// TODO - @OwnerA fix", 3, "TODO", "", allFormats), "// TODO - fix");
    assert.equal(replaceTaskOwner("// TODO @OwnerA", 3, "TODO", "", allFormats), "// TODO");
  });

  it("returns null for out-of-bounds or mismatched tags and deduplicates owner names", () => {
    assert.equal(replaceTaskOwner("// FIXME: x", 3, "TODO", "OwnerB", allFormats), null);
    assert.equal(replaceTaskOwner("// TODO", 99, "TODO", "OwnerB", allFormats), null);
    assert.deepEqual(collectOwnerNames(["ownerb", "OwnerA", "OwnerB"], ["ownerc", "ownera"]), [
      "OwnerA",
      "ownerb",
      "ownerc",
    ]);
  });

  it("rejects names that cannot round-trip through parseOwner for the target format", () => {
    assert.equal(isValidOwnerForFormat("Owner One", "braces"), true);
    assert.equal(isValidOwnerForFormat("Owner One", "parentheses"), false);
    assert.equal(isValidOwnerForFormat("Owner One", "at"), false);
    assert.equal(isValidOwnerForFormat("Owner'A", "braces"), false);
    assert.equal(isValidOwnerForFormat("Ownér", "braces"), false);

    assert.equal(replaceTaskOwner("// TODO @OwnerA: fix", 3, "TODO", "Owner One", allFormats), null);
    assert.equal(replaceTaskOwner("// TODO(OwnerA): fix", 3, "TODO", "Owner One", allFormats), null);
    assert.equal(replaceTaskOwner("// TODO: fix", 3, "TODO", "Owner'A", allFormats, "braces"), null);
    assert.equal(replaceTaskOwner("// TODO: fix", 3, "TODO", "Ownér", allFormats, "braces"), null);
    assert.equal(
      replaceTaskOwner("// TODO: fix", 3, "TODO", "Owner One", allFormats, "braces"),
      "// TODO {Owner One}: fix"
    );
  });

  it("preserves trailing ! priority markers when assigning or replacing an owner", () => {
    assert.equal(
      replaceTaskOwner("// TODO! fix", 3, "TODO", "OwnerB", allFormats, "braces"),
      "// TODO! {OwnerB} fix"
    );
    assert.equal(
      replaceTaskOwner("// TODO! {OwnerA}: fix", 3, "TODO", "OwnerB", allFormats, "braces"),
      "// TODO! {OwnerB}: fix"
    );
    assert.equal(
      replaceTaskOwner("// TODO! {OwnerA}: fix", 3, "TODO", "", allFormats, "braces"),
      "// TODO!: fix"
    );
  });
});
