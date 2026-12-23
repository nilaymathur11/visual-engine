import * as fs from "node:fs";
import * as path from "node:path";

const from = path.join(process.cwd(), "..", "core", "src", "styles.css");
const to = path.join(process.cwd(), "dist", "styles.css");

fs.mkdirSync(path.dirname(to), { recursive: true });
fs.copyFileSync(from, to);
const loaderFrom = path.join(process.cwd(), "src", "next-loader.cjs");
const loaderTo = path.join(process.cwd(), "dist", "next-loader.cjs");
fs.copyFileSync(loaderFrom, loaderTo);
console.log("[visual-engine] copied styles.css and next-loader.cjs");
