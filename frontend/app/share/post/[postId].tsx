import { Redirect, usePathname } from "expo-router";
import type { CSSProperties } from "react";
import { Platform, StyleSheet, View } from "react-native";
import { AppText as Text } from "../../../components/AppTypography";
import { useUserStore } from "../../../stores/userStore";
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
    <View style={styles.content}>
      <Text style={styles.brand}>AI·SW CAMPUS</Text>
      <Text accessibilityRole="header" style={styles.title}>앱에서 게시글 보기</Text>
      <Text style={styles.description}>앱이 없으면 설치한 뒤 원래 링크를 다시 눌러 주세요.</Text>
      <View style={styles.actions}>
        <a href={mobileTarget.appHref} style={{ ...actionStyle, color: "#FFF", backgroundColor: "#2761FF" }}>앱에서 열기</a>
        <a href={mobileTarget.storeHref} style={{ ...actionStyle, color: "#212429", backgroundColor: "#FFFFFF", border: "1px solid #DDE3ED" }}>앱 설치</a>
      </View>
      <Text style={styles.description}>카카오톡에서 앱이 열리지 않으면 브라우저에서 링크를 다시 열어 주세요.</Text>
    </View>
  </View>;
}

const actionStyle: CSSProperties = {
  minHeight: 48,
  borderRadius: 10,
  display: "flex",
  alignItems: "center",
  justifyContent: "center",
  fontFamily: '"Pretendard-SemiBold", system-ui, sans-serif',
  textDecoration: "none",
};

const styles = StyleSheet.create({
  screen: { flex: 1, alignItems: "center", justifyContent: "center", backgroundColor: "#FFFFFF", padding: 24, gap: 12 },
  content: { width: "100%", maxWidth: 360, gap: 12 },
  brand: { color: "#2761FF", fontSize: 14, fontWeight: "600" },
  title: { color: "#212429", fontSize: 24, fontWeight: "700" },
  description: { color: "#606A79", fontSize: 14, lineHeight: 22 },
  actions: { gap: 8, marginTop: 10 },
});
