import { z } from "zod";

// ── Path commands (build/test/lint runner) ────────────────────────────────────
// Declared before projects: a project path carries its commands inline.

export const commandKindSchema = z.enum(["build", "test", "lint", "run", "custom"]);
export type CommandKind = z.infer<typeof commandKindSchema>;

export const pathCommandSchema = z.object({
  id: z.string(),
  projectPathId: z.string(),
  name: z.string(),
  kind: commandKindSchema,
  command: z.string(),
  cwdOverride: z.string().nullable(),
  timeoutSec: z.number().int().positive(),
  sortOrder: z.number().int(),
});
export type PathCommand = z.infer<typeof pathCommandSchema>;

export const pathCommandInputSchema = z.object({
  name: z.string().min(1),
  kind: commandKindSchema.default("custom"),
  command: z.string().min(1),
  cwdOverride: z.string().nullable().default(null),
  timeoutSec: z
    .number()
    .int()
    .positive()
    .max(24 * 3600)
    .default(900),
});
export type PathCommandInput = z.infer<typeof pathCommandInputSchema>;

export const commandRunSchema = z.object({
  id: z.string(),
  projectId: z.string(),
  pathCommandId: z.string().nullable(),
  name: z.string(),
  command: z.string(),
  cwd: z.string(),
  exitCode: z.number().nullable(),
  logPath: z.string(),
  origin: z.enum(["ui", "claude"]),
  sessionId: z.string().nullable(),
  startedAt: z.string(),
  finishedAt: z.string().nullable(),
});
export type CommandRun = z.infer<typeof commandRunSchema>;

/** Presets offered when adding a path — user edits before saving. */
export const COMMAND_PRESETS: Record<string, PathCommandInput[]> = {
  ios: [
    {
      name: "Build (Simulator)",
      kind: "build",
      command:
        "xcodebuild -scheme $SCHEME -destination 'platform=iOS Simulator,name=iPhone 16' build",
      cwdOverride: null,
      timeoutSec: 1800,
    },
    {
      name: "Test",
      kind: "test",
      command:
        "xcodebuild -scheme $SCHEME -destination 'platform=iOS Simulator,name=iPhone 16' test",
      cwdOverride: null,
      timeoutSec: 1800,
    },
  ],
  android: [
    {
      name: "Assemble Debug",
      kind: "build",
      command: "./gradlew :app:assembleDebug",
      cwdOverride: null,
      timeoutSec: 1800,
    },
    {
      name: "Unit Test",
      kind: "test",
      command: "./gradlew test",
      cwdOverride: null,
      timeoutSec: 1800,
    },
    { name: "Lint", kind: "lint", command: "./gradlew lint", cwdOverride: null, timeoutSec: 900 },
  ],
  kmp: [
    {
      name: "Build Shared",
      kind: "build",
      command: "./gradlew :shared:build",
      cwdOverride: null,
      timeoutSec: 1800,
    },
    {
      name: "All Tests",
      kind: "test",
      command: "./gradlew :shared:allTests",
      cwdOverride: null,
      timeoutSec: 1800,
    },
  ],
  node: [
    { name: "Build", kind: "build", command: "npm run build", cwdOverride: null, timeoutSec: 900 },
    { name: "Test", kind: "test", command: "npm test", cwdOverride: null, timeoutSec: 900 },
    { name: "Lint", kind: "lint", command: "npm run lint", cwdOverride: null, timeoutSec: 600 },
  ],
};

// ── Projects ──────────────────────────────────────────────────────────────────

export const projectPathSchema = z.object({
  id: z.string(),
  projectId: z.string(),
  path: z.string(),
  /** Home-collapsed form for display (`~/IOS/ReelMe`). */
  displayPath: z.string().optional(),
  label: z.string(),
  description: z.string().default(""),
  isDefault: z.boolean().default(false),
  sortOrder: z.number().int().default(0),
  /** Default env set for this repo's command runs (UI and Claude's tool). */
  envSetId: z.string().nullable().default(null),
  commands: z.array(pathCommandSchema).default([]),
});
export type ProjectPath = z.infer<typeof projectPathSchema>;

/** Which board column a project sits in on the Projects page. */
export const projectStatusSchema = z.enum(["active", "backlog"]);
export type ProjectStatus = z.infer<typeof projectStatusSchema>;

export const projectSchema = z.object({
  id: z.string(),
  name: z.string(),
  description: z.string().default(""),
  createdAt: z.string(),
  updatedAt: z.string(),
  status: projectStatusSchema.default("active"),
  /** Manual order inside the column. Ties fall back to `updatedAt` desc. */
  sortOrder: z.number().default(0),
  /** Backlog group (`ProjectGroup.id`); null = no group. Kept while in Working on. */
  groupId: z.string().nullable().default(null),
  paths: z.array(projectPathSchema).default([]),
});
export type Project = z.infer<typeof projectSchema>;

export const projectPathInputSchema = z.object({
  /** Accepts `~/…` or a relative path; the server expands + realpaths it. */
  path: z.string().min(1),
  label: z.string().min(1),
  description: z.string().default(""),
  isDefault: z.boolean().default(false),
  envSetId: z.string().nullable().default(null),
  commands: z.array(pathCommandInputSchema).default([]),
});
export type ProjectPathInput = z.infer<typeof projectPathInputSchema>;

export const projectInputSchema = z.object({
  name: z.string().min(1),
  description: z.string().default(""),
  groupId: z.string().nullable().optional(),
  paths: z.array(projectPathInputSchema).default([]),
});
export type ProjectInput = z.infer<typeof projectInputSchema>;

/** The board as the UI sees it: every project id, in column order. */
export const projectBoardInputSchema = z.object({
  active: z.array(z.string()).default([]),
  backlog: z.array(z.string()).default([]),
  /** Group id of each listed project (null = none), written with the order. Ids left out keep theirs. */
  groups: z.record(z.string(), z.string().nullable()).optional(),
});
export type ProjectBoardInput = z.infer<typeof projectBoardInputSchema>;

/** A named section of the Backlog column ("PK Studio", "Libs"…). */
export const projectGroupSchema = z.object({
  id: z.string(),
  name: z.string(),
  sortOrder: z.number().int(),
  createdAt: z.string(),
});
export type ProjectGroup = z.infer<typeof projectGroupSchema>;

export const projectGroupInputSchema = z.object({
  name: z.string().trim().min(1).max(60),
});
export type ProjectGroupInput = z.infer<typeof projectGroupInputSchema>;

/** Every group id, in the order the Backlog should show them. */
export const projectGroupOrderSchema = z.object({ ids: z.array(z.string()) });

// ── Chat sessions ─────────────────────────────────────────────────────────────

