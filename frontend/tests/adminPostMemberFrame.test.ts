import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import test from "node:test";
import { isValidElement, type ReactElement } from "react";
import * as jsxRuntime from "react/jsx-runtime";
import ts from "typescript";

const route = "app/admin/boards/post/[postId]/index.tsx";
const PostDetail = () => null;
const AdminPostRouteState = () => null;

test("admin post titles open the member preview and the row menu provides editing", () => {
  const table = readFileSync("components/admin/AdminBoardPostsTable.tsx", "utf8");
  assert.match(table, /<Pressable accessibilityRole="link" onPress=\{\(\) => preview\(post\)\}>\s*<Text[^>]*>\{post\.title\}<\/Text>/);
  assert.match(table, /link\("수정", \(\) => edit\(post\)\)/);
});

function loadComponent(path: string, requireModule: (name: string) => unknown) {
  const compiled = ts.transpileModule(readFileSync(path, "utf8"), {
    compilerOptions: {
      jsx: ts.JsxEmit.ReactJSX,
      module: ts.ModuleKind.CommonJS,
      target: ts.ScriptTarget.ES2022,
    },
  }).outputText;
  const output = {} as { default: (props?: ReactElement["props"]) => unknown };
  new Function("exports", "require", compiled)(output, (name: string) => (
    name === "react/jsx-runtime" ? jsxRuntime : requireModule(name)
  ));
  return output.default;
}

function routeTree(platform: string, AppWebFrame: ReturnType<typeof loadComponent>, visible = true) {
  return loadComponent(route, (name) => {
    if (name === "expo-router") return { useLocalSearchParams: () => ({ postId: "42" }) };
    if (name === "@tanstack/react-query") return {
      useQuery: () => ({ data: { data: visible ? [{ id: 42 }] : [] }, refetch: () => undefined }),
    };
    if (name === "react-native") return { Platform: { OS: platform } };
    if (name.endsWith("/board/post/[postId]")) return { default: PostDetail };
    if (name.endsWith("/AppWebFrame")) return { default: AppWebFrame };
    if (name.endsWith("/AdminPostRouteState")) return { default: AdminPostRouteState };
    if (name.endsWith("/services/api")) return { postApi: {} };
    throw new Error(`Unexpected import ${name}`);
  })();
}

test("the admin web post route displays the same detail inside a centered 405px member frame", () => {
  const AppWebFrame = loadComponent("components/AppWebFrame.tsx", (name) => {
    if (name === "react-native") return { View: "View", StyleSheet: { create: (value: unknown) => value } };
    throw new Error(`Unexpected import ${name}`);
  });
  const screen = routeTree("web", AppWebFrame);
  assert.ok(isValidElement<{ children: ReactElement<{ showActivityBankAccount?: boolean }>; testID: string }>(screen));
  assert.equal(screen.type, AppWebFrame);
  assert.equal(screen.props.children.type, PostDetail);
  assert.equal(screen.props.children.props.showActivityBankAccount, true);
  assert.equal(screen.props.testID, "admin-post-member-frame");

  const viewport = AppWebFrame(screen.props);
  assert.ok(isValidElement<{ children: ReactElement<{ style: object[] }>; style: object[] }>(viewport));
  assert.equal(Object.assign({}, ...viewport.props.style).alignItems, "center");
  const frame = Object.assign({}, ...viewport.props.children.props.style);
  assert.equal(frame.maxWidth, 405);
  assert.equal(frame.width, "100%");
});

test("the admin native route displays the existing post detail directly", () => {
  const screen = routeTree("android", () => null);
  assert.ok(isValidElement<{ showActivityBankAccount?: boolean }>(screen));
  assert.equal(screen.type, PostDetail);
  assert.equal(screen.props.showActivityBankAccount, undefined);
});

test("the admin web preview stays hidden when the administrative lookup excludes its post", () => {
  const screen = routeTree("web", () => null, false);
  assert.ok(isValidElement(screen));
  assert.equal(screen.type, AdminPostRouteState);
});

test("the admin web edit route uses the member frame for posts and keeps the dedicated notice editor", () => {
  const PostEdit = () => null;
  const Frame = () => null;
  const Redirect = () => null;
  const route = (boardType: string) => loadComponent("app/admin/boards/post/[postId]/edit.tsx", (name) => {
    if (name === "expo-router") return { Redirect, useLocalSearchParams: () => ({ postId: "51" }) };
    if (name === "react-native") return { Platform: { OS: "web" } };
    if (name.endsWith("/usePosts")) return { usePostDetail: () => ({ data: { data: { id: 51, board_id: 9 } } }) };
    if (name.endsWith("/AdminWorkspace")) return { useAdminWorkspace: () => ({ boards: [{ id: 9, board_type: boardType }], boardsQuery: {} }) };
    if (name.endsWith("/AdminPostRouteState")) return { default: () => null };
    if (name.endsWith("/AppWebFrame")) return { default: Frame };
    if (name.endsWith("/board/post/create")) return { default: PostEdit };
    throw new Error(`Unexpected import ${name}`);
  })();
  const discussion = route("discussion");
  assert.ok(isValidElement<{ children: ReactElement; testID: string }>(discussion));
  assert.equal(discussion.type, Frame);
  assert.equal(discussion.props.testID, "admin-post-edit-frame");
  assert.equal(discussion.props.children.type, PostEdit);

  const notice = route("notice");
  assert.ok(isValidElement<{ href: object }>(notice));
  assert.equal(notice.type, Redirect);
  assert.deepEqual(notice.props.href, { pathname: "/admin/boards", params: { editNoticeId: "51" } });
});
