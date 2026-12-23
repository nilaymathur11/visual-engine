import { visualEngineBabelPlugin } from "@visualengine/provider-react";

/**
 * Next.js Configuration Wrapper to automatically inject VisualEngine compilation plugins.
 */
export function withVisualEngine(nextConfig: any = {}) {
  const turbopack = nextConfig.turbopack || {};
  const rules = turbopack.rules || {};
  const loader = "@visualengine/studio/next-loader";
  const addLoader = (rule: any) => {
    const current = Array.isArray(rule.loaders) ? rule.loaders : [];
    return { ...rule, loaders: [...current, loader] };
  };
  return {
    ...nextConfig,
    serverExternalPackages: Array.from(
      new Set([...(nextConfig.serverExternalPackages || []), "@prisma/client", "babel-loader"])
    ),
    turbopack: {
      ...turbopack,
      rules: {
        ...rules,
        "*.tsx": addLoader(rules["*.tsx"] || {}),
        "*.jsx": addLoader(rules["*.jsx"] || {})
      }
    },
    webpack(config: any, options: any) {
      // Inject Babel loader with visualEngineBabelPlugin for codebase instrumentation
      config.module.rules.push({
        test: /\.(tsx|jsx|ts|js)$/,
        exclude: /node_modules/,
        use: {
          loader: "babel-loader",
          options: {
            presets: ["next/babel"],
            plugins: [visualEngineBabelPlugin]
          }
        }
      });

      if (typeof nextConfig.webpack === "function") {
        return nextConfig.webpack(config, options);
      }
      return config;
    }
  };
}
