// Runs check-migrations.mjs in throwaway git repositories: node --test tools/check-migrations.test.mjs
import assert from "node:assert/strict";
import { execFileSync, spawnSync } from "node:child_process";
import { mkdirSync, mkdtempSync, renameSync, rmSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { dirname, join } from "node:path";
import { test } from "node:test";
import { fileURLToPath } from "node:url";

const SCRIPT = fileURLToPath(new URL("./check-migrations.mjs", import.meta.url));
const FOLDER = "server/src/main/resources/db/migration";
const RELEASED = {
  "users/V0.2.0__users.sql": "users",
  "wallets/V0.2.0__wallets.sql": "wallets",
  "wallets/V0.2.1__fiat_currencies.sql": "fiat",
  "wallets/V0.2.2__crypto_assets.sql": "crypto",
};

// A repository whose release `tag` holds `files`.
function repository(t, { tag = "v0.2.0", files = RELEASED, manifest = tag ? tag.slice(1) : "0.2.0" } = {}) {
  const root = mkdtempSync(join(tmpdir(), "check-migrations-"));
  t.after(() => rmSync(root, { recursive: true, force: true }));
  const git = (...args) =>
    execFileSync("git", ["-c", "user.name=t", "-c", "user.email=t@t", "-c", "commit.gpgsign=false", "-c", "tag.gpgsign=false", ...args], {
      cwd: root,
    });
  const write = (path, text) => {
    mkdirSync(dirname(join(root, path)), { recursive: true });
    writeFileSync(join(root, path), text);
  };
  const repo = {
    git,
    path: (file) => join(root, FOLDER, file),
    put: (file, text = "new") => write(`${FOLDER}/${file}`, text),
    version: (v) => write(".release-please-manifest.json", JSON.stringify(v ? { ".": v } : {})),
    commit: () => {
      git("add", "-A");
      git("commit", "-qm", "c");
    },
    check: () => {
      const r = spawnSync(process.execPath, [SCRIPT], { cwd: root, encoding: "utf8" });
      return { ok: r.status === 0, text: r.stdout + r.stderr };
    },
  };
  git("init", "-q");
  repo.version(manifest);
  for (const [file, text] of Object.entries(files)) repo.put(file, text);
  repo.commit();
  if (tag) git("tag", tag);
  return repo;
}

const refused = (repo, ...parts) => {
  const { ok, text } = repo.check();
  assert.equal(ok, false, text);
  for (const part of parts) assert.ok(text.includes(part), `${part} is not in: ${text}`);
};
const accepted = (repo) => {
  const { ok, text } = repo.check();
  assert.equal(ok, true, text);
};

test("a release without later migrations passes", (t) => accepted(repository(t)));

test("a name outside the scheme is refused", (t) => {
  const repo = repository(t);
  repo.put("users/V5__extra.sql");
  refused(repo, "users/V5__extra.sql", "V<major>.<minor>.<n>__<name>.sql");
});

test("a release that cannot come next is refused", (t) => {
  const repo = repository(t);
  repo.put("users/V0.4.0__extra.sql");
  refused(repo, "users/V0.4.0__extra.sql", "V0.2.<n>, V0.3.<n>, V1.0.<n>");
});

for (const file of ["V0.2.1__patch.sql", "V0.3.0__minor.sql", "V1.0.0__major.sql"])
  test(`the next release may carry ${file}`, (t) => {
    const repo = repository(t);
    repo.put(`users/${file}`);
    accepted(repo);
  });

test("the release pull request accepts only its own line", (t) => {
  const repo = repository(t);
  repo.version("0.3.0");
  repo.put("wallets/V0.2.3__extra.sql");
  refused(repo, "wallets/V0.2.3__extra.sql", "V0.3.<n>");
  renameSync(repo.path("wallets/V0.2.3__extra.sql"), repo.path("wallets/V0.3.0__extra.sql"));
  accepted(repo);
});

test("a patch release carries the next number of its line", (t) => {
  const repo = repository(t);
  repo.version("0.2.1");
  repo.put("wallets/V0.2.3__extra.sql");
  accepted(repo);
});

test("a changed released file is refused", (t) => {
  const repo = repository(t);
  repo.put("wallets/V0.2.1__fiat_currencies.sql", "edited");
  refused(repo, "wallets/V0.2.1__fiat_currencies.sql", "v0.2.0");
});

test("a renamed released file is refused", (t) => {
  const repo = repository(t);
  renameSync(repo.path("wallets/V0.2.1__fiat_currencies.sql"), repo.path("wallets/V0.2.1__currencies.sql"));
  refused(repo, "wallets/V0.2.1__fiat_currencies.sql", "v0.2.0");
});

test("a removed released file is refused", (t) => {
  const repo = repository(t);
  rmSync(repo.path("wallets/V0.2.1__fiat_currencies.sql"));
  refused(repo, "wallets/V0.2.1__fiat_currencies.sql", "v0.2.0");
});

test("an unreleased file may be changed, renamed and removed after its commit", (t) => {
  const repo = repository(t);
  repo.put("wallets/V0.3.0__budgets.sql");
  repo.commit();
  repo.put("wallets/V0.3.0__budgets.sql", "edited");
  accepted(repo);
  renameSync(repo.path("wallets/V0.3.0__budgets.sql"), repo.path("wallets/V0.3.0__plans.sql"));
  accepted(repo);
  rmSync(repo.path("wallets/V0.3.0__plans.sql"));
  accepted(repo);
});

test("a new file below a released one of its module is refused", (t) => {
  const repo = repository(t);
  repo.put("wallets/V0.2.1__late.sql");
  refused(repo, "wallets/V0.2.1__late.sql", "above V0.2.2");
});

test("two files with one version are refused", (t) => {
  const repo = repository(t);
  repo.put("wallets/V0.3.0__budgets.sql");
  repo.put("wallets/V0.3.0__plans.sql");
  refused(repo, "wallets/V0.3.0__plans.sql: has the same version as wallets/V0.3.0__budgets.sql");
});

test("a file outside a module folder is refused", (t) => {
  const repo = repository(t);
  repo.put("V0.3.0__lost.sql");
  repo.put("wallets/more/V0.3.0__nested.sql");
  refused(repo, "FAIL V0.3.0__lost.sql", "FAIL wallets/more/V0.3.0__nested.sql");
});

test("every violation is reported", (t) => {
  const repo = repository(t);
  repo.put("users/V0.2.0__users.sql", "edited");
  repo.put("wallets/V5__extra.sql");
  refused(repo, "users/V0.2.0__users.sql", "wallets/V5__extra.sql");
});

test("the latest release is the highest version, not the last in text order", (t) => {
  const repo = repository(t, { tag: "v0.9.0", files: { "users/V0.9.0__users.sql": "a" } });
  repo.version("0.10.0");
  repo.put("users/V0.10.0__more.sql");
  repo.commit();
  repo.git("tag", "v0.10.0");
  repo.put("users/V0.10.0__more.sql", "edited");
  refused(repo, "users/V0.10.0__more.sql", "v0.10.0");
});

test("a release that is not part of the branch is left out", (t) => {
  const repo = repository(t);
  repo.git("checkout", "-qb", "other");
  repo.put("users/V0.3.0__other.sql");
  repo.commit();
  repo.git("tag", "v0.3.0");
  repo.git("checkout", "-q", "-");
  accepted(repo);
});

test("hidden files are ignored", (t) => {
  const repo = repository(t);
  repo.put(".DS_Store");
  accepted(repo);
});

test("versions compare as numbers", (t) => {
  const repo = repository(t, { tag: "v0.10.0", files: { "users/V0.9.0__users.sql": "a", "users/V0.10.0__more.sql": "b" } });
  repo.put("users/V0.10.1__extra.sql");
  accepted(repo);
});

test("a checkout without release tags is refused", (t) => refused(repository(t, { tag: null }), "tags"));

test("before the first release every file is unreleased and belongs to 0.1", (t) => {
  const repo = repository(t, { tag: null, manifest: null, files: { "users/V0.1.0__users.sql": "users", "wallets/V0.1.1__seed.sql": "seed" } });
  accepted(repo);
  repo.put("users/V0.1.0__users.sql", "edited");
  accepted(repo);
  repo.put("users/V0.2.0__extra.sql");
  refused(repo, "users/V0.2.0__extra.sql", "V0.1.<n>");
});

test("the release pull request of the first release is checked as before it", (t) => {
  const repo = repository(t, { tag: null, manifest: "0.1.0", files: { "users/V0.1.0__users.sql": "users" } });
  accepted(repo);
  repo.put("users/V0.2.0__extra.sql");
  refused(repo, "users/V0.2.0__extra.sql", "V0.1.<n>");
});
