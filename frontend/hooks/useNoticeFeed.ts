import { useMemo } from "react";

import { useLoadErrorOverlay } from "../components/NetworkErrorState";
import type { NoticeRowModel } from "../components/NoticeRow";
import type { Board } from "../types";
import { formatBoardDate } from "../utils/dateFormat";
import { noticeDeadlineLabel } from "../utils/homeNoticeDeadline";
import {
  categoryFromNoticePost,
  createNoticeFeedRetryActions,
  isNoticeContentBoard,
  noticeFeedFailureState,
  noticeFeedQueryFilters,
  type NoticeFilter,
} from "../utils/noticeFeed";
import { useBoardsQuery } from "./useApi";
import { useAggregatePosts } from "./usePosts";

// 게시판 목록은 받았지만 공지 게시판이 하나도 없을 때도 조회 실패와 같이 LoadError로 덮는다.
const MISSING_NOTICE_BOARDS = new Error("notice boards are missing");

function flattenBoards(groups?: { boards: Board[] }[]) {
  return groups?.flatMap((group) => group.boards) ?? [];
}

// 공지사항 목록과 공지 검색(검색어를 넣기 전)이 같이 쓰는 공지 글 목록.
// 같은 조회 키를 쓰므로 공지사항에서 검색으로 들어가도 목록을 다시 받지 않는다.
export function useNoticeFeed(selectedFilter: NoticeFilter) {
  const { data: boardData, isLoading: boardsLoading, isError: boardsError, error: boardsLoadError, isRefetching: boardsRefetching, refetch: refetchBoards } = useBoardsQuery();

  const noticeBoards = useMemo(
    () =>
      flattenBoards(boardData?.data)
        .filter(isNoticeContentBoard)
        .sort((left, right) => left.sort_order - right.sort_order),
    [boardData?.data]
  );
  const boardById = useMemo(() => new Map(noticeBoards.map((board) => [board.id, board])), [noticeBoards]);
  const noticeFilters = useMemo(() => noticeFeedQueryFilters(selectedFilter), [selectedFilter]);
  const postsQuery = useAggregatePosts("notices", noticeFilters);
  const feedFailures = noticeFeedFailureState({
    hasData: postsQuery.data !== undefined,
    isError: postsQuery.isError,
    isFetchNextPageError: postsQuery.isFetchNextPageError,
    refreshFirstPageError: postsQuery.refreshFirstPageError,
  });
  const retryActions = createNoticeFeedRetryActions(postsQuery);

  const rows = useMemo<NoticeRowModel[]>(() => {
    return postsQuery.items.map((post) => ({
      key: `post-${post.id}`,
      postId: post.id,
      title: post.title,
      category: categoryFromNoticePost(post, boardById.get(post.board_id)),
      date: [formatBoardDate(post.created_at), noticeDeadlineLabel(post.deadline_at)].filter(Boolean).join(" · "),
      isPinned: post.is_pinned,
    }));
  }, [boardById, postsQuery.items]);

  const missingNoticeBoards = !boardsLoading && !boardsError && noticeBoards.length === 0;
  // 첫 쪽·다음 쪽·당겨서 새로고침 중 무엇이 실패해도 앱 전체 LoadError로 덮고, 다시 시도는 실패한 조회만 다시 받는다.
  const loadError = boardsLoadError
    ?? (feedFailures.initial || feedFailures.nextPage ? postsQuery.error : null)
    ?? postsQuery.refreshFirstPageError
    ?? (missingNoticeBoards ? MISSING_NOTICE_BOARDS : null);

  return {
    rows,
    postsQuery,
    retryActions,
    boardsLoading,
    boardsRefetching,
    refetchBoards,
    loadError,
    isLoading: boardsLoading || postsQuery.isLoading,
    retry: () => {
      if (boardsError || missingNoticeBoards) void refetchBoards();
      if (feedFailures.initial) void retryActions.retryInitial();
      if (feedFailures.nextPage) void retryActions.retryNextPage();
      if (feedFailures.refresh) void retryActions.retryRefresh();
    },
  };
}

// 공지 글 목록에 LoadError 덮개를 건다. 검색 화면은 검색어를 넣기 전에만 건다.
export function useNoticeFeedErrorOverlay(feed: ReturnType<typeof useNoticeFeed>, enabled = true) {
  useLoadErrorOverlay(enabled ? feed.loadError : null, feed.retry);
}
