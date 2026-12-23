import React from "react";
import { useVisualEngine } from "../context/VisualEngineContext";
import { Terminal } from "lucide-react";
import { useViewport } from "../hooks/useViewport";

export function TelemetryLogger() {
  const { editLogs } = useVisualEngine();
  const { isMobile } = useViewport();

  return (
    <footer
      style={{
        height: isMobile ? "104px" : "160px",
        flexShrink: 0,
        borderTop: "1px solid hsl(var(--border))",
        background: "var(--tg-header-bg, #0a0a0c)",
        display: "flex",
        flexDirection: "column",
        padding: isMobile ? "8px 10px" : "12px 24px",
        overflow: "hidden"
      }}
    >
              <h4
          style={{
            fontSize: isMobile ? "10px" : "12px",
          color: "hsl(var(--text-muted))",
          textTransform: "uppercase",
          letterSpacing: "0.05em",
          marginBottom: "8px",
          display: "flex",
          alignItems: "center"
        }}
      >
        <Terminal size={12} style={{ marginRight: "6px", color: "hsl(var(--accent-cyan))" }} />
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
          backgroundColor: "var(--tg-console-bg, #060608)",
          padding: "8px",
          border: "1px solid hsl(var(--border))",
          borderRadius: "6px"
        }}
      >
        {editLogs.map((log, index) => {
          let color = "hsl(var(--text-muted))";
          if (log.type === "success") color = "#10b981";
          if (log.type === "warn") color = "#fbbf24";
          if (log.type === "error") color = "#f43f5e";
          return (
            <div key={index} data-testid="log-entry" data-author={log.author || ""} style={{ color }}>
              [{log.time}] {log.author ? `[${log.author}] ` : ""}{log.text}
            </div>
          );
        })}
      </div>
    </footer>
  );
}
