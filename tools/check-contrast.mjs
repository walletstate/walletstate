#!/usr/bin/env node
// WCAG contrast of the text/icon tokens on the surfaces components use, in both themes.
// Also checks that every colour token defines a light and a dark value.
import { readFileSync } from "node:fs";
import { fileURLToPath } from "node:url";

const css = readFileSync(fileURLToPath(new URL("../design/tokens/colors.css", import.meta.url)), "utf8");

const oklch = /oklch\(\s*([\d.]+)\s+([\d.]+)\s+([\d.]+)(?:\s*\/\s*([\d.]+))?\s*\)/;
const tokens = {};
const problems = [];

for (const [, name, value] of css.matchAll(/--([\w-]+):\s*([^;]+);/g)) {
  const m = value.match(/^light-dark\((oklch\([^)]*\)),\s*(oklch\([^)]*\))\)$/);
  if (!m) problems.push(`--${name} is not light-dark(<light>, <dark>)`);
  else tokens[name] = { light: m[1], dark: m[2] };
}

function luminance(color) {
  const [, L, C, H] = color.match(oklch).map(Number);
  const h = (H * Math.PI) / 180;
  const a = C * Math.cos(h), b = C * Math.sin(h);
  const l = (L + 0.3963377774 * a + 0.2158037573 * b) ** 3;
  const m = (L - 0.1055613458 * a - 0.0638541728 * b) ** 3;
  const s = (L - 0.0894841775 * a - 1.291485548 * b) ** 3;
  const clamp = (v) => Math.min(1, Math.max(0, v));
  const r = clamp(4.0767416621 * l - 3.3077115913 * m + 0.2309699292 * s);
  const g = clamp(-1.2684380046 * l + 2.6097574011 * m - 0.3413193965 * s);
  const bl = clamp(-0.0041960863 * l - 0.7034186147 * m + 1.707614701 * s);
  return 0.2126 * r + 0.7152 * g + 0.0722 * bl;
}

const ratio = (fg, bg) => {
  const [a, b] = [luminance(fg), luminance(bg)].sort((x, y) => y - x);
  return (a + 0.05) / (b + 0.05);
};

const text = 4.5, large = 3.0;
const pairs = [
  ...["bg", "bg-sunken", "surface", "surface-2", "surface-hi"].map((s) => ["text", s, text]),
  ...["bg", "bg-sunken", "surface", "surface-2", "surface-hi"].map((s) => ["text-2", s, text]),
  ...["bg", "surface", "surface-2"].map((s) => ["text-3", s, text]),
  ["accent-text", "accent", text],
  ["accent-text", "neg", text],
  ["accent-2", "surface", text],
  ["accent-2", "accent-soft", text],
  ["pos", "surface", text],
  ["pos", "pos-soft", text],
  ["neg", "surface", text],
  ["neg", "neg-soft", text],
  ["warn", "surface", text],
  ["warn", "warn-soft", text],
  ["accent", "surface", large],
  ["accent", "bg-sunken", large],
  ["crypto", "surface", large],
  ["chart-income", "surface", large],
  ["chart-expenses", "surface", large],
  ["chart-invested", "surface", large],
  ["chart-deposits", "surface", large],
  ["chart-line", "surface", large],
  ...[1, 2, 3, 4, 5, 6, 7, 8].map((n) => [`chart-part-${n}`, "surface", large]),
];

for (const [fg, bg, min] of pairs) {
  for (const theme of ["light", "dark"]) {
    if (!tokens[fg] || !tokens[bg]) { problems.push(`missing token ${fg} or ${bg}`); continue; }
    const r = ratio(tokens[fg][theme], tokens[bg][theme]);
    const line = `${theme.padEnd(5)} --${fg} on --${bg}: ${r.toFixed(2)} (min ${min})`;
    if (r < min) problems.push(line);
    else console.log(`ok    ${line}`);
  }
}

if (problems.length) {
  problems.forEach((p) => console.error(`FAIL  ${p}`));
  process.exit(1);
}
console.log(`ok: ${Object.keys(tokens).length} tokens define both themes; all ${pairs.length * 2} pairs pass`);
