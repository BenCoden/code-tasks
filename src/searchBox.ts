import { randomBytes } from "node:crypto";
import * as vscode from "vscode";
import { readBoxMessage, searchBoxPage } from "./searchBoxPage";
import { TaskTreeProvider } from "./tree";

// The text field above the tree. It shows and changes the text of the filter.
export class SearchBox implements vscode.WebviewViewProvider {
  private view: vscode.WebviewView | undefined;
  private shown: string | undefined;  // undefined until the page is ready

  constructor(private readonly provider: TaskTreeProvider) {}

  resolveWebviewView(view: vscode.WebviewView): void {
    this.view = view;
    view.webview.options = { enableScripts: true, localResourceRoots: [] };
    view.webview.onDidReceiveMessage(this.receive, this);
    view.webview.html = searchBoxPage(randomBytes(16).toString("hex"));
  }

  // The page starts again each time the panel is opened, and then asks for the text with "ready".
  async receive(value: unknown): Promise<void> {
    const message = readBoxMessage(value);
    if (message?.type === "ready") {
      this.shown = undefined;
      this.update();
    } else if (message) {
      this.shown = message.text;
      await this.provider.setFilter({ ...this.provider.filter(), text: message.text });
    }
  }

  // Only sends text that came from somewhere else, so what the user types isn't replaced.
  update(): void {
    const text = this.provider.filter().text;
    if (this.view && text !== this.shown) {
      this.shown = text;
      void this.view.webview.postMessage({ text: text });
    }
  }

  shownText(): string | undefined {
    return this.shown;
  }
}
