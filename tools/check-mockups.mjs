#!/usr/bin/env node
// Every design/<feature>/mockup/ is complete and opens from a clone: each page is framed in index.html and
// named in the README, uses the repository's styles, and loads no scripts and no remote or missing files.
// design/mockups.md, the current mockup of each screen, names every approved folder.
import { existsSync, readdirSync, readFileSync } from "node:fs";
import { fileURLToPath } from "node:url";
import { dirname, join } from "node:path";

const root = process.argv[2] ?? fileURLToPath(new URL("../design/", import.meta.url));
const problems = [];
const drafts = [];
let pages = 0;

const current = readFileSync(join(root, "mockups.md"), "utf8");
for (const [, link] of current.matchAll(/\]\(([^)#]+)\)/g))
  if (!existsSync(join(root, link))) problems.push(`mockups.md: broken link ${link}`);

const features = readdirSync(root).filter((f) => existsSync(join(root, f, "mockup")));
for (const feature of features) {
  const dir = join(root, feature, "mockup");
  const read = (path) => (existsSync(path) ? readFileSync(path, "utf8") : "");
  const index = read(join(dir, "index.html"));
  const readme = read(join(root, feature, "README.md"));
  const problem = (page, what) => problems.push(`${feature}/${page}: ${what}`);

  if (/^\| Status\s*\| Draft/m.test(readme)) drafts.push(feature);
  else if (!/approved by the owner on \d{4}-\d{2}-\d{2}/i.test(readme))
    problem("README.md", "no status: «Draft» or «Approved by the owner on <date>»");
  else if (!current.includes(`(${feature}/`)) problem("README.md", "approved, but not in design/mockups.md");

  for (const page of readdirSync(dir).filter((f) => f.endsWith(".html"))) {
    const html = readFileSync(join(dir, page), "utf8");
    if (page !== "index.html") {
      pages++;
      if (!index.includes(`src="${page}"`)) problem(page, "not framed in mockup/index.html");
      if (!readme.includes(page)) problem(page, "not listed in README.md");
    }
    if (!html.includes('href="../../styles.css"')) problem(page, "does not link ../../styles.css");
    if (/<script\b/i.test(html)) problem(page, "has a script");
    const urls = [
      ...html.matchAll(/<(?:img|iframe|link|source|image|use)\b[^>]*?\s(?:src|href)="([^"#][^"]*)"/gi),
      ...html.matchAll(/(?:url\(|@import\s+)["']?([^"')#][^"')]*)/gi),
    ].map((m) => m[1]);
    for (const url of urls) {
      if (url.startsWith("data:")) continue;
      if (/^([a-z]+:)?\/\//i.test(url)) problem(page, `loads a remote file: ${url}`);
      else if (!existsSync(join(dirname(join(dir, page)), url.split(/[?#]/)[0]))) problem(page, `missing file: ${url}`);
    }
  }
}

if (drafts.length) console.log(`draft, not approved yet: ${drafts.join(", ")}`);
if (problems.length) {
  problems.forEach((p) => console.error(`FAIL  ${p}`));
  process.exit(1);
}
console.log(`ok: ${pages} mockup pages in ${features.length} features are complete and self-contained`);
