import { Modal, Pressable, StyleSheet, View } from "react-native";
import { AppText as Text } from "./AppTypography";
import { BUTTON_TEXT } from "../utils/buttonText";
import { POPUP_BUTTON_HEIGHT } from "../utils/buttonHeight";
import { DIM_BACKDROP } from "../utils/dimBackdrop";

// Figma: Screen/Common/DiscardWriteModal (node 1344:45)
//        Screen/Common/BoardChangeConfirmModal (node 1527:54)
// 두 디자인은 카드·버튼 규격이 같고 문구만 다르다. 값은 게시물 삭제 확인창과
// 같은 디자인 시스템을 따른다.
const COLORS = {
  surface: "#FFFFFF",
  text: "#15171C",
  body: "#6B7280", // 피그마 12/09: 팝업 본문 #4B5160→#6B7280
  button: "#4B5160", // 흰 버튼 글자는 그대로
  border: "#E1E4E9",
  danger: "#D64545",
};

export type DiscardWriteMode = "create" | "edit" | "boardChange";

const COPY: Record<DiscardWriteMode, { title: string; body: string; keep: string; discard: string }> = {
  create: {
    title: "작성을 취소하시겠어요?",
    body: "작성 중인 내용은 저장되지 않아요.",
    keep: "계속 작성",
    discard: "작성 취소",
  },
  edit: {
    title: "수정을 취소하시겠어요?",
    body: "수정 중인 내용은 저장되지 않아요.",
    keep: "계속 수정",
    discard: "수정 취소",
  },
  // Screen/Common/BoardChangeConfirmModal
  boardChange: {
    title: "게시판을 변경하시겠어요?",
    body: "작성 중인 내용이 모두 사라져요.",
    keep: "취소",
    discard: "변경",
  },
};

type Props = {
  visible: boolean;
  mode: DiscardWriteMode;
  onKeep: () => void;
  onDiscard: () => void;
};

export default function DiscardWriteModal({ visible, mode, onKeep, onDiscard }: Props) {
  const copy = COPY[mode];

  return (
    <Modal animationType="fade" transparent visible={visible} onRequestClose={onKeep}>
      <Pressable accessibilityViewIsModal accessibilityLabel={copy.keep} onPress={onKeep} style={styles.backdrop}>
        <Pressable onPress={() => undefined} style={styles.card}>
          <Text accessibilityRole="header" style={styles.title}>{copy.title}</Text>
          <Text style={styles.body}>{copy.body}</Text>
          <View style={styles.actions}>
            <Pressable accessibilityRole="button" onPress={onKeep} style={styles.keepButton}>
              <Text style={styles.keepText}>{copy.keep}</Text>
            </Pressable>
            <Pressable accessibilityRole="button" onPress={onDiscard} style={styles.discardButton}>
              <Text style={styles.discardText}>{copy.discard}</Text>
            </Pressable>
          </View>
        </Pressable>
      </Pressable>
    </Modal>
  );
}

const styles = StyleSheet.create({
  backdrop: {
    ...StyleSheet.absoluteFillObject,
    alignItems: "center",
    justifyContent: "center",
    backgroundColor: DIM_BACKDROP,
    paddingHorizontal: 28,
  },
  card: {
    width: "100%",
    maxWidth: 280,
    borderRadius: 16,
    backgroundColor: COLORS.surface,
    padding: 20,
    gap: 16,
    shadowColor: "#0F172A",
    shadowOffset: { width: 0, height: 8 },
    shadowOpacity: 0.12,
    shadowRadius: 24,
    elevation: 12,
  },
  title: {
    color: COLORS.text,
    fontSize: 18,
    fontWeight: "500",
    lineHeight: 26,
    textAlign: "center",
  },
  body: {
    color: COLORS.body,
    fontSize: 14,
    fontWeight: "400",
    lineHeight: 22,
    textAlign: "center",
  },
  actions: {
    flexDirection: "row",
    justifyContent: "center",
    gap: 8,
  },
  keepButton: {
    height: POPUP_BUTTON_HEIGHT,
    alignItems: "center",
    justifyContent: "center",
    borderRadius: 8,
    borderWidth: 1,
    borderColor: COLORS.border,
    backgroundColor: COLORS.surface,
    paddingHorizontal: 14,
  },
  keepText: {
    ...BUTTON_TEXT,
    color: COLORS.button,
    fontWeight: "500",
  },
  discardButton: {
    height: POPUP_BUTTON_HEIGHT,
    alignItems: "center",
    justifyContent: "center",
    borderRadius: 8,
    backgroundColor: COLORS.danger,
    paddingHorizontal: 14,
  },
  discardText: {
    ...BUTTON_TEXT,
    color: COLORS.surface,
    fontWeight: "500",
  },
});
