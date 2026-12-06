import { useEffect } from "react";
import { NavLink, Outlet, useLocation, useMatch } from "react-router";
import { KeyRound, Search, Settings, TerminalSquare } from "@/components/ui/icons";
import type { Project } from "@claude-station/shared";
import { globalKey, useUiState } from "@/lib/uiStore";
import { cn } from "@/lib/utils";
import { useScrollMemory } from "@/lib/useScrollMemory";
import { useProjects } from "@/features/projects/hooks";
import { ProjectDetailPage } from "@/pages/ProjectDetailPage";
import { KeepAlive, useRetainedKeys } from "./KeepAlive";
import { TokenGate } from "./TokenGate";

interface NavItem {
  to: string;
  label: string;
  icon: typeof Settings;
}

/**
 * Top bar: the daily surfaces, then the library, as text links. Search,
 * Env and Settings sit on the right as the search field and two icon buttons.
 */
const GROUPS: Omit<NavItem, "icon">[][] = [
  [
    { to: "/projects", label: "Projects" },
    { to: "/jira", label: "Jira" },
    { to: "/github", label: "GitHub" },
    { to: "/insights", label: "Insights" },
  ],
  [
    { to: "/knowledge", label: "Knowledge" },
    { to: "/memory", label: "Memory" },
    { to: "/agents", label: "Agents" },
    { to: "/packs", label: "Packs" },
    { to: "/workflows", label: "Workflows" },
  ],
];
const SEARCH = "/search";
const UTILITIES: NavItem[] = [
  { to: "/env", label: "Env", icon: KeyRound },
  { to: "/settings", label: "Settings", icon: Settings },
];

export function AppShell() {
  // The page scroller. Keyed by the full URL, so each view — including each
  // tab and each open PR — is remembered separately rather than sharing one
  // offset that would be wrong for all of them.
  const { pathname, search } = useLocation();
  const mainRef = useScrollMemory<HTMLElement>(pathname + search);

  // The router still owns the URL; it just doesn't render the project page.
  const projectId = useMatch("/projects/:id")?.params.id ?? null;
  const retained = useRetainedKeys(projectId, Infinity);

  /*
   * "Projects" in the top bar behaves like every other tab: coming from
   * elsewhere it returns to where you left that section — the list, or the
   * project you were in. Clicked while already inside a project, it goes up
   * to the list. Projects you opened stay mounted (KeepAlive below), so going
   * back to one keeps its terminals.
   */
  const { data: projects = [] } = useProjects();
  const inProjects = pathname === "/projects" || pathname.startsWith("/projects/");
  const [lastSpot, setLastSpot] = useUiState<string | null>(globalKey("lastProjectsSpot"), null);
  useEffect(() => {
    if (!inProjects) return;
    const spot = projectId ?? null; // null = the list
    if (spot !== lastSpot) setLastSpot(spot);
  }, [inProjects, projectId, lastSpot, setLastSpot]);
  // Validated: the project may have been deleted since.
  const resumeProject = lastSpot && projects.some((p) => p.id === lastSpot) ? lastSpot : null;
  const projectsTarget = !inProjects && resumeProject ? `/projects/${resumeProject}` : "/projects";

  // A project deleted while open leaves a retained id behind — drop it so no
  // hidden page keeps rendering against data that no longer exists.
  const openProjects = [...retained]
    .map((id) => projects.find((p) => p.id === id))
    .filter((p): p is Project => p !== undefined);

  const isActive = (to: string) => pathname === to || pathname.startsWith(`${to}/`);

  return (
    <div className="flex h-full flex-col">
      <header className="flex h-15 shrink-0 items-center gap-4 border-b border-hairline px-5 2xl:gap-6">
        <NavLink to="/projects" className="flex shrink-0 items-center gap-2.5">
          {/* The terminal mark on the primary tile — same tile as favicon.svg. */}
          <span className="grid size-7 place-items-center rounded-lg bg-primary text-on-primary">
            <TerminalSquare size={18} fill={1} />
          </span>
          <span className="font-display text-[15px] font-bold tracking-tight">Claude Station</span>
        </NavLink>

        <div className="min-w-0 flex-1">
          <nav className="segment no-scrollbar overflow-x-auto">
            {GROUPS.map((group, i) => (
              <div
                key={i}
                className="flex items-center gap-1 border-l border-hairline-strong pl-1 first:border-l-0 first:pl-0"
              >
                {group.map(({ to, label }) => {
                  const active = isActive(to);
                  return (
                    <NavLink
                      key={to}
                      to={to === "/projects" ? projectsTarget : to}
                      className={cn(
                        "flex h-8 items-center rounded-lg px-2 text-sm font-semibold whitespace-nowrap 2xl:px-3",
                        "transition-colors duration-150 ease-standard",
                        active
                          ? "bg-inverse-surface text-on-inverse-surface shadow-e1"
                          : "text-ink-muted hover:bg-white/8 hover:text-ink",
                      )}
                    >
                      {label}
                    </NavLink>
                  );
                })}
              </div>
            ))}
          </nav>
        </div>

        <div className="flex shrink-0 items-center gap-1.5">
          <NavLink
            to={SEARCH}
            className={cn(
              "flex h-9 w-40 items-center 2xl:w-60 justify-between rounded-pill bg-surface-container-high px-3.5",
              "text-xs font-medium transition-colors duration-150 hover:bg-surface-container-highest",
              isActive(SEARCH) ? "text-ink ring-2 ring-white/70" : "text-ink-muted",
            )}
          >
            <span className="2xl:hidden">Search</span>
            <span className="hidden 2xl:inline">Search everything</span>
            <Search size={16} />
          </NavLink>
          {UTILITIES.map(({ to, label, icon: Icon }) => (
            <NavLink
              key={to}
              to={to}
              title={label}
              aria-label={label}
              className={cn(
                "grid size-8 place-items-center rounded-pill transition-colors duration-150",
                isActive(to)
                  ? "bg-inverse-surface text-on-inverse-surface"
                  : "text-ink-muted hover:bg-white/8 hover:text-ink",
              )}
            >
              <Icon size={18} fill={isActive(to) ? 1 : 0} />
            </NavLink>
          ))}
        </div>
      </header>

      <main ref={mainRef} className="min-h-0 min-w-0 flex-1 overflow-y-auto">
        <TokenGate>
          {/* Project pages live here, not in the outlet, so leaving for GitHub
              or Jira hides them instead of tearing down their terminals. Every
              project you open stays mounted for the life of the page. */}
          {openProjects.map((p) => (
            <KeepAlive key={p.id} active={p.id === projectId} retained>
              <ProjectDetailPage projectId={p.id} />
            </KeepAlive>
          ))}
          <Outlet />
        </TokenGate>
      </main>
    </div>
  );
}
