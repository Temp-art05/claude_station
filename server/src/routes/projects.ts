import { execFile } from "node:child_process";
import { promisify } from "node:util";
import type { FastifyInstance } from "fastify";
import { and, asc, desc, eq, max, min, ne } from "drizzle-orm";
import { z } from "zod";
import {
  projectBoardInputSchema,
  projectGroupInputSchema,
  projectGroupOrderSchema,
  projectInputSchema,
  projectPathInputSchema,
  type PathCommandInput,
} from "@claude-station/shared";
import { db, schema } from "../db";
import { newId, nowIso } from "../lib/id";
import { remoteToWebUrl } from "../lib/git-remote";
import { parsePatch } from "../lib/patch";
import { prettyPath, resolveDirectory } from "../lib/path-safety";
import { deleteProject } from "../services/projects";
import { watchProjectRepos } from "../services/checkpoints";

const idParam = z.object({ id: z.string() });
const pathIdParam = z.object({ id: z.string(), pathId: z.string() });

function insertCommands(projectPathId: string, commands: PathCommandInput[]): void {
  commands.forEach((c, i) => {
    db.insert(schema.pathCommands)
      .values({
        id: newId(),
        projectPathId,
        name: c.name,
        kind: c.kind,
        command: c.command,
        cwdOverride: c.cwdOverride,
        timeoutSec: c.timeoutSec,
        sortOrder: i,
      })
      .run();
  });
}

function insertPath(
  projectId: string,
  input: z.infer<typeof projectPathInputSchema>,
  sortOrder: number,
  isDefault: boolean,
): string {
  const id = newId();
  db.insert(schema.projectPaths)
    .values({
      id,
      projectId,
      path: resolveDirectory(input.path),
      label: input.label,
      description: input.description,
      isDefault,
      sortOrder,
      envSetId: input.envSetId,
    })
    .run();
  insertCommands(id, input.commands);
  return id;
}

const execFileAsync = promisify(execFile);

/** Manual order first; equal ranks (never dragged) keep the newest on top. */
const boardOrder = [asc(schema.projects.sortOrder), desc(schema.projects.updatedAt)] as const;

function loadProject(id: string) {
  const project = db.select().from(schema.projects).where(eq(schema.projects.id, id)).get();
  if (!project) return null;
  const paths = db
    .select()
    .from(schema.projectPaths)
    .where(eq(schema.projectPaths.projectId, id))
    .orderBy(asc(schema.projectPaths.sortOrder))
    .all();
  return {
    ...project,
    paths: paths.map((p) => ({
      ...p,
      displayPath: prettyPath(p.path),
      commands: db
        .select()
        .from(schema.pathCommands)
        .where(eq(schema.pathCommands.projectPathId, p.id))
        .orderBy(asc(schema.pathCommands.sortOrder))
        .all(),
    })),
  };
}

