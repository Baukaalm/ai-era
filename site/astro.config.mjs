// @ts-check
import { defineConfig } from "astro/config";

// The site is a GitHub Pages project site: everything lives under /ai-era/.
export default defineConfig({
  site: "https://baukaalm.github.io",
  base: "/ai-era",
  trailingSlash: "always",
  build: { format: "directory" },
});
