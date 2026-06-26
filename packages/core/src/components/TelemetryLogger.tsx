import React from "react";
import { useVisualEngine } from "../context/VisualEngineContext";

export function TelemetryLogger() {
  const { editLogs } = useVisualEngine();

  return (
    <footer
      style={{
        height: "160px",
        borderTop: "1px solid #27272a",
        background: "#0a0a0c",
        display: "flex",
        flexDirection: "column",
        padding: "12px 24px",
        overflow: "hidden"
      }}
    >
      <h4
        style={{
          fontSize: "12px",
          color: "#a1a1aa",
          textTransform: "uppercase",
          letterSpacing: "0.05em",
          marginBottom: "8px"
        }}
      >
        3. Telemetry Console Logger
      </h4>
      <div
        style={{
          flex: 1,
          overflowY: "auto",
          fontFamily: "var(--font-mono)",
          fontSize: "11px",
          display: "flex",
          flexDirection: "column",
          gap: "4px",
          backgroundColor: "#060608",
          padding: "8px",
          border: "1px solid #1f1f23",
          borderRadius: "6px"
        }}
      >
        {editLogs.map((log, index) => {
          let color = "#a1a1aa";
          if (log.type === "success") color = "#10b981";
          if (log.type === "warn") color = "#fbbf24";
          if (log.type === "error") color = "#f43f5e";
          return (
            <div key={index} style={{ color }}>
              [{log.time}] {log.text}
            </div>
          );
        })}
      </div>
    </footer>
  );
}
