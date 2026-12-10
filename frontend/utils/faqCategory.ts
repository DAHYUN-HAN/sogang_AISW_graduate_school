// FAQ 분류 칩(피그마 Screen/Council/FAQ-v2). DB faqs.category에는 영문 키를 넣고,
// 화면 이름은 여기서만 정한다. 비어 있거나 모르는 값은 '기타'로 본다.
export const FAQ_CATEGORIES = [
  { key: "course", label: "수강신청" },
  { key: "other_grad", label: "타 대학원 · 청강" },
  { key: "graduation", label: "학사 · 졸업" },
  { key: "etc", label: "기타" },
] as const;

export type FAQCategoryKey = (typeof FAQ_CATEGORIES)[number]["key"];
export type FAQCategoryFilter = "all" | FAQCategoryKey;

export const FAQ_CATEGORY_FILTERS: readonly { key: FAQCategoryFilter; label: string }[] = [
  { key: "all", label: "전체" },
  ...FAQ_CATEGORIES,
];

const KNOWN_KEYS = new Set<string>(FAQ_CATEGORIES.map((item) => item.key));

export function faqCategoryKey(category: string | null | undefined): FAQCategoryKey {
  const value = category?.trim() ?? "";
  return KNOWN_KEYS.has(value) ? (value as FAQCategoryKey) : "etc";
}

export function filterFaqsByCategory<T extends { category?: string | null }>(
  faqs: readonly T[],
  filter: FAQCategoryFilter,
): T[] {
  if (filter === "all") return [...faqs];
  return faqs.filter((item) => faqCategoryKey(item.category) === filter);
}
