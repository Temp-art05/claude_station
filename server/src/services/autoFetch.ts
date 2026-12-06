import { execFile } from "node:child_process";

/**
 * Background fetch, as Android Studio does it. Ahead/behind comes from the
 * local `origin/*` refs, which go stale whenever the remote moves without this
 * clone fetching: a push from another machine or checkout, a push to a URL
 * instead of the remote's name, a teammate's merge. Without this the Diff tab
 * shows "↑2" for commits that are already on the server.
 *
 * Fire-and-forget and throttled per repo: the status request never waits on
 * the network, and the next poll picks up the refreshed refs.
 */
export const AUTO_FETCH_MS = 3 * 60 * 1000;
const TIMEOUT_MS = 60 * 1000;

/** Repo → when its last fetch started; a fetch in flight counts as fresh. */
const lastStarted = new Map<string, number>();

export function maybeAutoFetch(
  repoKey: string,
  cwd: string,
  now = Date.now(),
  run: (cwd: string, done: () => void) => void = runFetch,
): boolean {
  const last = lastStarted.get(repoKey);
  if (last !== undefined && now - last < AUTO_FETCH_MS) return false;
  lastStarted.set(repoKey, now);
  run(cwd, () => {});
  return true;
}

function runFetch(cwd: string, done: () => void): void {
  execFile(
    "git",
    ["fetch", "--all", "--prune", "--quiet", "--no-write-fetch-head"],
    {
      cwd,
      timeout: TIMEOUT_MS,
      // Never prompt: no TTY here, and a credential dialog popping up on a
      // timer would be worse than a stale count. Failures are just skipped.
      env: { ...process.env, GIT_TERMINAL_PROMPT: "0", GCM_INTERACTIVE: "never" },
    },
    () => done(),
  );
}

/** For tests. */
export function resetAutoFetch(): void {
  lastStarted.clear();
}
