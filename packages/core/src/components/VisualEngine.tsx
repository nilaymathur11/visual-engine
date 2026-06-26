import React from "react";
import { VESandboxBoundary } from "@visualengine/sdk-runtime";
import { VisualEngineProvider } from "../provider";
import { VisualEngineCanvas } from "./VisualEngineCanvas";

interface VisualEngineProps {
  children: React.ReactNode;
  db: any;
  setDb: (db: any) => void;
  offsets: Record<string, { x: number; y: number }>;
  setOffsets: (offsets: Record<string, { x: number; y: number }>) => void;
  cardOrder?: string[];
  setCardOrder?: (order: string[]) => void;
}

export function VisualEngine({
  children,
  db,
  setDb,
  offsets,
  setOffsets,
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
      <VESandboxBoundary initialDb={db} initialOffsets={offsets}>
        <VisualEngineCanvas>{children}</VisualEngineCanvas>
      </VESandboxBoundary>
    </VisualEngineProvider>
  );
}
