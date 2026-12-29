import { posix } from "node:path";
import * as vscode from "vscode";
import * as config from "./config";
import { relativePathOf } from "./scanner";
import { importsOf, Project, ProjectContent, ProjectIndex, ProjectPart, readProject, readSolution, readSolutionFilter, websiteContent } from "./projects";

const PROJECT_FILES = "**/*.{csproj,vbproj,fsproj,vcxproj,sqlproj,shproj,esproj,njsproj,wixproj}";
const SHARED_FILES = "**/Directory.Build.{props,targets}";
const SOLUTION_FILES = "**/*.{sln,slnx,slnf}";
const decoder = new TextDecoder("utf-8");

export interface LoadedProjects {
  index: ProjectIndex;
  solutions: vscode.Uri[];
  missingSolution: boolean;  // the chosen one is gone or can't be read
}

// Keeps what was read until a solution, project, or imported file changes.
export class ProjectLoader {
  private loaded: Promise<LoadedProjects> | undefined;

  clear(): void {
    this.loaded = undefined;
  }

  // The solution is the path of its URI, or undefined for the whole workspace.
  async load(solution: string | undefined): Promise<LoadedProjects> {
    if (!this.loaded) {
      this.loaded = readAll(solution);
    }
    const loaded = this.loaded;
    try {
      return await loaded;
    } catch (error) {
      // The next scan tries again.
      if (this.loaded === loaded) {
        this.loaded = undefined;
      }
      throw error;
    }
  }
}

export function isProjectFile(path: string): boolean {
  return /\.(\w+proj|projitems|props|targets|sln|slnx|slnf)$/i.test(path);
}

async function readAll(solution: string | undefined): Promise<LoadedProjects> {
  const exclude = config.exclude() || undefined;
  const [solutions, found, shared] = await Promise.all([
    vscode.workspace.findFiles(SOLUTION_FILES, exclude),
    vscode.workspace.findFiles(PROJECT_FILES, exclude),
    vscode.workspace.findFiles(SHARED_FILES, exclude)
  ]);
  const files = new Map<string, vscode.Uri>();
  for (const uri of found) {
    files.set(uri.path.toLowerCase(), uri);
  }
  const chosen = solution === undefined ? undefined : solutions.find(function isChosen(uri) { return uri.path === solution; });
  const listed = chosen && await projectsIn(chosen);
  for (const path of chosen && listed ? listed : []) {
    const key = path.toLowerCase();
    // Keeps the spelling on disk when the solution writes the path differently.
    if (!files.has(key)) {
      files.set(key, (chosen as vscode.Uri).with({ path: path }));
    }
  }
  const projects = (await new Reader(shared).readAll(Array.from(files.values()))).filter(wasRead);
  nameApart(projects);
  const scope = listed && new Set(listed.map(keyOf));
  return {
    index: new ProjectIndex(projects, scope),
    solutions: solutions.sort(byPath),
    missingSolution: solution !== undefined && listed === undefined
  };
}

async function projectsIn(solution: vscode.Uri): Promise<string[] | undefined> {
  const text = await readText(solution);
  if (text === undefined) {
    return undefined;
  }
  return /\.slnf$/i.test(solution.path) ? readSolutionFilter(text, solution.path) : readSolution(text, solution.path);
}

// Reads projects with the files they import. Each file is read once, because many projects share them.
class Reader {
  private readonly shared = new Map<string, vscode.Uri>();
  private readonly texts = new Map<string, Promise<string | undefined>>();

  constructor(shared: vscode.Uri[]) {
    for (const uri of shared) {
      this.shared.set(uri.path.toLowerCase(), uri);
    }
  }

  readAll(uris: vscode.Uri[]): Promise<(Project | undefined)[]> {
    const reads: Promise<Project | undefined>[] = [];
    for (const uri of uris) {
      reads.push(this.readOne(uri));
    }
    return Promise.all(reads);
  }

  private async readOne(uri: vscode.Uri): Promise<Project | undefined> {
    if (!isProjectFile(uri.path)) {
      // A website project. Its folder stands in for the project file.
      return createProject(uri.with({ path: uri.path + "/" + posix.basename(uri.path) }), websiteContent(), keyOf(uri.path));
    }
    if (await this.textOf(uri) === undefined) {
      return undefined;
    }
    const parts: ProjectPart[] = [];
    const seen = new Set<string>();
    for (const file of [this.nearest(uri, "directory.build.props"), uri, this.nearest(uri, "directory.build.targets")]) {
      if (file) {
        await this.addParts(file, parts, seen);
      }
    }
    return createProject(uri, readProject(parts, uri.path), keyOf(uri.path));
  }

  private async addParts(uri: vscode.Uri, parts: ProjectPart[], seen: Set<string>): Promise<void> {
    const text = seen.has(keyOf(uri.path)) ? undefined : await this.textOf(uri);
    seen.add(keyOf(uri.path));
    if (text === undefined) {
      return;
    }
    const part = { file: uri.path, text: text };
    for (const path of importsOf(part)) {
      await this.addParts(uri.with({ path: path }), parts, seen);
    }
    parts.push(part);
  }

  // The build only uses the closest one above the project.
  private nearest(project: vscode.Uri, name: string): vscode.Uri | undefined {
    let folder = posix.dirname(project.path.toLowerCase());
    while (!this.shared.has(posix.join(folder, name)) && folder !== posix.dirname(folder)) {
      folder = posix.dirname(folder);
    }
    return this.shared.get(posix.join(folder, name));
  }

  private textOf(uri: vscode.Uri): Promise<string | undefined> {
    let text = this.texts.get(uri.path);
    if (!text) {
      text = readText(uri);
      this.texts.set(uri.path, text);
    }
    return text;
  }
}

function createProject(uri: vscode.Uri, content: ProjectContent, key: string): Project {
  const relative = relativePathOf(uri).replace(/\\/g, "/");
  const folder = relative.substring(0, Math.max(relative.lastIndexOf("/"), 0));
  return { ref: { key: key, label: posix.basename(uri.path).replace(/\.\w+proj$/i, ""), folder: folder }, file: uri.path, content: content };
}

function keyOf(path: string): string {
  return path.toLowerCase();
}

// Projects with the same name also show their folder.
function nameApart(projects: Project[]): void {
  const counts = new Map<string, number>();
  for (const project of projects) {
    counts.set(project.ref.label, (counts.get(project.ref.label) ?? 0) + 1);
  }
  for (const project of projects) {
    if ((counts.get(project.ref.label) ?? 0) > 1 && project.ref.folder.length > 0) {
      project.ref.label += " (" + project.ref.folder + ")";
    }
  }
}

function wasRead(project: Project | undefined): project is Project {
  return project !== undefined;
}

function byPath(a: vscode.Uri, b: vscode.Uri): number {
  return a.path.localeCompare(b.path);
}

async function readText(uri: vscode.Uri): Promise<string | undefined> {
  try {
    return decoder.decode(await vscode.workspace.fs.readFile(uri));
  } catch {
    return undefined;
  }
}
