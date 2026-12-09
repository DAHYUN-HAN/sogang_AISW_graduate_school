import assert from "node:assert/strict";
import { existsSync, readFileSync } from "node:fs";
import test from "node:test";
import { URL } from "node:url";
import { QueryClient } from "@tanstack/react-query";
import React, { isValidElement, type ReactElement, type ReactNode } from "react";
import * as jsxRuntime from "react/jsx-runtime";
import ts from "typescript";
import { adminActivityCertificationBankAccount } from "../utils/adminContentManagement";
import { assertUploadSize, inferDocumentContentType } from "../utils/documentFiles";

type Element = ReactElement<Record<string, unknown>>;
const current = { id: 41, board_id: 9, title: "동아리 안내", thumbnail_media_id: 5, thumbnail_url: "/old.png" };
const replacement = { id: 8, url: "/new.png" };

function find(node: ReactNode, predicate: (element: Element) => boolean): Element | undefined {
  if (Array.isArray(node)) {
    for (const child of node) {
      const match = find(child, predicate);
      if (match) return match;
    }
  }
  if (!isValidElement(node)) return undefined;
  const element = node as Element;
  return predicate(element) ? element : find(element.props.children as ReactNode, predicate);
}

function loadModule<Exports>(relativePath: string, dependencies: Record<string, unknown>): Exports {
  const path = new URL(relativePath, import.meta.url);
  assert.ok(existsSync(path), `${relativePath} is required for the club image dialog`);
  const source = ts.transpileModule(readFileSync(path, "utf8"), {
    compilerOptions: { jsx: ts.JsxEmit.ReactJSX, module: ts.ModuleKind.CommonJS, target: ts.ScriptTarget.ES2022 },
  }).outputText;
  const module = { exports: {} as Exports };
  new Function("module", "exports", "require", source)(module, module.exports, (name: string) => {
    assert.ok(name in dependencies, `unexpected dependency ${name}`);
    return dependencies[name];
  });
  return module.exports;
}

test("the activity-certification board table displays the selectable account only in its own board", () => {
  const certification = { id: 9, slug: "club-activity", board_type: "activity_certification" };
  const guide = { id: 10, slug: "activity-guide", board_type: "post" };
  const post = { ...current, created_at: "2026-12-08T09:00:00Z", metadata: { bank_account: "서강은행 123-456" } };
  const { default: BoardPostsTable } = loadModule<{ default: (props: object) => ReactNode }>(
    "../components/admin/AdminBoardPostsTable.tsx", {
      "react/jsx-runtime": jsxRuntime,
      react: { useEffect: () => {}, useState: (value: unknown) => [value, () => {}] },
      "react-native": { Pressable: "Pressable", View: "View", StyleSheet: { create: (styles: unknown) => styles } },
      "@expo/vector-icons": { Ionicons: "Ionicons" }, "../AppTypography": { AppText: "Text" }, "../MediaImage": {},
      "@tanstack/react-query": { useQuery: () => ({ data: { data: [post] } }) },
      "expo-router": { useRouter: () => ({}) }, "../../services/api": {}, "../../stores/userStore": { useUserStore: () => 1 },
      "../../utils/noticeFeed": {}, "../../utils/adminBoardTree": { adminBoardTag: () => "활동 인증" },
      "../../utils/adminNavigation": {}, "../../utils/adminContentManagement": { adminActivityCertificationBankAccount },
      "./AdminControls": { ActionButton: "ActionButton", Field: "Field", COLORS: {} },
      "./AdminWorkspace": { useAdminWorkspace: () => ({}) }, "./AdminTable": { default: "Table" },
      "./AdminBoardContentPanel": { AdminBoardContentQueryState: "ContentState" },
      "./AdminClubRepresentativeImageDialog": { adminBoardPostsTableQueryKey: [] },
    },
  );
  const table = (boardIds: number[] | null) => {
    const element = find(BoardPostsTable({ boards: [certification, guide], boardIds }), ({ type }) => type === "Table");
    assert.ok(element);
    return element.props as { columns: { label: string }[]; rows: { cells: ReactNode }[] };
  };
  assert.ok(table([9]).columns.some(({ label }) => label === "계좌번호"));
  assert.ok(find(table([9]).rows[0].cells, ({ props }) => props.selectable === true && props.children === post.metadata.bank_account));
  for (const boardIds of [null, [9, 10], [10]]) {
    assert.ok(table(boardIds).columns.every(({ label }) => label !== "계좌번호"));
    assert.equal(find(table(boardIds).rows[0].cells, ({ props }) => props.children === post.metadata.bank_account), undefined);
  }
});

