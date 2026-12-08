import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import test from "node:test";
import { isValidElement, type ReactElement } from "react";
import * as jsxRuntime from "react/jsx-runtime";
import ts from "typescript";

const route = "app/admin/boards/post/[postId]/index.tsx";
const PostDetail = () => null;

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

function routeTree(platform: string, AppWebFrame: ReturnType<typeof loadComponent>) {
  return loadComponent(route, (name) => {
    if (name === "react-native") return { Platform: { OS: platform } };
    if (name.endsWith("/board/post/[postId]")) return { default: PostDetail };
    if (name.endsWith("/AppWebFrame")) return { default: AppWebFrame };
    throw new Error(`Unexpected import ${name}`);
  })();
}

test("the admin web post route displays the same detail inside a centered 405px member frame", () => {
  const AppWebFrame = loadComponent("components/AppWebFrame.tsx", (name) => {
    if (name === "react-native") return { View: "View", StyleSheet: { create: (value: unknown) => value } };
    throw new Error(`Unexpected import ${name}`);
  });
  const screen = routeTree("web", AppWebFrame);
  assert.ok(isValidElement<{ children: ReactElement; testID: string }>(screen));
  assert.equal(screen.type, AppWebFrame);
  assert.equal(screen.props.children.type, PostDetail);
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
  assert.ok(isValidElement(screen));
  assert.equal(screen.type, PostDetail);
});
