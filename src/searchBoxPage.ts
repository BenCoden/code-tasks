// The page of the search box and the messages it sends. Has no VS Code dependency, so it can be unit tested.

export type BoxMessage = { type: "ready" } | { type: "search"; text: string };

// Returns undefined for anything the page doesn't send.
export function readBoxMessage(value: unknown): BoxMessage | undefined {
  if (typeof value !== "object" || value === null) {
    return undefined;
  }
  const { type, text } = value as { type?: unknown; text?: unknown };
  if (type === "ready") {
    return { type: "ready" };
  }
  return type === "search" && typeof text === "string" ? { type: "search", text: text.trim() } : undefined;
}

const STYLE = `
  body { margin: 0; padding: 4px 12px; }
  #box {
    display: flex; align-items: center; box-sizing: border-box; height: 26px; border-radius: 4px;
    color: var(--vscode-input-foreground); background: var(--vscode-input-background);
    border: 1px solid var(--vscode-input-border, var(--vscode-contrastBorder, transparent));
  }
  #box:has(#text:focus), #clear:focus-visible { outline: 1px solid var(--vscode-focusBorder); outline-offset: -1px; }
  #text {
    flex: 1; min-width: 0; height: 100%; box-sizing: border-box; padding: 0 6px; border: 0; outline: 0;
    color: inherit; background: transparent; font-family: var(--vscode-font-family); font-size: var(--vscode-font-size);
  }
  #text::placeholder { color: var(--vscode-input-placeholderForeground); opacity: 1; }
  #clear {
    display: flex; margin-right: 2px; padding: 3px; border: 0; border-radius: 4px;
    color: var(--vscode-icon-foreground); background: transparent; cursor: pointer;
  }
  #clear:hover { background: var(--vscode-toolbar-hoverBackground); outline: 1px dashed var(--vscode-contrastActiveBorder, transparent); }
  #clear[hidden] { display: none; }
`;

// Runs in the page. An update doesn't replace text that is still waiting to be sent.
export const SCRIPT = `
  const vscode = acquireVsCodeApi();
  const text = document.getElementById("text");
  const clear = document.getElementById("clear");
  let timer;

  function send() {
    clearTimeout(timer);
    timer = undefined;
    vscode.postMessage({ type: "search", text: text.value });
  }

  function onInput() {
    clear.hidden = text.value.length === 0;
    clearTimeout(timer);
    timer = setTimeout(send, 200);
  }

  function onClear() {
    text.value = "";
    clear.hidden = true;
    text.focus();
    send();
  }

  function onKey(event) {
    if (event.key === "Escape" && !event.isComposing && text.value.length > 0) {
      onClear();
    }
  }

  function onMessage(event) {
    if (timer === undefined) {
      text.value = event.data.text;
      clear.hidden = text.value.length === 0;
    }
  }

  // VS Code gives the focus to the page, not to the field.
  function onFocus() {
    if (document.activeElement === document.body) {
      text.focus();
    }
  }

  window.addEventListener("focus", onFocus);
  text.addEventListener("input", onInput);
  text.addEventListener("keydown", onKey);
  clear.addEventListener("click", onClear);
  window.addEventListener("message", onMessage);
  vscode.postMessage({ type: "ready" });
`;

export function searchBoxPage(nonce: string): string {
  return `<!DOCTYPE html>
<html lang="en">
<head>
<meta charset="UTF-8">
<meta http-equiv="Content-Security-Policy" content="default-src 'none'; style-src 'nonce-${nonce}'; script-src 'nonce-${nonce}';">
<title>Search tasks</title>
<style nonce="${nonce}">${STYLE}</style>
</head>
<body>
<div id="box">
<input id="text" type="text" placeholder="Search tasks" aria-label="Search tasks" autocomplete="off" spellcheck="false">
<button id="clear" type="button" title="Clear" aria-label="Clear search" hidden>
<svg width="14" height="14" viewBox="0 0 16 16" stroke="currentColor" stroke-width="1.2" aria-hidden="true"><path d="M4 4l8 8M12 4l-8 8"/></svg>
</button>
</div>
<script nonce="${nonce}">${SCRIPT}</script>
</body>
</html>`;
}
