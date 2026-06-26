import * as parser from "@babel/parser";
import { File } from "@babel/types";
import * as fs from "fs";

export class ASTCacheServer {
  private cache = new Map<string, { ast: File; mtime: number; content: string }>();

  public getAST(filePath: string): File {
    const stats = fs.statSync(filePath);
    const mtime = stats.mtimeMs;

    if (this.cache.has(filePath)) {
      const cached = this.cache.get(filePath)!;
      if (cached.mtime === mtime) {
        return cached.ast;
      }
    }

    const content = fs.readFileSync(filePath, "utf-8");
    const ast = parser.parse(content, {
      sourceType: "module",
      plugins: ["jsx", "typescript", "decorators-legacy"]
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

export const globalASTCache = new ASTCacheServer();
