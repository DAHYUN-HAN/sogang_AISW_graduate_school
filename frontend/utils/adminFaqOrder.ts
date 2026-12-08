export type FaqDropPosition = "before" | "after";

export function moveFaqOrder(
  faqIds: readonly number[],
  sourceId: number,
  targetId: number,
  position: FaqDropPosition,
): number[] | null {
  const sourceIndex = faqIds.indexOf(sourceId);
  const targetIndex = faqIds.indexOf(targetId);
  if (sourceIndex < 0 || targetIndex < 0 || sourceIndex === targetIndex) return null;

  const insertionIndex = targetIndex + (position === "after" ? 1 : 0);
  const nextIndex = sourceIndex < insertionIndex ? insertionIndex - 1 : insertionIndex;
  if (nextIndex === sourceIndex) return null;

  const next = [...faqIds];
  next.splice(sourceIndex, 1);
  next.splice(nextIndex, 0, sourceId);
  return next;
}
