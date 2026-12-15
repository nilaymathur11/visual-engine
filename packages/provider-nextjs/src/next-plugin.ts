import { visualEngineBabelPlugin } from "@visualengine/provider-react";

/**
 * Next.js Configuration Wrapper to automatically inject VisualEngine compilation plugins.
 */
export function withVisualEngine(nextConfig: any = {}) {
  return {
    ...nextConfig,
    serverExternalPackages: Array.from(
      new Set([...(nextConfig.serverExternalPackages || []), "@prisma/client", "babel-loader"])
    ),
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
