import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { resolve } from "node:path";
import test from "node:test";
import ts from "typescript";

import * as continuation from "../utils/postLinkContinuation";
import {
  postIdFromNativeLink,
  postIdFromWebEntry,
  readSharedPostId,
  takeLoginContinuation,
} from "../utils/postLinkContinuation";

test("only canonical campus HTTPS post links continue on native", () => {
  assert.equal(postIdFromNativeLink("https://www.aisw-campus.com/share/post/31"), "31");
  assert.equal(postIdFromNativeLink("sogang-community://share/post/31"), "31");
  assert.equal(postIdFromNativeLink("sogang-community://board/post/31"), "31");
  for (const url of [
    "http://www.aisw-campus.com/share/post/31",
    "https://www.aisw-campus.com.evil.test/share/post/31",
    "https://evil.test/share/post/31",
    "https://www.aisw-campus.com@evil.test/share/post/31",
    "https://www.aisw-campus.com/board/post/31",
    "https://www.aisw-campus.com/admin/boards/post/31",
    "https://www.aisw-campus.com/share/post/31/edit",
    "https://www.aisw-campus.com/share/post/31?returnTo=/admin",
    "https://www.aisw-campus.com/share/post/9007199254740992",
    "another-app://share/post/31",
    "sogang-community:///share/post/31",
    "sogang-community://share/post/31?postId=32",
    "sogang-community://board/post/create",
    "sogang-community://board/post/31/edit",
    "sogang-community://board/post/31?postId=32",
  ]) assert.equal(postIdFromNativeLink(url), null, url);
});

function nativeIntentHarness(hydrateSession: () => Promise<void>, isAuthenticated: () => boolean) {
  const path = resolve("app/+native-intent.tsx");
  const code = ts.transpileModule(readFileSync(path, "utf8"), {
    compilerOptions: { module: ts.ModuleKind.CommonJS, target: ts.ScriptTarget.ES2022 },
  }).outputText;
  const exports = {} as { redirectSystemPath: (event: { path: string; initial: boolean }) => Promise<string> };
  new Function("exports", "require", code)(exports, (id: string) => {
    if (id === "../utils/postLinkContinuation") return continuation;
    if (id === "../stores/userStore") {
      return { useUserStore: { getState: () => ({ hydrateSession, isAuthenticated: isAuthenticated() }) } };
    }
    throw new Error(`Unmocked native intent dependency: ${id}`);
  });
  return exports.redirectSystemPath;
}

test("native cold launch completes session hydration before routing the shared post", async () => {
  let authenticated = false;
  const redirect = nativeIntentHarness(async () => { authenticated = true; }, () => authenticated);
  assert.equal(await redirect({ path: "https://www.aisw-campus.com/share/post/31", initial: true }), "/board/post/31");
});

test("native warm links preserve post sign-in and reject malformed share paths before Expo can parse them", async () => {
  const redirect = nativeIntentHarness(async () => undefined, () => false);
  assert.equal(await redirect({ path: "sogang-community://share/post/31", initial: false }), "/auth/login?sharedPostId=31");
  assert.equal(await redirect({ path: "sogang-community://board/post/31", initial: false }), "/auth/login?sharedPostId=31");
  for (const path of [
    "https://evil.test/share/post/31",
    "https://evil.test/%73hare/post/31",
    "https://www.aisw-campus.com/share/post/31?postId=32",
    "sogang-community://share/post/31?returnTo=/admin",
  ]) assert.equal(await redirect({ path, initial: false }), "/share/post/invalid", path);
  const legacyPath = "sogang-community://board/post/31?fromBoardId=7";
  assert.equal(await redirect({ path: legacyPath, initial: false }), legacyPath);
  assert.equal(await redirect({ path: "sogang-community://home", initial: false }), "sogang-community://home");
});

test("web post entry derives the detail ID and reload recovers only the dedicated login query", () => {
  assert.equal(postIdFromWebEntry("/board/post/12", "?postId=99&returnTo=/admin"), "12");
  assert.equal(postIdFromWebEntry("/auth/login", "?sharedPostId=12"), "12");
  assert.equal(postIdFromWebEntry("/auth/login", "?sharedPostId=12&sharedPostId=13"), null);
  assert.equal(postIdFromWebEntry("/auth/login", "?returnTo=%2Fboard%2Fpost%2F12"), null);
  assert.equal(postIdFromWebEntry("/auth/register", "?sharedPostId=12"), null);
  assert.equal(postIdFromWebEntry("/board/post/create", "?postId=12"), null);
  assert.equal(postIdFromWebEntry("/board/post/12/edit", ""), null);
  assert.equal(postIdFromWebEntry("/admin/boards/post/12", ""), null);
  assert.equal(postIdFromWebEntry("/board/post/12\n", ""), null);
});

test("login parameters allow only a single canonical positive safe integer", () => {
  assert.equal(readSharedPostId("9007199254740991"), "9007199254740991");
  for (const invalid of [undefined, 1, ["12"], ["12", "13"], "0", "-1", "01", "1e2", " 12", "12\n", "https://evil.test", "/admin", "9007199254740992"]) {
    assert.equal(readSharedPostId(invalid), null);
  }
});

test("a login handoff is consumed once after the authenticated stack is ready", () => {
  const pending = { current: { postId: "12", sessionGeneration: 4 } };
  assert.equal(takeLoginContinuation(pending, 4, false), null);
  assert.deepEqual(pending.current, { postId: "12", sessionGeneration: 4 });
  assert.deepEqual(takeLoginContinuation(pending, 4, true), { postId: "12", sessionGeneration: 4 });
  assert.equal(takeLoginContinuation(pending, 4, true), null);
});

test("ordinary login is also a one-time handoff after the new stack is ready", () => {
  const pending = { current: { postId: null, sessionGeneration: 4 } };
  assert.equal(takeLoginContinuation(pending, 4, false), null);
  assert.deepEqual(takeLoginContinuation(pending, 4, true), { postId: null, sessionGeneration: 4 });
  assert.equal(takeLoginContinuation(pending, 4, true), null);
});

test("later sessions cannot inherit an unconsumed login handoff", () => {
  const pending = { current: { postId: "12", sessionGeneration: 4 } };
  assert.equal(takeLoginContinuation(pending, 6, true), null);
  assert.equal(pending.current, null);
});
