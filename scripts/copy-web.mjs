import fs from "node:fs/promises";
// Start clean so assets removed from src/web/public do not linger in dist.
await fs.rm("dist/src/web/public", { recursive: true, force: true });
await fs.mkdir("dist/src/web/public", { recursive: true });
await fs.cp("src/web/public", "dist/src/web/public", { recursive: true });
// The /design-system page offers the reusable token package for download: the
// files sync.mjs builds (and checks against tokens.css) are served as they are.
await fs.mkdir("dist/src/web/public/design-system");
for (const name of ["tokens.css", "tokens.json", "typography.css"])
  await fs.copyFile(
    `docs/design-system/export/${name}`,
    `dist/src/web/public/design-system/${name}`,
  );
