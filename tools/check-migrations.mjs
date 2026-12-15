#!/usr/bin/env node
// Checks the Flyway migration files of the working tree against the latest release tag reachable from HEAD:
// names are V<major>.<minor>.<n>__<name>.sql, released files are unchanged, new files sort above them and
// belong to a release that can come next. Run it inside the repository; the release tags must be fetched.
import { execFileSync } from "node:child_process";
import { readdirSync, readFileSync } from "node:fs";

const FOLDER = "server/src/main/resources/db/migration";
const MANIFEST = ".release-please-manifest.json";
const FILE = /^[a-z]+\/V(0|[1-9]\d*)\.(0|[1-9]\d*)\.(0|[1-9]\d*)__[a-z0-9_]+\.sql$/;
const RELEASE = /^v?(\d+)\.(\d+)\.(\d+)$/;

const git = (...args) => execFileSync("git", args, { encoding: "utf8" }).trim();
const lines = (text) => text.split("\n").filter(Boolean);
const compare = (a, b) => a[0] - b[0] || a[1] - b[1] || a[2] - b[2];
const parse = (pattern, text) => pattern.exec(text)?.slice(1, 4).map(Number);
const versionOf = (file) => parse(FILE, file);
const moduleOf = (file) => file.split("/")[0];

process.chdir(git("rev-parse", "--show-toplevel"));

// Before the first release the manifest has no version, and its release pull request sets 0.1.0 with no tag yet:
// every file is unreleased and belongs to 0.1.
const manifest = JSON.parse(readFileSync(MANIFEST, "utf8"))["."];
const first = !manifest || (manifest === "0.1.0" && lines(git("tag", "--list", "v*")).length === 0);
const latest = !first
  ? lines(git("tag", "--list", "v*", "--merged", "HEAD"))
      .map((tag) => ({ tag, version: parse(RELEASE, tag) }))
      .filter((t) => t.version)
      .sort((a, b) => compare(a.version, b.version))
      .at(-1)
  : undefined;
if (!first && !latest) {
  console.error("FAIL no release tag (vX.Y.Z) is reachable from HEAD: fetch the history and the tags first");
  process.exit(1);
}

const released = new Map(
  latest
    ? lines(git("ls-tree", "-r", latest.tag, "--", FOLDER))
        .map((line) => line.split("\t"))
        .map(([meta, path]) => [path.slice(FOLDER.length + 1), meta.split(" ")[2]])
    : [],
);
const present = readdirSync(FOLDER, { recursive: true, withFileTypes: true })
  .filter((entry) => entry.isFile() && !entry.name.startsWith("."))
  .map((entry) => `${entry.parentPath}/${entry.name}`.slice(FOLDER.length + 1))
  .sort();

// Only the release pull request has a manifest above the latest tag; its version is the one being released.
let lineNames = ["0.1"];
if (latest) {
  const [major, minor] = latest.version;
  const planned = parse(RELEASE, manifest);
  const releasing = compare(planned, latest.version) > 0;
  if (releasing) console.log(`${MANIFEST} says ${planned.join(".")}, above ${latest.tag}: checked as its release (or its tag is not fetched)`);
  lineNames = releasing ? [`${planned[0]}.${planned[1]}`] : [`${major}.${minor}`, `${major}.${minor + 1}`, `${major + 1}.0`];
}

const problems = [];
for (const [file, hash] of released) {
  if (!present.includes(file)) problems.push(`${file}: released in ${latest.tag}, it cannot be renamed or removed`);
  else if (git("hash-object", `${FOLDER}/${file}`) !== hash)
    problems.push(`${file}: released in ${latest.tag}, it cannot be changed; add a new file instead`);
}
for (const file of present.filter((f) => !released.has(f))) {
  const version = versionOf(file);
  if (!version) {
    problems.push(`${file}: the path must be <module>/V<major>.<minor>.<n>__<name>.sql`);
    continue;
  }
  const twin = present.find((f) => f < file && moduleOf(f) === moduleOf(file) && versionOf(f) && compare(versionOf(f), version) === 0);
  if (twin) problems.push(`${file}: has the same version as ${twin}`);
  const last = [...released.keys()]
    .filter((f) => moduleOf(f) === moduleOf(file))
    .map(versionOf)
    .sort(compare)
    .at(-1);
  if (last && compare(version, last) <= 0)
    problems.push(`${file}: must be above V${last.join(".")}, the last released version of ${moduleOf(file)}`);
  if (!lineNames.includes(`${version[0]}.${version[1]}`))
    problems.push(`${file}: the next release allows only ${lineNames.map((l) => `V${l}.<n>`).join(", ")}`);
}

if (problems.length) {
  for (const p of problems) console.error(`FAIL ${p}`);
  process.exit(1);
}
console.log(`ok: ${present.length} migration files, ${latest ? `${released.size} of them released in ${latest.tag}` : "none released yet"}`);
