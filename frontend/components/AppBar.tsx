import type { ReactNode } from "react";
import { Pressable, StyleSheet, View, type StyleProp, type ViewStyle } from "react-native";
import { useSafeAreaInsets } from "react-native-safe-area-context";

import { AppText as Text } from "./AppTypography";
import { BackIcon, CloseIcon } from "./icons";
import { APP_BAR_CONTENT_CENTER, AUTH_APP_BAR_CONTENT_CENTER, APP_BAR_HEIGHT, appBarFrame } from "../utils/appBar";

// 모든 화면이 같이 쓰는 맨 위 상단 바. 규칙은 이 파일 한 곳에만 둔다(피그마 수정 요청 11번).
// - 왼쪽: 뒤로 화살표(22 상자, 모양 8×14) 또는 닫기 ✕(20 상자, 모양 12×12)가 화면 왼쪽 16에서 시작한다.
// - 가운데: 제목 18 Medium. 양옆 아이콘 수와 상관없이 화면 정가운데에 둔다.
// - 오른쪽: 아이콘이 화면 오른쪽 16에서 끝난다. 아이콘 사이 간격은 화면이 정한다.
// 높이와 세로 위치는 utils/appBar(상태 표시줄 아래 52, 가운데 28 · 로그인 쪽 30)를 따른다.
// 아이콘은 그림 크기 그대로 두고 hitSlop으로 누르는 범위를 44 안팎으로 넓힌다.

const TEXT = "#15171C";
const SIDE_PADDING = 16;
// 제목이 길어도 양옆 아이콘과 겹치지 않게 비워 두는 폭. 피그마 글 상세(오른쪽 아이콘 2개)가 x306에서 시작한다.
const TITLE_SIDE_INSET = 60;

type Props = {
  title?: string;
  // 있으면 왼쪽에 뒤로(또는 닫기) 버튼을 그린다. 없으면 왼쪽은 비운다(탭 첫 화면·로그인).
  onBack?: () => void;
  leftIcon?: "back" | "close";
  backLabel?: string;
  right?: ReactNode;
  variant?: "default" | "auth";
  backgroundColor?: string;
  style?: StyleProp<ViewStyle>;
};

export default function AppBar({
  title,
  onBack,
  leftIcon = "back",
  backLabel,
  right,
  variant = "default",
  backgroundColor = "#FFFFFF",
  style,
}: Props) {
  const insets = useSafeAreaInsets();
  // 아이콘 줄은 모든 화면이 가운데 28. 제목만 로그인 쪽(auth)에서 가운데 30이다(피그마 12/09).
  const band = (APP_BAR_HEIGHT - APP_BAR_CONTENT_CENTER) * 2;
  const titleCenter = variant === "auth" ? AUTH_APP_BAR_CONTENT_CENTER : APP_BAR_CONTENT_CENTER;
  const titleBand = (APP_BAR_HEIGHT - titleCenter) * 2;
  return (
    <View style={[styles.bar, { backgroundColor }, appBarFrame(insets.top, APP_BAR_CONTENT_CENTER), style]}>
      <View style={[styles.row, { height: band }]}>
        {onBack ? (
          <AppBarIconButton
            label={backLabel ?? (leftIcon === "close" ? "닫기" : "뒤로")}
            onPress={onBack}
          >
            {leftIcon === "close" ? <CloseIcon size={20} color={TEXT} /> : <BackIcon size={22} color={TEXT} />}
          </AppBarIconButton>
        ) : (
          <View />
        )}
        <View style={styles.right}>{right}</View>
      </View>
      {title ? (
        <View pointerEvents="none" style={[styles.titleWrap, { height: titleBand }]}>
          <Text accessibilityRole="header" numberOfLines={1} style={styles.title}>
            {title}
          </Text>
        </View>
      ) : null}
    </View>
  );
}

// 상단 바 아이콘 버튼. 그림 크기만큼만 자리를 차지해서 피그마 위치와 같고, 누르는 범위만 넓힌다.
export function AppBarIconButton({
  label,
  onPress,
  children,
  hitSlop = 12,
}: {
  label: string;
  onPress: () => void;
  children: ReactNode;
  hitSlop?: number;
}) {
  return (
    <Pressable accessibilityLabel={label} accessibilityRole="button" hitSlop={hitSlop} onPress={onPress} style={styles.iconButton}>
      {children}
    </Pressable>
  );
}

const styles = StyleSheet.create({
  bar: {
    paddingHorizontal: SIDE_PADDING,
  },
  row: {
    flexDirection: "row",
    alignItems: "center",
    justifyContent: "space-between",
  },
  right: {
    flexDirection: "row",
    alignItems: "center",
  },
  iconButton: {
    alignItems: "center",
    justifyContent: "center",
  },
  titleWrap: {
    position: "absolute",
    left: TITLE_SIDE_INSET,
    right: TITLE_SIDE_INSET,
    bottom: 0,
    alignItems: "center",
    justifyContent: "center",
  },
  title: {
    color: TEXT,
    fontSize: 18,
    fontWeight: "500",
    lineHeight: 21, // 피그마 18/21 Medium
    textAlign: "center",
  },
});
