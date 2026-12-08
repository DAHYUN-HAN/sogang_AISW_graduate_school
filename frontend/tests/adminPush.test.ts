import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { runInNewContext } from "node:vm";
import test from "node:test";
import ts from "typescript";
import { adminPushRecipientId, adminPushRecipientPath, adminSectionFromPath, adminSectionPath, resolveAdminSection } from "../utils/adminNavigation";
import { appendPushPolicyRecipient, createPushRequestId, pushPolicyInput, manualPushDraftKey, prepareManualPush, preparePushDateRange, pushRecipientLabel, pushStatusLabel } from "../utils/adminPush";

test("the app-push sidebar links to the web admin route", () => {
  assert.equal(adminSectionPath("appPush"), "/admin/app-push");
  assert.equal(adminSectionFromPath("/admin/app-push/"), "appPush");
  assert.equal(resolveAdminSection("/admin", "appPush", "ios"), "dashboard");
  assert.match(readFileSync("app/admin/app-push.tsx", "utf8"), /Platform\.OS.*web/);
});

test("active members open the canonical push policy route without account updates", () => {
  assert.equal(adminPushRecipientPath(42), "/admin/app-push?recipientId=42");
  assert.equal(adminPushRecipientId("42"), 42);
  assert.equal(adminPushRecipientId("0042"), undefined);
  assert.equal(adminPushRecipientId("1.4"), undefined);
  assert.equal(adminPushRecipientId("2e2"), undefined);
  assert.equal(adminPushRecipientId("0"), undefined);
  assert.match(readFileSync("components/admin/pages/AdminAccountsPage.tsx", "utf8"),
    /item\.is_active\s*&&[\s\S]*앱 푸시 수신 대상 지정[\s\S]*router\.push\(adminPushRecipientPath\(item\.id\)/);
});

test("adding a member preserves explicit recipients and only changes the policy draft", () => {
  const adminPolicy = pushPolicyInput({
    event_type: "mutual_aid_intake", enabled: true, audience: "selected_admins", admin_ids: [7, 2], revision: 5,
  });
  assert.deepEqual(appendPushPolicyRecipient(adminPolicy, 42), {
    enabled: true, audience: "selected_members", recipient_ids: [7, 2, 42], revision: 5,
  });
  assert.deepEqual(adminPolicy.recipient_ids, [7, 2]);
  assert.equal(appendPushPolicyRecipient(adminPolicy, 7), null);
  assert.deepEqual(appendPushPolicyRecipient({
    enabled: false, audience: "active_admins", recipient_ids: [], revision: 3,
  }, 42), { enabled: false, audience: "selected_members", recipient_ids: [42], revision: 3 });
  assert.equal(appendPushPolicyRecipient({ enabled: true, audience: "author", recipient_ids: [], revision: 3 }, 42), null);
  assert.deepEqual(pushPolicyInput({
    event_type: "suggestion_intake", enabled: true, audience: "selected_members", recipient_ids: [42], admin_ids: [7], revision: 2,
  }).recipient_ids, [42]);
});

test("manual review submits exactly the validated message and audience", () => {
  assert.deepEqual(prepareManualPush(" 제목 ", " 본문 ", "selected", [9, 3, 9]), {
    title: "제목", body: "본문", audience: "selected", user_ids: [3, 9],
  });
  assert.deepEqual(prepareManualPush("제목", "본문", "all_active", [9]), {
    title: "제목", body: "본문", audience: "all_active", user_ids: [],
  });
  assert.equal(prepareManualPush("제목", "본문", "selected", []), null);
  assert.equal(prepareManualPush("가".repeat(81), "본문", "all_active", []), null);
  assert.equal(prepareManualPush("제목", "가".repeat(241), "all_active", []), null);
  assert.equal(prepareManualPush("제목", "본문", "selected", Array.from({ length: 501 }, (_, index) => index + 1)), null);
});

test("history periods accept exact KST calendar dates and reject inverted ranges", () => {
  assert.deepEqual(preparePushDateRange("", "2026-12-03"), { from_date: undefined, to_date: "2026-12-03" });
  assert.equal(preparePushDateRange("2026-02-30", ""), null);
  assert.equal(preparePushDateRange("2026-12-03", "2026-12-02"), null);
});

test("each manual delivery uses a valid UUID", () => {
  const id = createPushRequestId();
  assert.match(id, /^[a-f0-9]{8}-[a-f0-9]{4}-4[a-f0-9]{3}-[89ab][a-f0-9]{3}-[a-f0-9]{12}$/i);
  assert.notEqual(createPushRequestId(), id);
});

test("anonymous suggestion result history hides recipient identity", () => {
  assert.equal(pushRecipientLabel("suggestion_result", "등록된 닉네임", "이용자ID"), "익명 제출자");
  assert.equal(pushRecipientLabel("suggestion_intake", "관리자", "관리자ID"), "관리자");
});

test("delivery status avoids reporting a provider ticket as device receipt", () => {
  assert.equal(pushStatusLabel("sent"), "Expo 접수");
  assert.equal(pushStatusLabel("delivered"), "푸시 서비스 전달");
  assert.equal(pushStatusLabel("unknown"), "결과 미확인");
});

function executeHandler(file: string, name: string, context: Record<string, unknown>) {
  const source = ts.createSourceFile(file, readFileSync(file, "utf8"), ts.ScriptTarget.Latest, true, ts.ScriptKind.TSX);
  let handler: ts.ArrowFunction | undefined;
  const visit = (node: ts.Node) => {
    if (handler) return;
    if (ts.isVariableDeclaration(node) && node.name.getText(source) === name && node.initializer && ts.isArrowFunction(node.initializer)) {
      handler = node.initializer;
      return;
    }
    ts.forEachChild(node, visit);
  };
  visit(source);
  assert.ok(handler, name);
  const code = ts.transpileModule(`(${handler.getText(source)})()`, { compilerOptions: { target: ts.ScriptTarget.ES2022 } }).outputText;
  return runInNewContext(code, context);
}

test("assignment action only edits a draft before the explicit policy save", () => {
  const edits: unknown[] = [];
  const form = { enabled: true, audience: "active_admins", recipient_ids: [], revision: 2 };
  executeHandler("components/admin/pages/AdminPushPage.tsx", "addRecipientToDraft", {
    form,
    recipient: { id: 42, role: "user" },
    appendPushPolicyRecipient,
    edit: (draft: unknown) => edits.push(draft),
  });
  assert.deepEqual(edits, [{ enabled: true, audience: "selected_members", recipient_ids: [42], revision: 2 }]);
  assert.equal(form.audience, "active_admins");
});

type RenderedElement = { type: string; props: Record<string, unknown>; children: unknown[] };

function renderPushComponent(file: string, name: string, props: object, context: object) {
  const source = ts.createSourceFile(file, readFileSync(file, "utf8"), ts.ScriptTarget.Latest, true, ts.ScriptKind.TSX);
  const component = source.statements.find((node) => ts.isFunctionDeclaration(node) && node.name?.text === name);
  assert.ok(component, name);
  const code = ts.transpileModule(`(${component.getText(source).replace(/^export /, "")})(props)`, {
    compilerOptions: { target: ts.ScriptTarget.ES2022, jsx: ts.JsxEmit.React, jsxFactory: "element", jsxFragmentFactory: "Fragment" },
  }).outputText;
  return runInNewContext(code, {
    props,
    Fragment: "Fragment",
    useState: (initial: unknown) => [initial, () => {}],
    element: (type: string, props: object, ...children: unknown[]) => ({ type, props, children }),
    ...context,
  });
}

function elementsOfType(node: unknown, type: string): RenderedElement[] {
  if (Array.isArray(node)) return node.flatMap((child) => elementsOfType(child, type));
  if (!node || typeof node !== "object" || !("children" in node)) return [];
  const element = node as RenderedElement;
  return element.type === type ? [element] : elementsOfType(element.children, type);
}

test("an off-page saved push recipient renders their nickname and is removed by member ID", () => {
  const policy = {
    event_type: "mutual_aid_intake", enabled: true, audience: "selected_members", revision: 8,
    recipient_ids: [42, 77], recipients: [{ id: 77, nickname: "동명이인" }, { id: 42, nickname: "동명이인" }],
  };
  const common = { ActionButton: "ActionButton", Chip: "Chip", Text: "Text", View: "View" };
  const editor = renderPushComponent("components/admin/pages/AdminPushPage.tsx", "PushPolicyEditor", { policy }, {
    ...common, Panel: "Panel", Switch: "Switch", PushAudiencePicker: "PushAudiencePicker", styles: {},
    PUSH_EVENT_LABELS: { mutual_aid_intake: "상조회 접수" }, PUSH_SELECTED_MAX: 500,
    pushPolicyInput,
    intakeAudiences: [["selected_members", "선택한 회원"]], isExplicitPushAudience: () => true,
    useQueryClient: () => ({}), useMutation: () => ({ isPending: false }),
  });
  const [picker] = elementsOfType(editor, "PushAudiencePicker");
  assert.ok(picker);
  const changes: number[][] = [];
  const rendered = renderPushComponent("components/admin/AdminPushControls.tsx", "PushAudiencePicker", {
    ...picker.props, namedRecipient: { id: 42, nickname: "이전 이름" },
    onChange: (ids: number[]) => changes.push(ids),
  }, {
    ...common, TextInput: "TextInput", Pressable: "Pressable", PushPager: "PushPager", pushAdminStyles: {},
    useDeferredValue: (value: unknown) => value,
    useQuery: () => ({ data: { data: [{ id: 9, nickname: "현재 페이지 회원", username: "member9", role: "user" }] } }),
  });
  const chips = elementsOfType(rendered, "Chip");
  assert.deepEqual(chips.map(({ props }) => [props.key, props.label]), [[42, "동명이인 ×"], [77, "동명이인 ×"]]);
  const remove = chips[0].props.onPress;
  assert.equal(typeof remove, "function");
  (remove as () => void)();
  assert.deepEqual(changes.map((ids) => [...ids]), [[77]]);
});

test("reviewing multiple manual drafts sends nothing and keeps each prior request ID", () => {
  const priorReviews = { current: new Map() };
  const previews: unknown[] = [];
  let created = 0;
  const original = prepareManualPush("제목", "본문", "selected", [2, 1]);
  const context = {
    input: original, priorReviews, manualPushDraftKey,
    createPushRequestId: () => `request-${++created}`,
    setPreview: (value: unknown) => previews.push(value),
    setReceipt: () => {},
    setErrorMessage: () => {},
  };
  // No network object is supplied to this callback. Confirm is a separate UI action.
  executeHandler("components/admin/pages/AdminPushPage.tsx", "openPreview", context);
  context.input = prepareManualPush("다른 제목", "본문", "all_active", []);
  executeHandler("components/admin/pages/AdminPushPage.tsx", "openPreview", context);
  context.input = original;
  executeHandler("components/admin/pages/AdminPushPage.tsx", "openPreview", context);
  assert.equal(created, 2);
  assert.equal(previews.length, 3);
  assert.equal(previews[0], previews[2]);
  assert.match(readFileSync("components/admin/pages/AdminPushPage.tsx", "utf8"), /확인하고 발송[\s\S]*send\.mutate\(preview\)/);
});

test("a case conflict sends the opened revision and keeps the operator's draft", async () => {
  const errors: string[] = [];
  const payloads: unknown[] = [];
  const conflict = new Error("conflict");
  const context = {
    saving: false, conflict: false, reloading: false, ready: true, data: {}, revision: 17,
    item: { kind: "suggestion", id: 41 },
    reply: "작성 중인 답변",
    postApi: {
      updateSuggestion: async (id: number, payload: unknown) => {
        payloads.push([id, payload]);
        throw conflict;
      },
    },
    apiErrorCode: (error: unknown) => error === conflict ? "CASE_CONFLICT" : undefined,
    setSaving: () => {},
    setNotice: (message: string) => errors.push(message),
    setConflict: (blocked: boolean) => assert.equal(blocked, true),
  };
  // Draft setters are intentionally absent. Conflict handling must leave the draft in place.
  await executeHandler("components/admin/AdminRequestPanel.tsx", "save", context);
  assert.deepEqual(JSON.parse(JSON.stringify(payloads)), [[41, {
    status: "answered", admin_reply: "작성 중인 답변", expected_revision: 17,
  }]]);
  assert.match(errors.at(-1) ?? "", /현재 입력은 유지됩니다/);
});
