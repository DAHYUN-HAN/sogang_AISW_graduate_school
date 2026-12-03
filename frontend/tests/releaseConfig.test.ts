import assert from "node:assert/strict";
import { spawnSync } from "node:child_process";
import fs from "node:fs";
import os from "node:os";
import path from "node:path";
import test from "node:test";
import { fileURLToPath } from "node:url";

const testDirectory = path.dirname(fileURLToPath(import.meta.url));
const frontendRoot = path.resolve(testDirectory, "..");
const validatorPath = path.join(
  frontendRoot,
  "scripts",
  "validate-release-config.mjs",
);

function runValidator(profile: string, apiUrl?: string, authEmailTimeout = "120000") {
  const env: NodeJS.ProcessEnv = {
    ...process.env,
    EAS_BUILD_PROFILE: profile,
    EXPO_PUBLIC_AUTH_EMAIL_TIMEOUT_MS: authEmailTimeout,
  };
  if (apiUrl === undefined) {
    delete env.EXPO_PUBLIC_API_URL;
  } else {
    env.EXPO_PUBLIC_API_URL = apiUrl;
  }

  const result = spawnSync(process.execPath, [validatorPath], {
    cwd: frontendRoot,
    encoding: "utf8",
    env,
  });
  assert.equal(result.error, undefined);
  return {
    output: `${result.stdout}${result.stderr}`,
    status: result.status,
  };
}

test("EAS preview fails when the API URL is missing or not public HTTPS", () => {
  for (const apiUrl of [
    undefined,
    "http://203.0.113.10:8000/api",
    "https://localhost/api",
    "https://192.168.0.20/api",
    "https://api.internal/api",
    "https://random-name.trycloudflare.com/api",
  ]) {
    const result = runValidator("preview", apiUrl);
    assert.notEqual(result.status, 0, `preview unexpectedly accepted ${apiUrl ?? "a missing URL"}`);
    assert.match(result.output, /EAS preview API configuration failed/);
    assert.match(result.output, /EXPO_PUBLIC_API_URL must be a public HTTPS URL/);
  }
});

test("EAS preview accepts a public HTTPS API URL ending in /api", () => {
  const result = runValidator(
    "preview",
    "https://api.aisw-connect.kr/api",
  );
  assert.equal(result.status, 0, result.output);
  assert.doesNotMatch(result.output, /EAS preview API configuration failed/);
});

test("EAS preview rejects a public HTTPS URL with the wrong API base path", () => {
  for (const apiUrl of [
    "https://api.aisw-connect.kr/v1",
    "https://api.aisw-connect.kr/api?next=/api",
    "https://api.aisw-connect.kr/api#/api",
  ]) {
    const result = runValidator("preview", apiUrl);
    assert.notEqual(result.status, 0);
    assert.match(result.output, /EXPO_PUBLIC_API_URL must/);
  }
});

test("EAS preview rejects an invalid authentication email timeout", () => {
  const result = runValidator(
    "preview",
    "https://api.aisw-connect.kr/api",
    "10000",
  );
  assert.notEqual(result.status, 0);
  assert.match(result.output, /EXPO_PUBLIC_AUTH_EMAIL_TIMEOUT_MS must be an integer/);
});

test("EAS production includes invalid API URL errors in the strict release failure", () => {
  const result = runValidator("production", "http://203.0.113.10:8000/api");
  assert.notEqual(result.status, 0);
  assert.match(result.output, /Release configuration failed/);
  assert.match(result.output, /EXPO_PUBLIC_API_URL must be a public HTTPS URL/);
});

test("development keeps local API fallback as a non-blocking configuration", () => {
  const result = runValidator("development");
  assert.equal(result.status, 0, result.output);
  assert.doesNotMatch(result.output, /EAS development API configuration failed/);
});

