/**
 * The Projects page is a two-column board (Working on / Backlog), and a card can
 * be dropped into either column at any slot. Backlog is further split into
 * named groups. The arithmetic of a move lives here so it can be tested on its
 * own, away from drag events.
 */
import type { ProjectBoardInput, ProjectStatus } from "./types";

/** The minimum of a project the board needs to lay it out. */
export interface BoardCard {
  id: string;
  status: ProjectStatus;
  groupId: string | null;
}

export interface BacklogSection<T extends BoardCard> {
  /** null is the catch-all for projects with no group (or a group since deleted). */
  groupId: string | null;
  projects: T[];
}

/**
 * Backlog split into sections: one per group in `groupOrder` (empty ones too,
 * so they can take a drop), then the no-group bucket — only when it holds
 * something. A project whose group id is unknown counts as no group.
 */
export function groupBacklog<T extends BoardCard>(
  projects: T[],
  groupOrder: string[],
): BacklogSection<T>[] {
  const known = new Set(groupOrder);
  const sections = new Map<string | null, T[]>(groupOrder.map((id) => [id, []]));
  const none: T[] = [];
  for (const p of projects) {
    if (p.status !== "backlog") continue;
    if (p.groupId !== null && known.has(p.groupId)) sections.get(p.groupId)!.push(p);
    else none.push(p);
  }
  const out = [...sections].map(([groupId, list]) => ({ groupId, projects: list }));
  if (none.length) out.push({ groupId: null, projects: none });
  return out;
}

/**
 * The board after `id` moves to `target`, as the UI would then send it. `null`
 * when the card would land exactly where it already is, in the same group — the
 * caller can skip the write instead of round-tripping a no-op.
 */
export function moveOnBoard(
  board: ProjectBoardInput,
  id: string,
  status: ProjectStatus,
  index: number,
  /** Backlog group to join; undefined = keep the current one. */
  group?: string | null,
): ProjectBoardInput | null {
  const next: ProjectBoardInput = { active: [...board.active], backlog: [...board.backlog] };
  const from: ProjectStatus = next.active.includes(id) ? "active" : "backlog";
  const wasAt = next[from].indexOf(id);
  if (wasAt === -1) return null;
  next[from] = next[from].filter((x) => x !== id);
  // Pulling the card out shifts every slot below it up by one, so a drop below
  // its old position has to come back down by that same one.
  const at = from === status && wasAt < index ? index - 1 : index;
  next[status].splice(at, 0, id);
  const regroup = group !== undefined && board.groups?.[id] !== group;
  if (group !== undefined) next.groups = { ...board.groups, [id]: group };
  else if (board.groups) next.groups = { ...board.groups };
  const same =
    !regroup &&
    next.active.join(" ") === board.active.join(" ") &&
    next.backlog.join(" ") === board.backlog.join(" ");
  return same ? null : next;
}

/**
 * The flat Backlog order the sections stand for: groups one after another, in
 * display order. Writing it back is what keeps the group order stable.
 */
export function flattenSections<T extends BoardCard>(sections: BacklogSection<T>[]): string[] {
  return sections.flatMap((s) => s.projects.map((p) => p.id));
}
