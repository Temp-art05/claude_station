import { lazy, Suspense, useEffect, useMemo, useRef, useState } from "react";
import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import type { Project } from "@claude-station/shared";
import { useConfirm } from "@/components/ui/confirm";
import { Splitter } from "@/components/ui/Splitter";
import { usePanelActive } from "@/components/KeepAlive";
import { api, ApiError } from "@/lib/api";
import { projectKey, useUiDraft, useUiSet, useUiState } from "@/lib/uiStore";
import { fileUrl } from "@/lib/upload";
import { useScrollMemory } from "@/lib/useScrollMemory";
import { cn } from "@/lib/utils";
import { AUTOSAVE_MS, shouldAutosave } from "./autosave";
import { BranchMenu } from "./BranchMenu";
import { androidVectorToSvg, svgDataUrl } from "./androidVector";
import { FileTree } from "./FileTree";
import "./ide/ide.css";
import { marksFromPatch } from "./ide/vcsMarks";
import {
  Balloon,
  EditorTabs,
  FileIco,
  IdeButton,
  Ico,
  StripeButton,
  ToolButton,
  ToolHeader,
  statusTone,
  type EditorTab,
} from "./ide/IdeParts";
import { isHiddenPath, previewKind, type PreviewKind } from "./fileKinds";
import { MarkdownView } from "./MarkdownView";
import { SideBySideDiff, splitHunks } from "./SideBySideDiff";
import { CheckpointBadge, CheckpointStrip, type CheckpointView } from "./CheckpointStrip";
import { LedgerAttribution } from "./LedgerAttribution";
import { useGitWatch } from "./useGitWatch";

interface StatusResponse {
  cwd: string;
  isRepo: boolean;
  branch: { branch: string; ahead: number; behind: number } | null;
  files: { path: string; status: string; staged: boolean }[];
}

interface SearchResponse {
  files: string[];
  matches: { path: string; line: number; text: string }[];
}

interface TreeResponse {
  cwd: string;
  isRepo: boolean;
  files: string[];
  /** Listed but dimmed — `.env` and friends, which git is ignoring. */
  ignored: string[];
  truncated: boolean;
}

interface FileResponse {
  content: string;
  truncated: boolean;
  binary: boolean;
  hash: string;
}

/**
 * CodeMirror is a few hundred KB and this bundle is already over vite's warning
 * threshold — so it loads on the first Edit click, not on page load.
 */
const FileEditor = lazy(() => import("./FileEditor"));

interface LogEntry {
  hash: string;
  shortHash: string;
  author: string;
  date: string;
  subject: string;
  refs: string[];
  /** The session this commit was attributed to, when one could be established. */
  checkpoint: CheckpointView | null;
}

interface Changelist {
  id: string;
  name: string;
  files: string[];
}

/** Untracked in porcelain v1. Everything else is a change git already knows about. */
const isUntracked = (status: string) => status === "??" || status === "?";

/** Drag payload: which file is being moved, and out of which repo. */
const DND_MIME = "application/x-station-change";

/** Minimal unified-diff colouring — the "All changes" overview. */
function UnifiedDiff({ patch }: { patch: string }) {
  if (!patch.trim()) {
    return <p className="p-4 text-(--ide-fg-faint)">Contents are identical.</p>;
  }
  return (
    <div className="ide-code h-full overflow-auto bg-(--ide-island) py-1">
      {patch.split("\n").map((line, i) => {
        const add = line.startsWith("+") && !line.startsWith("+++");
        const del = line.startsWith("-") && !line.startsWith("---");
        const hunk = line.startsWith("@@");
        const meta = /^(diff |index |--- |\+\+\+ |new file|deleted file|similarity|rename )/.test(
          line,
        );
        return (
          <div
            key={i}
            className={cn(
              "px-4 break-all whitespace-pre-wrap",
              hunk && "mt-1 bg-(--ide-caret-row) text-(--ide-fg-faint)",
              meta && "text-(--ide-fg-faint)",
            )}
            style={{
              background: add
                ? "var(--ide-diff-inserted)"
                : del
                  ? "var(--ide-diff-deleted)"
                  : undefined,
            }}
          >
            {line || " "}
          </div>
        );
      })}
    </div>
  );
}

/** SVG is left out on purpose: it is text, and its source is the useful view. */
function isImagePath(path: string): boolean {
  return previewKind(path) === "image";
}

/**
 * `<img>` cannot send the token header, so the bytes endpoint takes it as `?t=`
 * — the same deal the knowledge downloads use.
 */
function rawSrc(projectId: string, pathId: string, file: string, rev: "worktree" | "head"): string {
  return fileUrl(
    `/api/projects/${projectId}/git/file/raw?pathId=${encodeURIComponent(pathId)}` +
      `&file=${encodeURIComponent(file)}&rev=${rev}`,
  );
}

/** One image on the pane's own backdrop, with the "missing on this side" case. */
function ImagePane({ src, label, missing }: { src: string; label: string; missing?: boolean }) {
  return (
    <div className="flex min-h-0 flex-1 flex-col">
      <p className="flex h-8 shrink-0 items-center px-3 text-(--ide-fg-muted)">{label}</p>
      <div className="grid min-h-0 flex-1 place-items-center overflow-auto p-4">
        {missing ? (
          <p className="text-(--ide-fg-faint)">No file on this side</p>
        ) : (
          <img
            src={src}
            alt={label}
            className="max-h-full max-w-full object-contain"
            // A checkerboard would fight the UI; a mid grey shows both a white
            // logo and a dark one without lying about the image's own background.
            style={{ backgroundColor: "rgb(255 255 255 / 6%)" }}
          />
        )}
      </div>
    </div>
  );
}

/**
 * SVG and Android vector drawables, drawn instead of dumped as markup. Both go
 * through `<img>`: a repo file is untrusted input, and an `<img>` neither runs
 * script inside an SVG nor lets it reach out of the page.
 */
function VectorPane({ src, note }: { src: string; note?: string }) {
  return (
    <div className="flex h-full min-h-0 flex-col">
      <div className="grid min-h-0 flex-1 place-items-center overflow-auto p-6 text-(--ide-fg)">
        {/* An icon declares its own 14dp and would render 14px. Vectors scale, so
            the preview is sized by the pane and capped, not by the file. */}
        <img
          src={src}
          alt="Vector preview"
          className="h-[min(100%,20rem)] w-[min(100%,20rem)] object-contain"
        />
      </div>
      {note && <p className="bg-[#44321d] px-3 py-2 text-[#e8c48a]">{note}</p>}
    </div>
  );
}

/**
 * One query, two groups: paths that match, then lines that match. Clicking a hit
 * opens the file; jumping to the exact line needs the editor's scroll API and is
 * not here yet, so the matching line is printed in full instead.
 */
function SearchResults({
  data,
  loading,
  query,
  ignored,
  onOpen,
}: {
  data?: SearchResponse;
  loading: boolean;
  query: string;
  ignored: Set<string>;
  onOpen: (path: string) => void;
}) {
  if (!data) {
    return <p className="px-2 py-1 text-(--ide-fg-faint)">{loading ? "Searching…" : ""}</p>;
  }
  if (data.files.length === 0 && data.matches.length === 0) {
    return <p className="px-2 py-1 text-(--ide-fg-faint)">Nothing found for “{query}”.</p>;
  }
  return (
    <div className="space-y-2">
      {data.files.length > 0 && (
        <div>
          <p className="flex h-6 items-center px-2 font-semibold">
            Files{" "}
            <span className="ml-1.5 font-normal text-(--ide-fg-faint)">{data.files.length}</span>
          </p>
          {data.files.map((path) => (
            <button
              key={path}
              onClick={() => onOpen(path)}
              title={path}
              className="flex h-6 w-full cursor-pointer items-center gap-1.5 rounded-md px-2 text-left hover:bg-(--ide-hover)"
            >
              <FileIco path={path} />
              <span
                className="shrink-0"
                style={{ color: ignored.has(path) ? "var(--ide-ignored)" : undefined }}
              >
                {path.split("/").pop()}
              </span>
              <span className="min-w-0 truncate text-(--ide-fg-faint)">
                {path.includes("/") ? path.slice(0, path.lastIndexOf("/")) : ""}
              </span>
            </button>
          ))}
        </div>
      )}
      {data.matches.length > 0 && (
        <div>
          <p className="flex h-6 items-center px-2 font-semibold">
            Matches{" "}
            <span className="ml-1.5 font-normal text-(--ide-fg-faint)">{data.matches.length}</span>
          </p>
          {data.matches.map((hit, i) => (
            <button
              key={`${hit.path}:${hit.line}:${i}`}
              onClick={() => onOpen(hit.path)}
              title={`${hit.path}:${hit.line}`}
              className="block w-full cursor-pointer rounded-md px-2 py-1 text-left hover:bg-(--ide-hover)"
            >
              <span className="flex items-center gap-1.5 text-(--ide-fg-muted)">
                <FileIco path={hit.path} />
                <span className="truncate">{hit.path.split("/").pop()}</span>
                <span className="shrink-0 text-(--ide-fg-faint)">{hit.line}</span>
              </span>
              <span className="ide-code block truncate pl-[22px]">{hit.text.trim()}</span>
            </button>
          ))}
        </div>
      )}
    </div>
  );
}

