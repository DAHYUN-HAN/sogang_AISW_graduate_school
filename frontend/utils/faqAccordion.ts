export type FAQAccordionState = ReadonlySet<number>;

export type FAQRowPresentation = {
  expanded: boolean;
  chevron: "chevron-down" | "chevron-up";
  showAnswer: boolean;
};

export function createFaqAccordionState(): Set<number> {
  return new Set<number>();
}

export function toggleFaqExpansion(current: FAQAccordionState, faqId: number): Set<number> {
  const next = new Set(current);
  if (next.has(faqId)) {
    next.delete(faqId);
  } else {
    next.add(faqId);
  }
  return next;
}

// 피그마 FAQ-v2-Expanded: 답변은 빈 줄로 나눈 문단마다 10 띄운다. 한 줄 바꿈은 문단 안에 그대로 둔다.
export function faqAnswerParagraphs(answer: string): string[] {
  return answer
    .replace(/\r\n?/g, "\n")
    .split(/\n[ \t]*\n/)
    .map((paragraph) => paragraph.trim())
    .filter((paragraph) => paragraph.length > 0);
}

export function faqRowPresentation(state: FAQAccordionState, faqId: number): FAQRowPresentation {
  const expanded = state.has(faqId);
  return {
    expanded,
    chevron: expanded ? "chevron-up" : "chevron-down",
    showAnswer: expanded,
  };
}
