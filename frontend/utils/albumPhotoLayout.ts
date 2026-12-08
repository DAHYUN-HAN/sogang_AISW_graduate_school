// 사진첩 상세(피그마 PhotoTab/Detail-v2) 배치 계산.

// 피그마 360 폭에서 사진 칸이 500 높이다. 이 비율을 기본으로 쓴다.
export const ALBUM_PHOTO_RATIO = 500 / 360;
// 화면이 아주 낮아도 사진 칸이 이보다 작아지지는 않게 한다.
export const ALBUM_PHOTO_MIN_HEIGHT = 240;
// 사진 칸 아래 썸네일 줄이 차지하는 높이: 위 여백 20 + 썸네일 52 + 아래 여백 16.
export const ALBUM_THUMB_STRIP_HEIGHT = 20 + 52 + 16;
// 사진 오른쪽 아래 "1 / N" 표시와 사진 모서리 사이 간격.
export const ALBUM_COUNT_INSET = 17;

/**
 * 사진 칸 높이. 폭 × 500/360을 쓰되, 썸네일 줄까지 한 화면에 들어오지 않으면
 * 남은 높이에 맞춰 줄인다. 화면 높이를 아직 모르면(0) 비율 값을 그대로 쓴다.
 */
export function albumPhotoAreaHeight(width: number, viewportHeight: number, hasThumbs: boolean): number {
  const byRatio = Math.round(width * ALBUM_PHOTO_RATIO);
  if (viewportHeight <= 0) return byRatio;
  const available = viewportHeight - (hasThumbs ? ALBUM_THUMB_STRIP_HEIGHT : 0);
  return Math.max(ALBUM_PHOTO_MIN_HEIGHT, Math.min(byRatio, Math.floor(available)));
}

// 썸네일 줄: 크기 52, 간격 8, 좌우 여백 20 (피그마 PhotoTab/Detail-v2)
export const ALBUM_THUMB_SIZE = 52;
export const ALBUM_THUMB_GAP = 8;
export const ALBUM_THUMB_SIDE_PADDING = 20;

/**
 * 선택된 썸네일이 줄 가운데에 오도록 하는 가로 스크롤 위치.
 * 앞쪽 몇 장은 0(움직이지 않음), 끝쪽 몇 장은 줄 끝에 멈춰 진한 칸이 오른쪽으로 옮겨 간다.
 */
export function albumThumbScrollX(index: number, count: number, viewportWidth: number): number {
  if (count <= 0 || viewportWidth <= 0) return 0;
  const step = ALBUM_THUMB_SIZE + ALBUM_THUMB_GAP;
  const contentWidth = ALBUM_THUMB_SIDE_PADDING * 2 + count * ALBUM_THUMB_SIZE + (count - 1) * ALBUM_THUMB_GAP;
  const maxX = Math.max(0, contentWidth - viewportWidth);
  const thumbCenter = ALBUM_THUMB_SIDE_PADDING + index * step + ALBUM_THUMB_SIZE / 2;
  return Math.max(0, Math.min(maxX, Math.round(thumbCenter - viewportWidth / 2)));
}

/** 원본 비율을 유지한 채 칸 안에 들어가는 사진 크기(가운데 정렬 전제). */
export function containSize(
  areaWidth: number,
  areaHeight: number,
  aspectRatio: number | null,
): { width: number; height: number } {
  if (!aspectRatio || aspectRatio <= 0 || areaWidth <= 0 || areaHeight <= 0) {
    return { width: areaWidth, height: areaHeight };
  }
  if (areaWidth / areaHeight > aspectRatio) {
    return { width: Math.round(areaHeight * aspectRatio), height: areaHeight };
  }
  return { width: areaWidth, height: Math.round(areaWidth / aspectRatio) };
}
