import fs from "node:fs";
import path from "node:path";
import process from "node:process";
import { fileURLToPath } from "node:url";

const projectRoot = path.resolve(path.dirname(fileURLToPath(import.meta.url)), "..");
const buildPlatform = process.env.EAS_BUILD_PLATFORM;
const localReleaseCheck = !buildPlatform && process.argv.includes("--strict");

if (buildPlatform !== "android" && !localReleaseCheck) {
  console.log("Firebase configuration injection is only needed for Android builds.");
  process.exit(0);
}

const config = JSON.parse(fs.readFileSync(path.join(projectRoot, "app.json"), "utf8"));
const pushNotificationsEnabled = config.expo?.extra?.pushNotificationsEnabled;
if (typeof pushNotificationsEnabled !== "boolean") {
  console.error("expo.extra.pushNotificationsEnabled must be an explicit boolean.");
  process.exit(1);
}
if (!pushNotificationsEnabled) {
  console.log("Remote push is disabled; Firebase configuration injection is not required.");
  process.exit(0);
}

const destination = path.join(projectRoot, "android", "app", "google-services.json");
const source = process.env.GOOGLE_SERVICES_JSON;

if (!source && !fs.existsSync(destination)) {
  console.error(
    "Android builds with remote push enabled require GOOGLE_SERVICES_JSON or android/app/google-services.json.",
  );
  process.exit(1);
}

if (source) {
  const sourcePath = path.resolve(source);
  if (!fs.existsSync(sourcePath) || !fs.statSync(sourcePath).isFile()) {
    console.error("GOOGLE_SERVICES_JSON must point to an existing file.");
    process.exit(1);
  }

  let parsed;
  try {
    parsed = JSON.parse(fs.readFileSync(sourcePath, "utf8"));
  } catch {
    console.error("GOOGLE_SERVICES_JSON must contain valid JSON.");
    process.exit(1);
  }

  if (!parsed.project_info || !Array.isArray(parsed.client)) {
    console.error("GOOGLE_SERVICES_JSON is not a valid Firebase Android client configuration.");
    process.exit(1);
  }

  fs.copyFileSync(sourcePath, destination);
  console.log("Injected Firebase Android client configuration for this build.");
}