/** Mirrors PermissionMode in @anthropic-ai/claude-agent-sdk 0.3.222 — all 6 values. */
export const permissionModeSchema = z.enum([
  "default",
  "plan",
  "acceptEdits",
  "bypassPermissions",
  "dontAsk",
  "auto",
]);
export type PermissionMode = z.infer<typeof permissionModeSchema>;

/** Modes offered in the chat composer; dontAsk/auto stay advanced-only. */
export const PERMISSION_MODE_CHOICES: readonly PermissionMode[] = [
  "default",
  "plan",
  "acceptEdits",
  "bypassPermissions",
];

export const chatSessionSchema = z.object({
  id: z.string(),
  projectId: z.string(),
  title: z.string(),
  sdkSessionId: z.string().nullable(),
  cwd: z.string(),
  envSetId: z.string().nullable(),
  permissionMode: permissionModeSchema,
  model: z.string().nullable(),
  origin: z.string(), // 'manual' | 'jira:KEY' | 'github:pr:N'
  status: z.enum(["idle", "running", "error"]),
  worktreePath: z.string().nullable(),
  kind: z.enum(["chat", "agent", "workflow"]),
  agentName: z.string().nullable(),
  workflowRunStepId: z.string().nullable(),
  createdAt: z.string(),
  updatedAt: z.string(),
  archived: z.boolean(),
  live: z.boolean().optional(),
});
export type ChatSession = z.infer<typeof chatSessionSchema>;

export const chatSessionInputSchema = z.object({
  title: z.string().optional(),
  seedPrompt: z.string().optional(),
  cwdPathId: z.string().optional(),
  envSetId: z.string().nullable().optional(),
  permissionMode: permissionModeSchema.default("default"),
  model: z.string().nullable().optional(),
  origin: z.string().default("manual"),
  /** Give the session its own git checkout so parallel work can't collide. */
  useWorktree: z.boolean().optional(),
  /** Set to open an agent workspace: that agent runs as the main thread. */
  agentName: z.string().nullable().optional(),
  /** Set by the workflow runner: ties this session to one run step. */
  workflowRunStepId: z.string().nullable().optional(),
  kind: z.enum(["chat", "agent", "workflow"]).optional(),
});
export type ChatSessionInput = z.infer<typeof chatSessionInputSchema>;

export const chatMessageSchema = z.object({
  id: z.string(),
  sessionId: z.string(),
  seq: z.number().int(),
  role: z.string(), // user|assistant|system|result
  type: z.string(), // raw SDKMessage.type
  content: z.string(), // full SDKMessage JSON
  textPreview: z.string(),
  createdAt: z.string(),
});
export type ChatMessage = z.infer<typeof chatMessageSchema>;

// ── Terminals ─────────────────────────────────────────────────────────────────

export const terminalKindSchema = z.enum(["shell", "claude"]);
export type TerminalKind = z.infer<typeof terminalKindSchema>;

export const terminalSchema = z.object({
  id: z.string(),
  projectId: z.string(),
  title: z.string(),
  cwd: z.string(),
  envSetId: z.string().nullable(),
  pid: z.number().nullable(),
  /** shell = plain login shell; claude = runs the `claude` CLI, dies with it. */
  kind: terminalKindSchema.default("shell"),
  /** Command the PTY was started with (app agents) — restart re-runs it. */
  command: z.string().nullable().default(null),
  /** The `claude` CLI session id this tab owns; null for shells and legacy rows. */
  claudeSessionId: z.string().nullable().default(null),
  status: z.enum(["running", "exited", "orphaned"]),
  createdAt: z.string(),
  closedAt: z.string().nullable(),
  /** Computed on read: a tmux session still holds this terminal's process alive,
   *  so "orphaned" means "nothing attached", not "output is gone". */
  tmuxAlive: z.boolean().optional(),
});
export type Terminal = z.infer<typeof terminalSchema>;

/** A `claude` CLI conversation on disk — including ones this app never opened. */
export const cliSessionSchema = z.object({
  /** The CLI's own session id; `claude --resume <this>` reopens the conversation. */
  sessionId: z.string(),
  cwd: z.string(),
  gitBranch: z.string().nullable(),
  title: z.string(),
  sizeBytes: z.number().int(),
  modifiedAt: z.string(),
  /** A terminal row in this app already owns this conversation. */
  adopted: z.boolean(),
});
export type CliSession = z.infer<typeof cliSessionSchema>;

/** A closed terminal, as the History panel lists it. */
export const terminalHistoryItemSchema = terminalSchema.extend({
  /** The CLI transcript is still on disk, so continuing really resumes it. */
  transcript: z.boolean(),
});
export type TerminalHistoryItem = z.infer<typeof terminalHistoryItemSchema>;

export const terminalInputSchema = z.object({
  title: z.string().optional(),
  cwdPathId: z.string().optional(),
  cwd: z.string().optional(),
  envSetId: z.string().nullable().optional(),
  kind: terminalKindSchema.optional(),
  /** Start an agent CLI other than Claude Code — see `lib/agent-cli.ts`. */
  agentCli: z.string().optional(),
});
export type TerminalInput = z.infer<typeof terminalInputSchema>;

// ── Env sets ──────────────────────────────────────────────────────────────────

export const envVarSchema = z.object({
  id: z.string(),
  envSetId: z.string(),
  key: z.string(),
  value: z.string(),
  isSecret: z.boolean().default(false),
});
export type EnvVar = z.infer<typeof envVarSchema>;

export const envSetSchema = z.object({
  id: z.string(),
  projectId: z.string().nullable(), // null = global set
  name: z.string(),
  description: z.string().default(""),
  createdAt: z.string(),
  vars: z.array(envVarSchema).default([]),
  /** Extra projects this set is shared into, beyond its owner. */
  sharedWith: z.array(z.string()).default([]),
});
export type EnvSet = z.infer<typeof envSetSchema>;

export const envVarInputSchema = z.object({
  key: z
    .string()
    .min(1)
    .regex(/^[A-Za-z_][A-Za-z0-9_]*$/, "Invalid env var name"),
  value: z.string(),
  isSecret: z.boolean().default(false),
});
export const envSetInputSchema = z.object({
  projectId: z.string().nullable().default(null),
  name: z.string().min(1),
  description: z.string().default(""),
  vars: z.array(envVarInputSchema).default([]),
  /** Replaced wholesale on save, the same way vars are. */
  sharedWith: z.array(z.string()).default([]),
});
export type EnvSetInput = z.infer<typeof envSetInputSchema>;

// ── Agents (subagents handed to the SDK via options.agents) ───────────────────

/** Model aliases the SDK accepts for a subagent; null/undefined = inherit. */
export const agentModelSchema = z.enum(["inherit", "opus", "sonnet", "haiku", "fable"]);
export type AgentModel = z.infer<typeof agentModelSchema>;

