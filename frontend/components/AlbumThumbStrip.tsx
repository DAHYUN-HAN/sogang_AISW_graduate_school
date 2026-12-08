import { useEffect, useRef, useState } from "react";
import { Pressable, ScrollView, StyleSheet } from "react-native";

import MediaImage from "./MediaImage";
import {
  ALBUM_THUMB_GAP,
  ALBUM_THUMB_SIDE_PADDING,
  ALBUM_THUMB_SIZE,
  albumThumbScrollX,
} from "../utils/albumPhotoLayout";
import type { MediaReference } from "../utils/mediaAccess";

type Props = {
  items: (MediaReference & { id: number })[];
  index: number;
  onSelect: (index: number) => void;
};

/**
 * 사진첩 상세 아래 썸네일 줄 (피그마 PhotoTab/Detail-v2).
 * 위 사진이 넘어가면 줄도 따라가서 선택된 칸이 가운데에 온다.
 * 앞쪽 몇 장은 그대로 있고, 끝쪽 몇 장은 줄 끝에 멈춰 진한 칸이 오른쪽으로 옮겨 간다.
 */
export default function AlbumThumbStrip({ items, index, onSelect }: Props) {
  const scrollRef = useRef<ScrollView | null>(null);
  const [width, setWidth] = useState(0);
  const targetX = albumThumbScrollX(index, items.length, width);

  useEffect(() => {
    scrollRef.current?.scrollTo({ x: targetX, animated: true });
  }, [targetX]);

  return (
    <ScrollView
      ref={scrollRef}
      horizontal
      showsHorizontalScrollIndicator={false}
      onLayout={(event) => setWidth(event.nativeEvent.layout.width)}
      contentContainerStyle={styles.strip}
    >
      {items.map((attachment, itemIndex) => (
        <Pressable
          key={attachment.id}
          accessibilityLabel={`${itemIndex + 1}번째 사진`}
          onPress={() => onSelect(itemIndex)}
          style={[styles.thumb, itemIndex === index ? styles.thumbActive : null]}
        >
          <MediaImage media={attachment} style={styles.image} />
        </Pressable>
      ))}
    </ScrollView>
  );
}

const styles = StyleSheet.create({
  // 높이 합계(위 20 + 52 + 아래 16)는 utils/albumPhotoLayout의 ALBUM_THUMB_STRIP_HEIGHT와 맞춘다.
  strip: {
    gap: ALBUM_THUMB_GAP,
    paddingHorizontal: ALBUM_THUMB_SIDE_PADDING,
    paddingTop: 20,
    paddingBottom: 16,
  },
  thumb: {
    width: ALBUM_THUMB_SIZE,
    height: ALBUM_THUMB_SIZE,
    borderRadius: 8,
    overflow: "hidden",
    backgroundColor: "#E5E7EB",
    // 선택 안 된 썸네일은 흐리게, 선택된 것만 진하게 (테두리 없음)
    opacity: 0.45,
  },
  thumbActive: {
    opacity: 1,
  },
  image: {
    width: "100%",
    height: "100%",
  },
});
