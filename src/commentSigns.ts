// Comment signs that mean something else in other files, such as "i--" in C#. No VS Code dependency, so it can be unit tested.

export function isSql(path: string): boolean {
  return /\.(sql|pgsql|psql)$/i.test(path);
}

export function isRazor(path: string): boolean {
  return /\.(cshtml|razor)$/i.test(path);
}

// Regex source of the start of a comment. Empty for files where the regex setting is enough.
export function extraSign(path: string): string {
  return isSql(path) ? "--" : isRazor(path) ? "@\\*" : "";
}
