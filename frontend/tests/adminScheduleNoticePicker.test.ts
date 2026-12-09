import assert from "node:assert/strict";
import { createRequire, registerHooks } from "node:module";
import test from "node:test";
import { QueryClient, QueryClientProvider } from "@tanstack/react-query";
import React, { createElement, type ReactNode } from "react";
import type { Board, PostListItem } from "../types";

const vectorIconsStub = new URL("./fixtures/vectorIconsStub.ts", import.meta.url).href;
registerHooks({
  resolve(specifier, context, nextResolve) {
    if (specifier === "react-native") return nextResolve("react-native-web", context);
    if (specifier === "@expo/vector-icons") return nextResolve(vectorIconsStub, context);
    if (["expo-constants", "expo-router", "expo-secure-store", "react-native-svg"].includes(specifier)) {
      return nextResolve("node:fs", context);
    }
    return nextResolve(specifier, context);
  },
});
(globalThis as typeof globalThis & { __DEV__: boolean }).__DEV__ = true;
(globalThis as typeof globalThis & { React: typeof React }).React = React;

const modules = Promise.all([import("../components/admin/AdminScheduleNoticePicker"), import("../services/api")]);
const bannerModule = import("../components/admin/AdminBannerPostPicker");
const { renderToString } = createRequire(import.meta.url)("react-dom/server") as {
  renderToString: (element: ReactNode) => string;
};

test("schedule notice search sends eligibility, the board, and the keyword to the protected paginated endpoint", async () => {
  const [{ adminScheduleNoticeQueryOptions }, { api }] = await modules;
  const originalAdapter = api.defaults.adapter;
  const requests: unknown[] = [];
  api.defaults.adapter = async (config) => {
    requests.push({ url: config.url, params: config.params });
    return { config, headers: {}, status: 200, statusText: "OK", data: { status: "success", data: [] } };
  };

  try {
    const queryClient = new QueryClient();
    await queryClient.fetchQuery(adminScheduleNoticeQueryOptions({ page: 3, boardId: 4, search: "  특강  " }));
    assert.deepEqual(requests, [{
      url: "/posts/admin/all",
      params: { page: 3, size: 10, board_id: 4, post_id: undefined, q: "특강", event_notice_eligible: true },
    }]);
  } finally {
    api.defaults.adapter = originalAdapter;
  }
});

test("the configured notice summary keeps the search collapsed and labels the current selection", async () => {
  const [{ default: Picker, adminScheduleNoticeQueryOptions }] = await modules;
  const queryClient = new QueryClient();
  const notice: PostListItem = {
    id: 42, board_id: 4, board_name: "행사 공지", title: "겨울 특강 안내", content_preview: "",
    author_id: 1, author_nickname: "관리자", is_anonymous: false, is_pinned: false, is_notice: true,
    status: "published", view_count: 1, like_count: 0, comment_count: 0, created_at: "2026-12-01T00:00:00Z",
  };
  queryClient.setQueryData(adminScheduleNoticeQueryOptions({ postId: 42 }).queryKey, {
    status: "success", data: [notice],
  });

  const html = renderToString(createElement(QueryClientProvider, { client: queryClient },
    createElement(Picker, { value: 42, onChange: () => {}, boards: [] }),
  ));
  assert.match(html, /겨울 특강 안내/);
  assert.match(html, /행사 공지 · 26\.12\.01\(화\)/);
  assert.match(html, /공지 변경/);
  assert.match(html, /연결 해제/);
  assert.doesNotMatch(html, /공지 제목·내용 검색/);
});

test("banner notice search uses the same paginated notice eligibility as the schedule picker", async () => {
  const { adminBannerNoticeQueryOptions } = await bannerModule;
  const [, { api }] = await modules;
  const originalAdapter = api.defaults.adapter;
  const requests: unknown[] = [];
  api.defaults.adapter = async (config) => {
    requests.push({ url: config.url, params: config.params });
    return { config, headers: {}, status: 200, statusText: "OK", data: { status: "success", data: [] } };
  };

  try {
    const queryClient = new QueryClient();
    await queryClient.fetchQuery(adminBannerNoticeQueryOptions({ page: 2, boardId: 4, search: " 안내 " }));
    assert.deepEqual(requests, [{
      url: "/posts/admin/all",
      params: { page: 2, size: 10, board_id: 4, q: "안내", event_notice_eligible: true },
    }]);
  } finally {
    api.defaults.adapter = originalAdapter;
  }
});

test("banner link choices show current notice boards and keep direct link entry available", async () => {
  const { default: Picker } = await bannerModule;
  const current: Board = {
    id: 1, name: "학사 공지", slug: "academic-notices", category: "notices", board_type: "notice",
    sort_order: 1, allow_anonymous: false, read_permission: "user", write_permission: "admin", is_active: true,
  };
  const boards = [
    current,
    { ...current, id: 2, name: "옛날 일반 게시판", slug: "old-community", board_type: "post" },
    { ...current, id: 3, name: "웨비나/특강 공지", slug: "webinar-notices" },
    { ...current, id: 4, name: "숨김 공지", slug: "hidden-notices", is_active: false },
    { ...current, id: 5, name: "관리자 공지", slug: "admin-notices", read_permission: "admin" },
  ];
  const html = renderToString(createElement(QueryClientProvider, { client: new QueryClient() },
    createElement(Picker, { value: "", onChange: () => {}, boards }),
  ));

  assert.match(html, /전체 공지 게시판/);
  assert.match(html, /학사 공지/);
  assert.match(html, /직접 링크 입력/);
  assert.doesNotMatch(html, /옛날 일반 게시판|웨비나\/특강 공지|숨김 공지|관리자 공지/);
});
