// Bundles the server into one file for npm. The shared schema is inlined, because it is not
// published on its own; real dependencies stay external.
import { chmod } from "node:fs/promises";

import { build } from "esbuild";

import manifest from "./package.json" with { type: "json" };

await build({
  entryPoints: ["src/cli.ts"],
  outfile: "dist/cli.js",
  bundle: true,
  platform: "node",
  format: "esm",
  target: "node20",
  external: Object.keys(manifest.dependencies),
  banner: { js: "#!/usr/bin/env node" },
  logLevel: "info",
});
await chmod("dist/cli.js", 0o755);