function dialogHarness(selectedFile?: File) {
  const queryClient = new QueryClient();
  const queryKey = ["admin-posts", "board-console", { page: 1 }];
  queryClient.setQueryData(queryKey, { status: "success", data: [current] });
  queryClient.setQueryData(["post", current.id, "edit"], { data: current });
  const slots: unknown[] = [];
  const mediaWrites: unknown[] = [];
  const postWrites: unknown[] = [];
  const state = { generation: 1, postWriteFails: false, closed: 0, switchOnUpload: false,
    memberInvalidation: Promise.resolve() };
  let index = 0;
  const host = (name: string) => name;
  const modules: Record<string, unknown> = {
    "react/jsx-runtime": { jsx: React.createElement, jsxs: React.createElement },
    react: {
      useState(initial: unknown) {
        const slot = index++;
        if (!(slot in slots)) slots[slot] = initial;
        return [slots[slot], (next: unknown) => {
          slots[slot] = typeof next === "function" ? next(slots[slot]) : next;
        }];
      },
      useRef(initial: unknown) {
        const slot = index++;
        return slots[slot] ?? (slots[slot] = { current: initial });
      },
      useEffect: (effect: () => void) => effect(),
    },
    "@tanstack/react-query": { useQueryClient: () => queryClient },
    "react-native": { Image: host("Image"), Modal: host("Modal"), View: host("View"), StyleSheet: { create: (styles: unknown) => styles } },
    "../AppTypography": { AppText: host("Text") },
    "../MediaImage": { default: host("MediaImage") },
    "./AdminControls": { ActionButton: host("ActionButton"), COLORS: {} },
    "../../hooks/usePosts": { invalidatePostMutationCaches: () => state.memberInvalidation, postMutationCacheTargets: () => ({}) },
    "../../services/api": { postApi: { async replaceRepresentativeImage(postId: number, mediaId: number) {
      postWrites.push([postId, mediaId]);
      if (state.postWriteFails) throw new Error("update failed");
    } } },
    "../../stores/userStore": { useUserStore: { getState: () => ({ sessionGeneration: state.generation, isAuthenticated: true, user: { role: "admin" } }) } },
    "../../utils/documentFiles": { assertUploadSize, inferDocumentContentType },
    "../../utils/mediaPicker": {
      pickContentImage: async () => selectedFile ?? ({ uri: "file:///new.png", name: "new.png", type: "image/png" }),
      async uploadPickedFile(file: unknown) {
        mediaWrites.push(file);
        if (state.switchOnUpload) state.generation += 1;
        return replacement;
      },
    },
  };
  Object.defineProperty(modules, "../../utils/adminRepresentativeImagePreview", {
    get: () => loadModule("../utils/adminRepresentativeImagePreview.web.ts", {
      "heic-to/csp": { heicTo: async () => new Blob(["preview jpeg"], { type: "image/jpeg" }) },
    }),
  });
  const module = loadModule<{ default: (props: Record<string, unknown>) => ReactNode }>(
    "../components/admin/AdminClubRepresentativeImageDialog.tsx", modules,
  );
  const render = () => {
    index = 0;
    return module.default({ post: current, board: { id: 9, slug: "club-promo" }, sessionGeneration: 1,
      onClose: () => { state.closed += 1; } });
  };
  const button = (label: string) => {
    const element = find(render(), ({ props }) => props.label === label);
    assert.ok(element, `${label} button is visible`);
    return element.props;
  };
  const select = () => (button("이미지 선택").onPress as () => Promise<void>)();
  const preview = () => {
    const element = find(render(), ({ type }) => type === "Image");
    assert.ok(element, "the selected local file is rendered by the preview");
    return element.props;
  };
  return { queryClient, queryKey, render, button, select, preview, state, mediaWrites, postWrites };
}

