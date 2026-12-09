import { router, useFocusEffect } from "expo-router";
import { useCallback, useEffect, useMemo, useState } from "react";
import { BackHandler, Platform, Pressable, ScrollView, StyleSheet, View } from "react-native";
import { AppText as Text } from "../../../components/AppTypography";
import AppBar from "../../../components/AppBar";
import { NetworkErrorFallback } from "../../../components/NetworkErrorState";

import LoadingState from "../../../components/LoadingState";
import NaturalAspectMediaImage from "../../../components/NaturalAspectMediaImage";
import { faqApi } from "../../../services/api";
import type { FAQItem } from "../../../types";
import {
  createFaqAccordionState,
  faqAnswerParagraphs,
  faqRowPresentation,
  toggleFaqExpansion,
} from "../../../utils/faqAccordion";
import { navigateToTabRoot } from "../../../utils/tabNavigation";
import { FAQ_CATEGORY_FILTERS, filterFaqsByCategory, type FAQCategoryFilter } from "../../../utils/faqCategory";

import EmptyState from "../../../components/EmptyState";
import { ChevronDownIcon, EmptyDocumentIcon } from "../../../components/icons";
import { BUTTON_TEXT } from "../../../utils/buttonText";
import { BUTTON_HEIGHT } from "../../../utils/buttonHeight";
const COLORS = {
  primary: "#2761FF",
  bg: "#FFFFFF",
  border: "#E1E4E9",
  answerBg: "#F4F5F7", // 피그마 FAQ-v2-Expanded 답변 상자
  answerText: "#4B5160",
  text: "#15171C",
  muted: "#6B7280",
};

export default function FAQScreen() {
  const [faqs, setFaqs] = useState<FAQItem[]>([]);
  const [isLoading, setIsLoading] = useState(true);
  const [isError, setIsError] = useState(false);
  const [loadError, setLoadError] = useState<unknown>(null);
  const [expandedFaqIds, setExpandedFaqIds] = useState<Set<number>>(createFaqAccordionState);
  const [selectedCategory, setSelectedCategory] = useState<FAQCategoryFilter>("all");

  // FAQ는 원우회 탭 스택 위에 쌓이므로 pop 하면 원우회로 돌아간다.
  const handleBack = useCallback(() => {
    if (router.canGoBack()) router.back();
    else navigateToTabRoot("council");
  }, []);
  useFocusEffect(useCallback(() => {
    if (Platform.OS !== "android") return undefined;
    const subscription = BackHandler.addEventListener("hardwareBackPress", () => {
      handleBack();
      return true;
    });
    return () => subscription.remove();
  }, [handleBack]));

  const loadFAQs = useCallback(async () => {
    setIsLoading(true);
    setIsError(false);
    setLoadError(null);
    try {
      const response = await faqApi.getFAQs();
      setFaqs(response.data);
    } catch (error) {
      setLoadError(error);
      setIsError(true);
    } finally {
      setIsLoading(false);
    }
  }, []);

  useEffect(() => {
    void loadFAQs();
  }, [loadFAQs]);

  const visibleFAQs = useMemo(
    () => filterFaqsByCategory(faqs.filter((item) => item.is_active !== false), selectedCategory),
    [faqs, selectedCategory],
  );
  const toggleFAQ = useCallback((faqId: number) => {
    setExpandedFaqIds((current) => toggleFaqExpansion(current, faqId));
  }, []);
  // 다른 분류 칩으로 옮기면 펼쳐 둔 답변을 모두 닫는다. 같은 칩을 다시 누르면 그대로 둔다.
  const selectCategory = useCallback((category: FAQCategoryFilter) => {
    if (category === selectedCategory) return;
    setSelectedCategory(category);
    setExpandedFaqIds(createFaqAccordionState());
  }, [selectedCategory]);

  return (
    <View style={styles.screen}>
      <AppBar title="자주 묻는 질문" onBack={handleBack} />

      {isLoading ? (
        <LoadingState />
      ) : isError ? (
        <NetworkErrorFallback error={loadError} onRetry={() => void loadFAQs()}>
          <View style={styles.center}>
            <Text style={styles.errorText}>FAQ를 불러오지 못했습니다.</Text>
            <Pressable accessibilityRole="button" onPress={() => void loadFAQs()} style={styles.retryButton}>
              <Text style={styles.retryButtonText}>다시 시도</Text>
            </Pressable>
          </View>
        </NetworkErrorFallback>
      ) : (
        <>
          {/* 피그마 FAQ-v2: 칩 줄은 화면 폭을 넘어서 옆으로 넘긴다. */}
          <ScrollView
            horizontal
            showsHorizontalScrollIndicator={false}
            style={styles.filterScroller}
            contentContainerStyle={styles.filterWrap}
          >
            {FAQ_CATEGORY_FILTERS.map((item) => {
              const active = selectedCategory === item.key;
              return (
                <Pressable
                  key={item.key}
                  accessibilityRole="button"
                  accessibilityState={{ selected: active }}
                  onPress={() => selectCategory(item.key)}
                  style={[styles.filterChip, active ? styles.filterChipActive : null]}
                >
                  <Text style={[styles.filterText, active ? styles.filterTextActive : null]}>{item.label}</Text>
                </Pressable>
              );
            })}
          </ScrollView>
          <ScrollView style={styles.scroller} contentContainerStyle={[styles.content, visibleFAQs.length === 0 ? styles.contentEmpty : null]}>
            {visibleFAQs.length === 0 ? (
              <EmptyState icon={<EmptyDocumentIcon size={32} />} title="등록된 자주 묻는 질문이 없어요" description="궁금한 점은 건의사항에 남겨주세요" />
            ) : null}

            {visibleFAQs.map((item, index) => {
              const presentation = faqRowPresentation(expandedFaqIds, item.id);
              return (
                <View key={item.id} style={[styles.faqItem, index === visibleFAQs.length - 1 ? styles.faqItemLast : null]}>
                  <Pressable
                    accessibilityRole="button"
                    accessibilityState={{ expanded: presentation.expanded }}
                    onPress={() => toggleFAQ(item.id)}
                    style={styles.questionRow}
                  >
                    <Text style={[styles.questionText, presentation.expanded ? styles.questionTextExpanded : null]}>{item.question}</Text>
                    <View style={[styles.chevron, presentation.expanded ? styles.chevronExpanded : null]}>
                      <ChevronDownIcon />
                    </View>
                  </Pressable>
                  {presentation.showAnswer ? (
                    <View style={styles.answerBox}>
                      {faqAnswerParagraphs(item.answer).map((paragraph, paragraphIndex) => (
                        <Text key={paragraphIndex} style={styles.answerText}>{paragraph}</Text>
                      ))}
                      {item.attachments
                        .filter((attachment) => attachment.content_type.startsWith("image/"))
                        .map((attachment) => (
                          <NaturalAspectMediaImage
                            key={attachment.id}
                            media={attachment}
                            style={styles.answerImage}
                          />
                        ))}
                    </View>
                  ) : null}
                </View>
              );
            })}
          </ScrollView>
        </>
      )}
    </View>
  );
}

