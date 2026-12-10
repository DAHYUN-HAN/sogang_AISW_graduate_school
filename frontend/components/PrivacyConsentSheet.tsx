import type { ReactNode } from "react";
import { Pressable, ScrollView, StyleSheet, View } from "react-native";
import { AppText as Text } from "./AppTypography";
import BottomSheet from "./BottomSheet";
import { privacyConsentSheetSections } from "../utils/privacyPolicy";
import { BUTTON_TEXT } from "../utils/buttonText";
import { BUTTON_HEIGHT } from "../utils/buttonHeight";

// 계정 설정의 "개인정보 수집 및 이용 동의"를 누르면 아래에서 올라오는 시트.
// 피그마 Screen/MyPage/PrivacyConsentSheet.
const COLORS = {
  primary: "#2761FF",
  text: "#15171C",
  body: "#6B7280", // 피그마 12/09: 약관 본문 #4A5261→#6B7280
};
// "제1조 (목적)"처럼 조항이면 13, 문서·장 제목이면 14로 한 단계 크게 보인다.
const ARTICLE_TITLE = /^제\s*\d+\s*조/;

export default function PrivacyConsentSheet({ visible, onClose, body, contentStatus, notice }: {
  visible: boolean;
  onClose: () => void;
  body?: string | null;
  contentStatus?: ReactNode;
  notice?: string;
}) {
  const sections = privacyConsentSheetSections(body);
  return (
    // 피그마: 시트 높이 640(작은 화면에서는 위를 조금 남김), 제목 아래 12, 본문은 스크롤, 아래에 닫기 버튼.
    <BottomSheet visible={visible} onClose={onClose} title="이용약관 및 개인정보 처리방침" titleGap={12} style={styles.sheet}>
      <ScrollView style={styles.scroll} contentContainerStyle={styles.content} showsVerticalScrollIndicator={false}>
        {!contentStatus && notice ? <Text style={styles.body}>{notice}</Text> : null}
        {contentStatus ?? sections.map((section, index) => {
          const article = ARTICLE_TITLE.test(section.title);
          return (
            <View key={`${section.title}-${index}`} style={styles.section}>
              <Text style={article ? styles.articleTitle : styles.heading}>{section.title}</Text>
              {section.body ? <Text style={styles.body}>{section.body}</Text> : null}
            </View>
          );
        })}
      </ScrollView>
      <View style={styles.footer}>
        <Pressable accessibilityRole="button" onPress={onClose} style={styles.closeButton}>
          <Text style={styles.closeText}>닫기</Text>
        </Pressable>
      </View>
    </BottomSheet>
  );
}

const styles = StyleSheet.create({
  sheet: { height: 640 },
  scroll: { flex: 1 },
  // Figma 본문: 위 4, 블록 사이 14, 제목과 본문 사이 4
  content: { paddingTop: 4, paddingBottom: 16, gap: 14 },
  section: { gap: 4 },
  heading: { color: COLORS.text, fontSize: 14, lineHeight: 17, fontWeight: "600" },
  articleTitle: { color: COLORS.text, fontSize: 13, lineHeight: 16, fontWeight: "600" },
  body: { color: COLORS.body, fontSize: 13, lineHeight: 20, fontWeight: "400" },
  // Figma 닫기래퍼: 위 12, 버튼 48(r10). 아래 여백은 BottomSheet 공통(24).
  footer: { paddingTop: 12 },
  closeButton: { height: BUTTON_HEIGHT, borderRadius: 8, alignItems: "center", justifyContent: "center", backgroundColor: COLORS.primary },
  closeText: { ...BUTTON_TEXT, color: "#FFFFFF", fontWeight: "500" },
});
