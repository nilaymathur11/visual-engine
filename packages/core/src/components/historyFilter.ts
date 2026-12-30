import type { VisualCommand } from "@visualengine/types";

export const historyFilters = ["All", "Code", "Style", "Move", "DB"] as const;
export type HistoryFilter = (typeof historyFilters)[number];

export const changeType: Record<VisualCommand["type"], Exclude<HistoryFilter, "All">> = {
  CODE_MUTATION: "Code",
  STYLE_TOGGLE: "Style",
  LAYOUT_DRAG: "Move",
  PROP_UPDATE: "DB",
  TOGGLE_DATABASE: "DB"
};

export function historyValue(value: unknown): string {
  if (value === undefined || value === null) return "";
  return typeof value === "object" ? JSON.stringify(value) : String(value);
}

export function filterHistory(
  stack: readonly VisualCommand[],
  filter: HistoryFilter,
  search: string
): VisualCommand[] {
  const query = search.trim().toLowerCase();
  return stack
    .filter((cmd) => {
      if (filter !== "All" && changeType[cmd.type] !== filter) return false;
      if (!query) return true;

      const { field, oldValue, newValue } = cmd.payload;
      return [cmd.targetVeId, field, oldValue, newValue].some((value) =>
        historyValue(value).toLowerCase().includes(query)
      );
    })
    .reverse();
}
