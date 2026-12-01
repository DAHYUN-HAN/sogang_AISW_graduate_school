import assert from "node:assert/strict";
import { spawnSync } from "node:child_process";
import { existsSync, mkdtempSync, readFileSync, rmSync } from "node:fs";
import { tmpdir } from "node:os";
import { join, resolve } from "node:path";
import test, { type TestContext } from "node:test";

const key = "ANDROID_APP_LINK_SHA256_FINGERPRINTS";
const script = resolve("scripts/generate-android-assetlinks.mjs");

function generateAssetLinks(context: TestContext, fingerprints?: string) {
  const cwd = mkdtempSync(join(tmpdir(), "android-assetlinks-"));
  context.after(() => rmSync(cwd, { recursive: true, force: true }));
  const env = { ...process.env };
  delete env[key];
  if (fingerprints !== undefined) env[key] = fingerprints;

  return {
    result: spawnSync(process.execPath, [script], { cwd, env, encoding: "utf8" }),
    file: join(cwd, "public", ".well-known", "assetlinks.json"),
  };
}

test("a web build without Play signing fingerprints emits no Android association file", (context) => {
  const { result, file } = generateAssetLinks(context);

  assert.equal(result.status, 0, result.stderr);
  assert.equal(existsSync(file), false);
});

test("the Android association includes every normalized supplied Play signing fingerprint", (context) => {
  const first = Array(32).fill("ab").join(":");
  const second = Array(32).fill("CD").join(":");
  const { result, file } = generateAssetLinks(context, `${first}, ${second}`);

  assert.equal(result.status, 0, result.stderr);
  assert.deepEqual(JSON.parse(readFileSync(file, "utf8")), [{
    relation: ["delegate_permission/common.handle_all_urls"],
    target: {
      namespace: "android_app",
      package_name: "kr.ac.sogang.aisw.campus",
      sha256_cert_fingerprints: [first.toUpperCase(), second],
    },
  }]);
});

test("the web build rejects invalid fingerprints without printing them or producing a file", (context) => {
  for (const invalid of ["bad-cert-input", `${Array(31).fill("AB").join(":")}:ﬀ`]) {
    const { result, file } = generateAssetLinks(context, invalid);

    assert.equal(result.status, 1);
    assert.match(result.stderr, /ANDROID_APP_LINK_SHA256_FINGERPRINTS/);
    assert.equal(result.stderr.includes(invalid), false);
    assert.equal(existsSync(file), false);
  }
});
