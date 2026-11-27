import { defineConfig, globalIgnores } from "eslint/config";
import nextVitals from "eslint-config-next/core-web-vitals";
import nextTs from "eslint-config-next/typescript";

const eslintConfig = defineConfig([
  ...nextVitals,
  ...nextTs,
  // Promptfoo plugins and the Node preload use the CommonJS loader.
  {files:["tools/release/**/*.cjs","tools/knowledge-checks/*.cjs"],rules:{"@typescript-eslint/no-require-imports":"off"}},
  // Override default ignores of eslint-config-next.
  globalIgnores([
    // Default ignores of eslint-config-next:
    ".next/**",
    "work/**",
    "out/**",
    "build/**",
    "next-env.d.ts",
    "tools/visitor-checks/report*/**",
    "tools/visitor-checks/results*/**",
    "tools/visitor-checks/memory-results/**",
    "tools/visitor-checks/memory-report/**",
  ]),
]);

export default eslintConfig;
