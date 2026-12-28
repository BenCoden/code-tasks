// Pure issue and work-item link parsing with no VS Code dependency.

export interface LinkConfig {
  azureDevOpsUrl: string;
  issueUrl: string;
}

export interface IssueLink {
  start: number;
  end: number;
  targetUrl: string;
  label: string;
  kind: "azure" | "issue";
}

const TOKEN_PATTERN = /\bAB#(\d+)\b|(?<![A-Za-z0-9_/])#(\d+)\b/g;

function hasHttpScheme(url: string): boolean {
  return /^https?:\/\//i.test(url);
}

function isAzureDevOpsBase(url: string): boolean {
  return /^https?:\/\/(?:dev\.azure\.com|[^/]+\.visualstudio\.com)(?:\/|$)/i.test(url);
}

export function buildAzureWorkItemUrl(baseUrl: string, id: string): string {
  const clean = baseUrl.trim().replace(/\/+$/, "");
  if (!clean || !hasHttpScheme(clean)) {
    return "";
  }
  if (clean.includes("{id}")) {
    return clean.split("{id}").join(id);
  }
  if (/\/_workitems\/edit$/i.test(clean)) {
    return clean + "/" + id;
  }
  if (/\/_workitems$/i.test(clean)) {
    return clean + "/edit/" + id;
  }
  return clean + "/_workitems/edit/" + id;
}

export function buildIssueUrl(baseUrl: string, id: string): string {
  const clean = baseUrl.trim().replace(/\/+$/, "");
  if (!clean || !hasHttpScheme(clean)) {
    return "";
  }
  if (clean.includes("{id}")) {
    return clean.split("{id}").join(id);
  }
  if (/\/_workitems(?:\/edit)?$/i.test(clean) || isAzureDevOpsBase(clean)) {
    return buildAzureWorkItemUrl(clean, id);
  }
  if (/\/issues$/i.test(clean)) {
    return clean + "/" + id;
  }
  return clean + "/issues/" + id;
}

export function findIssueLinks(lineText: string, config: LinkConfig, startColumn = 0): IssueLink[] {
  const links: IssueLink[] = [];
  TOKEN_PATTERN.lastIndex = Math.max(0, startColumn);
  let match: RegExpExecArray | null;
  while ((match = TOKEN_PATTERN.exec(lineText)) !== null) {
    if (match[1] !== undefined) {
      const targetUrl = buildAzureWorkItemUrl(config.azureDevOpsUrl, match[1]);
      if (targetUrl) {
        links.push({
          start: match.index,
          end: match.index + match[0].length,
          targetUrl: targetUrl,
          label: "Open Azure DevOps work item #" + match[1],
          kind: "azure",
        });
      }
      continue;
    }
    if (match[2] !== undefined) {
      const targetUrl = buildIssueUrl(config.issueUrl, match[2]);
      if (targetUrl) {
        links.push({
          start: match.index,
          end: match.index + match[0].length,
          targetUrl: targetUrl,
          label: "Open issue #" + match[2],
          kind: "issue",
        });
      }
    }
  }
  return links;
}
