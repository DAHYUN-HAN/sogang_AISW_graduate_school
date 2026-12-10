import { useEffect, useState } from "react";
import { Image, StyleSheet, View } from "react-native";

import { AppText as Text } from "./AppTypography";
import MediaImage from "./MediaImage";
import { useMediaAccessUrl } from "../hooks/useMediaAccessUrl";
import { ALBUM_COUNT_INSET, containSize } from "../utils/albumPhotoLayout";
import type { MediaReference } from "../utils/mediaAccess";

type Props = {
  media: MediaReference;
  width: number;
  height: number;
  position: number;
  total: number;
};

/**
 * 사진첩 상세의 한 장 (피그마 PhotoTab/Detail-v2-가로·세로).
 * 같은 사진을 칸에 꽉 차게 키워 흐리게 깔고, 그 위에 원본 비율 그대로 올린다.
 * "1 / N"은 칸이 아니라 실제 사진의 오른쪽 아래에 붙는다.
 */
export default function AlbumPhotoPage({ media, width, height, position, total }: Props) {
  const { uri } = useMediaAccessUrl(media);
  const [aspectRatio, setAspectRatio] = useState<number | null>(null);

  useEffect(() => {
    if (!uri) return;
    let cancelled = false;
    Image.getSize(
      uri,
      (w, h) => {
        if (!cancelled && w > 0 && h > 0) setAspectRatio(w / h);
      },
      () => undefined,
    );
    return () => {
      cancelled = true;
    };
  }, [uri]);

  const photo = containSize(width, height, aspectRatio);
  const sideGap = (width - photo.width) / 2;
  const verticalGap = (height - photo.height) / 2;

  return (
    <View style={[styles.page, { width, height }]}>
      {/* 배경 블러: 사진을 1/BLUR_SHRINK 크기로 줄여 흐린 뒤 다시 키운다. 안드로이드 기본 블러는
          중간 강도에서 얼룩져 보이는데, 작게 흐린 걸 키우면 색만 매끈하게 번진다.
          가장자리가 투명하게 빠지지 않도록 BLUR_OVERSCAN만큼 더 키운다. */}
      <View style={styles.blurWrap}>
        <MediaImage
          media={media}
          blurRadius={BLUR_RADIUS}
          resizeMode="cover"
          style={{
            width: width / BLUR_SHRINK,
            height: height / BLUR_SHRINK,
            transform: [{ scale: BLUR_SHRINK * BLUR_OVERSCAN }],
          }}
        />
      </View>
      {/* 사진 색은 살리되 가운데 사진이 묻히지 않도록 아주 살짝만 어둡게 덮는다 (12%). */}
      <View style={styles.blurDim} />
      <View style={styles.photoWrap}>
        <MediaImage media={media} resizeMode="contain" style={{ width: photo.width, height: photo.height }} />
      </View>
      <View
        pointerEvents="none"
        style={[styles.count, { right: sideGap + ALBUM_COUNT_INSET, bottom: verticalGap + ALBUM_COUNT_INSET }]}
      >
        <Text style={styles.countText}>{position} / {total}</Text>
      </View>
    </View>
  );
}

// 배경 블러 값. 피그마에는 단색(#6E86B0)만 있어 화면을 보며 정했다(2026-12-07).
const BLUR_SHRINK = 16;
const BLUR_RADIUS = 10;
const BLUR_OVERSCAN = 1.2;

const styles = StyleSheet.create({
  page: {
    overflow: "hidden",
    backgroundColor: "#EEF2F7",
  },
  blurWrap: {
    ...StyleSheet.absoluteFillObject,
    alignItems: "center",
    justifyContent: "center",
  },
  blurDim: {
    ...StyleSheet.absoluteFillObject,
    backgroundColor: "rgba(0,0,0,0.12)",
  },
  photoWrap: {
    ...StyleSheet.absoluteFillObject,
    alignItems: "center",
    justifyContent: "center",
  },
  // 피그마: 높이 22, 모서리 11, 검정 40%, 글자 12 Medium 흰색
  count: {
    position: "absolute",
    height: 22,
    minWidth: 48,
    paddingHorizontal: 10,
    borderRadius: 11,
    backgroundColor: "rgba(0,0,0,0.4)",
    alignItems: "center",
    justifyContent: "center",
  },
  countText: {
    color: "#FFFFFF",
    fontSize: 12,
    fontWeight: "400", // 피그마 12/09(22번): 사진 장수 표시는 12 Regular
    lineHeight: 14,
  },
});
