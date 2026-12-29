import * as assert from "node:assert";
import { importsOf, Project, ProjectIndex, ProjectPart, readProject, readSolution, readSolutionFilter } from "../../src/projects";
import { applyFilter, emptyFilter, facetValues } from "../../src/filter";
import { TaskRecord } from "../../src/model";
import { buildTree, ModelNode } from "../../src/treeModel";

function project(file: string, text: string, imported: ProjectPart[] = []): Project {
  const folder = file.substring(1, file.lastIndexOf("/"));
  const label = file.substring(file.lastIndexOf("/") + 1).replace(/\.\w+$/, "");
  return { ref: { key: file.toLowerCase(), label: label, folder: folder }, file: file, content: readProject([...imported, { file: file, text: text }], file) };
}

function owners(index: ProjectIndex, path: string): string[] {
  return index.projectsOf(path).map(function label(ref) { return ref.label; });
}

const SDK = '<Project Sdk="Microsoft.NET.Sdk">';

describe("solutions", function () {
  it("reads .sln files without their solution folders", function () {
    const text = [
      'Project("{2150E333-8FDC-42A3-9474-1A3956D46DE8}") = "tools", "tools", "{1}"', "EndProject",
      'Project("{FAE04EC0-301F-11D3-BF4B-00C04F79EFBC}") = "Web", "src\\Web\\Web.csproj", "{2}"', "EndProject",
      'Project("{9A19103F-16F7-4668-BE54-9A1E7A4F7556}") = "Shared", "..\\Shared\\Shared.csproj", "{3}"', "EndProject"
    ].join("\r\n");
    assert.deepStrictEqual(readSolution(text, "/c:/work/Shop/Shop.sln"),
      ["/c:/work/Shop/src/Web/Web.csproj", "/c:/work/Shared/Shared.csproj"]);
  });

  it("reads .slnx files", function () {
    const text = '<Solution><Folder Name="/src/"><Project Path="src/Web/Web.csproj" /></Folder><!-- <Project Path="Old.csproj" /> --></Solution>';
    assert.deepStrictEqual(readSolution(text, "/w/Shop.slnx"), ["/w/src/Web/Web.csproj"]);
  });

  it("reads .slnf files from the folder of their solution", function () {
    const text = JSON.stringify({ solution: { path: "..\\Shop.sln", projects: ["src\\Web\\Web.csproj"] } });
    assert.deepStrictEqual(readSolutionFilter(text, "/w/filters/Web.slnf"), ["/w/src/Web/Web.csproj"]);
    assert.strictEqual(readSolutionFilter("{", "/w/Web.slnf"), undefined);
  });
});

