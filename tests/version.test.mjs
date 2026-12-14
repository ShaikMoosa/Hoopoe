// The version is carried in four files and a release tag; they have to agree.
// Run with `node --test "tests/*.test.mjs"`.
import test from "node:test";
import assert from "node:assert/strict";
import fs from "node:fs";
import path from "node:path";

const root = path.resolve(import.meta.dirname, "..");
const read = (name) => fs.readFileSync(path.join(root, name), "utf8");

const packageVersion = JSON.parse(read("package.json")).version;
const tauriVersion = JSON.parse(read("src-tauri/tauri.conf.json")).version;
const cargoVersion = (file) => /^version\s*=\s*"([^"]+)"/m.exec(read(file))?.[1];

test("every version field agrees", () => {
  assert.match(packageVersion, /^\d+\.\d+\.\d+$/);
  assert.equal(tauriVersion, packageVersion);
  assert.equal(cargoVersion("src-tauri/Cargo.toml"), packageVersion);
  assert.equal(cargoVersion("crates/core/Cargo.toml"), packageVersion);
  assert.equal(cargoVersion("crates/mcp/Cargo.toml"), packageVersion);
  const lock = JSON.parse(read("package-lock.json"));
  assert.equal(lock.version, packageVersion);
  assert.equal(lock.packages[""].version, packageVersion);
});

test("the release notes name this version", () => {
  assert.ok(read("RELEASE_NOTES.md").includes(packageVersion));
});

test("the installer is built with a fresh front-end bundle", () => {
  const tauri = JSON.parse(read("src-tauri/tauri.conf.json"));
  assert.equal(tauri.build.beforeBuildCommand, "npm run build");
  assert.equal(tauri.bundle.active, true);
  assert.deepEqual(tauri.bundle.targets, ["nsis"]);
});
