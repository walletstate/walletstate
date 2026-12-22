#!/usr/bin/env node
// The generated pages in design/components and design/patterns match their definitions in tools/design,
// and gen_ds.py can still build the files of the Design System Artifact.
import { execFileSync } from "node:child_process";
import { cpSync, existsSync, mkdirSync, mkdtempSync, readdirSync, readFileSync, rmSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { fileURLToPath } from "node:url";

const root = fileURLToPath(new URL("../", import.meta.url));
const temp = mkdtempSync(join(tmpdir(), "ws-design-"));
const problems = [];

function python(script, out) {
  try {
    execFileSync("python3", [join(root, "tools/design", script), out], { stdio: ["ignore", "ignore", "pipe"], encoding: "utf8" });
  } catch (e) {
    problems.push(`${script} failed: ${e.stderr?.trim() || e.message}`);
  }
}

const pages = (dir) => readdirSync(dir).filter((f) => f.endsWith(".html"));

function checkPages(folder, script) {
  const committed = join(root, "design", folder);
  const generated = join(temp, "design", folder);
  mkdirSync(generated, { recursive: true });
  const before = problems.length;
  python(script, temp);
  if (problems.length > before) return;
  for (const page of new Set([...pages(committed), ...pages(generated)])) {
    const name = `design/${folder}/${page}`;
    if (!existsSync(join(generated, page))) problems.push(`${name} has no definition in tools/design/${script}`);
    else if (!existsSync(join(committed, page))) problems.push(`${name} is missing: run tools/design/${script}`);
    else if (!readFileSync(join(committed, page)).equals(readFileSync(join(generated, page))))
      problems.push(`${name} differs from its definition in tools/design/${script}: change the definition, not the page, and run the script`);
  }
}

try {
  cpSync(join(root, "design/brand"), join(temp, "design/brand"), { recursive: true });
  checkPages("components", "gen_components.py");
  checkPages("patterns", "gen_patterns.py");
  // gen_ds.py also rewrites design/components, so it runs only when that changes nothing.
  if (!problems.length) python("gen_ds.py", join(temp, "ds"));
} finally {
  rmSync(temp, { recursive: true, force: true });
}

if (problems.length) {
  problems.forEach((p) => console.error(`FAIL  ${p}`));
  process.exit(1);
}
console.log("ok: the design pages match their generators and gen_ds.py builds the Design System Artifact files");
