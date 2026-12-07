import { useEffect, useRef, useState } from "react";
import { Modal, StyleSheet, View } from "react-native";

import LoadingSpinner from "./LoadingSpinner";
import { DIM_BACKDROP } from "../utils/dimBackdrop";

// 버튼을 누른 뒤 서버 응답을 기다리는 동안의 공통 처리 중 표시(로딩 수정안, 2026-12-07).
// - 0.5초 안에 끝나면 아무것도 띄우지 않는다(깜빡임 방지).
// - 0.5초가 넘으면 화면 전체에 검정 40%를 깔고 가운데 스피너만 띄운다. 떠 있는 동안은 화면을 누를 수 없다.
// - 한 번 뜨면 최소 0.5초는 유지해 번쩍이지 않게 한다.
const SHOW_DELAY_MS = 500;
const MIN_VISIBLE_MS = 500;

export default function BusyOverlay({ busy }: { busy: boolean }) {
  const [shown, setShown] = useState(false);
  const shownAt = useRef(0);

  useEffect(() => {
    if (busy) {
      if (shown) return undefined;
      const timer = setTimeout(() => {
        shownAt.current = Date.now();
        setShown(true);
      }, SHOW_DELAY_MS);
      return () => clearTimeout(timer);
    }
    if (!shown) return undefined;
    const remaining = MIN_VISIBLE_MS - (Date.now() - shownAt.current);
    const timer = setTimeout(() => setShown(false), Math.max(0, remaining));
    return () => clearTimeout(timer);
  }, [busy, shown]);

  return (
    <Modal visible={shown} transparent animationType="none" statusBarTranslucent navigationBarTranslucent onRequestClose={() => undefined}>
      <View accessibilityRole="progressbar" accessibilityLabel="처리 중" style={styles.backdrop}>
        <LoadingSpinner />
      </View>
    </Modal>
  );
}

const styles = StyleSheet.create({
  backdrop: { flex: 1, alignItems: "center", justifyContent: "center", backgroundColor: DIM_BACKDROP },
});