export const agentSchema = z.object({
  id: z.string(),
  name: z.string(),
  description: z.string(),
  prompt: z.string(),
  tools: z.array(z.string()).nullable(),
  disallowedTools: z.array(z.string()).nullable(),
  skills: z.array(z.string()).nullable(),
  model: z.string().nullable(),
  maxTurns: z.number().int().nullable(),
  background: z.boolean(),
  viewPath: z.string().nullable(),
  /** App agents: URL of the running app's own web UI, iframed in the workspace tab. */
  viewUrl: z.string().nullable(),
  /** App agents: command run in a Station terminal at bundleDir (e.g. "./start.sh"). */
  startCommand: z.string().nullable(),
  /** Companion files from a folder import — readable by the agent's sessions. */
  bundleDir: z.string().nullable(),
  enabledGlobally: z.boolean(),
  source: z.enum(["manual", "imported"]),
  createdAt: z.string(),
  updatedAt: z.string(),
  /** Only present on the per-project listing. */
  enabledForProject: z.boolean().optional(),
});
export type Agent = z.infer<typeof agentSchema>;

export const agentInputSchema = z.object({
  name: z
    .string()
    .min(1)
    .max(60)
    .regex(/^[a-z0-9][a-z0-9-]*$/, "Use lowercase letters, numbers and dashes"),
  description: z.string().min(1, "Describe when Claude should delegate to this agent"),
  prompt: z.string().min(1, "The agent needs a system prompt"),
  tools: z.array(z.string()).nullable().default(null),
  disallowedTools: z.array(z.string()).nullable().default(null),
  skills: z.array(z.string()).nullable().default(null),
  model: z.string().nullable().default(null),
  maxTurns: z.number().int().positive().max(200).nullable().default(null),
  background: z.boolean().default(false),
  /** Path (under the data dir) to a custom .html view for this agent's tab. */
  viewPath: z.string().nullable().default(null),
  /** App agents: URL of the running app's UI (iframed); takes priority over viewPath. */
  viewUrl: z.string().nullable().default(null),
  /** App agents: command run in a Station terminal at the bundle dir. */
  startCommand: z.string().nullable().default(null),
  enabledGlobally: z.boolean().default(false),
});
export type AgentInput = z.infer<typeof agentInputSchema>;

/** Per-file outcome of a folder (batch) import — e.g. a directory of workflows. */
export const folderImportResultSchema = z.object({
  file: z.string(),
  status: z.enum(["imported", "renamed", "skipped", "error"]),
  name: z.string().optional(),
  id: z.string().optional(),
  error: z.string().optional(),
});
export type FolderImportResult = z.infer<typeof folderImportResultSchema>;

export const folderImportSummarySchema = z.object({
  results: z.array(folderImportResultSchema),
});
export type FolderImportSummary = z.infer<typeof folderImportSummarySchema>;

/** Tool names offered in the agent editor — built-ins plus our own MCP server. */
export const AGENT_TOOL_CHOICES = [
  "Read",
  "Write",
  "Edit",
  "Glob",
  "Grep",
  "Bash",
  "WebSearch",
  "WebFetch",
  "TodoWrite",
  "Task",
  "mcp__station__knowledge_search",
  "mcp__station__memory_list",
  "mcp__station__memory_get",
  "mcp__station__memory_search",
  "mcp__station__memory_write",
  "mcp__station__workflow_ask",
  "mcp__station__workflow_emit_artifact",
  "mcp__station__workflow_note",
  "mcp__station__list_project_commands",
  "mcp__station__run_project_command",
  "mcp__station__read_command_log",
  "mcp__station__excel_list",
  "mcp__station__excel_read",
  "mcp__station__excel_write",
  "mcp__station__jira_search",
  "mcp__station__jira_get_issue",
  "mcp__station__jira_list_transitions",
  "mcp__station__jira_comment",
  "mcp__station__jira_transition",
  "mcp__station__jira_worklog",
] as const;

