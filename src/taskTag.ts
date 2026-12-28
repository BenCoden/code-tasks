export function replaceTaskTag(
  lineText: string,
  column: number,
  currentTag: string,
  nextTag: string
): string | null {
  if (column < 0 || !currentTag || !nextTag || currentTag === nextTag) {
    return null;
  }
  const end = column + currentTag.length;
  if (end > lineText.length) {
    return null;
  }
  const slice = lineText.slice(column, end);
  if (slice.toLowerCase() !== currentTag.toLowerCase()) {
    return null;
  }
  return lineText.slice(0, column) + nextTag + lineText.slice(end);
}