describe("projects", function () {
  it("gives a new-style project everything in its folder except build output and removed files", function () {
    const index = new ProjectIndex([project("/w/Web/Web.csproj",
      SDK + '<ItemGroup><Compile Remove="Old\\**" /><None Remove="notes.txt" /></ItemGroup></Project>')]);
    assert.deepStrictEqual(owners(index, "/w/web/Pages/Home.cs"), ["Web"]);
    assert.deepStrictEqual(owners(index, "/w/Web/site.css"), ["Web"]);
    for (const path of ["/w/Web/obj/x.cs", "/w/Web/bin/x.json", "/w/Web/Old/a/b.cs", "/w/Web/notes.txt", "/w/Web/.git/x", "/w/WebTests/x.cs"]) {
      assert.deepStrictEqual(owners(index, path), [], path);
    }
  });

  it("gives an older project only the files it lists", function () {
    const index = new ProjectIndex([project("/w/Core/Core.csproj",
      '<Project ToolsVersion="15.0"><ItemGroup>'
      + '<Reference Include="System" /><Compile Include="Order.cs" /><Compile Include="Model\\Order%20Line.cs"><SubType>Code</SubType></Compile>'
      + '<Content Include="css\\**\\*.css" Exclude="css\\old\\**" /><None Include="A &amp; B.txt" />'
      + "<Compile Include='..\\Shared\\Tax.cs'><Link>Tax.cs</Link></Compile></ItemGroup></Project>")]);
    for (const path of ["/w/Core/Order.cs", "/w/Core/Model/Order Line.cs", "/w/Core/css/a/b.css", "/w/Core/A & B.txt", "/w/Shared/Tax.cs", "/w/Core/Core.csproj"]) {
      assert.deepStrictEqual(owners(index, path), ["Core"], path);
    }
    for (const path of ["/w/Core/Unused.cs", "/w/Core/css/old/a.css"]) {
      assert.deepStrictEqual(owners(index, path), [], path);
    }
  });

  it("puts a linked file in every project that uses it", function () {
    const link = SDK + '<ItemGroup><Compile Include="..\\Core\\Tax.cs" Link="Tax.cs" /></ItemGroup></Project>';
    const index = new ProjectIndex([project("/w/Core/Core.csproj", SDK + "</Project>"), project("/w/Web/Web.csproj", link)]);
    assert.deepStrictEqual(owners(index, "/w/Core/Tax.cs").sort(), ["Core", "Web"]);
    assert.deepStrictEqual(owners(index, "/w/Core/Other.cs"), ["Core"]);
  });

  it("keeps files that are only left out for one framework", function () {
    const text = SDK + "<ItemGroup Condition=\"'$(TargetFramework)' != 'net48'\"><Compile Remove=\"Legacy\\**\" /></ItemGroup>"
      + '<ItemGroup><Compile Remove="Drafts\\**" /></ItemGroup></Project>';
    const index = new ProjectIndex([project("/w/A/A.csproj", text)]);
    assert.deepStrictEqual(owners(index, "/w/A/Legacy/Range.cs"), ["A"]);
    assert.deepStrictEqual(owners(index, "/w/A/Drafts/New.cs"), []);
  });

  it("reads what a project gets from imported files", function () {
    const shared = {
      file: "/w/eng/Common.props",
      text: '<Project><Import Project="$(MSBuildThisFileDirectory)More.props" /><Import Project="$(Kind).props" /><ItemGroup>'
        + '<Compile Include="$(MSBuildThisFileDirectory)..\\Legacy\\*.cs" /><Compile Remove="Drafts\\**" /></ItemGroup></Project>'
    };
    assert.deepStrictEqual(importsOf(shared), ["/w/eng/More.props"]);
    const index = new ProjectIndex([project("/w/src/Web/Web.csproj", SDK + "</Project>", [shared])]);
    assert.deepStrictEqual(owners(index, "/w/Legacy/Range.cs"), ["Web"]);
    assert.deepStrictEqual(owners(index, "/w/src/Web/Home.cs"), ["Web"]);
    assert.deepStrictEqual(owners(index, "/w/src/Web/Drafts/Home.cs"), []);
  });

  it("follows the settings that turn off the default files", function () {
    const listed = SDK + '<PropertyGroup><EnableDefaultCompileItems>false</EnableDefaultCompileItems></PropertyGroup><ItemGroup><Compile Include="A.cs" /></ItemGroup></Project>';
    const index = new ProjectIndex([project("/w/A/A.csproj", listed)]);
    assert.deepStrictEqual(owners(index, "/w/A/A.cs"), ["A"]);
    assert.deepStrictEqual(owners(index, "/w/A/B.cs"), []);
    assert.deepStrictEqual(owners(index, "/w/A/readme.md"), ["A"]);
  });

  it("does not give a nested project's files to the outer one, also outside the solution", function () {
    const all = [project("/w/App.csproj", SDK + "</Project>"), project("/w/tests/Tests.csproj", SDK + "</Project>")];
    const index = new ProjectIndex(all, new Set(["/w/app.csproj"]));
    assert.deepStrictEqual(owners(index, "/w/Program.cs"), ["App"]);
    assert.deepStrictEqual(owners(index, "/w/tests/Test.cs"), []);
  });
});

describe("tasks by project", function () {
  const core = { key: "core", label: "Core", folder: "src/Core" };
  const web = { key: "web", label: "Web", folder: "src/Web" };

  function task(path: string, projects: TaskRecord["projects"]): TaskRecord {
    return { tag: "TODO", after: path, message: path, before: "", owner: "", line: 0, column: 0, lineText: "", relativePath: path, projects: projects } as TaskRecord;
  }

  const tasks = [task("src/Core/Tax.cs", [core, web]), task("src/Web/Pages/Home.cs", [web]), task("build.sh", [])];

  function outline(nodes: ModelNode<TaskRecord>[], indent = ""): string[] {
    return nodes.flatMap(function row(node) {
      return node.kind === "task" ? [] : [indent + node.label + " " + node.count, ...outline(node.children, indent + "  ")];
    });
  }

  it("groups project, then folder, then file", function () {
    const tree = buildTree(tasks, "project");
    assert.deepStrictEqual(outline(tree), [
      "Core 1", "  Tax.cs 1",
      "Web 2", "  Pages 1", "    Home.cs 1", "  src/Core 1", "    Tax.cs 1",
      "No project 1", "  build.sh 1"
    ]);
    assert.strictEqual(tree[1].children[0].path, "src/Web/Pages", "hiding needs the full path");
  });

  it("gives a linked file its own id under each project", function () {
    const ids: string[] = [];
    const collect = function (nodes: ModelNode<TaskRecord>[]): void {
      for (const node of nodes) { ids.push(node.id); collect(node.children); }
    };
    collect(buildTree(tasks, "project"));
    assert.strictEqual(new Set(ids).size, ids.length);
  });

  it("filters by project with counts", function () {
    const counts = facetValues(tasks, "projects", emptyFilter(), []).map(function (v) { return v.label + " " + v.count; });
    assert.deepStrictEqual(counts, ["Web 2", "Core 1", "No project 1"]);
    const shown = applyFilter(tasks, { ...emptyFilter(), projects: ["core", ""] }, []);
    assert.deepStrictEqual(shown.map(function (t) { return t.relativePath; }), ["src/Core/Tax.cs", "build.sh"]);
  });
});
