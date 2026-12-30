import { describe, expect, it } from "vitest";
import type { VisualCommand } from "@visualengine/types";
import { filterHistory } from "./historyFilter";

const entries: VisualCommand[] = [
  {
    id: "a",
    type: "CODE_MUTATION",
    targetVeId: "hero:" + "x".repeat(50),
    payload: { field: "textContent", oldValue: "y".repeat(40) + "Original", newValue: "Welcome" }
  },
  {
    id: "b",
    type: "PROP_UPDATE",
    targetVeId: "card",
    payload: { field: "title", oldValue: null, newValue: "Welcome" }
  },
  {
    id: "c",
    type: "STYLE_TOGGLE",
    targetVeId: "badge",
    payload: { field: "bold", oldValue: false, newValue: true }
  },
  {
    id: "d",
    type: "LAYOUT_DRAG",
    targetVeId: "card",
    payload: { field: "position", oldValue: 0, newValue: { parent: "Sidebar" } }
  },
  {
    id: "e",
    type: "TOGGLE_DATABASE",
    targetVeId: "row",
    payload: { field: "enabled", oldValue: true, newValue: false }
  }
];

describe("filterHistory", () => {
  it("returns newest first without changing the undo stack or copying commands", () => {
    const stack = Object.freeze([...entries]);
    const result = filterHistory(stack, "All", "  ");
    expect(result.map((cmd) => cmd.id)).toEqual(["e", "d", "c", "b", "a"]);
    expect(result[0]).toBe(stack[4]);
    expect(stack).toEqual(entries);
  });

  it("groups both database command types and intersects the filter with the query", () => {
    expect(filterHistory(entries, "DB", "")).toEqual([entries[4], entries[1]]);
    expect(filterHistory(entries, "DB", "  wELcome ")).toEqual([entries[1]]);
    expect(filterHistory(entries, "Style", "welcome")).toEqual([]);
    expect(filterHistory([], "All", "")).toEqual([]);
  });

  it("searches full targets, fields and values before the row truncates them", () => {
    expect(filterHistory(entries, "Code", "HERO")).toEqual([entries[0]]);
    expect(filterHistory(entries, "All", "content")).toEqual([entries[0]]);
    expect(filterHistory(entries, "All", "original")).toEqual([entries[0]]);
    expect(filterHistory(entries, "Style", "false")).toEqual([entries[2]]);
    expect(filterHistory(entries, "Move", "0")).toEqual([entries[3]]);
    expect(filterHistory(entries, "All", "sidebar")).toEqual([entries[3]]);
    expect(filterHistory(entries, "All", "null")).toEqual([]);
  });
});
