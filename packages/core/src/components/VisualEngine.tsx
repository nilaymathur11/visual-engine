import React from "react";
import { VESandboxBoundary } from "@visualengine/sdk-runtime";
import { VisualEngineProvider } from "../provider";
import { VisualEngineCanvas } from "./VisualEngineCanvas";
import { useVisualEngine } from "../context/VisualEngineContext";
import { VisualEngineConfig } from "../config/config";

interface VisualEngineProps {
  children: React.ReactNode;
  db?: any;
  setDb?: (db: any) => void;
  offsets?: Record<string, { x: number; y: number }>;
  setOffsets?: (offsets: Record<string, { x: number; y: number }>) => void;
  cardOrder?: string[];
  setCardOrder?: (order: string[]) => void;
  config?: VisualEngineConfig;
}

export function VisualEngine({
  children,
  db = {},
  setDb = () => {},
  offsets = {},
  setOffsets = () => {},
  ...props
}: VisualEngineProps) {
  return (
    <VisualEngineProvider
      db={db}
      setDb={setDb}
      offsets={offsets}
      setOffsets={setOffsets}
      {...props}
    >
      <VisualEngineContent db={db} offsets={offsets}>
        {children}
      </VisualEngineContent>
    </VisualEngineProvider>
  );
}

function VisualEngineContent({
  children,
  db,
  offsets
}: {
  children: React.ReactNode;
  db: any;
  offsets: any;
}) {
  const { mode } = useVisualEngine();

  if (mode !== "edit") {
    // If not in edit mode, completely bypass all canvas sandboxes and frame layouts
    return <>{children}</>;
  }

  return (
    <VESandboxBoundary
      initialDb={db && Object.keys(db).length > 0 ? db : { settings: {}, user: {} }}
      initialOffsets={offsets}
    >
      <VisualEngineCanvas>{children}</VisualEngineCanvas>
    </VESandboxBoundary>
  );
}

