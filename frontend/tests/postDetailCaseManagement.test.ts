import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import test from "node:test";
import { runInNewContext } from "node:vm";
import ts from "typescript";

import { isAdminUser } from "../utils/permissions";

const source = ts.createSourceFile("postDetail.tsx", readFileSync(
  "app/(tabs)/(home,notices,community,participation,council)/board/post/[postId].tsx", "utf8",
), ts.ScriptTarget.Latest, true, ts.ScriptKind.TSX);

const declarations: string[] = [];
const conditions = new Map<string, string>();
const labels = ["답변 저장", "상태 저장", "최신 상태 불러오기", "원우회 답변", "반려 사유</Text>"];

function readControls(node: ts.Node) {
  if (ts.isVariableDeclaration(node) && ["adminWorkspace", "isAdmin", "canManageCase"].includes(node.name.getText())) {
    declarations.push(`const ${node.getText()};`);
  }
  if (ts.isConditionalExpression(node)) {
    const content = node.whenTrue.getText();
    for (const label of labels) {
      if (!conditions.has(label) && content.includes(label)) conditions.set(label, node.condition.getText());
    }
  }
  ts.forEachChild(node, readControls);
}
readControls(source);

function isVisible(label: string, platform: string, pathname: string, role = "admin"): boolean {
  const condition = conditions.get(label);
  assert.ok(condition, `Missing control ${label}`);
  return runInNewContext(`${declarations.join("\n")}\nBoolean(${condition})`, {
    adminPathname: pathname,
    Platform: { OS: platform },
    isAdminUser,
    currentUser: { role },
    caseConflict: true,
    post: { suggestion: { admin_reply: "등록된 답변" }, mutual_aid: { rejection_reason: "등록된 사유" } },
  });
}

const adminPost = "/admin/boards/post/42";
const memberPost = "/board/post/42";

test("case save and conflict controls are only available to admins in the web workspace", () => {
  for (const label of ["답변 저장", "상태 저장", "최신 상태 불러오기"]) {
    assert.equal(isVisible(label, "web", adminPost), true, label);
    assert.equal(isVisible(label, "web", memberPost), false, label);
    assert.equal(isVisible(label, "web", adminPost, "user"), false, label);
    for (const platform of ["android", "ios"]) {
      assert.equal(isVisible(label, platform, adminPost), false, `${platform} ${label}`);
      assert.equal(isVisible(label, platform, memberPost), false, `${platform} ${label}`);
    }
  }
});

test("the member detail keeps displaying the official reply and rejection reason", () => {
  for (const platform of ["web", "android", "ios"]) {
    for (const role of ["admin", "user"]) {
      assert.equal(isVisible("원우회 답변", platform, memberPost, role), true);
      assert.equal(isVisible("반려 사유</Text>", platform, memberPost, role), true);
    }
  }
});
