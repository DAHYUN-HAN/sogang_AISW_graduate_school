import { Redirect, usePathname } from "expo-router";
import type { CSSProperties } from "react";
import { Platform, StyleSheet, View } from "react-native";
import { AppText as Text } from "../../../components/AppTypography";
import { useUserStore } from "../../../stores/userStore";
import { BUTTON_TEXT } from "../../../utils/buttonText";
import { BUTTON_HEIGHT } from "../../../utils/buttonHeight";
import { getMobilePostShareTarget, postIdFromSharePath } from "../../../utils/postShareRouting";

export default function SharedPostScreen() {
  const pathname = usePathname();
  const isAuthenticated = useUserStore((state) => state.isAuthenticated);
  const isBrowser = Platform.OS === "web" && typeof window !== "undefined";
  const postId = postIdFromSharePath(isBrowser ? window.location.pathname : pathname);
  if (!postId) {
    return <View style={styles.screen}>
      <Text accessibilityRole="header" style={styles.title}>공유 링크를 확인해 주세요</Text>
      <Text style={styles.description}>열 수 있는 게시글 주소를 다시 받아 주세요.</Text>
    </View>;
  }

  const mobileTarget = isBrowser ? getMobilePostShareTarget(postId, window.navigator) : null;
  if (!mobileTarget) {
    return isAuthenticated
      ? <Redirect href={{ pathname: "/board/post/[postId]", params: { postId } }} />
      : <Redirect href={{ pathname: "/auth/login", params: { sharedPostId: postId } }} />;
  }

  return <View style={styles.screen}>
    {/* An app-launch failure stays inside the frame and leaves the manual links available. */}
    {mobileTarget.autoOpenHref && <iframe src={mobileTarget.autoOpenHref} title="AI·SW CAMPUS" hidden />}
    {/* 피그마 Screen/Web/DeepLink-NoApp: 320 폭 가운데 정렬, 간격 10 · 10 · 32 · 10 · 20 */}
    <View style={styles.content}>
      <Text style={styles.brand}>AI·SW CAMPUS</Text>
      <Text accessibilityRole="header" style={styles.title}>앱에서 게시글을 확인해보세요</Text>
      <Text style={styles.description}>{"앱이 없으면 설치한 뒤\n링크를 다시 눌러주세요."}</Text>
      <View style={styles.actions}>
        <a href={mobileTarget.appHref} style={{ ...actionStyle, color: "#FFFFFF", backgroundColor: "#2761FF" }}>앱에서 열기</a>
        <a href={mobileTarget.storeHref} style={{ ...actionStyle, color: "#15171C", backgroundColor: "#FFFFFF", border: "1px solid #E1E4E9" }}>앱 설치</a>
      </View>
      <Text style={styles.footnote}>{"카카오톡에서 앱이 안 열리면\n브라우저로 링크를 다시 열어주세요."}</Text>
    </View>
  </View>;
}

const actionStyle: CSSProperties = {
  height: BUTTON_HEIGHT,
  boxSizing: "border-box",
  borderRadius: 8,
  display: "flex",
  alignItems: "center",
  justifyContent: "center",
  fontFamily: '"Pretendard_500Medium", system-ui, sans-serif',
  fontSize: BUTTON_TEXT.fontSize,
  lineHeight: `${BUTTON_TEXT.lineHeight}px`,
  textDecoration: "none",
};

const styles = StyleSheet.create({
  screen: { flex: 1, alignItems: "center", justifyContent: "center", backgroundColor: "#FFFFFF", padding: 20 },
  content: { width: "100%", maxWidth: 320, alignItems: "stretch" },
  brand: { color: "#2761FF", fontSize: 14, lineHeight: 17, fontWeight: "600", textAlign: "center" },
  title: { color: "#15171C", fontSize: 20, lineHeight: 28, fontWeight: "600", textAlign: "center", marginTop: 10 },
  description: { color: "#6B7280", fontSize: 14, lineHeight: 20, fontWeight: "400", textAlign: "center", marginTop: 10 },
  actions: { gap: 10, marginTop: 32 },
  footnote: { color: "#6B7280", fontSize: 13, lineHeight: 20, fontWeight: "400", textAlign: "center", marginTop: 20 },
});
