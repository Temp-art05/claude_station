// Kept apart from cmTheme.ts so the diff tab can use it without loading CodeMirror.

/** Line → change kind, from the working-tree diff against HEAD. */
export type VcsMarks = Map<number, "a" | "m" | "d">;

/**
 * Turn a unified patch into per-line marks on the new side, the way the IDE
 * reads it: a run of deletions paired with additions is a modification, extra
 * additions are added lines, and deletions with nothing added mark the line
 * just above the gap (the triangle sits on its bottom edge).
 */
export function marksFromPatch(patch: string): VcsMarks {
  const marks: VcsMarks = new Map();
  let newNo = 0;
  let inHunk = false;
  let dels = 0;
  let adds: number[] = [];
  const flush = () => {
    adds.forEach((line, i) => marks.set(line, i < dels ? "m" : "a"));
    if (dels > 0 && adds.length === 0) marks.set(Math.max(1, newNo - 1), "d");
    dels = 0;
    adds = [];
  };
  for (const line of patch.split("\n")) {
    const h = /^@@ -\d+(?:,\d+)? \+(\d+)(?:,\d+)? @@/.exec(line);
    if (h) {
      flush();
      newNo = Number(h[1]);
      inHunk = true;
      continue;
    }
    if (!inHunk || line.startsWith("\\")) continue;
    if (line.startsWith("-")) dels += 1;
    else if (line.startsWith("+")) adds.push(newNo++);
    else if (line.startsWith(" ") || line === "") {
      flush();
      newNo += 1;
    } else {
      flush();
      inHunk = false;
    }
  }
  flush();
  return marks;
}