function releaseFixture(t: test.TestContext, pushNotificationsEnabled: unknown, firebasePackage?: string) {
  const root = fs.mkdtempSync(path.join(os.tmpdir(), "aisw-release-test-"));
  t.after(() => {
    assert.equal(path.dirname(root), os.tmpdir());
    assert.ok(path.basename(root).startsWith("aisw-release-test-"));
    fs.rmSync(root, { recursive: true, force: true });
  });
  for (const relative of ["scripts", "assets", "eas.json", "android/build.gradle", "android/app/build.gradle", "android/app/src/main"]) {
    fs.cpSync(path.join(frontendRoot, relative), path.join(root, relative), { recursive: true });
  }
  const config = JSON.parse(fs.readFileSync(path.join(frontendRoot, "app.json"), "utf8"));
  config.expo.extra.pushNotificationsEnabled = pushNotificationsEnabled;
  fs.writeFileSync(path.join(root, "app.json"), JSON.stringify(config));
  const env: NodeJS.ProcessEnv = {
    ...process.env,
    EAS_BUILD_PROFILE: "production",
    EAS_BUILD_PLATFORM: "android",
    GOOGLE_SERVICES_JSON: "",
    EXPO_PUBLIC_API_URL: "https://api.aisw-connect.kr/api",
    EXPO_PUBLIC_AUTH_EMAIL_TIMEOUT_MS: "120000",
    EXPO_PUBLIC_SUPPORT_URL: "https://aisw-connect.kr/legal/support",
    EXPO_PUBLIC_PRIVACY_POLICY_URL: "https://aisw-connect.kr/legal/privacy",
    EXPO_PUBLIC_ACCOUNT_DELETION_URL: "https://aisw-connect.kr/legal/account-deletion",
    EXPO_PUBLIC_SUPPORT_EMAIL: "support@aisw-connect.kr",
    EXPO_PUBLIC_OPERATOR_NAME: "AI·SW대학원 원우회",
    EXPO_PUBLIC_PRIVACY_EFFECTIVE_DATE: "2026-07-12",
    EXPO_PUBLIC_PRIVACY_POLICY_VERSION: "2026-07-12",
  };
  if (firebasePackage) {
    const firebaseFile = path.join(root, "test-firebase-client.json");
    fs.writeFileSync(firebaseFile, JSON.stringify({
      project_info: { project_id: "aisw-test" },
      client: [{ client_info: { android_client_info: { package_name: firebasePackage } } }],
    }));
    env.GOOGLE_SERVICES_JSON = firebaseFile;
  }
  return (script: string, overrides: Partial<NodeJS.ProcessEnv> = {}, args = ["--strict"]) => {
    const result = spawnSync(process.execPath, [path.join(root, "scripts", script), ...args], {
      cwd: root, encoding: "utf8", env: { ...env, ...overrides },
    });
    assert.equal(result.error, undefined);
    return { status: result.status, output: `${result.stdout}${result.stderr}` };
  };
}

test("production can build without Firebase when remote push is explicitly deferred", (t) => {
  const run = releaseFixture(t, false);
  for (const script of ["prepare-release-native-config.mjs", "validate-release-config.mjs"]) {
    const result = run(script);
    assert.equal(result.status, 0, result.output);
  }
});

test("enabling remote push still requires Firebase configuration in production", (t) => {
  const run = releaseFixture(t, true);
  for (const platform of ["android", undefined]) {
    for (const script of ["prepare-release-native-config.mjs", "validate-release-config.mjs"]) {
      const result = run(script, { EAS_BUILD_PLATFORM: platform });
      assert.notEqual(result.status, 0);
      assert.match(result.output, /GOOGLE_SERVICES_JSON|google-services\.json/);
    }
  }
});

test("iOS production can enable push without an Android Firebase file", (t) => {
  const run = releaseFixture(t, true);
  for (const script of ["prepare-release-native-config.mjs", "validate-release-config.mjs"]) {
    const result = run(script, { EAS_BUILD_PLATFORM: "ios" }, []);
    assert.equal(result.status, 0, result.output);
    assert.doesNotMatch(result.output, /require.*(?:GOOGLE_SERVICES_JSON|google-services\.json)/i);
  }
});

test("Android internal builds with push enabled require a Firebase file", (t) => {
  const run = releaseFixture(t, true);
  for (const profile of ["development", "preview", "production-apk"]) {
    for (const script of ["prepare-release-native-config.mjs", "validate-release-config.mjs"]) {
      const result = run(script, { EAS_BUILD_PROFILE: profile }, []);
      assert.notEqual(result.status, 0, `${profile} ${script}: ${result.output}`);
      assert.match(result.output, /GOOGLE_SERVICES_JSON|google-services\.json/);
    }
  }
});

test("Android preview injects the Firebase file and verifies the app package", async (t) => {
  for (const [firebasePackage, valid] of [
    ["kr.ac.sogang.aisw.campus", true],
    ["com.example.wrong", false],
  ] as const) {
    await t.test(firebasePackage, (scenario) => {
      const run = releaseFixture(scenario, true, firebasePackage);
      const overrides = { EAS_BUILD_PROFILE: "preview" };
      const preparation = run("prepare-release-native-config.mjs", overrides, []);
      assert.equal(preparation.status, 0, preparation.output);
      assert.match(preparation.output, /Injected Firebase/);
      const validation = run("validate-release-config.mjs", overrides, []);
      if (valid) {
        assert.equal(validation.status, 0, validation.output);
      } else {
        assert.notEqual(validation.status, 0, validation.output);
        assert.match(validation.output, /google-services\.json must contain the approved Android package/);
      }
    });
  }
});

test("missing or string-valued push configuration cannot silently disable Firebase checks", (t) => {
  for (const value of [undefined, "false"]) {
    const run = releaseFixture(t, value);
    for (const script of ["prepare-release-native-config.mjs", "validate-release-config.mjs"]) {
      const result = run(script);
      assert.notEqual(result.status, 0);
      assert.match(result.output, /pushNotificationsEnabled.*boolean/);
    }
  }
});

test("deferring push does not weaken the production API checks", (t) => {
  const run = releaseFixture(t, false);
  const result = run("validate-release-config.mjs", { EXPO_PUBLIC_API_URL: "http://localhost:8000/api" });
  assert.notEqual(result.status, 0);
  assert.match(result.output, /EXPO_PUBLIC_API_URL must be a public HTTPS URL/);
});
