import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { runInNewContext } from "node:vm";
import test from "node:test";
import ts from "typescript";

import { createPrivacyConsentScreenDocument, resolvePrivacyPolicyMetadata } from "../utils/privacyPolicy";

type Element = { type: string; props: Record<string, unknown>; children: unknown[] };

function renderComponent(path: string, scope: Record<string, unknown>): Element {
  const source = ts.createSourceFile(path, readFileSync(path, "utf8"), ts.ScriptTarget.Latest, true, ts.ScriptKind.TSX);
  const component = source.statements.find(ts.isFunctionDeclaration);
  assert.ok(component);
  const code = ts.transpileModule(`(${component.getText(source).replace("export default ", "")})`, {
    compilerOptions: { target: ts.ScriptTarget.ES2022, jsx: ts.JsxEmit.React, jsxFactory: "element" },
  }).outputText;
  const render = runInNewContext(code, {
    element: (type: string, props: Record<string, unknown>, ...children: unknown[]) => ({ type, props, children }),
    ...scope,
  });
  return render();
}

test("개인정보 처리방침은 공개된 본문과 일치하는 버전의 동의일만 보여준다", () => {
  const consentDate = "2026-11-30T10:00:00Z";
  const render = (version: string, body: string | null = "현재 적용된 처리방침") => renderComponent("app/legal/privacy.tsx", {
    LegalDocumentScreen: "LegalDocumentScreen",
    createPrivacyConsentScreenDocument,
    useLoadErrorOverlay: () => undefined,
    useRegistrationOptionsQuery: () => ({
      data: { data: { privacy_policy: { version: "v2", body } } },
    }),
    useMeQuery: () => ({ data: { data: { privacy_policy_version: version, privacy_consented_at: consentDate } } }),
    useUserStore: (select: (state: { isAuthenticated: boolean }) => boolean) => select({ isAuthenticated: true }),
  });

  const older = render("v1");
  assert.equal((older.props.sections as { body: string }[])[0].body, "현재 적용된 처리방침");
  assert.equal(older.props.consentDate, undefined);
  assert.equal(render("v2").props.consentDate, consentDate);
  assert.equal(render("v1", null).props.consentDate, undefined);
});

test("공개 정책 조회에 실패하면 내장 본문 대신 재시도 동작을 보여준다", () => {
  let retries = 0;
  const screen = renderComponent("app/legal/privacy.tsx", {
    LegalDocumentScreen: "LegalDocumentScreen",
    LoadErrorState: "LoadErrorState",
    createPrivacyConsentScreenDocument,
    useLoadErrorOverlay: () => undefined,
    useRegistrationOptionsQuery: () => ({ isError: true, error: new Error("disconnected"), refetch: () => { retries++; } }),
    useMeQuery: () => ({}),
    useUserStore: () => false,
  });

  assert.equal((screen.props.sections as unknown[]).length, 0);
  const footer = screen.props.footer as Element;
  assert.equal(footer.type, "LoadErrorState");
  (footer.props.onRetry as () => void)();
  assert.equal(retries, 1);
});

test("처리방침을 업로드해도 이용약관의 별도 버전은 바뀌지 않는다", () => {
  const render = (body: string | null) => renderComponent("app/legal/terms.tsx", {
    LegalDocumentScreen: "LegalDocumentScreen",
    resolvePrivacyPolicyMetadata,
    TERMS_OF_SERVICE_SECTIONS: [],
    useRegistrationOptionsQuery: () => ({
      data: { data: { privacy_policy: { version: "privacy-v2", effective_at: "2026-12-07T00:00:00Z", body } } },
    }),
  });

  assert.equal(render(null).props.version, "privacy-v2");
  assert.equal(render("게시된 처리방침").props.version, resolvePrivacyPolicyMetadata().version);
});

test("계정 동의 화면은 미기록, 기존 메타데이터, 게시된 본문을 구분한다", () => {
  const renderSheet = (accepted: { body: string | null } | null) => {
    const screen = renderComponent("app/(tabs)/(home,notices,community,participation,council)/settings/account.tsx", {
      useSafeAreaInsets: () => ({ top: 0 }),
      useState: () => [true, () => undefined],
      useConsentedPrivacyPolicyQuery: () => ({ data: { data: accepted } }),
      styles: {}, COLORS: {},
      View: "View", Text: "Text", Pressable: "Pressable", ScrollView: "ScrollView", Ionicons: "Ionicons",
      BackIcon: "BackIcon", PrivacyConsentSheet: "PrivacyConsentSheet", backToMyPage: () => undefined,
    });
    return (screen.children as Element[]).find((element) => element.type === "PrivacyConsentSheet")!.props;
  };

  const absent = renderSheet(null);
  assert.deepEqual(Array.from((absent.contentStatus as Element).children), ["저장된 개인정보 처리방침 동의 기록이 없습니다."]);
  assert.equal(absent.body, undefined);

  const legacy = renderSheet({ body: null });
  assert.match(String(legacy.notice), /동의 이력만 저장되어 있어/);
  assert.equal(legacy.contentStatus, undefined);

  const uploaded = renderSheet({ body: "가입 당시 문서" });
  assert.equal(uploaded.body, "가입 당시 문서");
  assert.equal(uploaded.notice, undefined);
});
