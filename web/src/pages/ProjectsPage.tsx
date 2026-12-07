import { useEffect, useRef, useState, type ReactNode } from "react";
import { Link } from "react-router";
import {
  ArrowLeft,
  ArrowRight,
  FolderGit2,
  FolderKanban,
  GripVertical,
  Pencil,
  Plus,
  Tag,
  Trash2,
} from "@/components/ui/icons";
import {
  flattenSections,
  groupBacklog,
  moveOnBoard,
  type ProjectBoardInput,
  type Project,
  type ProjectGroup,
  type ProjectStatus,
} from "@claude-station/shared";
import { Button, IconButton } from "@/components/ui/button";
import { Card, Badge } from "@/components/ui/card";
import { Input } from "@/components/ui/input";
import { EmptyState, PageHeader } from "@/components/ui/page-header";
import { useConfirm } from "@/components/ui/confirm";
import { cn } from "@/lib/utils";
import { DeleteProjectDialog } from "@/features/projects/DeleteProjectDialog";
import { ProjectFormDialog } from "@/features/projects/ProjectFormDialog";
import {
  useCreateProjectGroup,
  useDeleteProjectGroup,
  useProjectGroups,
  useProjects,
  useRenameProjectGroup,
  useReorderProjectGroups,
  useSaveProjectBoard,
} from "@/features/projects/hooks";

/** Our own MIME so a project drag is never confused with a file or a URL drop. */
const DND_MIME = "application/x-claude-station-project";

const COLUMNS = {
  active: { title: "Working on", hint: "What Claude is being pointed at right now." },
} as const;

/** What the no-group bucket at the bottom of Backlog is called. */
const NO_GROUP = "No group";

/**
 * Where a dragged card would land: a column, the slot index inside it (Backlog
 * counts across all its groups) and, in Backlog, the group it joins.
 */
type DropSlot = { status: ProjectStatus; index: number; group?: string | null };

const sameSlot = (a: DropSlot | null, b: DropSlot) =>
  a?.status === b.status && a.index === b.index && a.group === b.group;

