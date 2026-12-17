// One-time packaging of the three transparent Nano Banana 3 sheets.
// node scripts/agent-art.mjs <folder containing sources/{bodies,parts,tools}.png>
// Requires ImageMagick and cwebp only when replacing the artwork.
import { execFileSync } from "node:child_process";
import { mkdirSync } from "node:fs";
import { join } from "node:path";

const root = process.argv[2];
if (!root) throw new Error("원본 시트 폴더를 지정하세요.");
const parts = join(root, "parts");
const out = "src/web/ui/agents/art";
const names = [
  "concept",
  "broker",
  "pm",
  "image",
  "seo",
  "security",
  "designer",
  "developer",
  "direction",
  "first-screen",
  "look",
  "build-out",
];
const extras = ["eye", "smile", "glasses", "beret"];
mkdirSync(parts, { recursive: true });
mkdirSync(out, { recursive: true });
for (const [sheet, layer, size] of [
  ["bodies", "body", 336],
  ["tools", "tool", 160],
  ["parts", "paw", 96],
]) {
  const src = join(root, "sources", sheet + ".png");
  const run = (...args) => execFileSync("magick", [src, ...args]);
  const [width, height] = run("-ping", "-format", "%w %h", "info:")
    .toString()
    .split(" ")
    .map(Number);
  const cell = width / 4;
  const count = layer === "paw" ? 16 : 12;
  if (cell % 1 || height !== (cell * count) / 4) throw new Error(src);
  // Ignore isolated near-transparent noise when locating each silhouette.
  // Retain the original, soft alpha in a margin around that box.
  const grid = ["-crop", cell + "x" + cell, "+repage"];
  const boxes = run(
    ...grid,
    "-alpha",
    "extract",
    "-threshold",
    "24%",
    "-format",
    "%@\n",
    "info:",
  )
    .toString()
    .trim()
    .split("\n");
  for (let i = 0; i < count; i++) {
    const extra = extras[i - names.length];
    const name = extra ?? names[i] + "-" + layer;
    const [w, h, x, y] = boxes[i].split(/[x+]/).map(Number);
    const pad = Math.ceil(cell * 0.012);
    if (!w || !h || Math.min(x, y, cell - x - w, cell - y - h) < pad)
      throw new Error(name + " 시트 여백 확인 필요");
    const left = cell * (i % 4) + x - pad;
    const top = cell * Math.floor(i / 4) + y - pad;
    const crop = `${w + 2 * pad}x${h + 2 * pad}+${left}+${top}`;
    const png = join(parts, name + ".png");
    run(
      "-crop",
      crop,
      "+repage",
      "-depth",
      "8",
      "-channel",
      "A",
      "-black-threshold",
      "2%",
      "+channel",
      "-strip",
      png,
    );
    const max = extra ? (i < 14 ? 80 : 216) : size;
    execFileSync("cwebp", [
      "-quiet",
      "-m",
      "6",
      "-q",
      "88",
      "-sharp_yuv",
      "-resize",
      w > h ? String(max) : "0",
      w > h ? "0" : String(max),
      png,
      "-o",
      join(out, name + ".webp"),
    ]);
  }
}
