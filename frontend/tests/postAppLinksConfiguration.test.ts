import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import test from "node:test";

const host = "www.aisw-campus.com";
const postPrefixes = Array.from({ length: 9 }, (_, index) => `/share/post/${index + 1}`);

test("Android verifies the shared post host with the same path scope in Expo and the shipped manifest", () => {
  const config = JSON.parse(readFileSync("app.json", "utf8")).expo;
  const filter = config.android.intentFilters?.find((entry: { autoVerify?: boolean }) => entry.autoVerify);
  assert.ok(filter);
  assert.ok(filter.data.some((item: { host?: string; scheme?: string }) => item.host === host && item.scheme === "https"));
  assert.deepEqual(filter.data.map((item: { pathPrefix?: string }) => item.pathPrefix).filter(Boolean), postPrefixes);

  const manifest = readFileSync("android/app/src/main/AndroidManifest.xml", "utf8");
  const verifiedFilter = manifest.match(/<intent-filter android:autoVerify="true">([\s\S]*?)<\/intent-filter>/)?.[1] ?? "";
  assert.match(verifiedFilter, /android:scheme="https" android:host="www\.aisw-campus\.com"/);
  assert.deepEqual([...verifiedFilter.matchAll(/android:pathPrefix="([^"]+)"/g)].map((match) => match[1]), postPrefixes);
});

test("iOS associates only shared post links with the production App Store identity", () => {
  const config = JSON.parse(readFileSync("app.json", "utf8")).expo;
  assert.deepEqual(config.ios.associatedDomains, [`applinks:${host}`]);

  const association = JSON.parse(readFileSync("public/.well-known/apple-app-site-association", "utf8"));
  assert.deepEqual(association.applinks.details, [{
    appIDs: ["5L3DSG848V.kr.ac.sogang.aisw.campus"],
    components: postPrefixes.map((prefix) => ({ "/": `${prefix}*` })),
  }]);
});

test("verification files use exact JSON routes outside the Expo page fallback", () => {
  const config = readFileSync("nginx.conf", "utf8");
  for (const file of ["assetlinks.json", "apple-app-site-association"]) {
    const block = config.split(`location = /.well-known/${file} {`)[1]?.split("}")[0] ?? "";
    assert.match(block, /default_type application\/json;/);
    assert.match(block, /try_files \$uri =404;/);
  }
});