export function ProjectsPage() {
  const { data: projects, isLoading } = useProjects();
  const saveBoard = useSaveProjectBoard();
  const [createOpen, setCreateOpen] = useState(false);
  const [pendingDelete, setPendingDelete] = useState<Project | null>(null);
  const [dragId, setDragId] = useState<string | null>(null);
  const [dropSlot, setDropSlot] = useState<DropSlot | null>(null);
  /** Card whose "Move to group" menu is open. */
  const [groupMenuFor, setGroupMenuFor] = useState<string | null>(null);
  /** Group header being renamed, and the "new group" field in the Backlog header. */
  const [renaming, setRenaming] = useState<string | null>(null);
  const [addingGroup, setAddingGroup] = useState(false);
  /** Last failed group write (a duplicate name, mostly), shown under the Backlog header. */
  const [groupError, setGroupError] = useState<string | null>(null);

  const { data: groupList } = useProjectGroups();
  const createGroup = useCreateProjectGroup();
  const renameGroupMut = useRenameProjectGroup();
  const deleteGroupMut = useDeleteProjectGroup();
  const reorderGroups = useReorderProjectGroups();
  const confirm = useConfirm();

  const all = projects ?? [];
  const groups = groupList ?? [];
  const groupById = new Map(groups.map((g) => [g.id, g] as const));
  const active = all.filter((p) => p.status === "active");
  const sections = groupBacklog(
    all,
    groups.map((g) => g.id),
  );

  /** Name of the column a project goes back to when it leaves Working on. */
  const groupLabel = (p: Project) => (p.groupId && groupById.get(p.groupId)?.name) || NO_GROUP;

  const fail = (e: unknown) => setGroupError(e instanceof Error ? e.message : String(e));

  /** The board as shown: Backlog in section order, so slot indexes line up. */
  const board = (): ProjectBoardInput => ({
    active: active.map((p) => p.id),
    backlog: flattenSections(sections),
  });

  /** Move one project to a slot (and, in Backlog, a group), then persist the board. */
  const move = (id: string, status: ProjectStatus, index: number, group?: string | null) => {
    // A deleted group's id still on a project reads as no group, like the board shows it.
    const current = Object.fromEntries(
      all.map((p) => [p.id, p.groupId && groupById.has(p.groupId) ? p.groupId : null]),
    );
    const next = moveOnBoard({ ...board(), groups: current }, id, status, index, group);
    if (next) saveBoard.mutate(next);
  };

  /** Slot right after the last card of a group — where a card joining it lands. */
  const endOfGroup = (groupId: string | null) => {
    let at = 0;
    for (const s of sections) {
      at += s.projects.length;
      if (s.groupId === groupId) return at;
    }
    return at;
  };

  /** Put a project in a group. In Backlog it moves to the end of that group. */
  const setGroup = (p: Project, groupId: string | null) => {
    setGroupMenuFor(null);
    if (p.status === "backlog") move(p.id, "backlog", endOfGroup(groupId), groupId);
    else if (groupId !== p.groupId) saveBoard.mutate({ ...board(), groups: { [p.id]: groupId } });
  };

  /** Make a group, then (optionally) drop a project into it. */
  const addGroup = (name: string, then?: Project) => {
    const trimmed = name.trim();
    if (!trimmed) return;
    setGroupError(null);
    createGroup.mutate(trimmed, {
      onSuccess: (g) => {
        if (!then) return;
        setGroupMenuFor(null);
        if (then.status === "backlog") {
          // The new section is not in `sections` yet: it goes after every named
          // group, i.e. just above the no-group bucket.
          const none = sections.find((s) => s.groupId === null);
          const at = flattenSections(sections).length - (none?.projects.length ?? 0);
          move(then.id, "backlog", at, g.id);
        } else {
          saveBoard.mutate({ ...board(), groups: { [then.id]: g.id } });
        }
      },
      onError: fail,
    });
  };

  const renameGroup = (g: ProjectGroup, to: string) => {
    setRenaming(null);
    const name = to.trim();
    if (!name || name === g.name) return;
    setGroupError(null);
    renameGroupMut.mutate({ id: g.id, name }, { onError: fail });
  };

  const deleteGroup = async (g: ProjectGroup, count: number) => {
    const ok = await confirm({
      title: `Delete group "${g.name}"?`,
      body:
        count > 0
          ? `Its ${count} project${count === 1 ? "" : "s"} move to ${NO_GROUP}. No project is deleted.`
          : "The group is empty.",
      confirmLabel: "Delete group",
      tone: "danger",
    });
    if (ok) deleteGroupMut.mutate(g.id, { onError: fail });
  };

  /** Swap a group with its neighbour above (-1) or below (+1). */
  const shiftGroup = (id: string, by: -1 | 1) => {
    const ids = groups.map((g) => g.id);
    const at = ids.indexOf(id);
    const to = at + by;
    if (at === -1 || to < 0 || to >= ids.length) return;
    [ids[at], ids[to]] = [ids[to]!, ids[at]!];
    reorderGroups.mutate(ids);
  };

  const endDrag = () => {
    setDragId(null);
    setDropSlot(null);
  };

  const onDrop = (slot: DropSlot) => (e: React.DragEvent) => {
    e.preventDefault();
    const id = e.dataTransfer.getData(DND_MIME);
    endDrag();
    if (id) move(id, slot.status, slot.index, slot.group);
  };

  /** Marks a slot as the drop target. Without preventDefault there is no drop. */
  const onDragOver = (slot: DropSlot) => (e: React.DragEvent) => {
    if (!e.dataTransfer.types.includes(DND_MIME)) return;
    e.preventDefault();
    e.dataTransfer.dropEffect = "move";
    setDropSlot((prev) => (sameSlot(prev, slot) ? prev : slot));
  };

  /** Which side of a card the cursor is on decides whether it lands above it. */
  const slotAt = (e: React.DragEvent, index: number) => {
    const box = e.currentTarget.getBoundingClientRect();
    return e.clientY > box.top + box.height / 2 ? index + 1 : index;
  };

  const insertLine = (slot: DropSlot) => (
    <div
      aria-hidden
      className={cn(
        "-my-1 h-2 rounded-pill transition-colors",
        sameSlot(dropSlot, slot) ? "bg-primary/70" : "bg-transparent",
      )}
    />
  );

  /** Small popover listing the groups a card can go to, plus a field for a new one. */
  const groupMenu = (p: Project) => (
    <>
      {/* Click-away layer: anything outside the menu closes it. */}
      <div className="fixed inset-0 z-20" onClick={() => setGroupMenuFor(null)} />
      <div
        role="menu"
        className="absolute top-11 right-3 z-30 w-56 rounded-xl border border-hairline bg-surface-container-high p-1.5 shadow-lg"
      >
        <p className="px-2 pt-1 pb-1.5 text-xs text-ink-muted">Move to group</p>
        {[...groups, null].map((g) => {
          const id = g?.id ?? null;
          const current = (p.groupId && groupById.has(p.groupId) ? p.groupId : null) === id;
          return (
            <button
              key={id ?? "__none__"}
              role="menuitem"
              className={cn(
                "flex w-full items-center gap-2 rounded-lg px-2 py-1.5 text-left text-[13px] hover:bg-white/8",
                current && "text-primary",
              )}
              onClick={() => setGroup(p, id)}
            >
              <span className="flex-1 truncate">{g?.name ?? NO_GROUP}</span>
              {current && <span className="text-xs">current</span>}
            </button>
          );
        })}
        <form
          className="mt-1 border-t border-hairline px-1 pt-1.5"
          onSubmit={(e) => {
            e.preventDefault();
            addGroup(String(new FormData(e.currentTarget).get("group") ?? ""), p);
          }}
        >
          <Input name="group" placeholder="New group…" className="h-8" autoFocus maxLength={60} />
        </form>
      </div>
    </>
  );

  const projectCard = (p: Project, status: ProjectStatus, index: number, group?: string | null) => {
    const other: ProjectStatus = status === "active" ? "backlog" : "active";
    const MoveIcon = status === "active" ? ArrowRight : ArrowLeft;
    return (
      // The delete button is a sibling of the Link, not a child: a button
      // nested in an anchor is invalid, and swallowing the navigation click
      // on every card just to support one control is worse.
      <div
        key={p.id}
        className={cn("group relative", dragId === p.id && "opacity-40")}
        draggable
        onDragStart={(e) => {
          e.dataTransfer.setData(DND_MIME, p.id);
          e.dataTransfer.effectAllowed = "move";
          setDragId(p.id);
        }}
        onDragEnd={endDrag}
        onDragOver={(e) => onDragOver({ status, index: slotAt(e, index), group })(e)}
        onDrop={(e) => onDrop({ status, index: slotAt(e, index), group })(e)}
      >
        {/* The anchor must not take the drag over, or the browser drags the
            URL instead of the card. Click-through still navigates. */}
        <Link to={`/projects/${p.id}`} draggable={false}>
          {/* Every card is the same height whatever it holds, so a column reads
              as a stack of slots rather than a ragged pile. The repo labels sit
              on the bottom edge; the description takes the room in between. */}
          <Card interactive className="flex h-[10.75rem] gap-3 overflow-hidden p-4">
            {/* Tinted glyph tile, the way the reference marks each figure:
                red for what you're working on, yellow for what's waiting. */}
            <div
              className={cn(
                "grid size-9 shrink-0 place-items-center rounded-lg",
                status === "active" ? "bg-primary text-on-primary" : "bg-tertiary text-on-tertiary",
              )}
            >
              <FolderGit2 size={18} fill={1} />
            </div>
            <div className="flex min-w-0 flex-1 flex-col">
              <h2 className="truncate text-[15px] group-hover:pr-24 leading-6 font-semibold">
                {p.name}
              </h2>
              <p className="mt-0.5 text-xs text-ink-muted">
                {p.paths.length} repo{p.paths.length === 1 ? "" : "s"}
              </p>
              {p.description && (
                <p className="mt-2 line-clamp-2 text-[13px] leading-5 text-ink-muted">
                  {p.description}
                </p>
              )}
              {/* Padding sits outside the clipped box: the cap is exactly one row of
                  labels (20px), so a second row hides without cutting the first. */}
              <div className="mt-auto pt-2">
                <div className="flex max-h-5 flex-wrap gap-1.5 overflow-hidden">
                  {p.paths.map((path) => (
                    <Badge key={path.id}>{path.label}</Badge>
                  ))}
                </div>
              </div>
            </div>
          </Card>
        </Link>
        {/* Pure affordance — the whole card is the drag handle, so this must
            not sit in front of the link and eat clicks. */}
        <GripVertical
          size={16}
          aria-hidden
          className="pointer-events-none absolute top-1.5 left-1.5 text-ink-faint opacity-0 transition-opacity group-hover:opacity-100"
        />
        <div
          className={cn(
            "absolute top-3 right-3 flex gap-1 opacity-0 transition-opacity group-hover:opacity-100 focus-within:opacity-100",
            groupMenuFor === p.id && "opacity-100",
          )}
        >
          <IconButton
            dense
            className="size-7 bg-white/8"
            aria-label={`Move ${p.name} to a group`}
            title={
              p.groupId && groupById.has(p.groupId)
                ? `Group: ${groupById.get(p.groupId)!.name}`
                : "Move to group"
            }
            onClick={() => setGroupMenuFor(groupMenuFor === p.id ? null : p.id)}
          >
            <Tag size={16} />
          </IconButton>
          <IconButton
            dense
            className="size-7 bg-white/8"
            aria-label={`Move ${p.name} to ${other === "active" ? COLUMNS.active.title : groupLabel(p)}`}
            title={`Move to ${other === "active" ? COLUMNS.active.title : groupLabel(p)}`}
            // Leaving Working on means going back to its own group's column.
            onClick={() =>
              other === "active"
                ? move(p.id, "active", active.length)
                : setGroup(
                    { ...p, status: "backlog" },
                    p.groupId && groupById.has(p.groupId) ? p.groupId : null,
                  )
            }
          >
            <MoveIcon size={16} />
          </IconButton>
          <IconButton
            dense
            aria-label={`Delete project ${p.name}`}
            title="Delete project"
            className="size-7 bg-white/8 hover:text-err"
            onClick={() => setPendingDelete(p)}
          >
            <Trash2 size={16} />
          </IconButton>
        </div>
        {groupMenuFor === p.id && groupMenu(p)}
      </div>
    );
  };

  /**
   * The tail of a column: the blank space under the last card, so a drop there
   * appends instead of missing. It draws nothing — the insert line above it is
   * the feedback. An empty column is the one case that needs a visible target,
   * and says what belongs in it.
   */
  const tail = (slot: DropSlot, empty: boolean, hint: string) => (
    <div
      onDragOver={onDragOver(slot)}
      onDrop={onDrop(slot)}
      className={cn(
        "flex flex-1 items-center justify-center rounded-xl px-4 text-center",
        "m3-body-sm text-ink-faint transition-colors",
        empty
          ? cn(
              "min-h-24 border border-dashed",
              sameSlot(dropSlot, slot) ? "border-primary/60 bg-primary/8" : "border-hairline",
            )
          : "min-h-8",
      )}
    >
      {empty ? hint : ""}
    </div>
  );

  /** One board column: a header, then its cards as drop slots. */
  const column = (
    key: string,
    header: React.ReactNode,
    cards: Project[],
    slot: (i: number) => DropSlot,
    status: ProjectStatus,
    start: number,
    hint: string,
  ) => (
    <section key={key} className="flex w-76 shrink-0 flex-col rounded-2xl bg-black/12 p-2">
      {header}
      <div className="flex flex-1 flex-col gap-2">
        {cards.map((p, i) => (
          <div key={p.id} className="contents">
            {insertLine(slot(start + i))}
            {projectCard(p, status, start + i, slot(0).group)}
          </div>
        ))}
        {insertLine(slot(start + cards.length))}
        {tail(slot(start + cards.length), cards.length === 0, hint)}
      </div>
    </section>
  );

  const titleRow = (title: React.ReactNode, count: number, actions?: React.ReactNode) => (
    <div className="group/header mb-2 flex h-9 items-center gap-2 px-2">
      {title}
      <span className="text-sm text-ink-muted">{count}</span>
      {actions && (
        <div className="ml-auto flex gap-0.5 opacity-0 transition-opacity group-hover/header:opacity-100 focus-within:opacity-100">
          {actions}
        </div>
      )}
    </div>
  );

  /** Column title for a group. Named groups get rename / move / delete on hover. */
  const groupTitle = (g: ProjectGroup | undefined, count: number, at: number) => {
    if (g && renaming === g.id)
      return (
        <div className="mb-2 flex h-9 items-center px-1">
          <form
            className="flex-1"
            onSubmit={(e) => {
              e.preventDefault();
              renameGroup(g, String(new FormData(e.currentTarget).get("name") ?? ""));
            }}
          >
            <Input
              name="name"
              defaultValue={g.name}
              autoFocus
              maxLength={60}
              className="h-8"
              onBlur={(e) => renameGroup(g, e.currentTarget.value)}
              onKeyDown={(e) => e.key === "Escape" && setRenaming(null)}
            />
          </form>
        </div>
      );
    return titleRow(
      <h2
        className="truncate text-[15px] font-semibold"
        title={g ? "Double-click to rename" : undefined}
        onDoubleClick={() => g && setRenaming(g.id)}
      >
        {g?.name ?? NO_GROUP}
      </h2>,
      count,
      g && (
        <>
          <IconButton
            dense
            className="size-7"
            aria-label={`Rename group ${g.name}`}
            title="Rename"
            onClick={() => setRenaming(g.id)}
          >
            <Pencil size={15} />
          </IconButton>
          <IconButton
            dense
            className="size-7"
            aria-label={`Move group ${g.name} left`}
            title="Move left"
            disabled={at === 0}
            onClick={() => shiftGroup(g.id, -1)}
          >
            <ArrowLeft size={15} />
          </IconButton>
          <IconButton
            dense
            className="size-7"
            aria-label={`Move group ${g.name} right`}
            title="Move right"
            disabled={at === groups.length - 1}
            onClick={() => shiftGroup(g.id, 1)}
          >
            <ArrowRight size={15} />
          </IconButton>
          <IconButton
            dense
            className="size-7 hover:text-err"
            aria-label={`Delete group ${g.name}`}
            title="Delete group"
            onClick={() => void deleteGroup(g, count)}
          >
            <Trash2 size={15} />
          </IconButton>
        </>
      ),
    );
  };

  /** The last column: a button that turns into a name field for a new group. */
  const addGroupColumn = () => (
    <div className="w-64 shrink-0">
      {addingGroup ? (
        <form
          className="rounded-2xl bg-black/12 p-2"
          onSubmit={(e) => {
            e.preventDefault();
            addGroup(String(new FormData(e.currentTarget).get("name") ?? ""));
            setAddingGroup(false);
          }}
        >
          <Input
            name="name"
            placeholder="Group name, then Enter"
            autoFocus
            maxLength={60}
            className="h-9"
            onBlur={() => setAddingGroup(false)}
            onKeyDown={(e) => e.key === "Escape" && setAddingGroup(false)}
          />
        </form>
      ) : (
        <button
          className="flex h-13 w-full items-center gap-2 rounded-2xl border border-dashed border-hairline px-4 text-sm text-ink-muted transition-colors hover:border-primary/50 hover:text-ink"
          onClick={() => {
            setGroupError(null);
            setAddingGroup(true);
          }}
        >
          <Plus size={18} /> Add group
        </button>
      )}
    </div>
  );

  const board_ = () => {
    let offset = 0;
    const status: ProjectStatus = "backlog";
    return (
      <SideScroll>
        {column(
          "active",
          titleRow(
            <h2 className="text-[15px] font-semibold">{COLUMNS.active.title}</h2>,
            active.length,
          ),
          active,
          (index) => ({ status: "active", index }),
          "active",
          0,
          COLUMNS.active.hint,
        )}
        {sections.map((section, si) => {
          const start = offset;
          offset += section.projects.length;
          const group = section.groupId;
          return column(
            group ?? "__none__",
            groupTitle(
              group === null ? undefined : groupById.get(group),
              section.projects.length,
              si,
            ),
            section.projects,
            (index) => ({ status, index, group }),
            status,
            start,
            "Drop a project here",
          );
        })}
        {addGroupColumn()}
      </SideScroll>
    );
  };

  return (
    <div className="px-6 py-6">
      <PageHeader
        title="Projects"
        icon={FolderKanban}
        supporting="Workspaces Claude can work in — each groups related repos. Drag a card between columns, or use the buttons on it. Every group is a column."
        actions={
          <Button variant="primary" onClick={() => setCreateOpen(true)}>
            <Plus size={18} /> New project
          </Button>
        }
      />

      {isLoading && <p className="m3-body-md text-ink-muted">Loading…</p>}

      {projects?.length === 0 ? (
        <EmptyState
          icon={FolderGit2}
          title="No projects yet"
          action={
            <Button variant="primary" onClick={() => setCreateOpen(true)}>
              <Plus size={18} /> New project
            </Button>
          }
        >
          Create one and point it at your repos (FE, BE, iOS…).
        </EmptyState>
      ) : (
        <>
          {groupError && (
            <p role="alert" className="mb-3 text-sm text-err">
              {groupError}
            </p>
          )}
          {board_()}
        </>
      )}

      {pendingDelete && (
        <DeleteProjectDialog project={pendingDelete} open onClose={() => setPendingDelete(null)} />
      )}

      <ProjectFormDialog
        key={String(createOpen)}
        open={createOpen}
        onClose={() => setCreateOpen(false)}
      />
    </div>
  );
}

