import React from "react";
import { useVisualEngine } from "../context/VisualEngineContext";
import { AkgTreeVisualizer } from "./AkgTreeVisualizer";
import { TelemetryLogger } from "./TelemetryLogger";
import { SandboxStatusPanel } from "./SandboxStatusPanel";
import { SelectedNodeInspector } from "./SelectedNodeInspector";
import { useViewport } from "../hooks/useViewport";

export function Sidebar() {
  const { mode } = useVisualEngine();
  const { isMobile, isNarrow } = useViewport();

  if (mode !== "edit") return null;

  return (
    <div style={{ flex: 1, display: "flex", flexDirection: "column", overflow: "hidden", height: "100%" }}>
      <div
        style={{
          flex: "1 1 0%",
          minHeight: 0,
          padding: isMobile ? "10px" : isNarrow ? "14px" : "20px",
          display: "flex",
          flexDirection: "column",
          borderBottom: "1px solid hsl(var(--border))",
          overflowY: "auto"
        }}
      >
        <h3
          style={{
            fontSize: isMobile ? "11px" : "14px",
            color: "hsl(var(--text-muted))",
            textTransform: "uppercase",
            letterSpacing: "0.05em",
            marginBottom: "12px"
          }}
        >
          2. Live Application Knowledge Graph (AKG)
        </h3>

        <AkgTreeVisualizer />

        <SelectedNodeInspector />

        <SandboxStatusPanel />
      </div>

      <TelemetryLogger />
    </div>
  );
}
