import { useMemo } from "react";
import { cn } from "@/lib/utils";
import { ideIcon } from "./ide/ideIcons";

interface Cell {
  no: number;
  text: string;
}

type Row =
  | { kind: "hunk"; label: string; index: number }
  | { kind: "ctx" | "change"; left: Cell | null; right: Cell | null };

/**
 * Split a single-file unified patch into standalone hunk patches: each one is
 * the file header + that hunk, valid input for `git apply -R` on its own —
 * what the per-hunk Rollback button sends to the server.
 */
export function splitHunks(patch: string): string[] {
  const lines = patch.split("\n");
  const headerLines: string[] = [];
  const hunks: string[][] = [];
  let current: string[] | null = null;
  for (const line of lines) {
    if (line.startsWith("@@")) {
      current = [line];
      hunks.push(current);
    } else if (current) {
      // Hunk body: context/add/del/no-newline lines only; anything else ends it.
      if (/^[ +\-\\]/.test(line) || line === "") current.push(line);
      else current = null;
    } else {
      headerLines.push(line);
    }
  }
  const header = headerLines.filter((l) => l.trim() !== "").join("\n");
  return hunks.map((h) => `${header}\n${h.join("\n").replace(/\n+$/, "")}\n`);
}

/**
 * Turn one file's unified patch (`git diff HEAD -- <file>`) into side-by-side
 * rows. Deleted and added runs inside a hunk are zipped against each other, the
 * way JetBrains aligns them.
 */
export function parsePatchRows(patch: string): Row[] {
  const rows: Row[] = [];
  let oldNo = 0;
  let newNo = 0;
  let inHunk = false;
  let hunkIndex = -1;
  let dels: Cell[] = [];
  let adds: Cell[] = [];

  const flush = () => {
    const max = Math.max(dels.length, adds.length);
    for (let i = 0; i < max; i += 1) {
      rows.push({ kind: "change", left: dels[i] ?? null, right: adds[i] ?? null });
    }
    dels = [];
    adds = [];
  };

  for (const line of patch.split("\n")) {
    const hunk = /^@@ -(\d+)(?:,\d+)? \+(\d+)(?:,\d+)? @@(.*)$/.exec(line);
    if (hunk) {
      flush();
      oldNo = Number(hunk[1]);
      newNo = Number(hunk[2]);
      inHunk = true;
      hunkIndex += 1;
      rows.push({
        kind: "hunk",
        label: `@@ −${hunk[1]} +${hunk[2]} @@${hunk[3] ?? ""}`,
        index: hunkIndex,
      });
      continue;
    }
    if (!inHunk) continue;
    if (line.startsWith("\\")) continue; // "\ No newline at end of file"
    if (line.startsWith("-")) {
      dels.push({ no: oldNo++, text: line.slice(1) });
    } else if (line.startsWith("+")) {
      adds.push({ no: newNo++, text: line.slice(1) });
    } else if (line.startsWith(" ") || line === "") {
      flush();
      rows.push({
        kind: "ctx",
        left: { no: oldNo++, text: line.slice(1) },
        right: { no: newNo++, text: line.slice(1) },
      });
    } else {
      // "diff --git", "index", headers of the next file — hunk is over.
      flush();
      inHunk = false;
    }
  }
  flush();
  return rows;
}

type Tone = "ins" | "del" | "mod" | null;
const FILL: Record<string, string> = {
  ins: "var(--ide-diff-inserted)",
  del: "var(--ide-diff-deleted)",
  mod: "var(--ide-diff-modified)",
};

/** One side of a row: line number + text, filled by what happened to it. */
function Half({ cell, tone, edge }: { cell: Cell | null; tone: Tone; edge?: boolean }) {
  return (
    <div
      className={cn("flex min-w-0 flex-1", edge && "border-r border-(--ide-frame)")}
      style={{ background: cell ? (tone ? FILL[tone] : undefined) : "var(--ide-diff-filler)" }}
    >
      <span className="w-12 shrink-0 pr-3 text-right text-(--ide-line-no) select-none">
        {cell?.no ?? ""}
      </span>
      <span className="min-w-0 flex-1 pr-3 break-all whitespace-pre-wrap">{cell?.text ?? ""}</span>
    </div>
  );
}

export function SideBySideDiff({
  patch,
  onRevertHunk,
}: {
  patch: string;
  /** Present only for working-tree diffs: the Rollback action per hunk. */
  onRevertHunk?: (hunkIndex: number) => void;
}) {
  const rows = useMemo(() => parsePatchRows(patch), [patch]);

  if (rows.length === 0) {
    return <p className="p-4 text-(--ide-fg-faint)">Contents are identical.</p>;
  }

  return (
    <div className="ide-code h-full overflow-auto bg-(--ide-island)">
      {rows.map((row, i) => {
        if (row.kind === "hunk") {
          return (
            <div
              key={i}
              className="group flex h-7 items-center gap-2 bg-(--ide-caret-row) px-3 text-[12px] text-(--ide-fg-faint)"
            >
              <span className="min-w-0 flex-1 truncate">{row.label}</span>
              {onRevertHunk && (
                <button
                  onClick={() => onRevertHunk(row.index)}
                  title="Rollback this hunk — revert just these lines in the working tree"
                  className="inline-flex h-[22px] cursor-pointer items-center gap-1 rounded-md px-1.5 font-sans text-(--ide-fg-muted) opacity-0 transition-opacity group-hover:opacity-100 hover:bg-(--ide-hover-strong) hover:text-(--ide-fg)"
                >
                  <img src={ideIcon("vcs-revert")} alt="" className="ide-ico" /> Rollback
                </button>
              )}
            </div>
          );
        }
        if (row.kind === "ctx") {
          return (
            <div key={i} className="flex">
              <Half cell={row.left} tone={null} edge />
              <Half cell={row.right} tone={null} />
            </div>
          );
        }
        // Both sides present = a modified line; one side only = inserted/deleted.
        const both = !!row.left && !!row.right;
        return (
          <div key={i} className="flex">
            <Half cell={row.left} tone={both ? "mod" : "del"} edge />
            <Half cell={row.right} tone={both ? "mod" : "ins"} />
          </div>
        );
      })}
    </div>
  );
}
