/* eslint-disable @typescript-eslint/no-explicit-any */
import { visualEngineBabelPlugin } from "./babel-plugin";

export function webpackPlugin(): any {
  return {
    apply(compiler: any) {
      compiler.options.externals = compiler.options.externals || [];
      if (Array.isArray(compiler.options.externals)) {
        compiler.options.externals.push("pg", "ioredis");
      } else if (typeof compiler.options.externals === "object") {
        Object.assign(compiler.options.externals, { pg: "commonjs pg", ioredis: "commonjs ioredis" });
      }

      compiler.options.module = compiler.options.module || {};
      compiler.options.module.rules = compiler.options.module.rules || [];
      compiler.options.module.rules.push({
        test: /\.(js|jsx|ts|tsx)$/,
        exclude: /node_modules/,
        use: {
          loader: "babel-loader",
          options: {
            plugins: [
              visualEngineBabelPlugin()
            ]
          }
        }
      });
    }
  };
}

export function nextPlugin(nextConfig: any = {}): any {
  return {
    ...nextConfig,
    webpack(config: any, options: any) {
      config.externals = config.externals || [];
      if (Array.isArray(config.externals)) {
        config.externals.push("pg", "ioredis");
      } else if (typeof config.externals === "object") {
        Object.assign(config.externals, { pg: "commonjs pg", ioredis: "commonjs ioredis" });
      }

      config.module = config.module || {};
      config.module.rules = config.module.rules || [];
      config.module.rules.push({
        test: /\.(js|jsx|ts|tsx)$/,
        exclude: /node_modules/,
        use: {
          loader: "babel-loader",
          options: {
            plugins: [
              visualEngineBabelPlugin()
            ]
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