/**
 * A row wider than the page, with a second horizontal scrollbar above it. The
 * columns are long, so the row's own scrollbar sits far below the fold; the top
 * one mirrors it and stays in reach. It only shows while the row overflows.
 */
function SideScroll({ children }: { children: ReactNode }) {
  const top = useRef<HTMLDivElement>(null);
  const body = useRef<HTMLDivElement>(null);
  const row = useRef<HTMLDivElement>(null);
  const [width, setWidth] = useState({ content: 0, view: 0 });

  useEffect(() => {
    const el = body.current;
    const inner = row.current;
    if (!el || !inner) return;
    const measure = () => setWidth({ content: el.scrollWidth, view: el.clientWidth });
    const ro = new ResizeObserver(measure);
    ro.observe(el);
    ro.observe(inner);
    measure();
    return () => ro.disconnect();
  }, []);

  /** Copy one bar's position to the other. Equal values fire no event, so no loop. */
  const sync = (from: HTMLDivElement | null, to: HTMLDivElement | null) => {
    if (from && to && to.scrollLeft !== from.scrollLeft) to.scrollLeft = from.scrollLeft;
  };

  const overflows = width.content > width.view + 1;
  return (
    <>
      <div
        ref={top}
        aria-hidden
        className={cn("mb-2 overflow-x-auto overflow-y-hidden", !overflows && "hidden")}
        onScroll={() => sync(top.current, body.current)}
      >
        <div className="h-px" style={{ width: width.content }} />
      </div>
      <div
        ref={body}
        className="overflow-x-auto pb-4"
        onScroll={() => sync(body.current, top.current)}
      >
        <div ref={row} className="flex w-max items-stretch gap-4">
          {children}
        </div>
      </div>
    </>
  );
}
