import { execFileSync } from "node:child_process";
import { mkdtempSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { beforeEach, describe, expect, it } from "vitest";
import { AUTO_FETCH_MS, maybeAutoFetch, resetAutoFetch } from "../autoFetch";
import { branchInfo, gitCommonDir } from "../git";

const run = (cwd: string, args: string[]): string =>
  execFileSync("git", args, { cwd, encoding: "utf8" });

function commit(cwd: string, file: string) {
  writeFileSync(join(cwd, file), file);
  run(cwd, ["add", file]);
  run(cwd, ["commit", "-qm", file]);
}

/** A bare remote with two clones: `mine` (the one Station shows) and `other`. */
function setup() {
  const root = mkdtempSync(join(tmpdir(), "cs-fetch-"));
  run(root, ["init", "-q", "--bare", "-b", "main", "remote.git"]);
  const remote = join(root, "remote.git");
  const clone = (name: string) => {
    run(root, ["clone", "-q", remote, name]);
    const dir = join(root, name);
    run(dir, ["config", "user.email", "t@example.com"]);
    run(dir, ["config", "user.name", "test"]);
    return dir;
  };
  const mine = clone("mine");
  commit(mine, "a");
  run(mine, ["push", "-q", "origin", "main"]);
  const other = clone("other");
  return { remote, mine, other };
}

function waitFetch(cwd: string): Promise<void> {
  return new Promise((done) => {
    maybeAutoFetch(cwd, cwd, Date.now(), (dir, finished) => {
      execFileSync("git", ["fetch", "--all", "--prune", "--quiet"], { cwd: dir });
      finished();
      done();
    });
  });
}

describe("auto fetch", () => {
  beforeEach(() => resetAutoFetch());

  it("clears a stale ahead count after a push that bypassed origin", async () => {
    const { remote, mine } = setup();
    commit(mine, "b");
    commit(mine, "c");
    // Pushed by URL, as a different credential would: origin/main is not updated.
    run(mine, ["push", "-q", remote, "main"]);
    expect(branchInfo(mine)?.ahead).toBe(2);
    await waitFetch(mine);
    expect(branchInfo(mine)).toMatchObject({ ahead: 0, behind: 0 });
  });

  it("shows commits someone else pushed as behind", async () => {
    const { mine, other } = setup();
    commit(other, "x");
    run(other, ["push", "-q", "origin", "main"]);
    expect(branchInfo(mine)?.behind).toBe(0);
    await waitFetch(mine);
    expect(branchInfo(mine)?.behind).toBe(1);
  });

  it("fetches a repo at most once per interval, shared by its worktrees", () => {
    const { mine } = setup();
    const wt = join(mine, "..", "wt");
    run(mine, ["worktree", "add", "-q", "-b", "side", wt]);
    expect(gitCommonDir(wt)).toBe(gitCommonDir(mine));
    let calls = 0;
    const fake = (_cwd: string, done: () => void) => {
      calls += 1;
      done();
    };
    const key = gitCommonDir(mine)!;
    expect(maybeAutoFetch(key, mine, 1_000, fake)).toBe(true);
    expect(maybeAutoFetch(gitCommonDir(wt)!, wt, 2_000, fake)).toBe(false);
    expect(maybeAutoFetch(key, mine, 1_000 + AUTO_FETCH_MS, fake)).toBe(true);
    expect(calls).toBe(2);
  });
});