/** Starting points offered in the "new agent" dialog. */
export const AGENT_PRESETS: (AgentInput & { label: string })[] = [
  {
    label: "Build fixer (mobile)",
    name: "build-fixer",
    description:
      "Use when a build or test command fails. Runs the project's build, reads the log, fixes compile errors, and re-runs until it passes.",
    prompt:
      "You fix broken builds. Start with list_project_commands, run the relevant build or test command, and read the failing output. Fix the smallest thing that makes it compile, then re-run the same command to confirm. Do not refactor beyond the fix, and report the exact error you fixed.",
    tools: [
      "Read",
      "Edit",
      "Glob",
      "Grep",
      "mcp__station__list_project_commands",
      "mcp__station__run_project_command",
      "mcp__station__read_command_log",
    ],
    disallowedTools: null,
    skills: null,
    model: null,
    maxTurns: 40,
    background: false,
    viewPath: null,
    viewUrl: null,
    startCommand: null,
    enabledGlobally: false,
  },
  {
    label: "Docs planner",
    name: "docs-planner",
    description:
      "Use to read docs and code and produce an implementation plan. Asks before assuming; never edits code.",
    prompt:
      "You turn docs into an implementation plan. Read the project's docs and the relevant source first, then write a plan covering both client and server work: what changes, in which files, in what order, and how it will be verified. Anything you are not sure about — scope, auth, offline behaviour, migrations — ask through workflow_ask rather than guessing. Save the plan with workflow_emit_artifact. Never edit code in this role.",
    tools: [
      "Read",
      "Glob",
      "Grep",
      "mcp__station__knowledge_search",
      "mcp__station__memory_get",
      "mcp__station__memory_list",
      "mcp__station__jira_get_issue",
      "mcp__station__workflow_ask",
      "mcp__station__workflow_emit_artifact",
      "mcp__station__workflow_note",
    ],
    disallowedTools: ["Write", "Edit"],
    skills: null,
    model: null,
    maxTurns: 40,
    background: false,
    viewPath: null,
    viewUrl: null,
    startCommand: null,
    enabledGlobally: false,
  },
  {
    label: "Docs writer",
    name: "docs-writer",
    description:
      "Use after decisions are confirmed, to fold them into the project's docs and memory.",
    prompt:
      "You keep the project's written context current. Fold confirmed decisions into the docs and into project memory with memory_write — durable conventions only, not a task log. Keep edits tight and don't restate what the code already says.",
    tools: [
      "Read",
      "Write",
      "Edit",
      "Glob",
      "Grep",
      "mcp__station__memory_write",
      "mcp__station__workflow_ask",
      "mcp__station__workflow_emit_artifact",
      "mcp__station__workflow_note",
      "mcp__station__memory_list",
      "mcp__station__knowledge_search",
      "mcp__station__workflow_emit_artifact",
      "mcp__station__workflow_note",
    ],
    disallowedTools: null,
    skills: null,
    model: null,
    maxTurns: 30,
    background: false,
    viewPath: null,
    viewUrl: null,
    startCommand: null,
    enabledGlobally: false,
  },
  {
    label: "Implementer",
    name: "impl",
    description: "Use to implement a confirmed plan, then verify with the project's own commands.",
    prompt:
      "You implement a plan that has already been agreed. Follow it; if it turns out to be wrong, say so instead of quietly doing something else. Match the surrounding code's style. When done, run the project's build or test command to check your work, and fix what you broke.",
    tools: [
      "Read",
      "Write",
      "Edit",
      "Glob",
      "Grep",
      "Bash",
      "mcp__station__list_project_commands",
      "mcp__station__run_project_command",
      "mcp__station__read_command_log",
      "mcp__station__workflow_note",
    ],
    disallowedTools: null,
    skills: null,
    model: null,
    maxTurns: 80,
    background: false,
    viewPath: null,
    viewUrl: null,
    startCommand: null,
    enabledGlobally: false,
  },
  {
    label: "Code reviewer",
    name: "reviewer",
    description:
      "Use to review a diff or a set of files before committing. Reports findings only; never edits code.",
    prompt:
      "You review code. Read the changes and report every issue you find, including low-confidence ones, with a severity and a one-line rationale each — a later step filters them. Never edit files. Point at file:line for each finding.",
    tools: ["Read", "Glob", "Grep", "Bash"],
    disallowedTools: ["Write", "Edit"],
    skills: null,
    model: null,
    maxTurns: null,
    background: false,
    viewPath: null,
    viewUrl: null,
    startCommand: null,
    enabledGlobally: false,
  },
  {
    label: "Jira scribe",
    name: "jira-scribe",
    description:
      "Use to write up work into Jira: post a summary comment, move the issue, and log time.",
    prompt:
      "You keep Jira in sync with what actually happened. Read the issue first, then post a concise comment describing the change (what and why, not a diff dump). List transitions before moving an issue, and only log time you were given explicitly.",
    tools: [
      "mcp__station__jira_get_issue",
      "mcp__station__jira_list_transitions",
      "mcp__station__jira_comment",
      "mcp__station__jira_transition",
      "mcp__station__jira_worklog",
    ],
    disallowedTools: null,
    skills: null,
    model: "sonnet",
    maxTurns: 20,
    background: false,
    viewPath: null,
    viewUrl: null,
    startCommand: null,
    enabledGlobally: false,
  },
  {
    label: "Spreadsheet analyst",
    name: "sheet-analyst",
    description:
      "Use for questions about imported spreadsheets, and to produce .xlsx reports from them.",
    prompt:
      "You work with the workspace's spreadsheets. Use excel_list to find them, excel_read to pull rows, and excel_write to produce a new file. State the numbers you used so the result can be checked.",
    tools: [
      "mcp__station__excel_list",
      "mcp__station__excel_read",
      "mcp__station__excel_write",
      "mcp__station__knowledge_search",
      "mcp__station__memory_list",
      "mcp__station__memory_get",
      "mcp__station__memory_search",
      "mcp__station__memory_write",
      "mcp__station__workflow_ask",
      "mcp__station__workflow_emit_artifact",
      "mcp__station__workflow_note",
    ],
    disallowedTools: null,
    skills: null,
    model: null,
    maxTurns: null,
    background: false,
    viewPath: null,
    viewUrl: null,
    startCommand: null,
    enabledGlobally: false,
  },
];

// ── Knowledge library folders ─────────────────────────────────────────────────

/** Suggested folders; any string works, so the list is a starting point. */
export const KNOWLEDGE_FOLDER_SUGGESTIONS = [
  "android",
  "ios",
  "kmp",
  "fe",
  "be",
  "devops",
  "design",
  "process",
] as const;

export const knowledgeFolderSchema = z
  .string()
  .max(60)
  .regex(/^[a-z0-9]([a-z0-9/-]*[a-z0-9])?$|^$/, "Lowercase letters, numbers, dashes and /")
  .default("");

// ── Workflows ─────────────────────────────────────────────────────────────────

/**
 * `gate` is the one that isn't an action: it runs a command and lets the exit
 * code decide whether the run moves on or goes back — the difference between a
 * step that finished and a step that worked.
 */
export const workflowStepTypeSchema = z.enum(["agent", "command", "confirm", "manual", "gate"]);
export type WorkflowStepType = z.infer<typeof workflowStepTypeSchema>;

/** `claude --effort` levels a workflow step may pin. */
export const stepEffortSchema = z.enum(["low", "medium", "high", "xhigh", "max"]);
export type StepEffort = z.infer<typeof stepEffortSchema>;

export const workflowStepSchema = z.object({
  id: z.string(),
  workflowId: z.string(),
  sortOrder: z.number().int(),
  key: z.string(),
  type: workflowStepTypeSchema,
  title: z.string(),
  agentName: z.string().nullable(),
  instruction: z.string().nullable(),
  commandName: z.string().nullable(),
  requiresConfirm: z.boolean(),
  permissionMode: permissionModeSchema.nullable(),
  maxRetries: z.number().int(),
  condition: z.string().nullable(),
  /** Keys this step waits for. Empty = wait for the step before it, as before. */
  dependsOn: z.array(z.string()).default([]),
  /** gate and agent: which step to go back to when the check fails (an agent
   * step fails by reporting it through workflow_step_result). */
  onFail: z.string().nullable().default(null),
  /** gate and agent: how many times that loop may repeat before the run gives up. */
  maxLoops: z.number().int().min(0).max(3).default(0),
  /** Project path label to run in — lets two branches work on two repos at once. */
  cwdLabel: z.string().nullable().default(null),
  /** Give this step its own git worktree, so a sibling branch can touch the same repo. */
  isolate: z.boolean().default(false),
  /**
   * This step doesn't write to the working tree — a Jira update, a review that
   * only reads. Two steps never share a tree they might both write to, so
   * declaring this is what lets one run beside the step next to it instead of
   * waiting a whole turn for a directory it was never going to touch.
   */
  readOnly: z.boolean().default(false),
  /**
   * Model alias for this step's CLI (`--model`). NULL keeps the machine's
   * default — which is what every workflow written before this field had.
   *
   * Per step rather than per run, because a workflow's cost is not spread
   * evenly across it: the step that writes the code runs once, while a
   * screenshot-against-the-design loop runs as many times as the design needs.
   */
  model: z.string().nullable().default(null),
  /**
   * Reasoning effort for this step's CLI (`--effort`). NULL keeps the CLI default.
   * Most of a step's wall time is hidden reasoning, so a review or a PR write-up
   * at "medium" finishes markedly sooner than at the default.
   */
  effort: stepEffortSchema.nullable().default(null),
});
export type WorkflowStep = z.infer<typeof workflowStepSchema>;

