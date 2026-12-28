// Pure owner parsing with no VS Code dependency, so it can be unit tested.

export type OwnerFormat = "braces" | "parentheses" | "at";

export interface OwnedText {
  owner: string;    // empty when the task has no owner
  message: string;  // text with the owner and its separators removed
}

const NAME = "[A-Za-z][\\w.\\-]*";
const FULL_NAME = NAME + "(?: " + NAME + ")?";

const PATTERNS: Record<OwnerFormat, RegExp> = {
  braces: new RegExp("^\\{\\s*(" + FULL_NAME + ")\\s*\\}"),
  parentheses: new RegExp("^\\(\\s*(" + NAME + ")\\s*\\)"),
  at: new RegExp("^@(" + NAME + ")")
};

export function parseOwner(text: string, formats: OwnerFormat[]): OwnedText {
  for (const format of formats) {
    const pattern = PATTERNS[format];
    if (!pattern) {
      continue;
    }
    const match = pattern.exec(text);
    if (match !== null) {
      const owner = match[1].replace(/[.\-]+$/, "");
      const message = text.substring(match[0].length).replace(/^[\s:\-–—.,]+/, "").trim();
      return { owner: owner, message: message };
    }
  }
  return { owner: "", message: text };
}

// Owners are compared without case, so {OwnerA} and {ownera} are one person.
export function ownerKey(owner: string): string {
  return owner.toLowerCase();
}
