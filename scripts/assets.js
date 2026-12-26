import { mkdirSync, copyFileSync } from "node:fs";
for (const dir of ["icons", "fonts"])
  mkdirSync("public/" + dir, { recursive: true });
copyFileSync(
  "node_modules/lucide/dist/umd/lucide.min.js",
  "public/icons/lucide.min.js",
);
for (const weight of [400, 600, 800]) {
  const name = "outfit-latin-" + weight + "-normal.woff2";
  copyFileSync(
    "node_modules/@fontsource/outfit/files/" + name,
    "public/fonts/" + name,
  );
}
