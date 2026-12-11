// @ts-check

import js from "@eslint/js";
import { defineConfig, globalIgnores } from "eslint/config";
import tseslint from "typescript-eslint";

export default defineConfig(globalIgnores(["**/dist/", "**/.astro/", ".claude/"]), {
  files: ["**/*.{js,mjs,ts}"],
  extends: [js.configs.recommended, tseslint.configs.strict, tseslint.configs.stylistic],
});
