import { SearchIcon } from "../../../components/icons";
import EmptyState from "../../../components/EmptyState";
import { useIsFocused } from "@react-navigation/native";
import { router } from "expo-router";
import { useCallback, useEffect, useState } from "react";
import { ActivityIndicator, BackHandler, FlatList, Platform, Pressable, StyleSheet, View } from "react-native";
import { AppText as Text } from "../../../components/AppTypography";
import AppBar, { AppBarIconButton } from "../../../components/AppBar";
import EdgeSwipeBack from "../../../components/EdgeSwipeBack";
import SearchAppBar from "../../../components/SearchAppBar";

import { useIsStackRoot } from "../../../hooks/useIsStackRoot";
import LoadingState from "../../../components/LoadingState";
import NoticeRow from "../../../components/NoticeRow";
import { useNoticeFeed, useNoticeFeedErrorOverlay } from "../../../hooks/useNoticeFeed";
import { useTabRootResetStore } from "../../../stores/tabRootResetStore";
import { NOTICES_TAB_ROUTE } from "../../../utils/appRoutes";
import {
  noticeRefreshControlRefreshing,
  refreshQueries,
  selectNoticeFilterAndRefresh,
} from "../../../utils/pullToRefresh";
import {
  canLoadNextNoticePage,
  NOTICE_FILTERS,
  type NoticeFilter,
} from "../../../utils/noticeFeed";

const COLORS = {
  primary: "#2761FF",
  primary50: "#EDF2FE",
  primary100: "#D5E0FE",
  text: "#15171C",
  navy: "#0B1F56",
  muted: "#6B7280",
  subtle: "#8A919C",
  border: "#E1E4E9",
  divider: "#EEF0F3",
  surface: "#FFFFFF",
  page: "#FFFFFF",
  danger50: "#FFF1F2",
  cyan50: "#E6F9FB",
  cyan700: "#14788A",
};

function LoadingRows() {
  return <LoadingState compact />;
}

export default function NoticesScreen() {
  const resetRevision = useTabRootResetStore((state) => state.revisions.notices);

  return <NoticesContent key={resetRevision} />;
}

