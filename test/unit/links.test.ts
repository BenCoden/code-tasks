import * as assert from "node:assert/strict";
import { buildAzureWorkItemUrl, buildIssueUrl, findIssueLinks } from "../../src/links";

describe("issue and work-item links", () => {
  it("builds Azure DevOps and GitHub/Azure issue URLs from configurable bases", () => {
    assert.equal(
      buildAzureWorkItemUrl("https://dev.azure.com/myorg/myproj/", "1234"),
      "https://dev.azure.com/myorg/myproj/_workitems/edit/1234"
    );
    assert.equal(
      buildIssueUrl("https://github.com/owner/repo/", "1234"),
      "https://github.com/owner/repo/issues/1234"
    );
    assert.equal(
      buildIssueUrl("https://dev.azure.com/myorg/myproj", "34"),
      "https://dev.azure.com/myorg/myproj/_workitems/edit/34"
    );
    assert.equal(
      buildIssueUrl("https://dev.azure.com/myorg/myproj/_workitems", "1234"),
      "https://dev.azure.com/myorg/myproj/_workitems/edit/1234"
    );
    assert.equal(
      buildIssueUrl("https://tracker.example.com/browse/PROJ-{id}", "99"),
      "https://tracker.example.com/browse/PROJ-99"
    );
  });

  it("ignores addresses without http:// or https://", () => {
    assert.equal(buildIssueUrl("github.com/owner/repo", "12"), "");
    assert.equal(buildAzureWorkItemUrl("dev.azure.com/org/proj", "12"), "");
    assert.deepEqual(
      findIssueLinks("// TODO: check #12 and AB#34", {
        azureDevOpsUrl: "dev.azure.com/org/proj",
        issueUrl: "github.com/owner/repo",
      }),
      []
    );
  });

  it("finds AB#1234 and #1234 only from the task column onward", () => {
    const line = "const c = '#333'; // TODO: fix AB#1234 and #5678 before release";
    const column = line.indexOf("TODO");
    const links = findIssueLinks(
      line,
      {
        azureDevOpsUrl: "https://dev.azure.com/org/proj",
        issueUrl: "https://github.com/org/repo",
      },
      column
    );

    assert.equal(links.length, 2);
    assert.deepEqual(links[0], {
      start: line.indexOf("AB#1234"),
      end: line.indexOf("AB#1234") + 7,
      targetUrl: "https://dev.azure.com/org/proj/_workitems/edit/1234",
      label: "Open Azure DevOps work item #1234",
      kind: "azure",
    });
    assert.deepEqual(links[1], {
      start: line.indexOf("#5678"),
      end: line.indexOf("#5678") + 5,
      targetUrl: "https://github.com/org/repo/issues/5678",
      label: "Open issue #5678",
      kind: "issue",
    });
  });

  it("skips links whose base URL is empty", () => {
    const links = findIssueLinks("// TODO: check AB#12 and #34", {
      azureDevOpsUrl: "",
      issueUrl: "https://github.com/org/repo",
    });
    assert.equal(links.length, 1);
    assert.equal(links[0].kind, "issue");
  });
});
