import { describe, it, expect } from "vitest";
import { createVisualEngineHandler } from "./next-handler";

describe("createVisualEngineHandler", () => {
  it("exports GET, POST and DELETE handlers for Next.js route files", () => {
    const handlers = createVisualEngineHandler();
    expect(typeof handlers.GET).toBe("function");
    expect(typeof handlers.POST).toBe("function");
    expect(typeof handlers.DELETE).toBe("function");
  });

  it("sends DELETE draft requests to the core route instead of 405", async () => {
    const handlers = createVisualEngineHandler();
    const response = await handlers.DELETE(
      new Request("http://localhost:3000/api/visualengine/draft?page=%2F", {
        method: "DELETE"
      })
    );
    expect(response.status).not.toBe(405);
    const body = await response.json();
    expect(body.success).toBe(false);
    expect(body.error).toBeTruthy();
  });
});
