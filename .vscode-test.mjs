import { defineConfig } from "@vscode/test-cli";

export default defineConfig({
  files: "test/integration/**/*.test.js",
  workspaceFolder: "test/fixture",
  launchArgs: ["--disable-extensions"],
  mocha: { ui: "bdd", timeout: 30000 }
});
