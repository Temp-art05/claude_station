import { useState } from "react";
import { Link } from "react-router";
import {
  ArrowDown,
  ArrowLeft,
  ArrowRight,
  ArrowUp,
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

const COLUMNS: Record<ProjectStatus, { title: string; hint: string }> = {
  active: { title: "Working on", hint: "What Claude is being pointed at right now." },
  backlog: { title: "Backlog", hint: "Parked — still fully usable, just out of the way." },
};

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
          <Card interactive className="flex h-[10.75rem] gap-4 overflow-hidden p-5">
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
              <h2 className="truncate pr-16 text-[15px] leading-6 font-semibold">{p.name}</h2>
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
            aria-label={`Move ${p.name} to ${other === "active" ? "Working on" : "Backlog"}`}
            title={`Move to ${other === "active" ? "Working on" : "Backlog"}`}
            // Back to Backlog means back into its own group.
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
   * The tail of a list: the blank space under the last card, so a drop there
   * appends instead of missing. It draws nothing — the insert line above it is
   * the feedback. An empty list is the one case that needs a visible target,
   * and says what belongs in it.
   */
  const tail = (slot: DropSlot, empty: boolean, hint: string, grow: boolean) => (
    <div
      onDragOver={onDragOver(slot)}
      onDrop={onDrop(slot)}
      className={cn(
        "flex items-center justify-center rounded-xl",
        "m3-body-sm text-ink-faint transition-colors",
        grow && "flex-1",
        empty
          ? cn(
              "min-h-16 border border-dashed",
              sameSlot(dropSlot, slot) ? "border-primary/60 bg-primary/8" : "border-hairline",
            )
          : grow
            ? "min-h-8"
            : "min-h-2",
      )}
    >
      {empty ? hint : ""}
    </div>
  );

  const columnHeader = (title: string, count: number, extra?: React.ReactNode) => (
    <div className="mb-3 flex items-center gap-2 px-1">
      <h2 className="text-[15px] font-semibold">{title}</h2>
      <span className="text-sm text-ink-muted">{count}</span>
      <div className="ml-auto">{extra}</div>
    </div>
  );

  const activeColumn = () => {
    const status: ProjectStatus = "active";
    const { title, hint } = COLUMNS[status];
    return (
      <section key={status} className="flex min-h-80 flex-col">
        {columnHeader(title, active.length)}
        <div className="flex flex-1 flex-col gap-2">
          {active.map((p, i) => (
            <div key={p.id} className="contents">
              {insertLine({ status, index: i })}
              {projectCard(p, status, i)}
            </div>
          ))}
          {insertLine({ status, index: active.length })}
          {tail({ status, index: active.length }, active.length === 0, hint, true)}
        </div>
      </section>
    );
  };

  /** Section title. Named groups get rename / move / delete on hover. */
  const groupHeader = (g: ProjectGroup | undefined, count: number, at: number) => (
    <div className="group/header flex h-7 items-center gap-2 px-1">
      {g && renaming === g.id ? (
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
            className="h-7"
            onBlur={(e) => renameGroup(g, e.currentTarget.value)}
            onKeyDown={(e) => e.key === "Escape" && setRenaming(null)}
          />
        </form>
      ) : (
        <>
          <h3
            className="m3-label-md truncate font-semibold tracking-wide text-ink-muted uppercase"
            onDoubleClick={() => g && setRenaming(g.id)}
          >
            {g?.name ?? NO_GROUP}
          </h3>
          <span className="text-xs text-ink-faint">{count}</span>
          {g && (
            <div className="ml-auto flex gap-0.5 opacity-0 transition-opacity group-hover/header:opacity-100 focus-within:opacity-100">
              <IconButton
                dense
                className="size-6"
                aria-label={`Rename group ${g.name}`}
                title="Rename"
                onClick={() => setRenaming(g.id)}
              >
                <Pencil size={14} />
              </IconButton>
              <IconButton
                dense
                className="size-6"
                aria-label={`Move group ${g.name} up`}
                title="Move up"
                disabled={at === 0}
                onClick={() => shiftGroup(g.id, -1)}
              >
                <ArrowUp size={14} />
              </IconButton>
              <IconButton
                dense
                className="size-6"
                aria-label={`Move group ${g.name} down`}
                title="Move down"
                disabled={at === groups.length - 1}
                onClick={() => shiftGroup(g.id, 1)}
              >
                <ArrowDown size={14} />
              </IconButton>
              <IconButton
                dense
                className="size-6 hover:text-err"
                aria-label={`Delete group ${g.name}`}
                title="Delete group"
                onClick={() => void deleteGroup(g, count)}
              >
                <Trash2 size={14} />
              </IconButton>
            </div>
          )}
        </>
      )}
    </div>
  );

  const backlogColumn = () => {
    const status: ProjectStatus = "backlog";
    const { title, hint } = COLUMNS[status];
    const total = sections.reduce((n, s) => n + s.projects.length, 0);
    let offset = 0;
    return (
      <section key={status} className="flex min-h-80 flex-col">
        {columnHeader(
          title,
          total,
          addingGroup ? (
            <form
              onSubmit={(e) => {
                e.preventDefault();
                addGroup(String(new FormData(e.currentTarget).get("name") ?? ""));
                setAddingGroup(false);
              }}
            >
              <Input
                name="name"
                placeholder="Group name"
                autoFocus
                maxLength={60}
                className="h-7 w-44"
                onBlur={() => setAddingGroup(false)}
                onKeyDown={(e) => e.key === "Escape" && setAddingGroup(false)}
              />
            </form>
          ) : (
            <Button
              variant="ghost"
              className="h-7 px-2 text-xs"
              onClick={() => {
                setGroupError(null);
                setAddingGroup(true);
              }}
            >
              <Plus size={16} /> Group
            </Button>
          ),
        )}
        {groupError && (
          <p role="alert" className="-mt-1 mb-2 px-1 text-xs text-err">
            {groupError}
          </p>
        )}
        {sections.length === 0 ? (
          tail({ status, index: 0, group: null }, true, hint, true)
        ) : (
          <div className="flex flex-1 flex-col gap-5">
            {sections.map((section, si) => {
              const start = offset;
              offset += section.projects.length;
              const group = section.groupId;
              const last = si === sections.length - 1;
              return (
                <div
                  key={group ?? "__none__"}
                  className={cn("flex flex-col gap-2", last && "flex-1")}
                >
                  {groupHeader(
                    group === null ? undefined : groupById.get(group),
                    section.projects.length,
                    si,
                  )}
                  {section.projects.map((p, i) => (
                    <div key={p.id} className="contents">
                      {insertLine({ status, index: start + i, group })}
                      {projectCard(p, status, start + i, group)}
                    </div>
                  ))}
                  {insertLine({ status, index: offset, group })}
                  {tail(
                    { status, index: offset, group },
                    section.projects.length === 0,
                    "Drop a project here",
                    last,
                  )}
                </div>
              );
            })}
          </div>
        )}
      </section>
    );
  };

  return (
    <div className="mx-auto max-w-6xl px-6 py-6">
      <PageHeader
        title="Projects"
        icon={FolderKanban}
        supporting="Workspaces Claude can work in — each groups related repos. Drag a card between the columns and Backlog groups, or use the buttons on it."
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
        <div className="grid grid-cols-1 gap-x-6 gap-y-8 sm:grid-cols-2">
          {activeColumn()}
          {backlogColumn()}
        </div>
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
