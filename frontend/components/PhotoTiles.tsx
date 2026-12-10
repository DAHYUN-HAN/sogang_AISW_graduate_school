import { useCallback, useState } from "react";
import { StyleSheet, View, type LayoutChangeEvent } from "react-native";
import Svg, { Path } from "react-native-svg";

import { AppText as Text } from "./AppTypography";

// 첨부 사진 줄 공통 규칙(피그마 2026-12-09 수정 요청 18번).
// - 한 줄 4칸 균등 + 간격 8. 폰 폭이 달라도 양옆이 맞도록 줄 폭에서 칸 크기를 계산한다.
//   (360 폭 기준 글쓰기·상조회 74, 활동 인증은 사진 상자 안쪽 16 때문에 66)
// - ⓧ: 지름 16, 검정 55%, 사진 안쪽 위·오른쪽 4.
// - 추가 칸: 회색 #F4F5F7, 테두리 1 #E1E4E9, 둥글기 8, 가는 '+' 14 #A6ACB7, 아래 '개수/최대' 11 #8A919C.
export const PHOTO_GRID_COLUMNS = 4;
export const PHOTO_GRID_GAP = 8;

export function photoTileSize(rowWidth: number, columns = PHOTO_GRID_COLUMNS, gap = PHOTO_GRID_GAP) {
  // 소수점 때문에 마지막 칸이 다음 줄로 넘어가지 않게 내림한다.
  return Math.floor(((rowWidth - gap * (columns - 1)) / columns) * 100) / 100;
}

/**
 * 사진 줄의 칸 크기. 줄(View)의 onLayout에 붙이면 실제 폭으로 계산한다.
 * horizontalInset은 줄 안쪽 좌우 여백(테두리 포함)의 합이다.
 */
export function usePhotoGridTile(fallbackSize: number, horizontalInset = 0) {
  const [width, setWidth] = useState(0);
  const onLayout = useCallback((event: LayoutChangeEvent) => setWidth(event.nativeEvent.layout.width), []);
  return { onLayout, size: width > 0 ? photoTileSize(width - horizontalInset) : fallbackSize };
}

/** 사진 위 ⓧ 모양. 누르는 범위는 감싸는 Pressable이 정한다. */
export function PhotoRemoveBadge() {
  return (
    <View style={styles.removeBadge}>
      <Svg width={16} height={16} viewBox="0 0 16 16" fill="none">
        <Path d="M5.5 5.5L10.5 10.5M10.5 5.5L5.5 10.5" stroke="#FFFFFF" strokeWidth={1.4} strokeLinecap="round" />
      </Svg>
    </View>
  );
}

/** 사진 줄 끝의 추가 칸. 개수가 최대에 닿으면 화면이 이 칸을 숨긴다. */
export function PhotoAddTile({ size, count, limit }: { size: number; count: number; limit: number }) {
  return (
    <View style={[styles.addTile, { width: size, height: size }]}>
      <Svg width={14} height={14} viewBox="0 0 14 14" fill="none">
        <Path d="M0 7H14M7 0V14" stroke="#A6ACB7" strokeWidth={1.5} />
      </Svg>
      <Text style={styles.addCount}>{`${count}/${limit}`}</Text>
    </View>
  );
}

export const PHOTO_REMOVE_INSET = 4;

const styles = StyleSheet.create({
  removeBadge: {
    width: 16,
    height: 16,
    borderRadius: 8,
    backgroundColor: "rgba(0, 0, 0, 0.55)",
  },
  addTile: {
    alignItems: "center",
    justifyContent: "center",
    gap: 4,
    borderWidth: 1,
    borderColor: "#E1E4E9",
    borderRadius: 8,
    backgroundColor: "#F4F5F7",
  },
  addCount: {
    color: "#8A919C",
    fontSize: 11,
    fontWeight: "400",
    lineHeight: 13,
  },
});
