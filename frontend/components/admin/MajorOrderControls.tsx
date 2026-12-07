import { Ionicons } from "@expo/vector-icons";
import { Pressable, StyleSheet, View } from "react-native";

import { AppText as Text } from "../AppTypography";
import { BOARD_WEB_COLORS as colors } from "./AdminBoardTheme";

const moves = [
  { step: -1, label: "위로 이동", icon: "chevron-up" },
  { step: 1, label: "아래로 이동", icon: "chevron-down" },
] as const;

export function MajorOrderControls({ name, position, count, pending, onMove }: {
  name: string;
  position: number;
  count: number;
  pending: boolean;
  onMove: (step: -1 | 1) => void;
}) {
  return (
    <View style={styles.row}>
      <Text accessibilityLabel={`표시 순서 ${position}`} style={styles.position}>{position}</Text>
      {moves.map(({ step, label, icon }) => {
        const nextPosition = position + step;
        const disabled = pending || nextPosition < 1 || nextPosition > count;
        return (
          <Pressable
            key={step}
            accessibilityRole="button"
            accessibilityLabel={`${name} ${label}`}
            accessibilityState={{ disabled }}
            disabled={disabled}
            onPress={() => onMove(step)}
            style={[styles.button, disabled && styles.disabled]}
          >
            <Ionicons accessible={false} name={icon} size={16} color={colors.text} />
          </Pressable>
        );
      })}
    </View>
  );
}

const styles = StyleSheet.create({
  row: { flexDirection: "row", alignItems: "center", gap: 6 },
  position: { minWidth: 24, color: colors.text, fontSize: 13, fontVariant: ["tabular-nums"] },
  button: {
    width: 36, height: 36, alignItems: "center", justifyContent: "center",
    borderWidth: 1, borderColor: colors.border, borderRadius: 6, backgroundColor: colors.surface,
  },
  disabled: { opacity: 0.35 },
});
