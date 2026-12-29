import { StrictMode } from "react";
import { createRoot } from "react-dom/client";
import { bootstrapVisualEngine, VisualEngine } from "@visualengine/studio";
import LandingPage from "../LandingPage.jsx";
import "@visualengine/studio/styles.css";
import "./index.css";

bootstrapVisualEngine();

createRoot(document.getElementById("root")).render(
  <StrictMode>
    <VisualEngine>
      <LandingPage />
    </VisualEngine>
  </StrictMode>
);
