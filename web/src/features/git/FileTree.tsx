import { useEffect, useMemo, useRef, useState } from "react";
import { cn } from "@/lib/utils";
import { isHiddenPath } from "./fileKinds";
import { FileIco, Ico, statusTone } from "./ide/IdeParts";
import { folderIconName } from "./ide/ideIcons";

interface DirNode {
  name: string;
  path: string;
  dirs: Map<string, DirNode>;
  files: { name: string; path: string }[];
}

function buildTree(paths: string[]): DirNode {
  const root: DirNode = { name: "", path: "", dirs: new Map(), files: [] };
  for (const p of paths) {
    const parts = p.split("/");
    let node = root;
    for (let i = 0; i < parts.length - 1; i += 1) {
      const name = parts[i]!;
      let child = node.dirs.get(name);
      if (!child) {
        child = { name, path: parts.slice(0, i + 1).join("/"), dirs: new Map(), files: [] };
        node.dirs.set(name, child);
      }
      node = child;
    }
    node.files.push({ name: parts[parts.length - 1]!, path: p });
  }
  return root;
}

/** A folder takes the colour of its most serious change, as the Project view does. */
const SEVERITY = ["U", "?", "D", "A", "R", "M"];
const letterOf = (raw: string) => raw.replace(/ /g, "")[0] ?? "";

interface Props {
  files: string[];
  selected: string | null;
  /** Paths with local changes → their porcelain status ("M", "??", "D"…). */
  statuses?: Map<string, string>;
  /**
   * Paths git is ignoring. They are listed — `.env` is a file people come here to
   * read — in the IDE's ignored colour, so nobody mistakes one for tracked.
   */
  ignored?: Set<string>;
  onOpen: (path: string) => void;
  /** Bump nonce to expand a path's ancestors and scroll it into view. */
  reveal?: { path: string; nonce: number } | null;
  /** Expand-all / collapse-all from the toolbar; bump nonce to apply. */
  bulk?: { mode: "expand" | "collapse"; nonce: number } | null;
}

/** Shared empty map so `activeOverrides` keeps a stable identity when reset. */
const EMPTY_OVERRIDES: Map<string, boolean> = new Map();

/** Lazy project tree: children render only when a directory is expanded. */
export function FileTree({ files, selected, statuses, ignored, onOpen, reveal, bulk }: Props) {
  const root = useMemo(() => buildTree(files), [files]);
  const revealRef = useRef<HTMLButtonElement | null>(null);

  /*
   * Which directories are expanded is DERIVED, not stored: a reveal opens the
   * ancestors of its path, and clicks are overrides on top of that. Overrides
   * are tagged with the reveal/bulk action current when they were made, so a new
   * one drops them — otherwise a folder you had collapsed would stay shut over
   * the very file you asked to be shown.
   */
  const stamp = `${reveal?.nonce ?? -1}:${bulk?.nonce ?? -1}`;
  const [overrides, setOverrides] = useState<{ stamp: string; map: Map<string, boolean> }>({
    stamp,
    map: new Map(),
  });
  const activeOverrides = overrides.stamp === stamp ? overrides.map : EMPTY_OVERRIDES;

  const revealedAncestors = useMemo(() => {
    const dirs = new Set<string>();
    if (!reveal) return dirs;
    const parts = reveal.path.split("/");
    for (let i = 1; i < parts.length; i += 1) dirs.add(parts.slice(0, i).join("/"));
    return dirs;
  }, [reveal]);

  // The parent clears `bulk` whenever it reveals, so a live `bulk` is always the
  // most recent instruction and wins over a reveal's ancestors.
  const isExpanded = (path: string) =>
    activeOverrides.get(path) ?? (bulk ? bulk.mode === "expand" : revealedAncestors.has(path));

  const toggle = (path: string) =>
    setOverrides({ stamp, map: new Map(activeOverrides).set(path, !isExpanded(path)) });

  // Scroll once the revealed rows have committed to the DOM.
  useEffect(() => {
    if (!reveal) return;
    const t = setTimeout(() => {
      revealRef.current?.scrollIntoView({ block: "center", behavior: "smooth" });
    }, 50);
    return () => clearTimeout(t);
  }, [reveal]);

  const changedDirs = useMemo(() => {
    const dirs = new Map<string, string>();
    for (const [p, raw] of statuses ?? []) {
      const letter = letterOf(raw);
      if (!letter) continue;
      const parts = p.split("/");
      for (let i = 1; i < parts.length; i += 1) {
        const dir = parts.slice(0, i).join("/");
        const prev = dirs.get(dir);
        if (!prev || SEVERITY.indexOf(letter) < SEVERITY.indexOf(letterOf(prev)))
          dirs.set(dir, raw);
      }
    }
    return dirs;
  }, [statuses]);

  const row = "flex h-6 w-full cursor-pointer items-center gap-1.5 rounded-md pr-2 text-left";

  const renderDir = (node: DirNode, depth: number) => {
    const dirs = [...node.dirs.values()].sort((a, b) => a.name.localeCompare(b.name));
    return (
      <>
        {dirs.map((dir) => {
          const isOpen = isExpanded(dir.path);
          const tone = statusTone(changedDirs.get(dir.path));
          return (
            <div key={dir.path}>
              <button
                onClick={() => toggle(dir.path)}
                style={{ paddingLeft: depth * 18 + 4 }}
                className={cn(row, "hover:bg-(--ide-hover)")}
              >
                <Ico name={isOpen ? "chevronDown" : "chevronRight"} />
                <Ico
                  name={folderIconName(
                    dir.path,
                    dir.files.map((f) => f.name),
                  )}
                />
                <span
                  className="truncate"
                  style={{
                    color:
                      tone ?? (dir.name.startsWith(".") ? "var(--ide-fg-muted)" : "var(--ide-fg)"),
                  }}
                >
                  {dir.name}
                </span>
              </button>
              {isOpen && renderDir(dir, depth + 1)}
            </div>
          );
        })}
        {node.files
          .slice()
          .sort((a, b) => a.name.localeCompare(b.name))
          .map((file) => {
            const raw = statuses?.get(file.path);
            const isIgnored = ignored?.has(file.path) ?? false;
            const tone =
              statusTone(raw) ??
              (isIgnored
                ? "var(--ide-ignored)"
                : isHiddenPath(file.path)
                  ? "var(--ide-fg-muted)"
                  : "var(--ide-fg)");
            return (
              <button
                key={file.path}
                ref={reveal && file.path === reveal.path ? revealRef : undefined}
                onClick={() => onOpen(file.path)}
                style={{ paddingLeft: depth * 18 + 4 + 22 }}
                title={file.path + (isIgnored ? " — ignored by git" : "")}
                className={cn(
                  row,
                  selected === file.path ? "bg-[#2e436e]" : "hover:bg-(--ide-hover)",
                )}
              >
                <FileIco path={file.path} />
                <span
                  className={cn("min-w-0 truncate", raw && letterOf(raw) === "D" && "line-through")}
                  style={{ color: tone }}
                >
                  {file.name}
                </span>
              </button>
            );
          })}
      </>
    );
  };

  if (files.length === 0) {
    return <p className="px-3 py-1 text-(--ide-fg-faint)">No files (not a git repo?).</p>;
  }
  return <div>{renderDir(root, 0)}</div>;
}