const styles = StyleSheet.create({
  screen: {
    flex: 1,
    backgroundColor: COLORS.bg,
  },
  scroller: {
    flex: 1,
  },
  content: {
    flexGrow: 1,
    paddingHorizontal: 16,
    paddingBottom: 20,
  },
  contentEmpty: {
    paddingBottom: 0,
  },
  center: {
    flex: 1,
    alignItems: "center",
    justifyContent: "center",
    gap: 12,
  },
  errorText: {
    color: COLORS.muted,
    fontSize: 14,
  },
  retryButton: {
    borderRadius: 8,
    backgroundColor: COLORS.primary,
    paddingHorizontal: 18,
    height: BUTTON_HEIGHT,
    alignItems: "center",
    justifyContent: "center",
  },
  retryButtonText: {
    color: "#FFFFFF",
    ...BUTTON_TEXT,
    fontWeight: "700",
  },
  filterScroller: {
    flexGrow: 0,
  },
  filterWrap: {
    flexDirection: "row",
    gap: 8,
    paddingHorizontal: 16,
    paddingTop: 4,
    paddingBottom: 14,
  },
  // 공지 목록 칩과 같은 모양(피그마 12/09 22번): 높이 30 · 좌우 14 · 13 Regular
  filterChip: {
    alignItems: "center",
    justifyContent: "center",
    borderRadius: 999,
    backgroundColor: COLORS.bg,
    borderWidth: 0.5,
    borderColor: COLORS.border,
    height: 30,
    paddingHorizontal: 14,
  },
  filterChipActive: {
    backgroundColor: COLORS.text,
    borderColor: COLORS.text,
  },
  filterText: {
    color: COLORS.muted,
    fontSize: 13,
    fontWeight: "400",
    lineHeight: 16,
  },
  filterTextActive: {
    color: COLORS.bg,
  },
  // 피그마 FAQ-v2 질문 줄: 한 줄 56(위 16 · 글 24 · 아래 15 + 구분선 1). 마지막 줄은 구분선 없음.
  // 펼치면(FAQ-v2-Expanded) 질문 아래 16 → 답변 상자 → 아래 16(구분선 포함).
  faqItem: {
    gap: 16,
    paddingTop: 16,
    paddingBottom: 15,
    borderBottomWidth: 1,
    borderBottomColor: COLORS.border,
  },
  faqItemLast: {
    paddingBottom: 16,
    borderBottomWidth: 0,
  },
  questionRow: {
    flexDirection: "row",
    alignItems: "flex-start",
    gap: 12,
  },
  // 화살표 16 칸을 질문 첫 줄(24) 가운데에 둔다.
  chevron: {
    marginTop: 4,
  },
  chevronExpanded: {
    transform: [{ rotate: "180deg" }],
  },
  answerBox: {
    gap: 10,
    borderRadius: 8,
    backgroundColor: COLORS.answerBg,
    paddingVertical: 14,
    paddingHorizontal: 16,
  },
  answerImage: {
    borderRadius: 8,
    overflow: "hidden",
  },
  questionText: {
    flex: 1,
    color: COLORS.text,
    fontSize: 15,
    fontWeight: "400", // 피그마 FAQ-v2: Regular
    lineHeight: 24,
  },
  questionTextExpanded: {
    fontWeight: "500", // 피그마 FAQ-v2-Expanded: 펼친 질문은 Medium
  },
  answerText: {
    color: COLORS.answerText,
    fontSize: 14,
    fontWeight: "400",
    lineHeight: 22.4, // 160%
  },
});
