import { Ionicons } from "@expo/vector-icons";
import { router } from "expo-router";
import { useMemo } from "react";
import { Pressable, ScrollView, StyleSheet, View } from "react-native";
import { AppText as Text } from "../../../components/AppTypography";
import AppBar from "../../../components/AppBar";
import { useLoadErrorOverlay } from "../../../components/NetworkErrorState";

import LoadingState from "../../../components/LoadingState";
import { useBoardsQuery } from "../../../hooks/useApi";
import type { Board } from "../../../types";
import { COUNCIL_MENU_ITEMS } from "../../../utils/memberBoardNavigation";

const COLORS = {
  primary: "#2761FF",
  primary50: "#EDF2FE",
  text: "#15171C",
  muted: "#6B7280",
  subtle: "#8A919C",
  border: "#EEF0F3",
  bg: "#FFFFFF",
};

type MenuItem = typeof COUNCIL_MENU_ITEMS[number];

function flattenBoards(groups?: { boards: Board[] }[]) {
  return groups?.flatMap((group) => group.boards) ?? [];
}

function boardBySlugs(boards: Board[], slugs: readonly string[]) {
  return boards.find((board) => slugs.includes(board.slug));
}

function openItem(item: MenuItem, board?: Board) {
  if ("href" in item) {
    router.push(item.href);
    return;
  }
  if (board) {
    router.push(`/board/${board.id}` as never);
  }
}

function MenuRow({ item, board }: { item: MenuItem; board?: Board }) {
  return (
    <Pressable onPress={() => openItem(item, board)} style={styles.menuRow}>
      <Text style={styles.menuTitle}>{item.title}</Text>
      <Ionicons name="chevron-forward" size={15} color={COLORS.subtle} />
    </Pressable>
  );
}

export default function CouncilScreen() {
  const { data, isLoading, error, refetch } = useBoardsQuery();
  const boards = useMemo(() => flattenBoards(data?.data), [data?.data]);
  useLoadErrorOverlay(error, () => void refetch());

  if (isLoading) {
    return <LoadingState />;
  }

  return (
    <View style={styles.screen}>
      <AppBar title="원우회" />

      <ScrollView style={styles.scroller} contentContainerStyle={styles.content}>
        <View style={styles.menuList}>
          {COUNCIL_MENU_ITEMS.map((item) => (
            <MenuRow key={item.title} item={item} board={boardBySlugs(boards, item.slugs)} />
          ))}
        </View>
      </ScrollView>
    </View>
  );
}

const styles = StyleSheet.create({
  screen: {
    flex: 1,
    backgroundColor: COLORS.bg,
  },
  scroller: {
    flex: 1,
  },
  content: {
    paddingHorizontal: 16,
    paddingBottom: 32,
  },
  center: {
    flex: 1,
    alignItems: "center",
    justifyContent: "center",
    backgroundColor: COLORS.bg,
  },
  // 피그마 Council/Hub(2026-12-08): 헤더 끝에서 첫 메뉴 글자까지 16 = 위 여백 3 + 줄 위 여백 13.
  menuList: {
    paddingTop: 3,
  },
  menuRow: {
    minHeight: 36,
    flexDirection: "row",
    alignItems: "center",
    justifyContent: "space-between",
    gap: 10,
    borderBottomWidth: 0.5,
    borderBottomColor: "#E1E4E9",
    paddingVertical: 13,
  },
  menuTitle: {
    flex: 1,
    color: COLORS.text,
    fontSize: 14,
    fontWeight: "400",
  },
});
