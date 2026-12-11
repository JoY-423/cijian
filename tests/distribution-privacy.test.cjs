const assert = require("node:assert/strict");
const fs = require("node:fs");
const path = require("node:path");
const test = require("node:test");

const root = path.resolve(__dirname, "..");
const packageJson = JSON.parse(
  fs.readFileSync(path.join(root, "package.json"), "utf8")
);
const gitignore = fs.readFileSync(path.join(root, ".gitignore"), "utf8");

test("distribution configuration excludes personal import payloads", () => {
  assert.ok(
    packageJson.build.files.includes("!src/import-words-*.json"),
    "electron-builder must exclude local word-import payloads"
  );
  assert.match(
    gitignore,
    /^src\/import-words-\*\.json$/m,
    "Git must ignore local word-import payloads"
  );
});
