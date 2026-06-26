import * as swc from "@swc/core";
import * as fs from "fs";

export class SWCParserAdapter {
  private cache = new Map<string, { ast: swc.Module; mtime: number; content: string }>();

  public getASTSync(filePath: string): swc.Module {
    const stats = fs.statSync(filePath);
    const mtime = stats.mtimeMs;

    if (this.cache.has(filePath)) {
      const cached = this.cache.get(filePath)!;
      if (cached.mtime === mtime) {
        return cached.ast;
      }
    }

    const content = fs.readFileSync(filePath, "utf-8");
    const ast = swc.parseSync(content, {
      syntax: "typescript",
      tsx: true,
      comments: true,
      target: "es2022"
    });

    this.cache.set(filePath, { ast, mtime, content });
    return ast;
  }

  public getFileContent(filePath: string): string {
    return this.cache.get(filePath)?.content || fs.readFileSync(filePath, "utf-8");
  }

  public clear(): void {
    this.cache.clear();
  }
}

export const globalSWCCache = new SWCParserAdapter();