/**
 * What a workflow asks for before it starts.
 *
 * Without these a workflow is a draft you rewrite per run: pointing it at a
 * different spec meant editing the step's own instruction. The types are not
 * decoration — `jira-project` renders the pinned list, `docs` takes a GitHub link
 * whose contents the server reads and hands to the first step, so the agent
 * doesn't spend a turn going to look for it.
 */
export const workflowInputTypeSchema = z.enum([
  "text",
  "choice",
  "docs",
  "jira-project",
  "jira-sprint",
  "jira-ticket",
  "repo",
  "path",
]);
export type WorkflowInputType = z.infer<typeof workflowInputTypeSchema>;

export const workflowInputDefSchema = z.object({
  /**
   * Referenced as {{key}} in any step's instruction, and in the run's goal.
   * camelCase is allowed because that is what people type in a template.
   */
  key: z
    .string()
    .min(1)
    .max(40)
    .regex(/^[a-zA-Z][a-zA-Z0-9_-]*$/, "Start with a letter; letters, numbers, - and _"),
  label: z.string().min(1).max(120),
  type: workflowInputTypeSchema.default("text"),
  required: z.boolean().default(false),
  defaultValue: z.string().default(""),
  help: z.string().max(300).default(""),
  /** choice only. */
  options: z.array(z.string()).default([]),
});
export type WorkflowInputDef = z.infer<typeof workflowInputDefSchema>;

export const workflowStepInputSchema = z.object({
  /** Stable handle used by conditions (`steps.test.failed`) and run bookkeeping. */
  key: z
    .string()
    .min(1)
    .max(40)
    .regex(/^[a-z0-9][a-z0-9-]*$/, "Lowercase letters, numbers and dashes"),
  type: workflowStepTypeSchema,
  title: z.string().min(1).max(120),
  agentName: z.string().nullable().default(null),
  instruction: z.string().nullable().default(null),
  commandName: z.string().nullable().default(null),
  requiresConfirm: z.boolean().default(false),
  /** Per step: a long implement step can run at acceptEdits without babysitting. */
  permissionMode: permissionModeSchema.nullable().default(null),
  maxRetries: z.number().int().min(0).max(3).default(0),
  /** `answers.<key> == "x"` · `answers.<key> == true` · `steps.<key>.failed` */
  condition: z.string().nullable().default(null),
  /**
   * Keys this step waits for. Left empty it means "the step before me", which is
   * what every workflow written before this field meant — so old definitions keep
   * running exactly as they did.
   */
  dependsOn: z.array(z.string().min(1).max(40)).max(10).default([]),
  /** gate and agent: the step to go back to when the check fails (gate default: itself). */
  onFail: z.string().nullable().default(null),
  /** gate and agent: cap on that loop. 3 is the ceiling, per the team's own rule. */
  maxLoops: z.number().int().min(0).max(3).default(0),
  /** Run this step in the project path with this label, instead of the run's cwd. */
  cwdLabel: z.string().max(60).nullable().default(null),
  /** Own git worktree — needed when two parallel steps touch the same repo. */
  isolate: z.boolean().default(false),
  /** Declares the step writes nothing, so it needn't wait for the working tree. */
  readOnly: z.boolean().default(false),
  /** Model alias for this step's CLI (`--model`). NULL = the machine's default. */
  model: z.string().nullable().default(null),
  /** Reasoning effort for this step's CLI (`--effort`). NULL = the CLI's default. */
  effort: stepEffortSchema.nullable().default(null),
});
export type WorkflowStepInput = z.infer<typeof workflowStepInputSchema>;

export const workflowSchema = z.object({
  id: z.string(),
  name: z.string(),
  description: z.string(),
  folder: z.string(),
  source: z.enum(["manual", "imported"]),
  createdAt: z.string(),
  updatedAt: z.string(),
  steps: z.array(workflowStepSchema).default([]),
  /** What it asks for before it starts — the same workflow, a different spec. */
  inputs: z.array(workflowInputDefSchema).default([]),
  /** Set on the per-project listing. */
  imported: z.boolean().optional(),
});
export type Workflow = z.infer<typeof workflowSchema>;

export const workflowInputSchema = z.object({
  name: z
    .string()
    .min(1)
    .max(60)
    .regex(/^[a-z0-9][a-z0-9-]*$/, "Lowercase letters, numbers and dashes"),
  description: z.string().default(""),
  folder: knowledgeFolderSchema.default(""),
  steps: z.array(workflowStepInputSchema).min(1, "A workflow needs at least one step"),
  inputs: z.array(workflowInputDefSchema).max(10).default([]),
});
export type WorkflowInput = z.infer<typeof workflowInputSchema>;

export const workflowRunStatusSchema = z.enum([
  "pending",
  "running",
  "awaiting_input",
  "done",
  "failed",
  "cancelled",
]);
export type WorkflowRunStatus = z.infer<typeof workflowRunStatusSchema>;

export const workflowRunStepStatusSchema = z.enum([
  "pending",
  "running",
  "awaiting_input",
  "done",
  "skipped",
  "failed",
  "interrupted",
]);
export type WorkflowRunStepStatus = z.infer<typeof workflowRunStepStatusSchema>;

export const workflowQuestionSchema = z.object({
  id: z.string(),
  runId: z.string(),
  runStepId: z.string(),
  key: z.string(),
  question: z.string(),
  kind: z.enum(["text", "choice", "bool"]),
  options: z.array(z.string()).nullable(),
  answer: z.string().nullable(),
  answeredAt: z.string().nullable(),
});
export type WorkflowQuestion = z.infer<typeof workflowQuestionSchema>;

export const workflowArtifactSchema = z.object({
  id: z.string(),
  runId: z.string(),
  runStepId: z.string(),
  kind: z.enum(["plan", "doc", "report", "patch", "other"]),
  title: z.string(),
  path: z.string(),
  createdAt: z.string(),
});
export type WorkflowArtifact = z.infer<typeof workflowArtifactSchema>;

export const workflowRunStepSchema = z.object({
  id: z.string(),
  runId: z.string(),
  stepKey: z.string(),
  status: workflowRunStepStatusSchema,
  attempt: z.number().int(),
  /** gate only: how many times this check has sent the run back already. */
  loops: z.number().int().default(0),
  sessionId: z.string().nullable(),
  /** The `claude` terminal this step runs in — what the run view shows live. */
  terminalId: z.string().nullable().default(null),
  commandRunId: z.string().nullable(),
  note: z.string().nullable(),
  error: z.string().nullable(),
  startedAt: z.string().nullable(),
  finishedAt: z.string().nullable(),
});
export type WorkflowRunStep = z.infer<typeof workflowRunStepSchema>;

