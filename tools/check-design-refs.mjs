#!/usr/bin/env node
// Structural checks of the design-system reference pages:
// every page renders the same content in a light and a dark panel, and every index lists every page.
import { readdirSync, readFileSync } from "node:fs";
import { fileURLToPath } from "node:url";
import { join } from "node:path";

const root = fileURLToPath(new URL("../design/", import.meta.url));
const problems = [];

function checkFolder(folder) {
  const dir = join(root, folder);
  const pages = readdirSync(dir).filter((f) => f.endsWith(".html") && f !== "index.html");
  const index = readFileSync(join(dir, "index.html"), "utf8");
  for (const page of pages) {
    if (!index.includes(`href="${page}"`)) problems.push(`${folder}/index.html does not link ${page}`);
    const html = readFileSync(join(dir, page), "utf8");
    const panels = [...html.matchAll(/<section class="ref-panel" data-theme="(light|dark)"><h2>[^<]*<\/h2>([\s\S]*?)<\/section>/g)];
    const themes = panels.map((p) => p[1]).join(",");
    if (themes !== "light,dark") problems.push(`${folder}/${page}: expected light and dark panels, got [${themes}]`);
    else if (panels[0][2] !== panels[1][2]) problems.push(`${folder}/${page}: light and dark panels differ`);
    if (/#[0-9a-f]{3,6}\b|rgba?\(|oklch\(/i.test(html.replace(/<style[\s\S]*?<\/style>/g, "")))
      problems.push(`${folder}/${page}: raw colour value instead of a token`);
  }
  return pages.length;
}

const counts = process.argv.slice(2).length ? process.argv.slice(2) : ["components"];
const total = counts.reduce((n, folder) => n + checkFolder(folder), 0);
if (problems.length) {
  problems.forEach((p) => console.error(`FAIL  ${p}`));
  process.exit(1);
}
console.log(`ok: ${total} reference pages render both themes identically and are indexed`);
