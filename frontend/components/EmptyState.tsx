import type { ReactNode } from "react";
import { StyleSheet, View, type StyleProp, type ViewStyle } from "react-native";

import { AppText as Text } from "./AppTypography";
import { EmptyCalendarIcon } from "./icons";

// 목록이 비었을 때 화면. 피그마 Feedback/EmptyState(Notice/List-Empty, Community/Search,
// Council/FAQ-Empty, Notification/Center-Empty, Home-Empty 등)가 모두 같은 모양이다.
// - 아이콘 32 · 제목 18 Medium(26) · 설명 13 Regular(18), 간격 8, 여백 24 → 설명이 있으면 높이 140.
// - 결과 영역을 꽉 채우고 그 정가운데에 놓는다. 감싸는 목록에는 위아래 여백을 두지 않는다.
const TITLE = "#2C3038";
const DESCRIPTION = "#8A919C";

type Props = {
  title: string;
  description?: string;
  // 넣지 않으면 빈 달력. null이면 아이콘 없이 글자만 둔다.
  icon?: ReactNode;
  style?: StyleProp<ViewStyle>;
};

export default function EmptyState({ title, description, icon, style }: Props) {
  return (
    <View style={[styles.box, style]}>
      {icon === undefined ? <EmptyCalendarIcon size={32} /> : icon}
      <Text style={styles.title}>{title}</Text>
      {description ? <Text style={styles.description}>{description}</Text> : null}
    </View>
  );
}

const styles = StyleSheet.create({
  box: {
    flex: 1,
    alignItems: "center",
    justifyContent: "center",
    gap: 8,
    padding: 24,
  },
  title: {
    color: TITLE,
    fontSize: 18,
    fontWeight: "500",
    lineHeight: 26,
    textAlign: "center",
  },
  description: {
    color: DESCRIPTION,
    fontSize: 13,
    fontWeight: "400",
    lineHeight: 18,
    textAlign: "center",
  },
});
