import assert from "node:assert/strict";
import test from "node:test";
import { getMobilePostShareTarget, postIdFromSharePath } from "../utils/postShareRouting";

test("a shared route accepts only the numeric post ID from its own path", () => {
  assert.equal(postIdFromSharePath("/share/post/123"), "123");
  for (const path of ["/board/post/123", "/share/post/", "/share/post/001", "/share/post/123/extra", "/share/post/%31", "/share/post/9007199254740992"]) {
    assert.equal(postIdFromSharePath(path), null);
  }
});

test("Android Chrome can launch the campus package and has a Play Store fallback", () => {
  const target = getMobilePostShareTarget("123", { userAgent: "Mozilla/5.0 (Linux; Android 15) Chrome/135.0 Mobile" });
  assert.equal(target?.storeHref, "https://play.google.com/store/apps/details?id=kr.ac.sogang.aisw.campus");
  assert.equal(target?.appHref, `intent://board/post/123#Intent;scheme=sogang-community;package=kr.ac.sogang.aisw.campus;S.browser_fallback_url=${encodeURIComponent(target?.storeHref ?? "")};end`);
  assert.equal(target?.autoOpenHref, null);
});

test("Android Kakao attempts the exact post link and keeps manual app and install actions", () => {
  const android = getMobilePostShareTarget("123", { userAgent: "Android wv Chrome/135.0 KAKAOTALK" });
  assert.equal(android?.appHref, "sogang-community://board/post/123");
  assert.equal(android?.autoOpenHref, android?.appHref);
  assert.match(android?.storeHref ?? "", /^https:\/\/play\.google\.com\//);
  const otherWebView = getMobilePostShareTarget("123", { userAgent: "Android wv Chrome/135.0" });
  assert.equal(otherWebView?.autoOpenHref, null);
});

test("Apple mobile browsers offer explicit app and store actions", () => {
  const ios = getMobilePostShareTarget("123", { userAgent: "Mozilla/5.0 (iPhone) AppleWebKit KAKAOTALK" });
  const iPad = getMobilePostShareTarget("123", { userAgent: "Mozilla/5.0 (Macintosh; Intel Mac OS X 10_15)", platform: "MacIntel", maxTouchPoints: 5 });
  assert.deepEqual(iPad, ios);
  assert.equal(ios?.appHref, "sogang-community://board/post/123");
  assert.equal(ios?.autoOpenHref, null);
  assert.equal(ios?.storeHref, "https://apps.apple.com/kr/app/id6809467636");
});

test("desktop browsers stay on the web, including a touch-screen PC", () => {
  assert.equal(getMobilePostShareTarget("123", { userAgent: "Mozilla/5.0 (Windows NT 10.0) Chrome/135.0", platform: "Win32", maxTouchPoints: 5 }), null);
  assert.equal(getMobilePostShareTarget("123", { userAgent: "Mozilla/5.0 (Macintosh; Intel Mac OS X 10_15)", platform: "MacIntel", maxTouchPoints: 0 }), null);
});