function NoticesContent() {
  const isStackRoot = useIsStackRoot();
  const [selectedFilter, setSelectedFilter] = useState<NoticeFilter>("all");
  // 당겨서 새로고침 표시는 사용자가 실제로 당겼을 때만 켠다.
  // 탭 진입 시 자동으로 도는 백그라운드 refetch(isRefetching)에 연동하면
  // Android 기본 새로고침 아이콘(흰 원)이 탭을 바꿀 때마다 잠깐 떠 보인다.
  const [pullRefreshing, setPullRefreshing] = useState(false);
  // 검색은 커뮤니티 게시판처럼 이 화면 안에서 연다. 상단 바만 검색 바로 바뀌고 칩·목록은 그대로이며,
  // 검색하면 같은 목록에 검색어를 붙여 다시 받는다. 뒤로(<·안드로이드 뒤로·밀어서 뒤로)는 검색부터 닫는다.
  const [showSearch, setShowSearch] = useState(false);
  const [queryInput, setQueryInput] = useState("");
  const [query, setQuery] = useState("");
  const closeSearch = useCallback(() => {
    setShowSearch(false);
    setQuery("");
    setQueryInput("");
  }, []);
  // 이 화면이 맨 앞에 있을 때만 안드로이드 뒤로로 검색을 닫는다(위에 글 상세가 열려 있으면 상세가 받는다).
  // 탭 첫 화면은 focus 이벤트로 상태를 건드리지 않는다(tests/tabRootReset). 그래서 화면이 앞에 있는지만 본다.
  const isFocused = useIsFocused();
  useEffect(() => {
    if (Platform.OS !== "android" || !showSearch || !isFocused) return undefined;
    const subscription = BackHandler.addEventListener("hardwareBackPress", () => {
      closeSearch();
      return true;
    });
    return () => subscription.remove();
  }, [closeSearch, isFocused, showSearch]);
  const feed = useNoticeFeed(selectedFilter, query);
  const { postsQuery, retryActions, boardsLoading, boardsRefetching, refetchBoards, isLoading } = feed;
  const noticeLoadError = feed.loadError;
  useNoticeFeedErrorOverlay(feed);
  const visibleRows = feed.rows;

  return (
    <EdgeSwipeBack active={showSearch} onBack={closeSearch} style={styles.screen}>
      {showSearch ? (
        <SearchAppBar
          autoFocus
          value={queryInput}
          onChangeText={setQueryInput}
          onSubmit={() => setQuery(queryInput.trim())}
          onClear={() => {
            setQueryInput("");
            setQuery("");
          }}
          onBack={closeSearch}
          backLabel="검색 닫기"
          backgroundColor={COLORS.surface}
        />
      ) : (
        // 하단 탭으로 열면 뒤로가기 없이, 홈 "더보기"로 열면 홈으로 돌아간다.
        <AppBar
          title="공지사항"
          onBack={isStackRoot ? undefined : () => router.back()}
          backgroundColor={COLORS.surface}
          right={
            <AppBarIconButton label="검색" onPress={() => setShowSearch(true)}>
              <SearchIcon size={20} color={COLORS.text} />
            </AppBarIconButton>
          }
        />
      )}

      <View style={styles.filterWrap}>
        {NOTICE_FILTERS.map((item) => {
          const active = selectedFilter === item.key;
          return (
            <Pressable
              key={item.key}
              onPress={() => {
                void selectNoticeFilterAndRefresh(
                  item.key,
                  selectedFilter,
                  setSelectedFilter,
                  refetchBoards,
                  postsQuery.refreshFirstPage,
                );
              }}
              style={[styles.filterChip, active ? styles.filterChipActive : null]}
            >
              <Text style={[styles.filterText, active ? styles.filterTextActive : null]}>{item.label}</Text>
            </Pressable>
          );
        })}
      </View>

      <FlatList
        data={visibleRows}
        style={styles.listScroller}
        showsVerticalScrollIndicator={false}
        contentContainerStyle={[styles.listContent, !isLoading && visibleRows.length === 0 ? styles.listContentEmpty : null]}
        keyExtractor={(item) => item.key}
        renderItem={({ item, index }) => (
          <NoticeRow
            item={item}
            isLast={index === visibleRows.length - 1}
            returnTo={NOTICES_TAB_ROUTE}
          />
        )}
        refreshing={noticeRefreshControlRefreshing({
          boardsLoading,
          postsLoading: postsQuery.isLoading,
          pullRefreshing,
        })}
        onRefresh={() => {
          setPullRefreshing(true);
          void refreshQueries([refetchBoards, postsQuery.refreshFirstPage]).finally(() => setPullRefreshing(false));
        }}
        onEndReached={() => {
          if (canLoadNextNoticePage(postsQuery)) {
            void retryActions.retryNextPage();
          }
        }}
        onEndReachedThreshold={0.4}
        ListFooterComponent={
          !isLoading && !boardsRefetching && !postsQuery.isRefreshingFirstPage && postsQuery.isFetchingNextPage ? (
            <View style={styles.feedFooter}>
              <ActivityIndicator color={COLORS.primary} />
            </View>
          ) : null
        }
        ListEmptyComponent={
          isLoading ? (
            <LoadingRows />
          ) : noticeLoadError ? null : (
            query ? (
              <EmptyState title="검색 결과가 없어요" description="다른 검색어로 다시 시도해보세요" />
            ) : (
              <EmptyState title="등록된 공지사항이 없어요" description="새로운 공지가 등록되면 알려드릴게요" />
            )
          )
        }
      />
    </EdgeSwipeBack>
  );
}

const styles = StyleSheet.create({
  screen: {
    flex: 1,
    backgroundColor: COLORS.page,
  },
  filterWrap: {
    flexDirection: "row",
    gap: 8,
    paddingHorizontal: 16,
    paddingTop: 4,
    paddingBottom: 14,
    backgroundColor: COLORS.surface,
  },
  filterChip: {
    alignItems: "center",
    justifyContent: "center",
    borderRadius: 999,
    backgroundColor: "#FFFFFF",
    borderWidth: 0.5,
    borderColor: "#E1E4E9",
    height: 30, // 피그마 12/09(22번): 목록 위 분류 칩은 높이 30 · 좌우 14 · 13 Regular
    paddingHorizontal: 14,
  },
  filterChipActive: {
    backgroundColor: "#15171C",
    borderColor: "#15171C",
  },
  filterText: {
    color: COLORS.muted,
    fontSize: 13,
    fontWeight: "400",
    lineHeight: 16,
  },
  filterTextActive: {
    color: "#FFFFFF",
  },
  feedFooter: {
    minHeight: 52,
    alignItems: "center",
    justifyContent: "center",
    paddingHorizontal: 16,
  },
  listContent: {
    paddingHorizontal: 16,
    paddingBottom: 20,
  },
  listScroller: {
    flex: 1,
  },
  listContentEmpty: {
    flexGrow: 1,
    paddingBottom: 0,
  },
  loadingWrap: {
    minHeight: 160,
    alignItems: "center",
    justifyContent: "center",
    gap: 10,
  },
  loadingText: {
    color: COLORS.muted,
    fontSize: 13,
    fontWeight: "800",
  },
});