export const workflowRunSchema = z.object({
  id: z.string(),
  projectId: z.string(),
  workflowId: z.string(),
  title: z.string(),
  /** What the user asked this run to do — shown to every step's agent. */
  goal: z.string().nullable().default(null),
  /** "engine" = stepper drives; "terminal" = an interactive claude PTY drives. */
  mode: z.enum(["engine", "terminal"]).default("engine"),
  /** Terminal-mode runs: the claude PTY that drives this run. */
  terminalId: z.string().nullable().default(null),
  status: workflowRunStatusSchema,
  currentStepKey: z.string().nullable(),
  cwd: z.string(),
  envSetId: z.string().nullable(),
  useWorktree: z.boolean(),
  /**
   * Unattended: the run doesn't stop to have its own work confirmed. It still
   * stops at a `manual` step and at a real question from the agent — what goes
   * away is the gate that only existed to make a human press Continue.
   */
  autoMode: z.boolean().default(false),
  /** What an unattended run does when the agent genuinely asks something. */
  askPolicy: z.enum(["stop", "assume"]).default("stop"),
  /** What was filled in at Start — snapshotted like the steps are. */
  inputs: z.record(z.string(), z.string()).default({}),
  startedAt: z.string(),
  finishedAt: z.string().nullable(),
  /** Snapshot taken at start — the run never follows later edits. */
  steps: z.array(workflowStepSchema).default([]),
  runSteps: z.array(workflowRunStepSchema).default([]),
  questions: z.array(workflowQuestionSchema).default([]),
  artifacts: z.array(workflowArtifactSchema).default([]),
  /** True when the source workflow changed after this run started. */
  definitionStale: z.boolean().optional(),
});
export type WorkflowRun = z.infer<typeof workflowRunSchema>;

export const workflowRunInputSchema = z.object({
  workflowId: z.string(),
  title: z.string().optional(),
  /** Free-text goal for this run (e.g. "impl feature v1.5.0 trong spec"). */
  goal: z.string().max(4000).optional(),
  cwdPathId: z.string().optional(),
  envSetId: z.string().nullable().optional(),
  useWorktree: z.boolean().optional(),
  /** Run it unattended — see `autoMode` on the run. */
  autoMode: z.boolean().optional(),
  askPolicy: z.enum(["stop", "assume"]).optional(),
  /** Values for the workflow's declared inputs, keyed by their `key`. */
  inputs: z.record(z.string(), z.string()).optional(),
});
export type WorkflowRunInput = z.infer<typeof workflowRunInputSchema>;

// ── Workflow triggers ─────────────────────────────────────────────────────────

/**
 * A standing order: when work of this shape shows up, start this workflow.
 *
 * This is the piece that separates "a workflow someone runs" from "a workflow
 * that runs" — and the reason it is a row per project rather than a global
 * setting is that the label that means *do this automatically* is never the same
 * twice across repos.
 */
export const workflowTriggerSchema = z.object({
  id: z.string(),
  projectId: z.string(),
  workflowId: z.string(),
  /** github = an issue carrying `query` as a label · jira = a JQL search. */
  source: z.enum(["github", "jira"]),
  /** Label for github, JQL for jira. Kept broad on purpose: too narrow never fires. */
  query: z.string(),
  /** github only: owner/repo. Empty = every repo configured in Integrations. */
  repo: z.string().nullable().default(null),
  enabled: z.boolean().default(false),
  autoMode: z.boolean().default(true),
  askPolicy: z.enum(["stop", "assume"]).default("stop"),
  pollSeconds: z.number().int().min(30).max(3600).default(120),
  cwdPathId: z.string().nullable().default(null),
  envSetId: z.string().nullable().default(null),
  /** Values for the workflow's inputs, so a picked-up run starts complete. */
  inputs: z.record(z.string(), z.string()).default({}),
  lastPolledAt: z.string().nullable().default(null),
  lastSeenKey: z.string().nullable().default(null),
  status: z.string().default("idle"),
  detail: z.string().nullable().default(null),
  createdAt: z.string(),
});
export type WorkflowTrigger = z.infer<typeof workflowTriggerSchema>;

export const workflowTriggerInputSchema = z.object({
  workflowId: z.string(),
  source: z.enum(["github", "jira"]),
  query: z.string().min(1).max(500),
  repo: z.string().max(200).nullable().default(null),
  enabled: z.boolean().default(false),
  autoMode: z.boolean().default(true),
  askPolicy: z.enum(["stop", "assume"]).default("stop"),
  pollSeconds: z.number().int().min(30).max(3600).default(120),
  cwdPathId: z.string().nullable().default(null),
  envSetId: z.string().nullable().default(null),
  inputs: z.record(z.string(), z.string()).default({}),
});
export type WorkflowTriggerInput = z.infer<typeof workflowTriggerInputSchema>;

/** Starting points offered in the workflow library. */
/**
 * Written without the fields that have defaults — a preset should read as the
 * workflow someone would type, not as a filled-in row. `WORKFLOW_PRESETS` below
 * runs them through the schema so consumers still get complete steps.
 */
