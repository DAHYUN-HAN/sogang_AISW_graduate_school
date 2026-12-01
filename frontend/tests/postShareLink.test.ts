import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import test from "node:test";
import { runInNewContext } from "node:vm";
import ts from "typescript";

import { postShareLink } from "../utils/postShareLink";
import { TOAST_ERROR_MESSAGES, TOAST_SUCCESS_MESSAGES } from "../utils/toast";

const post = { id: 42, board_id: 5, status: "published" };
const board = { id: 5, read_permission: "user", is_active: true };

test("published member-readable posts use the clean production URL", () => {
  const detail = { ...post, metadata: { proof_url: "https://example.org/private" } };

  assert.equal(postShareLink(detail, board), "https://www.aisw-campus.com/share/post/42");
  assert.equal(postShareLink(detail, { ...board, read_permission: "guest" }), "https://www.aisw-campus.com/share/post/42");
  assert.equal(postShareLink({ ...post, id: Number.MAX_SAFE_INTEGER }, board), "https://www.aisw-campus.com/share/post/9007199254740991");
});

test("posts without a positive safe integer ID have no share link", () => {
  for (const id of [0, -1, 1.5, Number.NaN, Number.POSITIVE_INFINITY, Number.MAX_SAFE_INTEGER + 1]) {
    assert.equal(postShareLink({ ...post, id }, board), null);
  }
});

test("unpublished posts and boards peers cannot read have no share link", () => {
  assert.equal(postShareLink({ ...post, status: "draft" }, board), null);
  assert.equal(postShareLink({ ...post, status: "hidden" }, board), null);
  assert.equal(postShareLink(post, { ...board, read_permission: "admin" }), null);
  assert.equal(postShareLink(post, { ...board, is_active: false }), null);
  assert.equal(postShareLink(post, { ...board, id: 6 }), null);
  assert.equal(postShareLink(post), null);
});

const detailSource = ts.createSourceFile(
  "postDetail.tsx",
  readFileSync("app/(tabs)/(home,notices,community,participation,council)/board/post/[postId].tsx", "utf8"),
  ts.ScriptTarget.Latest,
  true,
  ts.ScriptKind.TSX,
);

function copyActionHarness(
  setStringAsync: (value: string) => Promise<boolean>,
  web?: { writeText?: (value: string) => Promise<void> },
) {
  let initializer: ts.Expression | undefined;
  function findCopyAction(node: ts.Node) {
    if (ts.isVariableDeclaration(node) && node.name.getText(detailSource) === "handleCopyPostLink") {
      initializer = node.initializer;
    }
    ts.forEachChild(node, findCopyAction);
  }
  findCopyAction(detailSource);
  assert.ok(initializer, "Post detail must have a link copy action");

  const events: string[] = [];
  const actionCode = ts.transpileModule(`(${initializer.getText(detailSource)})`, {
    compilerOptions: { target: ts.ScriptTarget.ES2022 },
  }).outputText;
  const writeText = web?.writeText;
  const copy = runInNewContext(actionCode, {
    Clipboard: {
      setStringAsync(url: string) {
        events.push(url);
        return setStringAsync(url);
      },
    },
    Platform: { OS: web ? "web" : "android" },
    navigator: writeText ? {
      clipboard: {
        writeText(url: string) {
          events.push(`web:${url}`);
          return writeText(url);
        },
      },
    } : {},
    setShowPostMenu: (show: boolean) => events.push(show ? "opened" : "closed"),
    showToast: (_message: string, variant = "error") => events.push(variant),
    TOAST_ERROR_MESSAGES,
    TOAST_SUCCESS_MESSAGES,
  }) as (url: string) => Promise<void>;

  return { events, copy };
}

test("the copy action dismisses More and confirms a single exact clipboard write", async () => {
  const { events, copy } = copyActionHarness(async () => true);
  const url = "https://www.aisw-campus.com/share/post/42";

  await copy(url);
  assert.deepEqual(events, ["closed", url, "success"]);
});

test("the copy action uses error feedback when the clipboard returns false or rejects", async () => {
  const url = "https://www.aisw-campus.com/share/post/42";
  const unavailable = copyActionHarness(async () => false);
  const rejected = copyActionHarness(async () => { throw new Error("clipboard unavailable"); });

  await unavailable.copy(url);
  await rejected.copy(url);
  assert.deepEqual(unavailable.events, ["closed", url, "error"]);
  assert.deepEqual(rejected.events, ["closed", url, "error"]);
});

test("the web copy action confirms the browser's exact clipboard write", async () => {
  const { events, copy } = copyActionHarness(async () => true, { writeText: async () => {} });
  const url = "https://www.aisw-campus.com/share/post/42";

  await copy(url);
  assert.deepEqual(events, ["closed", `web:${url}`, "success"]);
});

test("an unavailable or denied browser clipboard never produces a success toast", async () => {
  const url = "https://www.aisw-campus.com/share/post/42";
  const unavailable = copyActionHarness(async () => true, {});
  const denied = copyActionHarness(async () => true, {
    writeText: async () => { throw new Error("clipboard denied"); },
  });

  await unavailable.copy(url);
  await denied.copy(url);
  assert.deepEqual(unavailable.events, ["closed", "error"]);
  assert.deepEqual(denied.events, ["closed", `web:${url}`, "error"]);
});