export function projectRoutes(app: FastifyInstance): void {
  app.get("/api/projects", async () => {
    const projects = db
      .select()
      .from(schema.projects)
      .orderBy(...boardOrder)
      .all();
    return projects.map((p) => loadProject(p.id));
  });

  /**
   * The whole board in one write: the UI sends each column in the order it
   * shows, and every listed project lands in that column at that index. Sent
   * on every drop, so it has to be idempotent — and it never touches
   * `updated_at`, because rearranging the board is not editing a project.
   */
  app.patch("/api/projects/board", async (req) => {
    const input = projectBoardInputSchema.parse(req.body);
    const known = new Set(
      db
        .select({ id: schema.projects.id })
        .from(schema.projects)
        .all()
        .map((p) => p.id),
    );
    db.transaction(() => {
      for (const [status, ids] of [
        ["active", input.active],
        ["backlog", input.backlog],
      ] as const) {
        ids.forEach((id, i) => {
          // Ids the client no longer shares with the DB (a project deleted
          // mid-drag) are skipped rather than failing the whole reorder.
          if (!known.has(id)) return;
          const groupId = input.groups?.[id];
          db.update(schema.projects)
            .set(
              groupId === undefined ? { status, sortOrder: i } : { status, sortOrder: i, groupId },
            )
            .where(eq(schema.projects.id, id))
            .run();
        });
      }
    });
    return db
      .select()
      .from(schema.projects)
      .orderBy(...boardOrder)
      .all()
      .map((p) => loadProject(p.id));
  });

  app.post("/api/projects", async (req, reply) => {
    const input = projectInputSchema.parse(req.body);
    const id = newId();
    const now = nowIso();
    // Above whatever is already in the Working on column.
    const topRank = db
      .select({ min: min(schema.projects.sortOrder) })
      .from(schema.projects)
      .where(eq(schema.projects.status, "active"))
      .get()?.min;
    // One transaction: a bad path must not leave a project with no repos behind.
    db.transaction(() => {
      db.insert(schema.projects)
        .values({
          id,
          name: input.name,
          description: input.description,
          createdAt: now,
          updatedAt: now,
          status: "active",
          sortOrder: (topRank ?? 0) - 1,
          groupId: input.groupId ?? null,
        })
        .run();
      input.paths.forEach((p, i) => insertPath(id, p, i, p.isDefault || i === 0));
      db.insert(schema.workHistory)
        .values({
          id: newId(),
          projectId: id,
          kind: "project_created",
          refId: id,
          summary: `Created project ${input.name}`,
          createdAt: now,
        })
        .run();
    });
    reply.code(201);
    return loadProject(id);
  });

  app.get<{ Params: { id: string } }>("/api/projects/:id", async (req, reply) => {
    const { id } = idParam.parse(req.params);
    const project = loadProject(id);
    if (!project) return reply.code(404).send({ error: "Project not found" });
    return project;
  });

  /** Web URL of each path's git remote, so the UI can deep-link to GitHub. */
  app.get<{ Params: { id: string } }>("/api/projects/:id/github", async (req, reply) => {
    const { id } = idParam.parse(req.params);
    const project = loadProject(id);
    if (!project) return reply.code(404).send({ error: "Project not found" });
    return Promise.all(
      project.paths.map(async (p) => {
        try {
          const { stdout } = await execFileAsync(
            "git",
            ["-C", p.path, "remote", "get-url", "origin"],
            { timeout: 5_000 },
          );
          return { pathId: p.id, label: p.label, url: await remoteToWebUrl(stdout.trim()) };
        } catch {
          return { pathId: p.id, label: p.label, url: null };
        }
      }),
    );
  });

  app.patch<{ Params: { id: string } }>("/api/projects/:id", async (req, reply) => {
    const { id } = idParam.parse(req.params);
    const input = parsePatch(projectInputSchema, req.body);
    const existing = loadProject(id);
    if (!existing) return reply.code(404).send({ error: "Project not found" });

    // Same deal on edit: a rejected path must not wipe the existing ones.
    db.transaction(() => {
      db.update(schema.projects)
        .set({
          name: input.name ?? existing.name,
          description: input.description ?? existing.description,
          groupId: input.groupId === undefined ? existing.groupId : input.groupId,
          updatedAt: nowIso(),
        })
        .where(eq(schema.projects.id, id))
        .run();

      // Full replace of paths when provided — the form edits them as one list.
      if (input.paths) {
        db.delete(schema.projectPaths).where(eq(schema.projectPaths.projectId, id)).run();
        input.paths.forEach((p, i) => insertPath(id, p, i, p.isDefault || i === 0));
      }
    });
    return loadProject(id);
  });

  // ── Backlog groups ──────────────────────────────────────────────────────────

  const listGroups = () =>
    db
      .select()
      .from(schema.projectGroups)
      .orderBy(asc(schema.projectGroups.sortOrder), asc(schema.projectGroups.createdAt))
      .all();

  /** Another group already called `name` (case-insensitive), if any. */
  const nameTaken = (name: string, exceptId?: string) =>
    listGroups().some((g) => g.id !== exceptId && g.name.toLowerCase() === name.toLowerCase());

  app.get("/api/project-groups", async () => listGroups());

  app.post("/api/project-groups", async (req, reply) => {
    const { name } = projectGroupInputSchema.parse(req.body);
    if (nameTaken(name)) return reply.code(409).send({ error: `A group named "${name}" exists` });
    const last = db
      .select({ max: max(schema.projectGroups.sortOrder) })
      .from(schema.projectGroups)
      .get()?.max;
    const group = { id: newId(), name, sortOrder: (last ?? -1) + 1, createdAt: nowIso() };
    db.insert(schema.projectGroups).values(group).run();
    reply.code(201);
    return group;
  });

  app.patch<{ Params: { id: string } }>("/api/project-groups/:id", async (req, reply) => {
    const { id } = idParam.parse(req.params);
    const { name } = projectGroupInputSchema.parse(req.body);
    const existing = db
      .select()
      .from(schema.projectGroups)
      .where(eq(schema.projectGroups.id, id))
      .get();
    if (!existing) return reply.code(404).send({ error: "Group not found" });
    if (nameTaken(name, id))
      return reply.code(409).send({ error: `A group named "${name}" exists` });
    db.update(schema.projectGroups).set({ name }).where(eq(schema.projectGroups.id, id)).run();
    return { ...existing, name };
  });

  /** The projects in it stay where they are on the board, just with no group. */
  app.delete<{ Params: { id: string } }>("/api/project-groups/:id", async (req, reply) => {
    const { id } = idParam.parse(req.params);
    db.transaction(() => {
      db.update(schema.projects)
        .set({ groupId: null })
        .where(eq(schema.projects.groupId, id))
        .run();
      db.delete(schema.projectGroups).where(eq(schema.projectGroups.id, id)).run();
    });
    reply.code(204);
  });

  /** Ids not listed (made meanwhile in another tab) keep their rank after these. */
  app.put("/api/project-groups/order", async (req) => {
    const { ids } = projectGroupOrderSchema.parse(req.body);
    db.transaction(() => {
      ids.forEach((id, i) => {
        db.update(schema.projectGroups)
          .set({ sortOrder: i })
          .where(eq(schema.projectGroups.id, id))
          .run();
      });
      db.update(schema.projectGroups)
        .set({ sortOrder: ids.length })
        .where(and(...ids.map((id) => ne(schema.projectGroups.id, id))))
        .run();
    });
    return listGroups();
  });

  app.delete<{ Params: { id: string } }>("/api/projects/:id", async (req, reply) => {
    const { id } = idParam.parse(req.params);
    if (!loadProject(id)) return reply.code(404).send({ error: "Project not found" });
    await deleteProject(id);
    reply.code(204);
  });

  app.post<{ Params: { id: string } }>("/api/projects/:id/paths", async (req, reply) => {
    const { id } = idParam.parse(req.params);
    const input = projectPathInputSchema.parse(req.body);
    if (!loadProject(id)) return reply.code(404).send({ error: "Project not found" });
    const count = db
      .select()
      .from(schema.projectPaths)
      .where(eq(schema.projectPaths.projectId, id))
      .all().length;
    insertPath(id, input, count, input.isDefault || count === 0);
    // A new repo needs its own commit watcher; the call is idempotent for the
    // ones already watched.
    watchProjectRepos();
    reply.code(201);
    return loadProject(id);
  });

  app.patch<{ Params: { id: string; pathId: string } }>(
    "/api/projects/:id/paths/:pathId",
    async (req, reply) => {
      const { id, pathId } = pathIdParam.parse(req.params);
      const input = parsePatch(projectPathInputSchema, req.body);
      const existing = db
        .select()
        .from(schema.projectPaths)
        .where(and(eq(schema.projectPaths.id, pathId), eq(schema.projectPaths.projectId, id)))
        .get();
      if (!existing) return reply.code(404).send({ error: "Path not found" });
      db.update(schema.projectPaths)
        .set({
          path: input.path ? resolveDirectory(input.path) : existing.path,
          label: input.label ?? existing.label,
          description: input.description ?? existing.description,
          isDefault: input.isDefault ?? existing.isDefault,
          envSetId: input.envSetId === undefined ? existing.envSetId : input.envSetId,
        })
        .where(eq(schema.projectPaths.id, pathId))
        .run();
      return loadProject(id);
    },
  );

  app.delete<{ Params: { id: string; pathId: string } }>(
    "/api/projects/:id/paths/:pathId",
    async (req, reply) => {
      const { id, pathId } = pathIdParam.parse(req.params);
      db.delete(schema.projectPaths)
        .where(and(eq(schema.projectPaths.id, pathId), eq(schema.projectPaths.projectId, id)))
        .run();
      reply.code(204);
    },
  );

  app.get<{ Params: { id: string } }>("/api/projects/:id/history", async (req) => {
    const { id } = idParam.parse(req.params);
    const { kind, limit } = z
      .object({ kind: z.string().optional(), limit: z.coerce.number().int().max(500).default(200) })
      .parse(req.query ?? {});
    const base = db
      .select()
      .from(schema.workHistory)
      .where(
        kind
          ? and(eq(schema.workHistory.projectId, id), eq(schema.workHistory.kind, kind))
          : eq(schema.workHistory.projectId, id),
      )
      .orderBy(desc(schema.workHistory.createdAt))
      .limit(limit);
    return base.all();
  });
}
