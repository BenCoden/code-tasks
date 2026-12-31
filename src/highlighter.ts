import * as vscode from "vscode";
import * as config from "./config";
import { parseText } from "./parser";

export class Highlighter implements vscode.Disposable {
  private decorations = new Map<string, vscode.TextEditorDecorationType>();
  private timer: ReturnType<typeof setTimeout> | undefined;

  rebuildStyles(): void {
    this.disposeDecorations();
    const styles = config.tagStyles();
    for (const tag of config.parserOptions().tags) {
      const style = styles[tag] || {};
      const background = style.background || "rgba(255, 213, 79, 0.35)";
      this.decorations.set(tag, vscode.window.createTextEditorDecorationType({
        color: style.foreground,
        backgroundColor: background,
        borderRadius: "2px",
        overviewRulerColor: style.rulerColor || background,
        overviewRulerLane: vscode.OverviewRulerLane.Right,
        isWholeLine: config.highlightType() === "line"
      }));
    }
  }

  schedule(): void {
    if (this.timer) {
      clearTimeout(this.timer);
    }
    const self = this;
    this.timer = setTimeout(function run() { self.applyAll(); }, config.highlightDelay());
  }

  applyAll(): void {
    for (const editor of vscode.window.visibleTextEditors) {
      this.apply(editor);
    }
  }

  private apply(editor: vscode.TextEditor): void {
    const ranges = new Map<string, vscode.Range[]>();
    for (const tag of this.decorations.keys()) {
      ranges.set(tag, []);
    }
    if (config.highlight()) {
      const type = config.highlightType();
      const matches = parseText(editor.document.getText(), config.parserOptions(), editor.document.uri.path);
      for (const match of matches) {
        const list = ranges.get(match.tag);
        if (!list) {
          continue;
        }
        const end = type === "tag" ? match.column + match.tag.length : match.lineText.length;
        list.push(new vscode.Range(match.line, match.column, match.line, end));
      }
    }
    for (const [tag, decoration] of this.decorations) {
      editor.setDecorations(decoration, ranges.get(tag) || []);
    }
  }

  private disposeDecorations(): void {
    for (const decoration of this.decorations.values()) {
      decoration.dispose();
    }
    this.decorations.clear();
  }

  dispose(): void {
    if (this.timer) {
      clearTimeout(this.timer);
    }
    this.disposeDecorations();
  }
}
