/**
 * Turbopack/webpack loader for Next.js apps.
 *
 * Next.js 16 uses Turbopack by default and does not call the webpack config
 * from withVisualEngine(). This loader tags each HTML element with
 * data-ve-id / data-ve-file so the editor can map clicks to source lines.
 */
const path = require("path");
const babel = require("@babel/core");
const presetReact = require.resolve("@babel/preset-react");
const presetTypescript = require.resolve("@babel/preset-typescript");
const { visualEngineBabelPlugin } = require("./config.cjs");

module.exports = function visualEngineNextLoader(source) {
  const callback = this.async ? this.async() : null;
  const resourcePath = this.resourcePath || "";
  const root = this.rootContext || process.cwd();
  const relativePath = path
    .relative(root, resourcePath)
    .split(path.sep)
    .join("/");

  try {
    const result = babel.transformSync(source, {
      filename: resourcePath,
      presets: [
        [presetReact, { runtime: "automatic" }],
        [presetTypescript, { isTSX: true, allExtensions: true }]
      ],
      plugins: [visualEngineBabelPlugin(relativePath)],
      sourceMaps: true,
      babelrc: false,
      configFile: false
    });
    const code = result && result.code ? result.code : source;
    if (callback) {
      callback(null, code, result && result.map ? result.map : undefined);
    } else {
      return code;
    }
  } catch (error) {
    if (callback) {
      callback(error);
    } else {
      throw error;
    }
  }
};
