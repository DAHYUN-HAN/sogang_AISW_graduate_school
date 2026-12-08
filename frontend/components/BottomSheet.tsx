import { useEffect, useState, type ReactNode } from "react";
import { Keyboard, Modal, Platform, Pressable, StyleSheet, View, type StyleProp, type ViewStyle } from "react-native";
import { useSafeAreaInsets } from "react-native-safe-area-context";

import { AppText as Text } from "./AppTypography";
import { DIM_BACKDROP } from "../utils/dimBackdrop";
import { SHEET_COLORS } from "../utils/sheetColors";

// 아래에서 올라오는 시트의 겉틀. 피그마 시트 12개와 ⋮ 메뉴가 모두 같은 틀이다(2026-12-09 통일).
// - 별도 창(Modal)으로 띄워 탭 바·상태 표시줄·홈 막대 영역까지 어둡게 덮고, 아래에서 밀려 올라온다.
// - 위 모서리 20, 손잡이 36×4 #C7CCD4(위에서 12), 내용은 위에서 39부터(제목 17 Medium).
// - 좌우 여백 20, 맨 아래 여백 24(홈 막대 영역이 더 높으면 그만큼).
// - 휴대폰에서는 화면 폭 전체, PC 웹에서만 폭 405로 제한한다.
// - 바깥 누르기는 시트 뒤에 깐 닫기 판이 받는다. 시트를 누를 수 있는 판으로 만들면 시트가 손가락을
//   먼저 잡아 시트 안 목록을 천천히 끄는 스크롤이 넘어가지 않는다.
// 내용(시트 안)이 바뀌어도 visible이 계속 true면 다시 밀려 올라오지 않는다(⋮ 메뉴 → 신고하기).
export const SHEET_BOTTOM_PADDING = 24;
const WEB_MAX_WIDTH = 405;

type Props = {
  visible: boolean;
  onClose: () => void;
  // 바깥(어두운 배경)을 눌러 닫는 판의 읽기 이름.
  closeLabel?: string;
  title?: string;
  // 제목과 그 아래 내용 사이. 피그마: 고르기 시트 8, 신고 4, 투표 참여자·약관 12.
  titleGap?: number;
  // 시트 자체 크기(높이·최대 높이 등). 관리자 회비 시트처럼 폭이 다른 경우에도 쓴다.
  style?: StyleProp<ViewStyle>;
  children: ReactNode;
};

export default function BottomSheet({ visible, onClose, closeLabel = "닫기", title, titleGap = 8, style, children }: Props) {
  const insets = useSafeAreaInsets();
  const keyboardHeight = useKeyboardHeight();
  // 키보드가 떠 있으면 키보드 위로 24를 둔다. 안드로이드 키보드 높이에는 아래 시스템 바가 빠져 있어 그만큼 더한다.
  const bottomPadding = keyboardHeight > 0
    ? SHEET_BOTTOM_PADDING + (Platform.OS === "android" ? insets.bottom : 0)
    : Math.max(insets.bottom, SHEET_BOTTOM_PADDING);
  return (
    <Modal animationType="slide" transparent statusBarTranslucent navigationBarTranslucent visible={visible} onRequestClose={onClose}>
      <View style={styles.backdrop}>
        <Pressable accessibilityLabel={closeLabel} onPress={onClose} style={StyleSheet.absoluteFill} />
        <View
          accessibilityViewIsModal
          style={[styles.card, { paddingBottom: bottomPadding, marginBottom: keyboardHeight }, style]}
        >
          <View style={styles.handle} />
          {title ? (
            <Text accessibilityRole="header" style={[styles.title, { marginBottom: titleGap }]}>
              {title}
            </Text>
          ) : null}
          {children}
        </View>
      </View>
    </Modal>
  );
}

// 별도 창은 키보드가 올라와도 창이 줄어들지 않는다(안드로이드 상태 표시줄 아래까지 그리는 창·iOS 모두).
// 그대로 두면 신고 '기타' 입력 칸과 제출 버튼이 키보드에 가려지므로 키보드 높이만큼 시트를 올린다.
// KeyboardAvoidingView는 키보드를 내린 뒤에도 시트가 48만큼 떠 있어서 쓰지 않는다(2026-12-09 에뮬레이터 확인).
function useKeyboardHeight() {
  const [height, setHeight] = useState(0);
  useEffect(() => {
    const showEvent = Platform.OS === "ios" ? "keyboardWillShow" : "keyboardDidShow";
    const hideEvent = Platform.OS === "ios" ? "keyboardWillHide" : "keyboardDidHide";
    const show = Keyboard.addListener(showEvent, (event) => setHeight(event.endCoordinates.height));
    const hide = Keyboard.addListener(hideEvent, () => setHeight(0));
    return () => {
      show.remove();
      hide.remove();
    };
  }, []);
  return height;
}

const styles = StyleSheet.create({
  backdrop: {
    flex: 1,
    justifyContent: "flex-end",
    alignItems: "center",
    backgroundColor: DIM_BACKDROP,
  },
  card: {
    width: "100%",
    maxWidth: Platform.OS === "web" ? WEB_MAX_WIDTH : undefined,
    maxHeight: "90%",
    borderTopLeftRadius: 20,
    borderTopRightRadius: 20,
    backgroundColor: "#FFFFFF",
    paddingHorizontal: 20,
    paddingTop: 12,
  },
  // 위 12 + 막대 4 + 아래 23 → 내용(제목)이 위에서 39.
  handle: {
    width: 36,
    height: 4,
    alignSelf: "center",
    borderRadius: 2,
    backgroundColor: SHEET_COLORS.handle,
    marginBottom: 23,
  },
  title: {
    color: "#15171C",
    fontSize: 17,
    fontWeight: "500",
    lineHeight: 20,
  },
});
