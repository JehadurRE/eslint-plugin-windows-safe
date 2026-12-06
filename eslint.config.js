import { existsSync } from "node:fs";
import tseslint from "typescript-eslint";

const pluginUrl = new URL(
  "./packages/eslint-plugin-windows-safe/dist/index.js",
  import.meta.url,
);

const windowsSafe = existsSync(pluginUrl)
  ? [
      {
        files: ["packages/*/src/**/*.ts"],
        plugins: {
          "windows-safe": (await import(pluginUrl.href)).default,
        },
        rules: {
          "windows-safe/no-path-dynamic-import": "error",
          "windows-safe/no-bare-cmd-spawn": "error",
          "windows-safe/no-posix-path-concat": "error",
        },
      },
    ]
  : [];

export default tseslint.config(
  {
    ignores: [
      "**/dist/**",
      "**/node_modules/**",
      "fixtures/**",
      "**/tests/**",
      "**/*.test.js",
    ],
  },
  ...tseslint.configs.recommended,
  ...windowsSafe,
);
