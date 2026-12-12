// @ts-check
import { defineConfig } from "astro/config";

// GitHub Pages serves the site at its own domain, from the root.
export default defineConfig({
  site: "https://eraofai.org",
  trailingSlash: "always",
  build: { format: "directory" },
});
