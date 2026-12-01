import { mkdirSync, writeFileSync } from "node:fs";
import { join } from "node:path";
import process from "node:process";

const input = process.env.ANDROID_APP_LINK_SHA256_FINGERPRINTS;
const sha256Fingerprint = /^(?:[0-9a-fA-F]{2}:){31}[0-9a-fA-F]{2}$/;

if (input) {
  const fingerprints = input.split(",").map((fingerprint) => fingerprint.trim());
  if (!fingerprints.every((fingerprint) => sha256Fingerprint.test(fingerprint))) {
    console.error("Invalid ANDROID_APP_LINK_SHA256_FINGERPRINTS");
    process.exitCode = 1;
  } else {
    const directory = join("public", ".well-known");
    const assetLinks = [{
      relation: ["delegate_permission/common.handle_all_urls"],
      target: {
        namespace: "android_app",
        package_name: "kr.ac.sogang.aisw.campus",
        sha256_cert_fingerprints: fingerprints.map((fingerprint) => fingerprint.toUpperCase()),
      },
    }];
    mkdirSync(directory, { recursive: true });
    writeFileSync(join(directory, "assetlinks.json"), `${JSON.stringify(assetLinks, null, 2)}\n`);
  }
}
