import * as fs from "node:fs";
import * as path from "node:path";

const from = path.join(process.cwd(), "..", "core", "src", "styles.css");
const to = path.join(process.cwd(), "dist", "styles.css");

fs.mkdirSync(path.dirname(to), { recursive: true });
fs.copyFileSync(from, to);
console.log("[visual-engine] copied styles.css");
