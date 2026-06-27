/* eslint-disable @typescript-eslint/no-explicit-any */
import { visualEngineBabelPlugin } from "./babel-plugin";

export function webpackPlugin(): any {
  return {
    apply(compiler: any) {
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
