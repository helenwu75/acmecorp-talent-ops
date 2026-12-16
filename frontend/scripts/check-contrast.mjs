import { readFileSync } from "node:fs";
import path from "node:path";
import { fileURLToPath } from "node:url";

const frontendRoot = fileURLToPath(new URL("..", import.meta.url));
const cssPath = path.join(frontendRoot, "src", "index.css");
const css = readFileSync(cssPath, "utf8");
function parseTokens(block) {
  return new Map(
    [...block.matchAll(/--color-([\w-]+)\s*:\s*(#[\da-f]{3,8})\b/gi)].map(
      ([, name, hex]) => [name, hex],
    ),
  );
}
const lightBlock = css.match(/@theme\s*\{([\s\S]*?)\}/)?.[1] ?? css;
const darkBlock = css.match(/:root\.dark\s*\{([\s\S]*?)\}/)?.[1] ?? "";
const palettes = [
  { name: "light", colors: parseTokens(lightBlock) },
  ...(darkBlock ? [{ name: "dark", colors: parseTokens(darkBlock) }] : []),
];
const textTokens = ["ink", "ink-2", "muted", "accent", "crit", "high", "med", "ok"];
const softTokens = new Set(["accent", "crit", "high", "med", "ok"]);
const rows = [];
let failed = false;

function rgb(hex) {
  const digits = hex.slice(1);
  const expanded =
    digits.length === 3
      ? [...digits].map((digit) => digit + digit).join("")
      : digits.slice(0, 6);
  return [0, 2, 4].map((offset) =>
    Number.parseInt(expanded.slice(offset, offset + 2), 16),
  );
}

function luminance(color) {
  const channels = rgb(color).map((channel) => channel / 255);
  const linear = channels.map((channel) =>
    channel <= 0.04045
      ? channel / 12.92
      : ((channel + 0.055) / 1.055) ** 2.4,
  );
  return 0.2126 * linear[0] + 0.7152 * linear[1] + 0.0722 * linear[2];
}

function contrastRatio(first, second) {
  const [lighter, darker] = [luminance(first), luminance(second)].sort(
    (a, b) => b - a,
  );
  return (lighter + 0.05) / (darker + 0.05);
}

for (const { name: themeName, colors } of palettes) {
  for (const token of textTokens) {
    const foreground = colors.get(token);
    if (!foreground) {
      rows.push({ theme: themeName, token, background: "—", ratio: "—", result: "MISSING" });
      failed = true;
      continue;
    }
    const backgrounds = ["paper", "panel"];
    if (softTokens.has(token) && colors.has(`${token}-soft`)) {
      backgrounds.push(`${token}-soft`);
    }
    for (const background of backgrounds) {
      const color = colors.get(background);
      if (!color) {
        rows.push({ theme: themeName, token, background, ratio: "—", result: "MISSING" });
        failed = true;
        continue;
      }
      const ratio = contrastRatio(foreground, color);
      const passes = ratio >= 4.5;
      rows.push({
        theme: themeName,
        token,
        background,
        ratio: ratio.toFixed(2),
        result: passes ? "PASS" : "FAIL",
      });
      failed ||= !passes;
    }
  }
}

const widths = [6, 12, 14, 8, 8];
const tableRow = (values) =>
  values
    .map((value, index) => String(value).padEnd(widths[index]))
    .join(" | ");
console.log(tableRow(["Theme", "Text token", "Background", "Ratio", "Result"]));
console.log(widths.map((width) => "-".repeat(width)).join("-+-"));
for (const row of rows) {
  console.log(tableRow([row.theme, row.token, row.background, row.ratio, row.result]));
}
process.exitCode = failed ? 1 : 0;
