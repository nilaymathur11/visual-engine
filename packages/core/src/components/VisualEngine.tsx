"use client";

import React, { useEffect } from "react";
import { VESandboxBoundary, bootstrapVisualEngine } from "@visualengine/sdk-runtime";
import { VisualEngineProvider } from "../provider";
import { VisualEngineCanvas } from "./VisualEngineCanvas";
import { useVisualEngine } from "../context/VisualEngineContext";
import { VisualEngineConfig } from "../config/config";

const DEFAULT_DB = {
  settings: { bannerText: "Welcome to visualengine-demo" },
  user: { username: "nilay_mathur", IsPremium: false, role: "User" }
};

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
  useEffect(() => {
    bootstrapVisualEngine();
  }, []);

  // Always render the provider. The provider starts in preview mode, so the
  // page shows its normal content until auth switches to edit mode.
  // Children may call useVisualEngine(), so they must stay inside the provider.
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
  const { mode, setMode, isAuthorized } = useVisualEngine();

  if (mode !== "edit") {
    // If not in edit mode, completely bypass all canvas sandboxes and frame layouts
    return (
      <>
        {children}
        {/* Preview mode hides the studio. Keep a small way back for an authorized editor. */}
        {isAuthorized && (
          <button
            onClick={() => setMode("edit")}
            title="Back to edit mode"
            style={{
              position: "fixed",
              right: "16px",
              bottom: "16px",
              zIndex: 2147483000,
              padding: "8px 14px",
              fontSize: "12px",
              fontWeight: 600,
              fontFamily: "system-ui, sans-serif",
              color: "#ffffff",
              background: "#4f46e5",
              border: "none",
              borderRadius: "999px",
              cursor: "pointer",
              boxShadow: "0 4px 14px rgba(0, 0, 0, 0.25)"
            }}
          >
            Edit Mode
          </button>
        )}
      </>
    );
  }

  return (
    <VESandboxBoundary
      initialDb={db && Object.keys(db).length > 0 ? db : DEFAULT_DB}
      initialOffsets={offsets}
    >
      <VisualEngineCanvas>{children}</VisualEngineCanvas>
    </VESandboxBoundary>
  );
}

