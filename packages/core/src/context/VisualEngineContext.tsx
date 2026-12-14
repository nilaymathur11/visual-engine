import { createContext, useContext } from "react";
import type { VisualEngineContextType } from "@visualengine/types";

export const VisualEngineContext = createContext<VisualEngineContextType | undefined>(undefined);

export function useVisualEngine() {
  const context = useContext(VisualEngineContext);
  if (!context) {
    throw new Error("useVisualEngine must be used within a VisualEngineProvider");
  }
  return context;
}