/** Read-only file viewer with line numbers — the tree's editor pane. */
/** PDF, video and audio, shown by the browser's own viewers from the raw bytes. */
function MediaPane({ kind, src }: { kind: Exclude<PreviewKind, "text" | "image">; src: string }) {
  if (kind === "pdf")
    return <iframe src={src} title="PDF preview" className="h-full w-full bg-white" />;
  return (
    <div className="grid h-full place-items-center bg-(--ide-island) p-6">
      {kind === "video" ? (
        <video src={src} controls className="max-h-full max-w-full rounded-xl" />
      ) : (
        <audio src={src} controls className="w-full max-w-lg" />
      )}
    </div>
  );
}

function FileView({
  file,
  media,
}: {
  file: FileResponse;
  /** Set for files the browser can show itself (images incl. SVG, PDF, video, audio). */
  media?: { kind: PreviewKind; src: string } | null;
}) {
  if (media?.kind === "image") return <ImagePane src={media.src} label="Working tree" />;
  if (media && media.kind !== "text") return <MediaPane kind={media.kind} src={media.src} />;
  if (file.binary) {
    return (
      <div className="grid h-full place-items-center p-6 text-center">
        <div>
          <p className="font-semibold">No preview for this file type</p>
          <p className="mt-1 text-(--ide-fg-muted)">It's binary — open it from Finder or an IDE.</p>
        </div>
      </div>
    );
  }
  const lines = file.content.split("\n");
  return (
    <div className="ide-code h-full overflow-auto bg-(--ide-island) py-1">
      {lines.map((line, i) => (
        <div key={i} className="flex">
          <span className="w-12 shrink-0 pr-3 text-right text-(--ide-line-no) select-none">
            {i + 1}
          </span>
          <span className="min-w-0 flex-1 pr-3 break-all whitespace-pre-wrap">{line}</span>
        </div>
      ))}
      {file.truncated && (
        <p className="bg-[#44321d] px-3 py-1.5 text-[#e8c48a]">File truncated at 1 MB.</p>
      )}
    </div>
  );
}

/**
 * Tick-all with a real third state. `indeterminate` exists only as a DOM
 * property — there is no attribute for it — so it has to be set through a ref.
 */
function TriCheckbox({
  checked,
  indeterminate,
  onToggle,
  title,
}: {
  checked: boolean;
  indeterminate: boolean;
  onToggle: () => void;
  title: string;
}) {
  return (
    <input
      type="checkbox"
      ref={(el) => {
        if (el) el.indeterminate = indeterminate;
      }}
      checked={checked}
      onChange={onToggle}
      onClick={(e) => e.stopPropagation()}
      title={title}
      className="shrink-0 accent-(--color-accent)"
    />
  );
}

type Selection =
  | { type: "change"; path: string }
  | { type: "file"; path: string }
  | { type: "commit"; hash: string; subject: string; file?: string }
  | null;

