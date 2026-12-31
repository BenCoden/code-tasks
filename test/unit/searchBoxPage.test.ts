import * as assert from "node:assert";
import * as vm from "node:vm";
import { readBoxMessage, SCRIPT, searchBoxPage } from "../../src/searchBoxPage";

type Listener = (event: object) => void;

// Stands in for an element of the page, or for its window.
class FakeElement {
  value = "";
  hidden = true;
  focused = false;
  private readonly listeners = new Map<string, Listener>();

  addEventListener(name: string, listener: Listener): void {
    this.listeners.set(name, listener);
  }

  fire(name: string, event: object = {}): void {
    this.listeners.get(name)?.(event);
  }

  focus(): void {
    this.focused = true;
  }
}

describe("search box messages", function () {
  it("reads the messages of the page and trims the text", function () {
    assert.deepStrictEqual(readBoxMessage({ type: "ready" }), { type: "ready" });
    assert.deepStrictEqual(readBoxMessage({ type: "search", text: "  show the " }), { type: "search", text: "show the" });
    assert.deepStrictEqual(readBoxMessage({ type: "search", text: "" }), { type: "search", text: "" });
  });

  it("ignores anything else", function () {
    for (const value of [undefined, null, "search", 1, {}, { type: "other" }, { type: "search" }, { type: "search", text: 1 }]) {
      assert.strictEqual(readBoxMessage(value), undefined);
    }
  });
});

describe("search box page", function () {
  let text: FakeElement;
  let clear: FakeElement;
  let page: FakeElement;
  let sent: string[];
  let waiting: (() => void) | undefined;
  const body = {};
  let active: object;

  function type(value: string): void {
    text.value = value;
    text.fire("input");
  }

  function runTimer(): void {
    const run = waiting;
    waiting = undefined;
    run?.();
  }

  beforeEach(function () {
    text = new FakeElement();
    clear = new FakeElement();
    page = new FakeElement();
    sent = [];
    waiting = undefined;
    active = body;
    vm.runInNewContext(SCRIPT, {
      window: page,
      document: { body: body, get activeElement() { return active; }, getElementById: function getElementById(id: string) { return id === "text" ? text : clear; } },
      acquireVsCodeApi: function acquireVsCodeApi() {
        return { postMessage: function postMessage(message: object) { sent.push(JSON.stringify(message)); } };
      },
      setTimeout: function setTimeout(run: () => void) { waiting = run; return 1; },
      clearTimeout: function clearTimeout() { waiting = undefined; }
    });
    assert.deepStrictEqual(sent.splice(0), ['{"type":"ready"}']);
  });

  it("only allows its own script and style, and loads nothing", function () {
    const html = searchBoxPage("abc123");
    assert.ok(html.includes("default-src 'none'; style-src 'nonce-abc123'; script-src 'nonce-abc123';"));
    assert.ok(html.includes('<script nonce="abc123">'));
    assert.ok(html.includes('<style nonce="abc123">'));
    assert.ok(html.includes('aria-label="Search tasks"'));
    assert.doesNotMatch(html, /https?:|\ssrc=|\shref=|\sstyle=|\son\w+=/);
  });

  it("puts the cursor in the field when the page gets the focus", function () {
    active = clear;
    page.fire("focus");
    assert.strictEqual(text.focused, false);
    active = body;
    page.fire("focus");
    assert.strictEqual(text.focused, true);
  });

  it("sends the text once typing pauses", function () {
    type("s");
    type("show");
    assert.deepStrictEqual(sent, []);
    assert.strictEqual(clear.hidden, false);
    runTimer();
    assert.deepStrictEqual(sent, ['{"type":"search","text":"show"}']);
  });

  it("clears right away with Escape and with the button", function () {
    type("show");
    text.fire("keydown", { key: "Escape" });
    assert.strictEqual(text.value, "");
    type("total");
    clear.fire("click");
    assert.strictEqual(text.value, "");
    assert.strictEqual(clear.hidden, true);
    assert.strictEqual(text.focused, true);
    assert.strictEqual(waiting, undefined);
    assert.deepStrictEqual(sent, ['{"type":"search","text":""}', '{"type":"search","text":""}']);
  });

  it("leaves Escape alone when empty or while composing a character", function () {
    text.fire("keydown", { key: "Escape" });
    type("show");
    text.fire("keydown", { key: "Escape", isComposing: true });
    assert.strictEqual(text.value, "show");
    assert.deepStrictEqual(sent, []);
  });

  it("shows text from elsewhere, but not over what is being typed", function () {
    page.fire("message", { data: { text: "total" } });
    assert.strictEqual(text.value, "total");
    assert.strictEqual(clear.hidden, false);
    type("totals");
    page.fire("message", { data: { text: "" } });
    assert.strictEqual(text.value, "totals");
    runTimer();
    page.fire("message", { data: { text: "" } });
    assert.strictEqual(text.value, "");
    assert.strictEqual(clear.hidden, true);
  });
});
