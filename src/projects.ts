// Reads solution and project files with no VS Code dependency, so it can be unit tested.
// Paths are the path part of a file URI, such as /c:/work/Shop/Shop.csproj.
import { posix } from "node:path";
import { ProjectRef } from "./model";

export interface Project {
  ref: ProjectRef;
  file: string;
  content: ProjectContent;
}

export interface ProjectContent {
  wholeFolder: boolean;       // new-style: files belong without being listed
  wholeFolderCode: boolean;   // false when code files still have to be listed
  includes: Include[];
  removesCode: RegExp[];      // left out of what the folder brings in
  removesOther: RegExp[];
}

// A project file, or a file it imports. The build reads them as one, in this order.
export interface ProjectPart {
  file: string;
  text: string;
}

interface Include {
  path: string;
  pattern?: RegExp;           // only when the path has wildcards
  except: RegExp[];
}

interface Tag {
  name: string;
  attributes: Map<string, string>;
}

const SOLUTION_FOLDER = "2150E333-8FDC-42A3-9474-1A3956D46DE8";
const CODE = /\.(cs|vb|fs)$/;

// Lists the projects of a .sln or .slnx file. Website projects are listed as their folder.
export function readSolution(text: string, file: string): string[] {
  const paths: string[] = [];
  if (/\.slnx$/i.test(file)) {
    for (const tag of readTags(text)) {
      const path = tag.name === "Project" ? tag.attributes.get("path") : undefined;
      if (path) {
        paths.push(path);
      }
    }
  } else {
    const line = /^\s*Project\("\{([^}]*)\}"\)\s*=\s*"[^"]*",\s*"([^"]*)"/gm;
    for (const match of text.matchAll(line)) {
      if (match[1].toUpperCase() !== SOLUTION_FOLDER && !/^https?:/i.test(match[2])) {
        paths.push(match[2]);
      }
    }
  }
  return resolveAll(paths, posix.dirname(file));
}

// A solution filter names a solution and some of its projects. Returns undefined when it can't be read.
export function readSolutionFilter(text: string, file: string): string[] | undefined {
  try {
    const { solution } = JSON.parse(text.replace(/^\uFEFF/, "")) as { solution: { path: string; projects: string[] } };
    const solutionFile = resolvePath(posix.dirname(file), solution.path);
    return resolveAll(solution.projects, posix.dirname(solutionFile));
  } catch {
    return undefined;
  }
}

// The files named in Import elements, except those whose path only the build knows.
export function importsOf(part: ProjectPart): string[] {
  const folder = posix.dirname(part.file);
  const paths: string[] = [];
  for (const tag of readTags(part.text)) {
    if (tag.name === "Import" && !tag.attributes.has("sdk")) {
      for (const path of listOf(tag.attributes.get("project"), folder, folder)) {
        paths.push(resolvePath(folder, path));
      }
    }
  }
  return paths;
}

// Conditions are not evaluated. A file that is only in some builds, such as for one framework, counts as in the project.
export function readProject(parts: ProjectPart[], file: string): ProjectContent {
  const folder = posix.dirname(file);
  const text = parts.map(function textOf(part) { return part.text; }).join("\n");
  const content: ProjectContent = {
    wholeFolder: readTags(text).some(namesSdk) && !isOff(text, "EnableDefaultItems"),
    wholeFolderCode: !/\.fsproj$/i.test(file) && !isOff(text, "EnableDefaultCompileItems"),
    includes: [],
    removesCode: [],
    removesOther: []
  };
  const excluded = /<DefaultItemExcludes>([^<]*)</.exec(text);
  if (excluded) {
    const patterns = patternsOf(decode(excluded[1]), folder, folder);
    content.removesCode.push(...patterns);
    content.removesOther.push(...patterns);
  }
  const byType = new Map<string, Include[]>();
  for (const part of parts) {
    const own = posix.dirname(part.file);
    let groupCondition = false;
    for (const tag of readTags(part.text)) {
      if (tag.name === "ItemGroup") {
        groupCondition = tag.attributes.has("condition");
      }
      if (/Reference$|^(Import|Folder|Using|PackageVersion)$/.test(tag.name)) {
        continue;
      }
      const earlier = byType.get(tag.name) ?? [];
      byType.set(tag.name, earlier);
      const conditional = groupCondition || tag.attributes.has("condition");
      const removed = conditional ? [] : patternsOf(tag.attributes.get("remove"), folder, own);
      for (const include of earlier) {
        include.except.push(...removed);
      }
      (tag.name === "Compile" ? content.removesCode : content.removesOther).push(...removed);
      const except = patternsOf(tag.attributes.get("exclude"), folder, own);
      for (const path of listOf(tag.attributes.get("include"), folder, own)) {
        const full = resolvePath(folder, path);
        earlier.push({ path: full.toLowerCase(), pattern: /[*?]/.test(path) ? toPattern(full) : undefined, except: except.slice() });
      }
    }
  }
  for (const includes of byType.values()) {
    content.includes.push(...includes);
  }
  return content;
}

// A website project has no project file. Everything in its folder belongs to it.
export function websiteContent(): ProjectContent {
  return { wholeFolder: true, wholeFolderCode: true, includes: [], removesCode: [], removesOther: [] };
}

// Finds the projects a file belongs to.
export class ProjectIndex {
  private readonly folders = new Map<string, Project[]>();
  private readonly listed = new Map<string, Project[]>();
  private readonly wildcards: { project: Project; include: Include }[] = [];

  // Pass every known project, because a nested project takes over its folder even when it is outside the solution.
  constructor(readonly projects: Project[], private readonly solution?: Set<string>) {
    for (const project of projects) {
      append(this.folders, posix.dirname(project.file).toLowerCase(), project);
      append(this.listed, project.file.toLowerCase(), project);
      for (const include of project.content.includes) {
        if (include.pattern) {
          this.wildcards.push({ project: project, include: include });
        } else if (!matchesAny(include.path, include.except)) {
          append(this.listed, include.path, project);
        }
      }
    }
  }

  // True when only files of the solution's projects should be shown.
  isScoped(): boolean {
    return this.solution !== undefined;
  }

  projectsOf(filePath: string): ProjectRef[] {
    const path = filePath.toLowerCase();
    const found = new Set<Project>(this.listed.get(path));
    for (const { project, include } of this.wildcards) {
      if (include.pattern?.test(path) && !matchesAny(path, include.except)) {
        found.add(project);
      }
    }
    for (const project of this.nearest(path)) {
      if (bringsIn(project, path)) {
        found.add(project);
      }
    }
    const refs: ProjectRef[] = [];
    for (const project of found) {
      if (!this.solution || this.solution.has(project.ref.key)) {
        refs.push(project.ref);
      }
    }
    return refs;
  }

  private nearest(path: string): Project[] {
    let folder = posix.dirname(path);
    for (;;) {
      const projects = this.folders.get(folder);
      if (projects) {
        return projects;
      }
      const parent = posix.dirname(folder);
      if (parent === folder) {
        return [];
      }
      folder = parent;
    }
  }
}

function bringsIn(project: Project, path: string): boolean {
  const content = project.content;
  const isCode = CODE.test(path);
  if (!content.wholeFolder || (isCode && !content.wholeFolderCode)) {
    return false;
  }
  const inside = path.substring(posix.dirname(project.file).length).replace(/^\//, "");
  // New-style projects leave these out on their own.
  if (/^(bin|obj)\//.test(inside) || /(^|\/)\.[^/]+\//.test(inside)) {
    return false;
  }
  return !matchesAny(path, isCode ? content.removesCode : content.removesOther);
}

function append(map: Map<string, Project[]>, key: string, project: Project): void {
  const list = map.get(key);
  if (list) {
    list.push(project);
  } else {
    map.set(key, [project]);
  }
}

function matchesAny(path: string, patterns: RegExp[]): boolean {
  for (const pattern of patterns) {
    if (pattern.test(path)) {
      return true;
    }
  }
  return false;
}

function namesSdk(tag: Tag): boolean {
  return tag.name === "Sdk" || (/^(Project|Import)$/.test(tag.name) && tag.attributes.has("sdk"));
}

function isOff(text: string, property: string): boolean {
  return new RegExp("<" + property + ">\\s*false\\s*<", "i").test(text);
}

function readTags(text: string): Tag[] {
  const tags: Tag[] = [];
  const tag = /<([\w.]+)((?:\s+[\w:.]+\s*=\s*(?:"[^"]*"|'[^']*'))*)\s*\/?>/g;
  for (const match of text.replace(/<!--[\s\S]*?-->/g, "").matchAll(tag)) {
    const attributes = new Map<string, string>();
    for (const [, name, double, single] of match[2].matchAll(/([\w:.]+)\s*=\s*(?:"([^"]*)"|'([^']*)')/g)) {
      attributes.set(name.toLowerCase(), decode(double ?? single));
    }
    tags.push({ name: match[1], attributes: attributes });
  }
  return tags;
}

const ENTITIES: Record<string, string> = { amp: "&", lt: "<", gt: ">", quot: "\"", apos: "'" };

function decode(text: string): string {
  return text.replace(/&(amp|lt|gt|quot|apos);/g, function replace(_, name: string) { return ENTITIES[name]; });
}

// Paths are relative to the project, also in an imported file.
function listOf(value: string | undefined, projectFolder: string, ownFolder: string): string[] {
  const paths: string[] = [];
  for (const part of (value ?? "").split(";")) {
    // Other properties are only known to the build.
    const path = part.trim()
      .replace(/\$\(MSBuildThisFileDirectory\)/gi, function own() { return ownFolder + "/"; })
      .replace(/\$\((MSBuildProjectDirectory|ProjectDir)\)/gi, function project() { return projectFolder + "/"; });
    if (path.length > 0 && !path.includes("$(")) {
      paths.push(path);
    }
  }
  return paths;
}

function patternsOf(value: string | undefined, folder: string, ownFolder: string): RegExp[] {
  const patterns: RegExp[] = [];
  for (const path of listOf(value, folder, ownFolder)) {
    patterns.push(toPattern(resolvePath(folder, path)));
  }
  return patterns;
}

function resolveAll(paths: string[], folder: string): string[] {
  const result: string[] = [];
  for (const path of paths) {
    result.push(resolvePath(folder, path));
  }
  return result;
}

function resolvePath(folder: string, path: string): string {
  // Project files write special characters as %20.
  const plain = path.replace(/%([0-9a-f]{2})/gi, function replace(_, code: string) { return String.fromCharCode(parseInt(code, 16)); })
    .replace(/\\/g, "/");
  if (/^[a-z]:/i.test(plain)) {
    return posix.normalize("/" + plain);
  }
  return posix.resolve(folder, plain);
}

function toPattern(path: string): RegExp {
  const source = path.toLowerCase().replace(/[.+^${}()|[\]\\]/g, "\\$&")
    .replace(/\*\*\/|\*\*|\*|\?/g, function replace(wildcard) {
      if (wildcard === "**/") {
        return "(?:.*/)?";
      }
      return wildcard === "**" ? ".*" : wildcard === "*" ? "[^/]*" : "[^/]";
    });
  return new RegExp("^" + source + "$");
}
