import { describe, expect, it } from "vitest";
import { groupBacklog, moveOnBoard } from "@claude-station/shared";

const board = { active: ["a", "b", "c"], backlog: ["x", "y"] };

describe("moveOnBoard", () => {
  it("moves a card to another column at the given slot", () => {
    expect(moveOnBoard(board, "b", "backlog", 1)).toEqual({
      active: ["a", "c"],
      backlog: ["x", "b", "y"],
    });
  });

  it("appends when the slot is past the end of the column", () => {
    expect(moveOnBoard(board, "a", "backlog", 2)).toEqual({
      active: ["b", "c"],
      backlog: ["x", "y", "a"],
    });
  });

  it("reorders inside a column, downwards", () => {
    // Slot 3 is below "c" while "a" is still counted, so "a" lands last.
    expect(moveOnBoard(board, "a", "active", 3)).toEqual({
      active: ["b", "c", "a"],
      backlog: ["x", "y"],
    });
  });

  it("reorders inside a column, upwards", () => {
    expect(moveOnBoard(board, "c", "active", 0)).toEqual({
      active: ["c", "a", "b"],
      backlog: ["x", "y"],
    });
  });

  it("reports no move when the card lands where it already is", () => {
    expect(moveOnBoard(board, "b", "active", 1)).toBeNull();
    // Slot 2 is "below b, above c" — the same place once b is pulled out.
    expect(moveOnBoard(board, "b", "active", 2)).toBeNull();
  });

  it("reports no move for an id the board does not hold", () => {
    expect(moveOnBoard(board, "gone", "active", 0)).toBeNull();
  });

  it("leaves the board it was given untouched", () => {
    moveOnBoard(board, "a", "backlog", 0);
    expect(board).toEqual({ active: ["a", "b", "c"], backlog: ["x", "y"] });
  });
});

describe("moveOnBoard with groups", () => {
  const grouped = { ...board, groups: { x: "pk", y: null, a: null } };

  it("writes the target group along with the order", () => {
    expect(moveOnBoard(grouped, "y", "backlog", 0, "pk")).toEqual({
      active: ["a", "b", "c"],
      backlog: ["y", "x"],
      groups: { x: "pk", y: "pk", a: null },
    });
  });

  it("counts a regroup in place as a move", () => {
    // y stays at slot 1 but joins pk — still a write.
    expect(moveOnBoard(grouped, "y", "backlog", 1, "pk")?.groups?.y).toBe("pk");
  });

  it("can take a card out of its group", () => {
    expect(moveOnBoard(grouped, "x", "backlog", 0, null)?.groups?.x).toBeNull();
  });

  it("reports no move when slot and group are both unchanged", () => {
    expect(moveOnBoard(grouped, "x", "backlog", 0, "pk")).toBeNull();
  });
});

describe("groupBacklog", () => {
  const p = (id: string, groupId: string | null, status: "active" | "backlog" = "backlog") => ({
    id,
    groupId,
    status,
  });

  it("follows the group order, keeps empty groups, puts no-group last", () => {
    const out = groupBacklog(
      [p("1", null), p("2", "b"), p("3", "a"), p("4", "b"), p("5", "a", "active")],
      ["a", "b", "empty"],
    );
    expect(out.map((s) => [s.groupId, s.projects.map((x) => x.id)])).toEqual([
      ["a", ["3"]],
      ["b", ["2", "4"]],
      ["empty", []],
      [null, ["1"]],
    ]);
  });

  it("treats an unknown group as no group, and drops an empty no-group bucket", () => {
    expect(groupBacklog([p("1", "gone")], []).map((s) => s.groupId)).toEqual([null]);
    expect(groupBacklog([p("1", "a")], ["a"]).map((s) => s.groupId)).toEqual(["a"]);
  });
});
