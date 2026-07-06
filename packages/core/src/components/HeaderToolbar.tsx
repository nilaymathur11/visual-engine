import React from "react";

export function HeaderToolbar() {
  return (
    <div
      style={{
        height: "36px",
        background: "#f1f5f9",
        display: "flex",
        alignItems: "center",
        padding: "0 16px",
        borderBottom: "1px solid #e2e8f0",
        gap: "8px"
      }}
    >
      <div style={{ display: "flex", gap: "6px" }}>
        <span
          style={{
            width: "10px",
            height: "10px",
            borderRadius: "50%",
            background: "#f87171"
          }}
        ></span>
        <span
          style={{
            width: "10px",
            height: "10px",
            borderRadius: "50%",
            background: "#fbbf24"
          }}
        ></span>
        <span
          style={{
            width: "10px",
            height: "10px",
            borderRadius: "50%",
            background: "#34d399"
          }}
        ></span>
      </div>
      <div
        style={{
          flex: 1,
          background: "#ffffff",
          border: "1px solid #e2e8f0",
          height: "22px",
          borderRadius: "4px",
          fontSize: "11px",
          display: "flex",
          alignItems: "center",
          padding: "0 10px",
          color: "#64748b"
        }}
      >
        {typeof window !== "undefined" ? window.location.href.split("?")[0] : "http://localhost:3000/profile"}
      </div>
    </div>
  );
}
