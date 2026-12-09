import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import test from "node:test";

import { faqAnswerParagraphs } from "../utils/faqAccordion";
import { FAQ_CATEGORY_FILTERS, faqCategoryKey, filterFaqsByCategory } from "../utils/faqCategory";

const FAQ_SCREEN = "app/(tabs)/(home,notices,community,participation,council)/faq.tsx";

test("FAQ 분류 칩은 피그마 FAQ-v2 순서대로 전체 · 수강신청 · 타 대학원 · 청강 · 학사 · 졸업 · 기타", () => {
  assert.deepEqual(
    FAQ_CATEGORY_FILTERS.map((item) => item.label),
    ["전체", "수강신청", "타 대학원 · 청강", "학사 · 졸업", "기타"],
  );
  assert.deepEqual(
    FAQ_CATEGORY_FILTERS.map((item) => item.key),
    ["all", "course", "other_grad", "graduation", "etc"],
  );
});

test("FAQ 분류가 비어 있거나 모르는 값이면 기타로 본다", () => {
  assert.equal(faqCategoryKey("course"), "course");
  assert.equal(faqCategoryKey(" graduation "), "graduation");
  assert.equal(faqCategoryKey(null), "etc");
  assert.equal(faqCategoryKey(undefined), "etc");
  assert.equal(faqCategoryKey(""), "etc");
  assert.equal(faqCategoryKey("general"), "etc");
  assert.equal(faqCategoryKey("원우회"), "etc");
});

test("FAQ 분류 칩을 고르면 그 분류 질문만 원래 순서대로 남는다", () => {
  const faqs = [
    { id: 1, category: "course" },
    { id: 2, category: "other_grad" },
    { id: 3, category: "course" },
    { id: 4, category: "general" },
    { id: 5 },
  ];
  assert.deepEqual(filterFaqsByCategory(faqs, "all").map((item) => item.id), [1, 2, 3, 4, 5]);
  assert.deepEqual(filterFaqsByCategory(faqs, "course").map((item) => item.id), [1, 3]);
  assert.deepEqual(filterFaqsByCategory(faqs, "etc").map((item) => item.id), [4, 5]);
  assert.deepEqual(filterFaqsByCategory(faqs, "graduation"), []);
});

test("FAQ 답변은 빈 줄마다 문단을 나누고, 한 줄 바꿈은 문단 안에 둔다", () => {
  assert.deepEqual(faqAnswerParagraphs("첫 문단.\n\n둘째 문단\n- 목록\r\n\r\n  셋째  \n\n\n"), [
    "첫 문단.",
    "둘째 문단\n- 목록",
    "셋째",
  ]);
  assert.deepEqual(faqAnswerParagraphs("한 문단"), ["한 문단"]);
});

test("FAQ 펼친 답변은 피그마 FAQ-v2-Expanded대로 회색 상자 · 14 Regular #4B5160 · 문단 간격 10, 질문은 Medium", () => {
  const source = readFileSync(FAQ_SCREEN, "utf8");
  assert.doesNotMatch(source, /answerBadge/);
  assert.match(source, /answerBox: \{\s+gap: 10,\s+borderRadius: 8,\s+backgroundColor: COLORS\.answerBg,\s+paddingVertical: 14,\s+paddingHorizontal: 16,/);
  assert.match(source, /answerBg: "#F4F5F7"/);
  assert.match(source, /answerText: \{\s+color: COLORS\.answerText,\s+fontSize: 14,\s+fontWeight: "400",\s+lineHeight: 22\.4,/);
  assert.match(source, /presentation\.expanded \? styles\.questionTextExpanded : null/);
  assert.match(source, /faqItem: \{\s+gap: 16,/);
});

test("FAQ 분류 칩을 바꾸면 펼친 답변을 모두 닫고, 같은 칩을 다시 누르면 그대로 둔다", () => {
  const source = readFileSync(FAQ_SCREEN, "utf8");
  assert.match(source, /onPress=\{\(\) => selectCategory\(item\.key\)\}/);
  assert.match(
    source,
    /const selectCategory = useCallback\(\(category: FAQCategoryFilter\) => \{\s+if \(category === selectedCategory\) return;\s+setSelectedCategory\(category\);\s+setExpandedFaqIds\(createFaqAccordionState\(\)\);/,
  );
});

test("FAQ 질문 줄은 피그마 FAQ-v2대로 Q 배지 없이 15 Regular · 줄 높이 24 · 한 줄 56", () => {
  const source = readFileSync(FAQ_SCREEN, "utf8");
  assert.doesNotMatch(source, /questionBadge/);
  assert.match(source, /questionText: \{[^}]*fontSize: 15,[^}]*fontWeight: "400",[^}]*lineHeight: 24,/s);
  assert.match(source, /faqItem: \{[^}]*paddingTop: 16,\s+paddingBottom: 15,[^}]*borderBottomWidth: 1,/s);
  assert.match(source, /index === visibleFAQs\.length - 1 \? styles\.faqItemLast : null/);
  assert.match(source, /faqItemLast: \{\s+paddingBottom: 16,\s+borderBottomWidth: 0,/);
  assert.match(source, /filterChip: \{[^}]*height: 30,[^}]*paddingHorizontal: 14,/s);
  assert.match(source, /presentation\.expanded \? styles\.chevronExpanded : null\]\}>\s+<ChevronDownIcon \/>/);
});