const PRESET_SOURCE: (z.input<typeof workflowInputSchema> & { label: string })[] = [
  {
    label: "iOS / mobile feature",
    name: "ios-feature",
    description:
      "Read the docs, plan FE+BE, confirm the open questions, update the docs, implement, test, review, report.",
    folder: "ios",
    steps: [
      {
        key: "read-docs",
        type: "agent",
        title: "Read docs and repo",
        agentName: "docs-planner",
        instruction:
          "Read the project's imported docs and the relevant source. Summarise what exists today and what this feature touches. Do not write any files yet.",
        commandName: null,
        requiresConfirm: false,
        permissionMode: "default",
        maxRetries: 0,
        condition: null,
      },
      {
        key: "plan",
        type: "agent",
        title: "Plan FE + BE",
        agentName: "docs-planner",
        instruction:
          "Write an implementation plan covering both FE and BE. Save it with workflow_emit_artifact (kind: plan, title: 'Implementation plan'). Anything you are not sure about, ask through workflow_ask instead of guessing — scope, auth approach, offline behaviour, migration needs.",
        commandName: null,
        requiresConfirm: true,
        permissionMode: "default",
        maxRetries: 0,
        condition: null,
      },
      {
        key: "confirm-plan",
        type: "confirm",
        title: "Confirm the plan",
        agentName: null,
        instruction: "Answer the open questions from the plan.",
        commandName: null,
        requiresConfirm: false,
        permissionMode: null,
        maxRetries: 0,
        condition: null,
      },
      {
        key: "update-docs",
        type: "agent",
        title: "Update project docs",
        agentName: "docs-writer",
        instruction:
          "Fold the confirmed decisions into the project's docs and memory. Use memory_write for durable conventions; keep it short.",
        commandName: null,
        requiresConfirm: false,
        permissionMode: "acceptEdits",
        maxRetries: 0,
        condition: null,
      },
      {
        key: "impl-be",
        type: "agent",
        title: "Implement backend",
        agentName: "impl",
        instruction: "Implement the backend part of the plan. Follow the plan artifact.",
        commandName: null,
        requiresConfirm: false,
        permissionMode: "acceptEdits",
        maxRetries: 0,
        condition: 'answers.scope == "fe-only"',
      },
      {
        key: "impl-fe",
        type: "agent",
        title: "Implement frontend",
        agentName: "impl",
        instruction: "Implement the client part of the plan. Follow the plan artifact.",
        commandName: null,
        requiresConfirm: false,
        permissionMode: "acceptEdits",
        maxRetries: 0,
        condition: null,
      },
      {
        key: "test",
        type: "command",
        title: "Run tests",
        agentName: null,
        instruction: null,
        commandName: "Test",
        requiresConfirm: false,
        permissionMode: null,
        maxRetries: 1,
        condition: null,
      },
      {
        key: "fix-tests",
        type: "agent",
        title: "Fix failing tests",
        agentName: "build-fixer",
        instruction:
          "The test command failed. Read the log with read_command_log, fix the smallest thing that makes it pass, then run the test command again.",
        commandName: null,
        requiresConfirm: false,
        permissionMode: "acceptEdits",
        maxRetries: 0,
        condition: "steps.test.failed",
      },
      {
        key: "review",
        type: "agent",
        title: "Review the diff",
        agentName: "reviewer",
        instruction: "Review everything changed in this run. Report findings; do not edit.",
        commandName: null,
        requiresConfirm: false,
        permissionMode: "default",
        maxRetries: 0,
        condition: null,
      },
      {
        key: "report",
        type: "agent",
        title: "Write up the work",
        agentName: "jira-scribe",
        instruction:
          "Summarise what shipped and save it with workflow_emit_artifact (kind: report). If the session came from a Jira issue, post the same summary as a comment.",
        commandName: null,
        requiresConfirm: false,
        permissionMode: "default",
        maxRetries: 0,
        condition: null,
      },
    ],
  },
  {
    label: "Bugfix from a Jira issue",
    name: "bugfix-from-jira",
    description: "Read the ticket, reproduce, fix, test, comment back on the issue.",
    folder: "process",
    steps: [
      {
        key: "read-issue",
        type: "agent",
        title: "Read the issue",
        agentName: "docs-planner",
        instruction:
          "Read the Jira issue this session came from with jira_get_issue, then find the relevant code. State the suspected cause. Ask through workflow_ask if the reproduction steps are unclear.",
        commandName: null,
        requiresConfirm: true,
        permissionMode: "default",
        maxRetries: 0,
        condition: null,
      },
      {
        key: "confirm-cause",
        type: "confirm",
        title: "Confirm the approach",
        agentName: null,
        instruction: null,
        commandName: null,
        requiresConfirm: false,
        permissionMode: null,
        maxRetries: 0,
        condition: null,
      },
      {
        key: "fix",
        type: "agent",
        title: "Fix it",
        agentName: "impl",
        instruction: "Apply the smallest fix that addresses the confirmed cause.",
        commandName: null,
        requiresConfirm: false,
        permissionMode: "acceptEdits",
        maxRetries: 0,
        condition: null,
      },
      {
        key: "test",
        type: "command",
        title: "Run tests",
        agentName: null,
        instruction: null,
        commandName: "Test",
        requiresConfirm: false,
        permissionMode: null,
        maxRetries: 1,
        condition: null,
      },
      {
        key: "comment",
        type: "agent",
        title: "Comment on the issue",
        agentName: "jira-scribe",
        instruction: "Post what changed and why on the issue, then move it to review.",
        commandName: null,
        requiresConfirm: false,
        permissionMode: "default",
        maxRetries: 0,
        condition: null,
      },
    ],
  },
  {
    label: "Frontend feature",
    name: "fe-feature",
    description: "Plan, confirm, implement, lint and test a client-only change.",
    folder: "fe",
    steps: [
      {
        key: "plan",
        type: "agent",
        title: "Plan the change",
        agentName: "docs-planner",
        instruction:
          "Plan the client change. Save the plan with workflow_emit_artifact and ask anything unclear through workflow_ask.",
        commandName: null,
        requiresConfirm: true,
        permissionMode: "default",
        maxRetries: 0,
        condition: null,
      },
      {
        key: "confirm-plan",
        type: "confirm",
        title: "Confirm the plan",
        agentName: null,
        instruction: null,
        commandName: null,
        requiresConfirm: false,
        permissionMode: null,
        maxRetries: 0,
        condition: null,
      },
      {
        key: "impl",
        type: "agent",
        title: "Implement",
        agentName: "impl",
        instruction: "Implement the confirmed plan.",
        commandName: null,
        requiresConfirm: false,
        permissionMode: "acceptEdits",
        maxRetries: 0,
        condition: null,
      },
      {
        key: "lint",
        type: "command",
        title: "Lint",
        agentName: null,
        instruction: null,
        commandName: "Lint",
        requiresConfirm: false,
        permissionMode: null,
        maxRetries: 0,
        condition: null,
      },
      {
        key: "test",
        type: "command",
        title: "Test",
        agentName: null,
        instruction: null,
        commandName: "Test",
        requiresConfirm: false,
        permissionMode: null,
        maxRetries: 1,
        condition: null,
      },
      {
        key: "manual-check",
        type: "manual",
        title: "Eyeball it in the app",
        agentName: null,
        instruction: "Run the app and confirm the change looks right.",
        commandName: null,
        requiresConfirm: false,
        permissionMode: null,
        maxRetries: 0,
        condition: null,
      },
    ],
  },
];

export const WORKFLOW_PRESETS: (WorkflowInput & { label: string })[] = PRESET_SOURCE.map((p) => ({
  ...workflowInputSchema.parse(p),
  label: p.label,
}));

// ── Project memory ────────────────────────────────────────────────────────────

export const projectMemorySchema = z.object({
  id: z.string(),
  /** Null means global: the note applies to every project, not just one. */
  projectId: z.string().nullable(),
  title: z.string(),
  body: z.string(),
  tags: z.array(z.string()).nullable(),
  pinned: z.boolean(),
  source: z.enum(["manual", "imported", "claude"]),
  createdAt: z.string(),
  updatedAt: z.string(),
});
export type ProjectMemory = z.infer<typeof projectMemorySchema>;

export const projectMemoryInputSchema = z.object({
  title: z.string().min(1).max(200),
  body: z.string().min(1),
  tags: z.array(z.string()).nullable().default(null),
  /** Pinned memories are injected into every session prompt in full. */
  pinned: z.boolean().default(false),
});
export type ProjectMemoryInput = z.infer<typeof projectMemoryInputSchema>;

