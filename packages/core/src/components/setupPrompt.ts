/**
 * One plain text block for another AI tool. It has no real secrets.
 * The user can paste it into a new file or a chat.
 */
export function buildSetupPrompt(): string {
  return [
    "Set up VisualEngine in my React or Next.js project.",
    "",
    "Steps:",
    "1. Install the package:",
    "   npm install @visualengine/studio",
    "   (or: pnpm add @visualengine/studio)",
    "",
    "2. Add the build plugin in vite.config.ts:",
    "   import { vitePlugin } from \"@visualengine/studio/config\";",
    "   export default { plugins: [vitePlugin()] };",
    "",
    "3. Start the runtime and wrap the app root (main.tsx or App.tsx):",
    "   import { bootstrapVisualEngine, VisualEngine } from \"@visualengine/studio\";",
    "   bootstrapVisualEngine();",
    "   export default function App() {",
    "     return <VisualEngine><YourApp /></VisualEngine>;",
    "   }",
    "",
    "4. Add these names to the server .env file. Use your own values. Never commit .env:",
    "   VISUALENGINE_SECRET_KEY=your-license-key",
    "   GITHUB_REPO_URL=https://github.com/OWNER/REPO",
    "   GITHUB_TOKEN=your-github-token",
    "   VISUALENGINE_AI_PROVIDER=openai",
    "   VISUALENGINE_AI_API_KEY=your-ai-api-key",
    "   VISUALENGINE_AI_MODEL=gpt-4.1-mini",
    "",
    "5. Example visualengine.config.json:",
    "   {",
    "     \"tenantId\": \"my-tenant\",",
    "     \"git\": {",
    "       \"provider\": \"github\",",
    "       \"branch\": \"main\",",
    "       \"publishBranchPrefix\": \"visualengine/publish\",",
    "       \"pullRequestTitle\": \"VisualEngine: visual edits\"",
    "     }",
    "   }",
    "",
    "6. Start the dev server and open:",
    "   http://localhost:5173/?ve_edit=true&ve_secret=your-license-key",
    "",
    "Do not paste real keys into this prompt. Ask the user for their own keys."
  ].join("\n");
}

/** Copies text with the Clipboard API, then falls back to a hidden textarea. */
export async function copyPlainText(text: string): Promise<boolean> {
  try {
    if (typeof navigator !== "undefined" && navigator.clipboard?.writeText) {
      await navigator.clipboard.writeText(text);
      return true;
    }
  } catch {
    // The Clipboard API can fail without permission. Try the old path.
  }
  try {
    if (typeof document === "undefined") return false;
    const area = document.createElement("textarea");
    area.value = text;
    area.setAttribute("readonly", "true");
    area.style.position = "fixed";
    area.style.top = "-1000px";
    area.style.opacity = "0";
    document.body.appendChild(area);
    area.focus();
    area.select();
    const ok = document.execCommand("copy");
    document.body.removeChild(area);
    return ok;
  } catch {
    return false;
  }
}
