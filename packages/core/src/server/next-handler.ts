import { EventEmitter } from "node:events";
import type { IncomingMessage, ServerResponse } from "node:http";
import { VisualEngineServerCore } from "./VisualEngineServerCore";

/**
 * Creates Next.js App Router route handlers backed by VisualEngineServerCore.
 * Place in `app/api/visualengine/[...slug]/route.ts`:
 *   export const { GET, POST, DELETE } = createVisualEngineHandler();
 */
export function createVisualEngineHandler() {
  async function handle(req: Request): Promise<Response> {
    const url = new URL(req.url);
    const bodyText = req.method !== "GET" && req.method !== "HEAD" ? await req.text() : "";

    const mockReq = new EventEmitter() as IncomingMessage & EventEmitter;
    mockReq.url = url.pathname + url.search;
    mockReq.method = req.method;
    mockReq.headers = Object.fromEntries(req.headers.entries());

    return new Promise<Response>((resolve) => {
      const headers: Record<string, string> = {};
      const chunks: Buffer[] = [];
      let statusCode = 200;

      const mockRes = {
        get statusCode() {
          return statusCode;
        },
        set statusCode(code: number) {
          statusCode = code;
        },
        setHeader(name: string, value: string | string[]) {
          headers[name.toLowerCase()] = Array.isArray(value) ? value.join(", ") : String(value);
        },
        getHeader(name: string) {
          return headers[name.toLowerCase()];
        },
        writeHead(code: number, hdrs?: Record<string, string>) {
          statusCode = code;
          if (hdrs) {
            for (const [k, v] of Object.entries(hdrs)) {
              headers[k.toLowerCase()] = String(v);
            }
          }
          return mockRes;
        },
        write(chunk: string | Buffer) {
          chunks.push(typeof chunk === "string" ? Buffer.from(chunk) : chunk);
          return true;
        },
        end(chunk?: string | Buffer) {
          if (chunk) {
            chunks.push(typeof chunk === "string" ? Buffer.from(chunk) : chunk);
          }
          const body = Buffer.concat(chunks);
          resolve(new Response(body, { status: statusCode, headers }));
        }
      } as unknown as ServerResponse;

      VisualEngineServerCore.handleApiRequest(mockReq, mockRes)
        .then((handled) => {
          if (!handled) {
            resolve(
              new Response(JSON.stringify({ success: false, error: "Not found" }), {
                status: 404,
                headers: { "Content-Type": "application/json" }
              })
            );
          }
        })
        .catch((err: any) => {
          resolve(
            new Response(
              JSON.stringify({ success: false, error: err?.message || "Internal server error" }),
              { status: 500, headers: { "Content-Type": "application/json" } }
            )
          );
        });

      queueMicrotask(() => {
        if (bodyText) {
          mockReq.emit("data", Buffer.from(bodyText));
        }
        mockReq.emit("end");
      });
    });
  }

  return { GET: handle, POST: handle, DELETE: handle };
}
