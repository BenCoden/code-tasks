import { defineConfig } from "@vscode/test-cli";
import { createRepositories } from "./test/integration-repositories/create.mjs";

export default defineConfig([
  {
    files: "test/integration/**/*.test.js",
    workspaceFolder: "test/fixture",
    launchArgs: ["--disable-extensions"],
    mocha: { ui: "bdd", timeout: 30000 }
  },
  {
    files: "test/integration-repositories/*.test.js",
    workspaceFolder: createRepositories(),
    launchArgs: ["--disable-extensions"],
    mocha: { ui: "bdd", timeout: 30000 }
  }
]);