test("choosing and cancelling a club representative image leaves the current thumbnail and sends no mutation", async () => {
  const dialog = dialogHarness();
  assert.equal(dialog.button("저장").disabled, true);
  assert.deepEqual(find(dialog.render(), ({ type }) => type === "MediaImage")?.props.media, { id: 5, url: "/old.png" });
  await dialog.select();
  assert.equal(dialog.button("저장").disabled, true);
  assert.deepEqual(dialog.preview().source, { uri: "file:///new.png" });
  (dialog.preview().onLoad as () => void)();
  assert.equal(dialog.button("저장").disabled, false);
  (dialog.button("취소").onPress as () => void)();
  assert.equal(dialog.state.closed, 1);
  assert.deepEqual(dialog.mediaWrites, []);
  assert.deepEqual(dialog.postWrites, []);
  assert.deepEqual(dialog.queryClient.getQueryData(dialog.queryKey), { status: "success", data: [current] });
});

test("only confirmed image saves upload and apply, and a failed apply leaves the current thumbnail during retry", async () => {
  const dialog = dialogHarness();
  await dialog.select();
  (dialog.preview().onLoad as () => void)();
  dialog.state.postWriteFails = true;
  await (dialog.button("저장").onPress as () => Promise<void>)();
  assert.equal(dialog.state.closed, 0);
  assert.ok(find(dialog.render(), ({ props }) => props.accessibilityRole === "alert"));
  assert.deepEqual(dialog.queryClient.getQueryData(dialog.queryKey), { status: "success", data: [current] });
  dialog.state.postWriteFails = false;
  await (dialog.button("저장").onPress as () => Promise<void>)();
  assert.equal(dialog.state.closed, 1);
  assert.equal(dialog.mediaWrites.length, 1);
  assert.deepEqual(dialog.postWrites, [[41, 8], [41, 8]]);
  assert.deepEqual(dialog.queryClient.getQueryData(dialog.queryKey), {
    status: "success", data: [{ ...current, thumbnail_media_id: 8, thumbnail_url: "/new.png" }],
  });
  assert.equal(dialog.queryClient.getQueryState(["post", current.id, "edit"])?.isInvalidated, true);
});

test("changing sessions during upload prevents representative image writes and cache changes", async () => {
  const dialog = dialogHarness();
  await dialog.select();
  (dialog.preview().onLoad as () => void)();
  dialog.state.switchOnUpload = true;
  await (dialog.button("저장").onPress as () => Promise<void>)();
  assert.deepEqual(dialog.postWrites, []);
  assert.deepEqual(dialog.queryClient.getQueryData(dialog.queryKey), { status: "success", data: [current] });
});

test("a preview that fails to load cannot be saved and a newly selected file must load first", async () => {
  const dialog = dialogHarness();
  await dialog.select();
  const failedPreview = dialog.preview();
  (failedPreview.onError as () => void)();
  assert.equal(dialog.button("저장").disabled, true);
  await (dialog.button("저장").onPress as () => Promise<void>)();
  assert.deepEqual(dialog.mediaWrites, []);
  assert.deepEqual(dialog.postWrites, []);

  await dialog.select();
  (failedPreview.onLoad as () => void)();
  assert.equal(dialog.button("저장").disabled, true);
  (dialog.preview().onLoad as () => void)();
  assert.equal(dialog.button("저장").disabled, false);
});

test("a committed image closes the dialog while related member queries still refresh", async () => {
  const dialog = dialogHarness();
  await dialog.select();
  (dialog.preview().onLoad as () => void)();
  const refresh = Promise.withResolvers<void>();
  dialog.state.memberInvalidation = refresh.promise;

  const saving = (dialog.button("저장").onPress as () => Promise<void>)();
  try {
    await new Promise<void>((resolve) => setImmediate(resolve));
    assert.equal(dialog.state.closed, 1);
    assert.deepEqual(dialog.queryClient.getQueryData(dialog.queryKey), {
      status: "success", data: [{ ...current, thumbnail_media_id: 8, thumbnail_url: "/new.png" }],
    });
  } finally {
    refresh.resolve();
    await saving;
  }
});

test("HEIC preview is converted locally and Save uploads the original selected file", async () => {
  const original = new File(["original image bytes"], "club.heic", { type: "image/heic" });
  const dialog = dialogHarness(original);
  await dialog.select();
  const { uri } = dialog.preview().source as { uri: string };
  try {
    const preview = await fetch(uri);
    assert.equal(preview.headers.get("Content-Type"), "image/jpeg");
    assert.deepEqual(dialog.mediaWrites, []);
    (dialog.preview().onLoad as () => void)();
    await (dialog.button("저장").onPress as () => Promise<void>)();
    assert.equal(dialog.mediaWrites[0], original);
    assert.deepEqual(dialog.postWrites, [[41, 8]]);
  } finally {
    URL.revokeObjectURL(uri);
  }
});
