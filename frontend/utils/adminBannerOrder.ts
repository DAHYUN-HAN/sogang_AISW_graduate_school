export type BannerDropPosition = "before" | "after";

export function moveBannerOrder(
  ids: readonly number[],
  sourceId: number,
  targetId: number,
  position: BannerDropPosition,
): number[] | null {
  const source = ids.indexOf(sourceId);
  const target = ids.indexOf(targetId);
  if (source < 0 || target < 0 || source === target) return null;
  const targetAfterRemoval = source < target ? target - 1 : target;
  const insertion = position === "after" ? targetAfterRemoval + 1 : targetAfterRemoval;
  if (insertion === source) return null;

  const result = [...ids];
  result.splice(source, 1);
  result.splice(insertion, 0, sourceId);
  return result;
}

type VerticalBounds = { top: number; bottom: number };

export function bannerDropSide(pointerY: number, row: VerticalBounds, viewport: VerticalBounds): {
  position: BannerDropPosition;
  inset: number;
} {
  const top = Math.max(row.top, viewport.top);
  const bottom = Math.min(row.bottom, viewport.bottom);
  return pointerY < (top + bottom) / 2
    ? { position: "before", inset: top - row.top }
    : { position: "after", inset: row.bottom - bottom };
}
