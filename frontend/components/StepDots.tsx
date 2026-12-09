import { StyleSheet, View } from "react-native";

import { STEP_DOT_COLORS } from "../utils/stepDots";

// 회원가입·비밀번호 찾기 본문 맨 위의 단계 점(피그마 2026-12-09 수정: 모든 단계·오류 화면이 같은 자리).
// - 점 8×3, 간격 6(폭 36), 켜짐 #2761FF · 꺼짐 #E1E4E9.
// - 자리도 이 부품이 정한다: 헤더 아래 24(화면 위에서 76). 그래서 화면 본문에는 위 여백을 두지 않는다.
//   예전에는 화면마다 본문 위 여백을 따로 줘서 비밀번호 찾기 인증코드 단계만 4 아래(28)에 있었다.
// - 점과 제목 사이 20은 본문의 줄 간격(gap 20)이 맡는다 → 제목은 위에서 104.
export const STEP_DOTS_TOP = 24;

export default function StepDots({ activeStep }: { activeStep: number }) {
  return (
    <View style={styles.dots}>
      {[0, 1, 2].map((item) => (
        <View key={item} style={[styles.dot, activeStep === item ? styles.dotActive : null]} />
      ))}
    </View>
  );
}

const styles = StyleSheet.create({
  dots: { flexDirection: "row", gap: 6, marginTop: STEP_DOTS_TOP },
  dot: { width: 8, height: 8, borderRadius: 4, backgroundColor: STEP_DOT_COLORS.off },
  dotActive: { backgroundColor: STEP_DOT_COLORS.on },
});