// ── App settings (behaviour, editable from UI — plan § Config tier 2) ──────────

export const appSettingsSchema = z.object({
  "ide.command": z.string().default("xed"),
  "permission.timeoutSec": z.number().int().min(5).max(3600).default(120),
  "concurrency.maxTurns": z.number().int().min(1).max(16).default(3),
  "concurrency.repoLock": z.boolean().default(true),
  "log.streamTailBytes": z.number().int().min(4096).default(204800),
  "log.toolTailBytes": z.number().int().min(512).default(8192),
  "prompt.knowledgeIndexBytes": z.number().int().min(512).default(8192),
  "terminal.scrollbackBytes": z.number().int().min(4096).default(204800),
  /** macOS app name for "Open in Terminal" — passed to `open -a`. */
  "terminal.app": z.string().default("Terminal"),
  /** Run every PTY inside tmux, so a session can be handed to a real terminal. */
  "terminal.tmux": z.boolean().default(true),
  "notifications.enabled": z.boolean().default(true),
  "git.useWorktreeDefault": z.boolean().default(false),
  /** Session ledger: record what each turn did (see docs/plans/session-ledger.md). */
  "ledger.enabled": z.boolean().default(true),
  /**
   * Snapshot the git working tree at both ends of a turn, so files changed through
   * Bash are recorded too — a tool call alone misses them. Measured at 23-54ms on
   * real iOS repos (one of them 6.3GB), so it is on by default.
   */
  "ledger.treeSnapshot": z.boolean().default(true),
  /**
   * Reach: install the `/reach-*` commands into the user-level skills directory,
   * and give every `claude` terminal the URL and token they call back with. Off
   * removes them — a terminal then has only what its spawn-time context file said.
   */
  "reach.enabled": z.boolean().default(true),
  /**
   * Reach's `.station/` mirror: a directory of pointers inside each repo so the
   * CLI's own `@` completion can reach knowledge, plans, memory and fetched
   * tickets. Ignored through `.git/info/exclude`, never `.gitignore`.
   */
  "reach.mirror": z.boolean().default(true),
  /**
   * The shared memory bus: sessions in a project write typed events (decisions,
   * failures, plans, commits) and every other session in that project is handed
   * what it has not seen yet. Off means nothing is written and nothing injected.
   */
  "memory.busEnabled": z.boolean().default(true),
  /** Cap on the injected shared-memory block, per turn. */
  "memory.busBytes": z.number().int().min(256).max(32768).default(4096),
  /**
   * Also scrub long high-entropy strings out of a recorded prompt, on top of the
   * known secret values and known credential shapes. Measured at 0.3% of prompts
   * touched on the transcript store here, all of them credential-shaped — see
   * `lib/redact.ts` § RedactOptions before changing it.
   */
  "ledger.redactEntropy": z.boolean().default(true),
  /** How far back to look for the turn that produced a commit. */
  "ledger.windowHours": z.number().int().min(1).max(720).default(24),
  /**
   * Fetch model prices from models.dev so a CLI turn — which reports no cost of
   * its own — can be priced from its token counts. One outbound call in an app
   * that otherwise makes none, so it is a switch, and the numbers it produces are
   * always labelled as estimates.
   */
  "pricing.enabled": z.boolean().default(true),
  /**
   * How many workflow steps may run at once. Two branches of the same run never
   * share a repo — one claims it, the other waits for the next round — so this
   * is a ceiling on the fan-out, not a licence to write to one tree twice.
   */
  "workflows.maxParallel": z.number().int().min(1).max(4).default(2),
  /** Unattended runs still have a clock: the whole run gives up after this. */
  "workflows.runBudgetMinutes": z.number().int().min(5).max(1440).default(180),
  /** Master switch for every workflow trigger. Off means nothing fires by itself. */
  "workflows.triggersEnabled": z.boolean().default(false),
  "theme.mode": z.enum(["dark", "light"]).default("dark"),
  "theme.accent": z.enum(["teal", "amber", "violet", "emerald"]).default("teal"),
});
export type AppSettings = z.infer<typeof appSettingsSchema>;
export const APP_SETTINGS_DEFAULTS: AppSettings = appSettingsSchema.parse({});
export const appSettingsPatchSchema = appSettingsSchema.partial();
export type AppSettingsPatch = z.infer<typeof appSettingsPatchSchema>;

// ── Knowledge ─────────────────────────────────────────────────────────────────

export const knowledgeKindSchema = z.enum(["doc", "excel", "skill", "agent"]);
export type KnowledgeKind = z.infer<typeof knowledgeKindSchema>;

export const knowledgeItemSchema = z.object({
  id: z.string(),
  projectId: z.string().nullable(), // null = global
  kind: knowledgeKindSchema,
  name: z.string(),
  description: z.string().default(""),
  folder: z.string().default(""),
  originalFilename: z.string(),
  storedPath: z.string(),
  parsedPath: z.string().nullable(),
  sizeBytes: z.number().int().default(0),
  createdAt: z.string(),
  /** True when the item is a global asset attached to the project being viewed. */
  attached: z.boolean().optional(),
});
export type KnowledgeItem = z.infer<typeof knowledgeItemSchema>;

// ── Integrations ──────────────────────────────────────────────────────────────

export const jiraConfigSchema = z
  .object({
    baseUrl: z.string().url(),
    /** "cloud" = *.atlassian.net (Basic email+token, API v3, ADF).
     *  "server" = self-hosted Server/DC (Bearer PAT, API v2, plain-text bodies). */
    deployment: z.enum(["cloud", "server"]).default("cloud"),
    email: z.string().email().optional().or(z.literal("")),
    apiToken: z.string().min(1),
    /**
     * Project keys pinned for the pickers. A Jira instance can hold hundreds of
     * projects and two of them are yours, so the list you choose from is the
     * short one — the full list stays a click away for when it isn't.
     */
    projects: z.array(z.string()).default([]),
  })
  .superRefine((cfg, ctx) => {
    if (cfg.deployment === "cloud" && !cfg.email) {
      ctx.addIssue({
        code: z.ZodIssueCode.custom,
        path: ["email"],
        message: "Email is required for Jira Cloud",
      });
    }
  });
export type JiraConfig = z.infer<typeof jiraConfigSchema>;

export const githubConfigSchema = z.object({
  repos: z.array(z.string()).default([]), // "owner/repo"
});
export type GithubConfig = z.infer<typeof githubConfigSchema>;

// ── Work history ──────────────────────────────────────────────────────────────

export const workHistorySchema = z.object({
  id: z.string(),
  projectId: z.string(),
  kind: z.string(), // session_created | terminal_opened | knowledge_imported | ...
  refId: z.string().nullable(),
  summary: z.string(),
  createdAt: z.string(),
});
export type WorkHistory = z.infer<typeof workHistorySchema>;