export function DiffTab({ project }: { project: Project }) {
  const confirm = useConfirm();
  const qc = useQueryClient();
  const panelActive = usePanelActive();
  const ui = (...parts: string[]) => projectKey(project.id, "diff", ...parts);
  const [storedPathId, setPathId] = useUiState(ui("pathId"), project.paths[0]?.id ?? "");
  // A repo can be removed from the project between visits.
  const pathId = project.paths.some((p) => p.id === storedPathId)
    ? storedPathId
    : (project.paths[0]?.id ?? "");
  const [storedSelection, setSelected] = useUiState<Selection>(ui(pathId, "selection"), null);
  // Everything starts checked, Android Studio style — we track the unchecks.
  const [unchecked, setUnchecked] = useUiSet(ui(pathId, "unchecked"));
  // The one piece of typed-but-unsent text here — it outlives tab switches,
  // route changes and reloads until it is actually committed.
  const [message, setMessage] = useUiDraft(ui(pathId, "commitMessage"));
  const [amend, setAmend] = useUiState(ui("amend"), false);
  const [sideBySide, setSideBySide] = useUiState(ui("sideBySide"), true);
  // Android Studio layout: one tool window on the left (Project or Commit), the
  // Git log docked at the bottom, and the editor holding several files as tabs.
  const [leftTool, setLeftTool] = useUiState<"project" | "commit" | null>(ui("leftTool"), "commit");
  const [gitOpen, setGitOpen] = useUiState(ui("gitPanel"), false);
  const [gitHeight, setGitHeight] = useUiState(ui("gitHeight"), 280);
  const [storedTabs, setTabs] = useUiState<NonNullable<Selection>[]>(ui(pathId, "tabs"), []);
  const [logCommit, setLogCommit] = useUiState<{ hash: string; subject: string } | null>(
    ui(pathId, "logCommit"),
    null,
  );
  const [logFilter, setLogFilter] = useState("");
  const [bulk, setBulk] = useState<{ mode: "expand" | "collapse"; nonce: number } | null>(null);
  const [cursor, setCursor] = useState<{ line: number; col: number } | null>(null);
  const [mdSource, setMdSource] = useUiState(ui("mdSource"), false); // .md: preview ⟷ source
  // Same idea for the two file types a browser can draw but not read usefully.
  const [vectorSource, setVectorSource] = useUiState(ui("vectorSource"), false);
  const [query, setQuery] = useUiState(ui("search"), "");
  // Ignored (.env, build output) and dotfiles are noise most of the time; one
  // toggle brings them back. Changed files always show, whatever the mode.
  const [showHidden, setShowHidden] = useUiState(ui("showHidden"), false);
  const [collapsed, setCollapsed] = useUiSet(ui(pathId, "collapsedGroups"));
  // Pane sizes in px — dragged by the user, remembered like every other bit of
  // tab state. Height is for the Changes block; the rest of the column flexes.
  const [colWidth, setColWidth] = useUiState(ui("colWidth"), 320);
  // Transient by design: a one-shot scroll target and a toast. Both *should*
  // die with the panel — restoring either would be noise, not continuity.
  const [reveal, setReveal] = useState<{ path: string; nonce: number } | null>(null);
  const [notice, setNotice] = useState<{ tone: "ok" | "err"; text: string } | null>(null);
  const [dragOver, setDragOver] = useState<string | null>(null);
  /**
   * Unsaved edit buffers, keyed by path — a file with no entry here is clean and
   * renders straight from the query, so a change on disk needs no reseeding.
   *
   * Keyed rather than a single buffer: editing file A then switching to B would
   * otherwise drop A's unsaved work without a word. Transient on purpose too —
   * persisting it would mean silently restoring an old version of a file an agent
   * has since rewritten. `baseHash` is the version the buffer forked from; the
   * whole overwrite guard hangs off it.
   */
  const [buffers, setBuffers] = useState<Record<string, { text: string; baseHash: string }>>({});
  /** Paths whose last save hit a 409 — autosave stays off for them until resolved. */
  const [conflictPaths, setConflictPaths] = useState<Record<string, true>>({});
  // KeepAlive covers tab switches; these cover leaving the project entirely,
  // which still unmounts the panel.
  const changesScroll = useScrollMemory<HTMLDivElement>(ui(pathId, "scroll", "changes"));
  const treeScroll = useScrollMemory<HTMLDivElement>(ui(pathId, "scroll", "files"));
  const logScroll = useScrollMemory<HTMLDivElement>(ui(pathId, "scroll", "history"));

  const statusKey = ["git-status", project.id, pathId];
  const { data: status } = useQuery({
    queryKey: statusKey,
    queryFn: () =>
      api.get<StatusResponse>(`/api/projects/${project.id}/git/status?pathId=${pathId}`),
    enabled: !!pathId,
    // The watcher below is the real refresh path. This is the safety net for
    // when it can't come up (OS limits, odd filesystem), so it stays slow —
    // `git status` on a large repo is not something to run every few seconds.
    refetchInterval: panelActive ? 20000 : false,
  });

  const changes = useMemo(() => status?.files ?? [], [status?.files]);
  const changedSet = new Set(changes.map((f) => f.path));
  const statusMap = useMemo(() => new Map(changes.map((f) => [f.path, f.status])), [changes]);
  /** An added image has no HEAD side, a deleted one has no worktree side. */
  const changeStatusOf = (path: string) => changes.find((f) => f.path === path)?.status ?? "";
  // A restored selection can point at a file that has since been committed or
  // reverted. Derived rather than written back — correcting it with a state
  // update would fight the store on every render. Waits for `status`, so the
  // first render (before it loads) doesn't discard a perfectly good selection.
  const selected: Selection =
    storedSelection?.type === "change" && status && !changedSet.has(storedSelection.path)
      ? null
      : storedSelection;

  // ── Editor tabs ────────────────────────────────────────────────────────────
  const tabKey = (t: NonNullable<Selection>) =>
    t.type === "commit" ? `commit:${t.hash}:${t.file ?? ""}` : `${t.type}:${t.path}`;
  // A diff tab for a file since committed or reverted drops out, like the selection.
  const tabs = storedTabs.filter(
    (t) => !(t.type === "change" && status && !changedSet.has(t.path)),
  );
  const activeKey = selected ? tabKey(selected) : null;
  /** Show something in the editor, opening a tab for it the first time. */
  const openTab = (sel: NonNullable<Selection>) => {
    setSelected(sel);
    if (!storedTabs.some((t) => tabKey(t) === tabKey(sel))) setTabs([...storedTabs, sel]);
  };
  const closeTab = (key: string) => {
    const i = tabs.findIndex((t) => tabKey(t) === key);
    setTabs(storedTabs.filter((t) => tabKey(t) !== key));
    if (key !== activeKey) return;
    const rest = tabs.filter((t) => tabKey(t) !== key);
    setSelected(rest[Math.min(i, rest.length - 1)] ?? null);
  };

  const { data: tree } = useQuery({
    queryKey: ["git-tree", project.id, pathId],
    queryFn: () => api.get<TreeResponse>(`/api/projects/${project.id}/git/tree?pathId=${pathId}`),
    enabled: !!pathId,
  });
  // One flat list so the tree keeps its own sort; the set is what dims them.
  const ignoredSet = useMemo(() => new Set(tree?.ignored ?? []), [tree?.ignored]);
  const treeFiles = useMemo(() => {
    const all = [...(tree?.files ?? []), ...(tree?.ignored ?? [])].sort();
    if (showHidden) return all;
    return all.filter((f) => statusMap.has(f) || (!ignoredSet.has(f) && !isHiddenPath(f)));
  }, [tree?.files, tree?.ignored, showHidden, ignoredSet, statusMap]);
  const hiddenCount = (tree?.files.length ?? 0) + (tree?.ignored.length ?? 0) - treeFiles.length;

  // Debounced so a five-letter word doesn't run five greps over the repo.
  const [debouncedQuery, setDebouncedQuery] = useState(query);
  useEffect(() => {
    const timer = setTimeout(() => setDebouncedQuery(query), 250);
    return () => clearTimeout(timer);
  }, [query]);
  const searching = debouncedQuery.trim().length >= 2;
  const { data: search, isFetching: searchLoading } = useQuery({
    queryKey: ["git-search", project.id, pathId, debouncedQuery],
    queryFn: () =>
      api.get<SearchResponse>(
        `/api/projects/${project.id}/git/search?pathId=${pathId}&q=${encodeURIComponent(debouncedQuery)}`,
      ),
    enabled: !!pathId && searching,
  });

  const { data: history } = useQuery({
    queryKey: ["git-log", project.id, pathId],
    queryFn: () =>
      api.get<{ commits: LogEntry[] }>(`/api/projects/${project.id}/git/log?pathId=${pathId}`),
    enabled: !!pathId && gitOpen,
  });

  const changelistKey = ["git-changelists", project.id, pathId];
  const { data: changelistData } = useQuery({
    queryKey: changelistKey,
    queryFn: () =>
      api.get<{ changelists: Changelist[] }>(
        `/api/projects/${project.id}/git/changelists?pathId=${pathId}`,
      ),
    enabled: !!pathId,
  });

  const changeSelected = selected?.type === "change" ? selected.path : null;
  // The commit list already carries each commit's checkpoint, so selecting one
  // costs no extra request.
  const commitCheckpointId =
    selected?.type === "commit"
      ? (history?.commits.find((c) => c.hash === selected.hash)?.checkpoint?.id ?? null)
      : null;
  const { data: diff } = useQuery({
    queryKey: ["git-diff", project.id, pathId, changeSelected],
    queryFn: () =>
      api.get<{ patch: string }>(
        `/api/projects/${project.id}/git/diff?pathId=${pathId}${
          changeSelected ? `&file=${encodeURIComponent(changeSelected)}` : ""
        }`,
      ),
    enabled: !!pathId && (selected === null || selected.type === "change"),
  });

  const fileSelected = selected?.type === "file" ? selected.path : null;
  const isSvg = !!fileSelected && fileSelected.toLowerCase().endsWith(".svg");
  const { data: fileContent } = useQuery({
    queryKey: ["git-file", project.id, pathId, fileSelected],
    queryFn: () =>
      api.get<FileResponse>(
        `/api/projects/${project.id}/git/file?pathId=${pathId}&file=${encodeURIComponent(fileSelected!)}`,
      ),
    enabled: !!pathId && !!fileSelected,
  });

  // Change bars for the open file: its diff against HEAD (same cache entry as
  // its diff tab), or "everything is new" for a file git does not track yet.
  const fileStatus = fileSelected ? statusMap.get(fileSelected) : undefined;
  const { data: fileDiff } = useQuery({
    queryKey: ["git-diff", project.id, pathId, fileSelected],
    queryFn: () =>
      api.get<{ patch: string }>(
        `/api/projects/${project.id}/git/diff?pathId=${pathId}&file=${encodeURIComponent(fileSelected!)}`,
      ),
    enabled: !!pathId && !!fileSelected && !!fileStatus && !isUntracked(fileStatus),
  });
  const vcsMarks = useMemo(() => {
    if (!fileStatus) return null;
    if (isUntracked(fileStatus)) return "all" as const;
    return fileDiff ? marksFromPatch(fileDiff.patch) : null;
  }, [fileStatus, fileDiff]);

  const commitSel = selected?.type === "commit" ? selected : null;
  const { data: commitFilesData } = useQuery({
    queryKey: ["git-commit-files", project.id, pathId, logCommit?.hash],
    queryFn: () =>
      api.get<{ files: { path: string; status: string }[] }>(
        `/api/projects/${project.id}/git/commit-files?pathId=${pathId}&hash=${logCommit!.hash}`,
      ),
    enabled: !!pathId && gitOpen && !!logCommit,
  });
  const { data: commitPatch } = useQuery({
    queryKey: ["git-show", project.id, pathId, commitSel?.hash, commitSel?.file],
    queryFn: () =>
      api.get<{ patch: string }>(
        `/api/projects/${project.id}/git/show?pathId=${pathId}&hash=${commitSel!.hash}&file=${encodeURIComponent(commitSel!.file!)}`,
      ),
    enabled: !!pathId && !!commitSel?.file,
  });

  /*
   * Android vector drawables are converted here rather than on the server: the
   * text is already loaded for the editor, and a DOMParser costs nothing next to
   * a round trip. `null` means "not a vector we understand" — the source view.
   */
  const vector = useMemo(() => {
    if (!fileSelected || !fileContent || fileContent.binary) return null;
    if (!fileSelected.toLowerCase().endsWith(".xml")) return null;
    return androidVectorToSvg(fileContent.content);
  }, [fileSelected, fileContent]);
  const vectorPreview = (isSvg || !!vector) && !vectorSource;

  const refreshAll = () => {
    void qc.invalidateQueries({ queryKey: statusKey });
    void qc.invalidateQueries({ queryKey: ["git-diff", project.id, pathId] });
    void qc.invalidateQueries({ queryKey: ["git-tree", project.id, pathId] });
    void qc.invalidateQueries({ queryKey: ["git-file", project.id, pathId] });
    void qc.invalidateQueries({ queryKey: ["git-log", project.id, pathId] });
  };

  // This is what makes the tab live: the server watches the working tree and
  // every change re-runs the queries above, including the open diff — which the
  // old 5s status poll never touched, so the diff pane sat stale until a reload.
  const watching = useGitWatch(project.id, pathId, panelActive, refreshAll);

  const revert = useMutation({
    mutationFn: (files: string[]) =>
      api.post(`/api/projects/${project.id}/git/revert`, { files, pathId }),
    onSuccess: refreshAll,
  });

  const addToVcs = useMutation({
    mutationFn: (files: string[]) =>
      api.post(`/api/projects/${project.id}/git/add`, { files, pathId }),
    onSuccess: refreshAll,
    onError: (err: unknown) =>
      setNotice({ tone: "err", text: err instanceof Error ? err.message : String(err) }),
  });

  const deleteUnversioned = useMutation({
    mutationFn: (files: string[]) =>
      api.post<{ deleted: number }>(`/api/projects/${project.id}/git/delete-files`, {
        files,
        pathId,
      }),
    onSuccess: (r, files) => {
      setNotice({ tone: "ok", text: `Deleted ${r.deleted} file(s)` });
      if (files.includes(changeSelected ?? "")) setSelected(null);
      refreshAll();
    },
    onError: (err: unknown) =>
      setNotice({ tone: "err", text: err instanceof Error ? err.message : String(err) }),
  });

  const saveFile = useMutation({
    mutationFn: ({
      silent: _silent,
      ...v
    }: {
      file: string;
      content: string;
      baseHash: string;
      silent?: boolean;
    }) => api.put<{ hash: string }>(`/api/projects/${project.id}/git/file`, { pathId, ...v }),
    onSuccess: (r, v) => {
      // Autosave stays quiet: a toast every 1.2s while typing is noise, not news.
      if (!v.silent) setNotice({ tone: "ok", text: `Saved ${v.file}` });
      // Write the result straight into the cache instead of waiting for the
      // refetch: in that gap the query still holds the OLD content and hash,
      // which looks exactly like "someone else just wrote this file" and would
      // flash the editor back to the previous version.
      qc.setQueryData<FileResponse>(["git-file", project.id, pathId, v.file], (old) =>
        old ? { ...old, content: v.content, hash: r.hash } : old,
      );
      dropBuffer(v.file);
      setConflictPaths((prev) => {
        if (!prev[v.file]) return prev;
        const next = { ...prev };
        delete next[v.file];
        return next;
      });
      refreshAll();
    },
    onError: (err: unknown, v) => {
      setNotice({ tone: "err", text: err instanceof Error ? err.message : String(err) });
      // A 409 must latch. Without this, autosave retries every 1.2s — each attempt
      // failing — because `fileContent.hash` still matches `baseHash` until the
      // refetch lands, so nothing else would tell autosave to stand down.
      if (err instanceof ApiError && err.status === 409) {
        setConflictPaths((prev) => ({ ...prev, [v.file]: true }));
        void qc.invalidateQueries({ queryKey: ["git-file", project.id, pathId, v.file] });
      }
    },
  });

  const revertHunk = useMutation({
    mutationFn: (patch: string) =>
      api.post(`/api/projects/${project.id}/git/revert-hunk`, { patch, pathId }),
    onSuccess: () => {
      setNotice({ tone: "ok", text: "Hunk rolled back" });
      refreshAll();
    },
    onError: (err: unknown) =>
      setNotice({ tone: "err", text: err instanceof Error ? err.message : String(err) }),
  });

  const refreshChangelists = () => void qc.invalidateQueries({ queryKey: changelistKey });

  const createList = useMutation({
    mutationFn: (name: string) =>
      api.post(`/api/projects/${project.id}/git/changelists`, { pathId, name }),
    onSuccess: refreshChangelists,
  });
  const renameList = useMutation({
    mutationFn: (v: { id: string; name: string }) =>
      api.patch(`/api/projects/${project.id}/git/changelists/${v.id}`, { name: v.name }),
    onSuccess: refreshChangelists,
  });
  const deleteList = useMutation({
    mutationFn: (id: string) => api.delete(`/api/projects/${project.id}/git/changelists/${id}`),
    onSuccess: refreshChangelists,
  });
  const moveFiles = useMutation({
    mutationFn: (v: { clId: string | null; paths: string[] }) =>
      api.post(`/api/projects/${project.id}/git/changelist-files`, { pathId, ...v }),
    onSuccess: refreshChangelists,
  });

  const doCommit = useMutation({
    mutationFn: (push: boolean) =>
      api.post<{ summary: string; pushed: boolean }>(`/api/projects/${project.id}/git/commit`, {
        pathId,
        files: checkedFiles,
        message,
        amend,
        push,
      }),
    onSuccess: (r) => {
      setNotice({ tone: "ok", text: `${r.summary}${r.pushed ? " — pushed ✓" : ""}` });
      setMessage("");
      setAmend(false);
      setSelected(null);
      refreshAll();
      refreshChangelists();
    },
    onError: (err: unknown) =>
      setNotice({ tone: "err", text: err instanceof Error ? err.message : String(err) }),
  });

  const checkedFiles = changes.map((f) => f.path).filter((p) => !unchecked.has(p));
  const canCommit =
    checkedFiles.length > 0 && (amend || message.trim().length > 0) && !doCommit.isPending;

  const toggleCheck = (path: string) => {
    const next = new Set(unchecked);
    if (next.has(path)) next.delete(path);
    else next.add(path);
    setUnchecked(next);
  };

  /**
   * Tick-all for one group. Deliberately scoped to the group's own files: a
   * top-level "check everything" that reached into the other groups would
   * silently re-tick files the user had just cleared there.
   */
  const toggleGroup = (paths: string[], allChecked: boolean) => {
    const next = new Set(unchecked);
    for (const p of paths) {
      if (allChecked) next.add(p);
      else next.delete(p);
    }
    setUnchecked(next);
  };

  const toggleCollapsed = (id: string) => {
    const next = new Set(collapsed);
    if (next.has(id)) next.delete(id);
    else next.add(id);
    setCollapsed(next);
  };

  // ── Grouping ───────────────────────────────────────────────────────────────
  // Unversioned files are their own node and never join a changelist: the group
  // is defined by "git doesn't track this yet", and it owns the Add action.
  const tracked = changes.filter((f) => !isUntracked(f.status));
  const untracked = changes.filter((f) => isUntracked(f.status));
  const lists = changelistData?.changelists ?? [];
  const assigned = new Map<string, string>();
  for (const l of lists) for (const p of l.files) assigned.set(p, l.id);
  // A file in a changelist that has since been committed or reverted is gone
  // from `status`; filtering here is what keeps stale mappings invisible.
  const groups: { id: string; name: string; files: typeof tracked; custom: boolean }[] = [
    {
      id: "default",
      name: "Changes",
      files: tracked.filter((f) => !assigned.has(f.path)),
      custom: false,
    },
    ...lists.map((l) => ({
      id: l.id,
      name: l.name,
      files: tracked.filter((f) => assigned.get(f.path) === l.id),
      custom: true,
    })),
  ];

  // ── Editing ────────────────────────────────────────────────────────────────
  // The file pane is always editable — no Edit button to press. Binary and
  // truncated files stay read-only: saving a truncated file would silently drop
  // everything past the 1 MB the viewer received.
  const editable = !!fileSelected && !!fileContent && !fileContent.binary && !fileContent.truncated;
  const dirtyBuf = fileSelected ? buffers[fileSelected] : undefined;
  const dirty = !!dirtyBuf;
  const editorText = dirtyBuf?.text ?? fileContent?.content ?? "";
  // While dirty this stays frozen at the forked-from version, which is both what
  // the save guard needs and what keeps the editor from remounting mid-typing.
  const editorBase = dirtyBuf?.baseHash ?? fileContent?.hash ?? "";
  // Dirty AND the file moved underneath us — someone else (very likely an agent)
  // wrote it. Never resolve this silently; the user picks. The latched 409 counts
  // too: right after the rejection the refetch hasn't landed, so the hashes still
  // look equal even though the server just told us otherwise.
  const conflicted =
    dirty &&
    ((!!fileContent && fileContent.hash !== dirtyBuf.baseHash) || !!conflictPaths[fileSelected!]);
  const onEditorChange = (text: string) => {
    if (!fileSelected) return;
    setBuffers((prev) => ({
      ...prev,
      [fileSelected]: { text, baseHash: prev[fileSelected]?.baseHash ?? fileContent?.hash ?? "" },
    }));
  };

  const dropBuffer = (path: string) => {
    setBuffers((prev) => {
      const next = { ...prev };
      delete next[path];
      return next;
    });
    setConflictPaths((prev) => {
      if (!prev[path]) return prev;
      const next = { ...prev };
      delete next[path];
      return next;
    });
  };

  const commitEdit = (baseHash = editorBase, silent = false) => {
    if (!fileSelected || !dirty) return;
    saveFile.mutate({ file: fileSelected, content: editorText, baseHash, silent });
  };

  // Autosave: 1.2s after the last keystroke. `editorText` in the deps is what makes
  // each keystroke restart the timer instead of letting the first one win.
  const armAutosave = shouldAutosave({
    dirty,
    editable,
    conflicted,
    saving: saveFile.isPending,
  });
  useEffect(() => {
    if (!armAutosave || !fileSelected) return;
    const t = setTimeout(() => commitEdit(editorBase, true), AUTOSAVE_MS);
    return () => clearTimeout(t);
    // `commitEdit` is rebuilt every render; listing it would re-arm the timer on
    // every render rather than on every edit.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [armAutosave, fileSelected, editorText, editorBase]);

  // Switching files inside the autosave window would otherwise leave that buffer
  // unsaved with nothing on screen saying so — now there is no indicator at all,
  // so the switch itself has to flush it. Conflicted buffers are left alone: they
  // would only 409 again, and their banner is waiting when you come back.
  const prevFile = useRef<string | null>(null);
  useEffect(() => {
    const prev = prevFile.current;
    prevFile.current = fileSelected;
    if (!prev || prev === fileSelected) return;
    const buf = buffers[prev];
    if (!buf || conflictPaths[prev]) return;
    saveFile.mutate({ file: prev, content: buf.text, baseHash: buf.baseHash, silent: true });
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [fileSelected]);

  const askDelete = (paths: string[]) => {
    const what = paths.length === 1 ? paths[0] : `${paths.length} unversioned files`;
    void confirm({
      title: `Delete ${what} from disk?`,
      body: "Unversioned files have no committed version to restore from — this cannot be undone.",
      confirmLabel: "Delete",
      tone: "danger",
    }).then((ok) => ok && deleteUnversioned.mutate(paths));
  };

  const selectedIsUntracked = !!changeSelected && untracked.some((f) => f.path === changeSelected);

  // Del/Backspace on the selected row. Scoped to unversioned files on purpose:
  // tracked files already have Rollback, and a mistyped key should never be able
  // to remove a file the repo is carrying.
  useEffect(() => {
    if (!panelActive || !selectedIsUntracked || !changeSelected) return;
    const onKey = (e: KeyboardEvent) => {
      if (e.key !== "Delete" && e.key !== "Backspace") return;
      // Without this, Backspace while writing a commit message deletes a file.
      const t = e.target as HTMLElement | null;
      if (t && (t.isContentEditable || ["INPUT", "TEXTAREA", "SELECT"].includes(t.tagName))) return;
      e.preventDefault();
      askDelete([changeSelected]);
    };
    window.addEventListener("keydown", onKey);
    return () => window.removeEventListener("keydown", onKey);
    // `askDelete` closes over react-query's `mutate`, which is stable; listing it
    // would re-bind the listener on every render for no behavioural gain.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [panelActive, selectedIsUntracked, changeSelected]);

  const onDropInto = (clId: string | null) => (e: React.DragEvent) => {
    e.preventDefault();
    setDragOver(null);
    const path = e.dataTransfer.getData(DND_MIME);
    if (path) moveFiles.mutate({ clId, paths: [path] });
  };

  const logCheckpointId = logCommit
    ? (history?.commits.find((c) => c.hash === logCommit.hash)?.checkpoint?.id ?? null)
    : null;

  const rollbackFiles = (paths: string[]) => {
    if (paths.length === 0) return;
    const what = paths.length === 1 ? paths[0] : `${paths.length} files`;
    void confirm({
      title: `Rollback ${what}?`,
      body: "Local changes are discarded. This cannot be undone.",
      confirmLabel: "Rollback",
      tone: "danger",
    }).then((ok) => ok && revert.mutate(paths));
  };

  // Success balloons fade on their own; a failure stays until it is read.
  useEffect(() => {
    if (notice?.tone !== "ok") return;
    const t = setTimeout(() => setNotice(null), 6000);
    return () => clearTimeout(t);
  }, [notice]);

  const fileRow = (f: { path: string; status: string }, group: string) => {
    const name = f.path.split("/").pop()!;
    const dir = f.path.includes("/") ? f.path.slice(0, f.path.lastIndexOf("/")) : "";
    return (
      <div
        key={f.path}
        draggable={!isUntracked(f.status)}
        onDragStart={(e) => {
          e.dataTransfer.setData(DND_MIME, f.path);
          e.dataTransfer.effectAllowed = "move";
        }}
        onClick={() => openTab({ type: "change", path: f.path })}
        onDoubleClick={() => openTab({ type: "file", path: f.path })}
        title={`${f.path} — click: diff · double-click: open file`}
        className={cn(
          "group flex h-6 cursor-pointer items-center gap-1.5 rounded-md pr-1 pl-[42px]",
          changeSelected === f.path ? "bg-[#2e436e]" : "hover:bg-(--ide-hover)",
        )}
      >
        <input
          type="checkbox"
          checked={!unchecked.has(f.path)}
          onChange={() => toggleCheck(f.path)}
          onClick={(e) => e.stopPropagation()}
        />
        <FileIco path={f.path} />
        <span
          className={cn("shrink-0", f.status.includes("D") && "line-through")}
          style={{ color: statusTone(f.status) }}
        >
          {name}
        </span>
        {dir && <span className="min-w-0 truncate text-(--ide-fg-faint)">{dir}</span>}
        <span className="ml-auto flex shrink-0 opacity-0 group-hover:opacity-100">
          {group === "unversioned" ? (
            <>
              <ToolButton icon="add" title="Add to VCS" onClick={() => addToVcs.mutate([f.path])} />
              <ToolButton
                icon="remove"
                title="Delete from disk (Del)"
                onClick={() => askDelete([f.path])}
              />
            </>
          ) : (
            <ToolButton
              icon="vcs-revert"
              title="Rollback — discard changes to this file"
              onClick={() => rollbackFiles([f.path])}
            />
          )}
        </span>
      </div>
    );
  };

  const groupHeader = (
    id: string,
    name: string,
    files: { path: string }[],
    extra?: React.ReactNode,
  ) => {
    const paths = files.map((f) => f.path);
    const allChecked = paths.length > 0 && paths.every((p) => !unchecked.has(p));
    const someChecked = paths.some((p) => !unchecked.has(p));
    const isCollapsed = collapsed.has(id);
    return (
      <div
        onClick={() => toggleCollapsed(id)}
        className={cn(
          "group/hdr flex h-6 cursor-pointer items-center gap-1.5 rounded-md pr-1 pl-1",
          dragOver === id
            ? "bg-(--ide-select-soft) ring-1 ring-(--ide-accent)"
            : "hover:bg-(--ide-hover)",
        )}
      >
        <Ico name={isCollapsed ? "chevronRight" : "chevronDown"} />
        <TriCheckbox
          checked={allChecked}
          indeterminate={!allChecked && someChecked}
          onToggle={() => toggleGroup(paths, allChecked)}
          title={allChecked ? "Uncheck all in this group" : "Check all in this group"}
        />
        <span className="min-w-0 truncate font-semibold">{name}</span>
        <span className="shrink-0 text-(--ide-fg-faint)">
          {files.length} {files.length === 1 ? "file" : "files"}
        </span>
        <span className="ml-auto flex shrink-0" onClick={(e) => e.stopPropagation()}>
          {extra}
        </span>
      </div>
    );
  };

  // ── Editor tab strip ───────────────────────────────────────────────────────
  const editorTabs: EditorTab[] = tabs.map((t) => {
    const path = t.type === "commit" ? (t.file ?? t.subject) : t.path;
    const name = path.split("/").pop() ?? path;
    if (t.type === "file") {
      return { key: tabKey(t), path, label: name, tone: statusTone(statusMap.get(t.path)) };
    }
    if (t.type === "change") {
      return {
        key: tabKey(t),
        path,
        label: name,
        kind: "Diff",
        tone: statusTone(statusMap.get(t.path)),
      };
    }
    return { key: tabKey(t), path, label: `${name} @ ${t.hash.slice(0, 7)}`, kind: "Diff" };
  });

  const repoLabel = project.paths.find((p) => p.id === pathId)?.label ?? "repo";
  const activePath =
    selected?.type === "commit" ? (selected.file ?? null) : (selected?.path ?? null);
  const visibleCommits = (history?.commits ?? []).filter((c) => {
    const q = logFilter.trim().toLowerCase();
    if (!q) return true;
    return (
      c.subject.toLowerCase().includes(q) ||
      c.hash.startsWith(q) ||
      c.author.toLowerCase().includes(q)
    );
  });

  // Context actions for the active editor tab, at the right end of the tab strip.
  const tabActions = selected ? (
    <>
      {selected.type === "file" && fileContent && !editable && (
        <span className="mr-1 text-(--ide-fg-faint)">
          {fileContent.binary ? "Read-only (binary)" : "Read-only (over 1 MB)"}
        </span>
      )}
      {selected.type === "file" && (isSvg || vector) && (
        <>
          <ToolButton
            icon="editorOnly"
            title="Source"
            active={vectorSource}
            onClick={() => setVectorSource(true)}
          />
          <ToolButton
            icon="previewOnly"
            title="Preview"
            active={!vectorSource}
            onClick={() => setVectorSource(false)}
          />
        </>
      )}
      {selected.type === "file" && selected.path.toLowerCase().endsWith(".md") && (
        <>
          <ToolButton
            icon="editorOnly"
            title="Source"
            active={mdSource}
            onClick={() => setMdSource(true)}
          />
          <ToolButton
            icon="previewOnly"
            title="Preview"
            active={!mdSource}
            onClick={() => setMdSource(false)}
          />
        </>
      )}
      {selected.type !== "commit" && (
        <ToolButton
          icon="locate"
          title="Select in Project view"
          onClick={() => {
            setLeftTool("project");
            setBulk(null);
            setReveal((prev) => ({ path: selected.path, nonce: (prev?.nonce ?? 0) + 1 }));
          }}
        />
      )}
    </>
  ) : null;

  // ── Editor body ────────────────────────────────────────────────────────────
  const editorBody = commitSel ? (
    <div className="flex h-full min-h-0 flex-col">
      <div className="flex h-8 shrink-0 items-center gap-2 border-b border-(--ide-frame) px-3">
        <span className="ide-code text-(--ide-link)!">{commitSel.hash.slice(0, 10)}</span>
        <span className="min-w-0 truncate">{commitSel.subject}</span>
        {commitSel.file && (
          <span className="ml-auto truncate text-(--ide-fg-faint)">{commitSel.file}</span>
        )}
      </div>
      {commitCheckpointId && (
        <CheckpointStrip projectId={project.id} checkpointId={commitCheckpointId} pathId={pathId} />
      )}
      <div className="min-h-0 flex-1">
        {commitSel.file ? (
          commitPatch ? (
            <SideBySideDiff patch={commitPatch.patch} />
          ) : (
            <p className="p-4 text-(--ide-fg-faint)">Loading…</p>
          )
        ) : (
          <p className="p-4 text-(--ide-fg-faint)">Pick a file of this commit in the Git log.</p>
        )}
      </div>
    </div>
  ) : fileSelected ? (
    fileContent ? (
      vectorPreview ? (
        <VectorPane
          src={
            isSvg ? rawSrc(project.id, pathId, fileSelected, "worktree") : svgDataUrl(vector!.svg)
          }
          note={
            vector?.unresolvedColors
              ? "Colours point at @color/… resources this file does not carry — drawn in the pane's text colour."
              : undefined
          }
        />
      ) : fileSelected.toLowerCase().endsWith(".md") && !mdSource && !fileContent.binary ? (
        <MarkdownView source={fileContent.content} />
      ) : editable ? (
        <div className="flex h-full min-h-0 flex-col">
          {conflicted && (
            <div className="flex h-9 shrink-0 items-center gap-2 bg-[#44321d] px-3">
              <span className="min-w-0 flex-1 text-[#e8c48a]">
                This file changed on disk while you were editing it.
              </span>
              <IdeButton
                title="Throw away your edits and load the version on disk"
                onClick={() => dropBuffer(fileSelected)}
              >
                Reload from Disk
              </IdeButton>
              <IdeButton
                primary
                title="Keep your edits and overwrite what is on disk"
                onClick={() => commitEdit(fileContent.hash)}
              >
                Keep My Changes
              </IdeButton>
            </div>
          )}
          <div className="min-h-0 flex-1">
            <Suspense fallback={<p className="p-4 text-(--ide-fg-faint)">Loading editor…</p>}>
              {/* Keyed on the path ALONE. Including the content hash meant
                  every autosave changed the key and remounted the editor,
                  throwing caret and scroll position back to the top.
                  Content updates are pushed in as a transaction instead. */}
              <FileEditor
                key={fileSelected}
                path={fileSelected}
                doc={editorText}
                onChange={onEditorChange}
                onSave={() => commitEdit()}
                onCursor={(line, col) => setCursor({ line, col })}
                vcs={vcsMarks}
              />
            </Suspense>
          </div>
        </div>
      ) : (
        <FileView
          file={fileContent}
          media={
            previewKind(fileSelected) !== "text"
              ? {
                  kind: previewKind(fileSelected),
                  src: rawSrc(project.id, pathId, fileSelected, "worktree"),
                }
              : null
          }
        />
      )
    ) : (
      <p className="p-4 text-(--ide-fg-faint)">Loading…</p>
    )
  ) : changeSelected ? (
    <div className="flex h-full min-h-0 flex-col">
      {/* The diff viewer's own toolbar, as in the IDE. */}
      <div className="flex h-9 shrink-0 items-center gap-0.5 border-b border-(--ide-frame) px-2">
        <ToolButton
          icon="splitVertically"
          title="Side-by-side viewer"
          active={sideBySide}
          onClick={() => setSideBySide(true)}
        />
        <ToolButton
          icon="editorOnly"
          title="Unified viewer"
          active={!sideBySide}
          onClick={() => setSideBySide(false)}
        />
        <span className="mx-1 h-4 w-px bg-(--ide-border)" />
        <ToolButton
          icon="edit"
          title="Jump to Source — open this file in the editor"
          onClick={() => openTab({ type: "file", path: changeSelected })}
        />
        {!isUntracked(changeStatusOf(changeSelected)) && (
          <ToolButton
            icon="vcs-revert"
            title="Rollback this file"
            onClick={() => rollbackFiles([changeSelected])}
          />
        )}
        <span className="ml-2 max-w-[45%] min-w-0 truncate text-[12px] text-(--ide-fg-faint)">
          {/* Which turn last wrote this file — nothing shown when none did. */}
          <LedgerAttribution
            projectId={project.id}
            repoPath={project.paths.find((p) => p.id === pathId)?.path}
            relPath={changeSelected}
          />
        </span>
        <span className="ml-auto shrink-0 text-(--ide-fg-faint)">HEAD ↔ Local</span>
      </div>
      <div className="min-h-0 flex-1">
        {isImagePath(changeSelected) ? (
          // git's patch for an image says "Binary files differ" and nothing else.
          // Two panes side by side is the review a person can actually do.
          <div className="flex h-full min-h-0 divide-x divide-(--ide-frame)">
            <ImagePane
              src={rawSrc(project.id, pathId, changeSelected, "head")}
              label="HEAD"
              missing={isUntracked(changeStatusOf(changeSelected))}
            />
            <ImagePane
              src={rawSrc(project.id, pathId, changeSelected, "worktree")}
              label="Local"
              missing={changeStatusOf(changeSelected).includes("D")}
            />
          </div>
        ) : !diff ? (
          <p className="p-4 text-(--ide-fg-faint)">Loading…</p>
        ) : sideBySide ? (
          <SideBySideDiff
            patch={diff.patch}
            onRevertHunk={(i) => {
              const patch = splitHunks(diff.patch)[i];
              if (!patch) return;
              void confirm({
                title: "Rollback this hunk?",
                body: "The change is discarded from your working tree.",
                confirmLabel: "Rollback",
                tone: "danger",
              }).then((ok) => ok && revertHunk.mutate(patch));
            }}
          />
        ) : (
          <UnifiedDiff patch={diff.patch} />
        )}
      </div>
    </div>
  ) : changes.length > 0 && diff ? (
    <div className="flex h-full min-h-0 flex-col">
      <div className="flex h-9 shrink-0 items-center gap-2 border-b border-(--ide-frame) px-3">
        <Ico name="vcs-changes" />
        <span className="font-semibold">All changes</span>
        <span className="text-(--ide-fg-faint)">
          {changes.length} {changes.length === 1 ? "file" : "files"}
        </span>
      </div>
      <div className="min-h-0 flex-1">
        <UnifiedDiff patch={diff.patch} />
      </div>
    </div>
  ) : (
    <div className="flex h-full flex-col items-center justify-center gap-2 text-(--ide-fg-muted)">
      <p className="text-[15px] text-(--ide-fg-faint)">No files are open</p>
      <p>Click a change to see its diff · double-click to edit</p>
      <p>Pick a file in the Project view to open it</p>
    </div>
  );

  // ── Tool windows ───────────────────────────────────────────────────────────
  const commitTool = (
    <div className="flex h-full min-h-0 flex-col">
      <ToolHeader title="Commit">
        {!watching && panelActive && (
          <span
            className="mr-1 text-(--ide-fg-faint)"
            title="Live watch unavailable — refreshing every 20s"
          >
            polling
          </span>
        )}
      </ToolHeader>
      <div className="flex h-8 shrink-0 items-center gap-0.5 px-2">
        <ToolButton icon="refresh" title="Refresh" onClick={refreshAll} />
        <ToolButton
          icon="vcs-revert"
          title="Rollback the checked tracked files"
          disabled={!checkedFiles.some((p) => !isUntracked(changeStatusOf(p)))}
          onClick={() => rollbackFiles(checkedFiles.filter((p) => !isUntracked(changeStatusOf(p))))}
        />
        <ToolButton
          icon="vcs-diff"
          title="Show diff of all changes"
          active={selected === null && changes.length > 0}
          onClick={() => setSelected(null)}
        />
        <ToolButton
          icon="vcs-changelist"
          title="New changelist"
          onClick={() => {
            const name = prompt("Changelist name")?.trim();
            if (name) createList.mutate(name);
          }}
        />
        <span className="mx-1 h-4 w-px bg-(--ide-border)" />
        <ToolButton icon="expandAll" title="Expand all" onClick={() => setCollapsed(new Set())} />
        <ToolButton
          icon="collapseAll"
          title="Collapse all"
          onClick={() => setCollapsed(new Set([...groups.map((g) => g.id), "unversioned"]))}
        />
      </div>

      <div ref={changesScroll} className="min-h-0 flex-1 overflow-y-auto px-2 pb-1">
        {status && !status.isRepo && (
          <p className="px-2 py-1 text-(--ide-fg-faint)">This folder is not a git repository.</p>
        )}
        {status?.isRepo && changes.length === 0 && (
          <p className="px-2 py-1 text-(--ide-fg-faint)">No changes. Working tree clean.</p>
        )}
        {groups.map((g) => {
          // The default group is always a drop target so a file can come back
          // out of a changelist; custom ones vanish when deleted.
          const empty = g.files.length === 0;
          if (empty && g.id === "default" && lists.length === 0) return null;
          return (
            <div
              key={g.id}
              onDragOver={(e) => {
                e.preventDefault();
                e.dataTransfer.dropEffect = "move";
                if (dragOver !== g.id) setDragOver(g.id);
              }}
              onDragLeave={() => setDragOver((cur) => (cur === g.id ? null : cur))}
              onDrop={onDropInto(g.id === "default" ? null : g.id)}
            >
              {groupHeader(
                g.id,
                g.name,
                g.files,
                g.custom ? (
                  <span className="flex opacity-0 group-hover/hdr:opacity-100">
                    <ToolButton
                      icon="edit"
                      title="Rename changelist"
                      onClick={() => {
                        const name = prompt("Changelist name", g.name)?.trim();
                        if (name && name !== g.name) renameList.mutate({ id: g.id, name });
                      }}
                    />
                    <ToolButton
                      icon="remove"
                      title="Delete changelist (files are not touched)"
                      onClick={() => deleteList.mutate(g.id)}
                    />
                  </span>
                ) : null,
              )}
              {!collapsed.has(g.id) && (
                <div>
                  {g.files.map((f) => fileRow(f, g.id))}
                  {empty && <p className="h-6 pl-[42px] text-(--ide-fg-faint)">Drag files here.</p>}
                </div>
              )}
            </div>
          );
        })}
        {untracked.length > 0 && (
          <div>
            {groupHeader(
              "unversioned",
              "Unversioned Files",
              untracked,
              <span className="flex opacity-0 group-hover/hdr:opacity-100">
                <ToolButton
                  icon="add"
                  title="Add every unversioned file to VCS"
                  onClick={() => addToVcs.mutate(untracked.map((f) => f.path))}
                />
              </span>,
            )}
            {!collapsed.has("unversioned") && (
              <div>{untracked.map((f) => fileRow(f, "unversioned"))}</div>
            )}
          </div>
        )}
      </div>

      <div className="shrink-0 space-y-2 border-t border-(--ide-frame) px-3 pt-2.5 pb-3">
        <label className="flex w-fit cursor-pointer items-center gap-2">
          <input type="checkbox" checked={amend} onChange={(e) => setAmend(e.target.checked)} />
          Amend
        </label>
        <textarea
          value={message}
          onChange={(e) => setMessage(e.target.value)}
          onKeyDown={(e) => {
            if (e.key === "Enter" && (e.metaKey || e.ctrlKey) && canCommit) {
              e.preventDefault();
              doCommit.mutate(false);
            }
          }}
          placeholder="Commit Message"
          rows={3}
          className="ide-code block w-full resize-y rounded-lg border border-(--ide-control-border) bg-transparent px-2.5 py-1.5 text-(--ide-fg)! placeholder:text-(--ide-fg-faint) focus:border-(--ide-accent) focus:outline-none"
        />
        <div className="flex flex-wrap items-center gap-2">
          <IdeButton
            primary
            disabled={!canCommit}
            onClick={() => doCommit.mutate(false)}
            title="Commit the checked files (⌘↵)"
          >
            Commit
          </IdeButton>
          <IdeButton disabled={!canCommit} onClick={() => doCommit.mutate(true)}>
            Commit and Push…
          </IdeButton>
          <span
            className="ml-auto whitespace-nowrap text-(--ide-fg-faint)"
            title={`${checkedFiles.length} of ${changes.length} changed files checked`}
          >
            {checkedFiles.length} of {changes.length}
          </span>
        </div>
      </div>
    </div>
  );

  const projectTool = (
    <div className="flex h-full min-h-0 flex-col">
      <ToolHeader
        title={
          <span className="inline-flex items-center gap-1.5">
            Project
            {tree?.truncated && (
              <span className="font-normal text-(--ide-fg-faint)">(truncated)</span>
            )}
          </span>
        }
      >
        <ToolButton
          icon="locate"
          title="Select opened file"
          disabled={!activePath}
          onClick={() => {
            if (!activePath) return;
            setBulk(null);
            setReveal((prev) => ({ path: activePath, nonce: (prev?.nonce ?? 0) + 1 }));
          }}
        />
        <ToolButton
          icon="expandAll"
          title="Expand all"
          onClick={() => setBulk((b) => ({ mode: "expand", nonce: (b?.nonce ?? 0) + 1 }))}
        />
        <ToolButton
          icon="collapseAll"
          title="Collapse all"
          onClick={() => setBulk((b) => ({ mode: "collapse", nonce: (b?.nonce ?? 0) + 1 }))}
        />
        <ToolButton
          icon={showHidden ? "show" : "hide"}
          active={showHidden}
          title={
            showHidden
              ? "Showing ignored & hidden files — click to hide them"
              : `Show ignored & hidden files${hiddenCount > 0 ? ` (${hiddenCount} hidden)` : ""}`
          }
          onClick={() => setShowHidden(!showHidden)}
        />
      </ToolHeader>
      <div className="relative mx-3 mb-1.5 shrink-0">
        <Ico
          name="search"
          className="pointer-events-none absolute top-1/2 left-2 -translate-y-1/2"
        />
        <input
          value={query}
          onChange={(e) => setQuery(e.target.value)}
          onKeyDown={(e) => e.key === "Escape" && setQuery("")}
          placeholder="Find in files"
          title="Matches file paths and, from two characters up, file contents"
          className="h-7 w-full rounded-lg border border-(--ide-control-border) bg-transparent pr-7 pl-7 text-(--ide-fg) placeholder:text-(--ide-fg-faint) focus:border-(--ide-accent) focus:outline-none"
        />
        {query && (
          <button
            onClick={() => setQuery("")}
            aria-label="Clear search"
            className="absolute top-1/2 right-1 grid size-5 -translate-y-1/2 cursor-pointer place-items-center rounded hover:bg-(--ide-hover-strong)"
          >
            <Ico name="closeSmall" />
          </button>
        )}
      </div>
      <div ref={treeScroll} className="min-h-0 flex-1 overflow-y-auto px-2 pb-2">
        {searching ? (
          <SearchResults
            data={search}
            loading={searchLoading}
            query={debouncedQuery}
            ignored={ignoredSet}
            onOpen={(path) => openTab({ type: "file", path })}
          />
        ) : (
          <FileTree
            files={treeFiles}
            ignored={ignoredSet}
            selected={fileSelected ?? changeSelected}
            statuses={statusMap}
            reveal={reveal}
            bulk={bulk}
            onOpen={(path) => openTab({ type: "file", path })}
          />
        )}
      </div>
    </div>
  );

  const gitTool = (
    <div className="flex h-full min-h-0 flex-col">
      <ToolHeader
        title={
          <span className="inline-flex items-center gap-3">
            Git
            <span className="rounded-md bg-(--ide-pressed) px-2 py-0.5 font-normal">
              Log: {status?.branch?.branch ?? "HEAD"}
            </span>
          </span>
        }
      >
        <ToolButton icon="refresh" title="Refresh" onClick={refreshAll} />
        <ToolButton icon="closeSmall" title="Hide" onClick={() => setGitOpen(false)} />
      </ToolHeader>
      <div className="flex min-h-0 flex-1 border-t border-(--ide-frame)">
        <div className="flex min-w-0 flex-1 flex-col">
          <div className="relative shrink-0 px-2 py-1.5">
            <Ico
              name="search"
              className="pointer-events-none absolute top-1/2 left-4 -translate-y-1/2"
            />
            <input
              value={logFilter}
              onChange={(e) => setLogFilter(e.target.value)}
              onKeyDown={(e) => e.key === "Escape" && setLogFilter("")}
              placeholder="Text, hash or author"
              className="h-7 w-72 max-w-full rounded-lg border border-(--ide-control-border) bg-transparent pr-2 pl-7 text-(--ide-fg) placeholder:text-(--ide-fg-faint) focus:border-(--ide-accent) focus:outline-none"
            />
          </div>
          <div ref={logScroll} className="min-h-0 flex-1 overflow-y-auto px-1 pb-1">
            {visibleCommits.map((c, i) => (
              <button
                key={c.hash}
                onClick={() => setLogCommit({ hash: c.hash, subject: c.subject })}
                className={cn(
                  "grid h-6 w-full cursor-pointer grid-cols-[18px_minmax(0,1fr)_minmax(0,9rem)_8.5rem] items-center gap-2 rounded-md pr-2 text-left",
                  logCommit?.hash === c.hash ? "bg-[#2e436e]" : "hover:bg-(--ide-hover)",
                )}
              >
                {/* One-lane graph: the IDE draws branches; a line and a dot per
                    commit is enough to read history top-down. */}
                <span className="relative flex h-full justify-center">
                  <span
                    className={cn(
                      "absolute w-0.5 bg-[#5fad65]",
                      i === 0
                        ? "top-1/2 bottom-0"
                        : i === visibleCommits.length - 1
                          ? "top-0 bottom-1/2"
                          : "inset-y-0",
                    )}
                  />
                  <span className="relative mt-[7px] size-2.5 rounded-full border-2 border-[#5fad65] bg-(--ide-island)" />
                </span>
                <span className="flex min-w-0 items-center gap-1.5">
                  <CheckpointBadge checkpoint={c.checkpoint} />
                  <span className="truncate">{c.subject}</span>
                  {c.refs.map((r) => (
                    <span
                      key={r}
                      className="inline-flex shrink-0 items-center gap-1 text-[12px] text-(--ide-fg-muted)"
                    >
                      <Ico name="branch" className="size-3.5!" />
                      {r}
                    </span>
                  ))}
                </span>
                <span className="truncate text-(--ide-fg-muted)">{c.author}</span>
                <span className="truncate text-right text-(--ide-fg-muted)">{c.date}</span>
              </button>
            ))}
            {history && visibleCommits.length === 0 && (
              <p className="px-2 py-1 text-(--ide-fg-faint)">
                {history.commits.length === 0 ? "No commits." : "No commit matches."}
              </p>
            )}
          </div>
        </div>
        <div className="flex w-[34%] min-w-64 flex-col border-l border-(--ide-frame)">
          {logCommit ? (
            <>
              <div className="shrink-0 space-y-0.5 px-3 py-2">
                <p className="line-clamp-2 font-semibold">{logCommit.subject}</p>
                <p className="ide-code text-[12px]! text-(--ide-fg-faint)!">
                  {logCommit.hash.slice(0, 10)}
                </p>
              </div>
              {logCheckpointId && (
                <CheckpointStrip
                  projectId={project.id}
                  checkpointId={logCheckpointId}
                  pathId={pathId}
                />
              )}
              <div className="min-h-0 flex-1 overflow-y-auto px-1 pb-1">
                {(commitFilesData?.files ?? []).map((f) => (
                  <button
                    key={f.path}
                    onClick={() =>
                      openTab({
                        type: "commit",
                        hash: logCommit.hash,
                        subject: logCommit.subject,
                        file: f.path,
                      })
                    }
                    title={`${f.path} — open the diff`}
                    className={cn(
                      "flex h-6 w-full cursor-pointer items-center gap-1.5 rounded-md px-2 text-left",
                      commitSel?.hash === logCommit.hash && commitSel.file === f.path
                        ? "bg-[#2e436e]"
                        : "hover:bg-(--ide-hover)",
                    )}
                  >
                    <FileIco path={f.path} />
                    <span className="shrink-0" style={{ color: statusTone(f.status) }}>
                      {f.path.split("/").pop()}
                    </span>
                    <span className="min-w-0 truncate text-(--ide-fg-faint)">
                      {f.path.includes("/") ? f.path.slice(0, f.path.lastIndexOf("/")) : ""}
                    </span>
                  </button>
                ))}
              </div>
            </>
          ) : (
            <p className="grid flex-1 place-items-center text-(--ide-fg-faint)">Select a commit</p>
          )}
        </div>
      </div>
    </div>
  );

  return (
    <div className="ide flex h-full min-h-0 flex-col">
      {/* Main toolbar: repo and branch widgets, as at the top of the IDE. */}
      <div className="flex h-11 shrink-0 items-center gap-1 px-2">
        <label
          className="relative flex h-[30px] max-w-72 cursor-pointer items-center gap-2 rounded-lg pr-1.5 pl-1.5 font-semibold hover:bg-(--ide-hover-strong)"
          title="Repository"
        >
          <span className="grid size-5 shrink-0 place-items-center rounded-[5px] bg-[#3871e1] text-[11px] font-bold text-white">
            {repoLabel.slice(0, 1).toUpperCase()}
          </span>
          <span className="truncate">{repoLabel}</span>
          <Ico name="chevronDown" />
          {/* Selection, unchecks and commit message are keyed by repo path, so
              switching repos reveals that repo's own state instead of clearing. */}
          <select
            value={pathId}
            onChange={(e) => setPathId(e.target.value)}
            aria-label="Repository"
            className="absolute inset-0 cursor-pointer opacity-0"
          >
            {project.paths.map((p) => (
              <option key={p.id} value={p.id}>
                {p.label}
              </option>
            ))}
          </select>
        </label>
        <div className="min-w-0 max-w-80">
          <BranchMenu
            projectId={project.id}
            pathId={pathId}
            onChanged={refreshAll}
            onNotice={(tone, text) => setNotice({ tone, text })}
          />
        </div>
        {status?.branch && status.branch.ahead > 0 && (
          <span
            className="inline-flex shrink-0 items-center gap-0.5 text-(--ide-added)"
            title="Commits to push"
          >
            ↑{status.branch.ahead}
          </span>
        )}
        {status?.branch && status.branch.behind > 0 && (
          <span
            className="inline-flex shrink-0 items-center gap-0.5 text-(--ide-link)"
            title="Commits to pull"
          >
            ↓{status.branch.behind}
          </span>
        )}
      </div>

      <div className="flex min-h-0 flex-1">
        {/* Tool-window stripe */}
        <div className="flex w-11 shrink-0 flex-col items-center gap-1 pt-0.5 pb-1.5">
          <StripeButton
            icon="tw-project"
            title="Project"
            active={leftTool === "project"}
            onClick={() => setLeftTool(leftTool === "project" ? null : "project")}
          />
          <StripeButton
            icon="tw-commit"
            title={`Commit${changes.length ? ` (${changes.length})` : ""}`}
            active={leftTool === "commit"}
            onClick={() => setLeftTool(leftTool === "commit" ? null : "commit")}
          />
          <div className="mt-auto" />
          <StripeButton
            icon="tw-vcs"
            title="Git"
            active={gitOpen}
            onClick={() => setGitOpen(!gitOpen)}
          />
        </div>

        <div className="flex min-w-0 flex-1 flex-col pr-1.5">
          <div className="flex min-h-0 flex-1">
            {leftTool && (
              <>
                <div className="ide-island shrink-0" style={{ width: colWidth }}>
                  {leftTool === "commit" ? commitTool : projectTool}
                </div>
                <Splitter
                  axis="x"
                  size={colWidth}
                  onResize={setColWidth}
                  min={240}
                  max={720}
                  className="w-1.5 bg-transparent! hover:bg-(--ide-accent)/40!"
                />
              </>
            )}
            <div className="ide-island relative flex min-w-0 flex-1 flex-col">
              {editorTabs.length > 0 && (
                <EditorTabs
                  tabs={editorTabs}
                  active={activeKey}
                  onSelect={(key) => {
                    const t = tabs.find((x) => tabKey(x) === key);
                    if (t) setSelected(t);
                  }}
                  onClose={closeTab}
                  right={tabActions}
                />
              )}
              <div className="min-h-0 flex-1">{editorBody}</div>
              {notice && (
                <div className="pointer-events-none absolute right-4 bottom-4 z-20">
                  <Balloon tone={notice.tone} text={notice.text} onClose={() => setNotice(null)} />
                </div>
              )}
            </div>
          </div>
          {gitOpen && (
            <>
              <Splitter
                axis="y"
                size={-gitHeight}
                onResize={(v) => setGitHeight(Math.min(640, Math.max(160, -v)))}
                min={-640}
                max={-160}
                className="h-1.5 bg-transparent! hover:bg-(--ide-accent)/40!"
              />
              <div className="ide-island shrink-0" style={{ height: gitHeight }}>
                {gitTool}
              </div>
            </>
          )}
        </div>
      </div>

      {/* Status bar: breadcrumbs left, caret and file facts right. */}
      <div className="flex h-7 shrink-0 items-center gap-1 px-3 text-(--ide-fg-muted)">
        <span className="truncate">{repoLabel}</span>
        {activePath?.split("/").map((part, i, all) => (
          <span key={i} className="inline-flex min-w-0 items-center gap-1">
            <Ico name="chevronRight" className="size-3.5! opacity-70" />
            {i === all.length - 1 && <FileIco path={activePath} />}
            <span className={cn("truncate", i === all.length - 1 && "text-(--ide-fg)")}>
              {part}
            </span>
          </span>
        ))}
        <span className="ml-auto flex shrink-0 items-center gap-4">
          {fileSelected && editable && cursor && (
            <span>
              {cursor.line}:{cursor.col}
            </span>
          )}
          {fileSelected && editable && (
            <>
              <span>{editorText.includes("\r\n") ? "CRLF" : "LF"}</span>
              <span>UTF-8</span>
            </>
          )}
          {status?.branch?.branch && (
            <span className="inline-flex items-center gap-1">
              <Ico name="branch" className="size-3.5!" />
              {status.branch.branch}
            </span>
          )}
        </span>
      </div>
    </div>
  );
}
