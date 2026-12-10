import type { ReactNode } from "react";
import { Pressable, StyleSheet, type PressableProps, type StyleProp, type TextStyle, type ViewStyle } from "react-native";

import { AppText as Text } from "./AppTypography";
import { SHEET_COLORS } from "../utils/sheetColors";

// 시트 안 목록 한 줄. 고르기 시트·신고 사유·⋮ 메뉴가 같이 쓴다(피그마 2026-12-08).
// - 줄 50 + 구분선 1 = 간격 51, 마지막 줄은 구분선 없이 50.
// - 글자 15 Regular. 고른 표시(파란 글자·Medium 등)와 왼쪽(라디오·아이콘)·오른쪽(체크)은 쓰는 곳이 정한다.
type Props = Omit<PressableProps, "style" | "children"> & {
  label: string;
  last?: boolean;
  left?: ReactNode;
  right?: ReactNode;
  labelStyle?: StyleProp<TextStyle>;
  style?: StyleProp<ViewStyle>;
};

export default function SheetRow({ label, last = false, left, right, labelStyle, style, ...pressableProps }: Props) {
  return (
    <Pressable {...pressableProps} style={[styles.row, last ? styles.last : null, style]}>
      {left}
      <Text style={[styles.label, labelStyle]}>{label}</Text>
      {right}
    </Pressable>
  );
}

const styles = StyleSheet.create({
  row: {
    minHeight: 51,
    flexDirection: "row",
    alignItems: "center",
    gap: 12,
    paddingVertical: 14,
    borderBottomWidth: 1,
    borderBottomColor: SHEET_COLORS.divider,
  },
  last: {
    minHeight: 50,
    borderBottomWidth: 0,
  },
  label: {
    flex: 1,
    color: "#15171C",
    fontSize: 15,
    fontWeight: "400",
    lineHeight: 18,
  },
});
