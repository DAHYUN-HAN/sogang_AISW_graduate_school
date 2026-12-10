import { Ionicons } from "@expo/vector-icons";
import { useRef, useState, type Dispatch, type SetStateAction } from "react";
import { Keyboard, Linking, Platform, Pressable, StyleSheet, View, type ViewProps } from "react-native";
import { AppText as Text } from "./AppTypography";

import { resolveMediaAccessUrl } from "../hooks/useMediaAccessUrl";
import type { MediaAsset } from "../types";
import { openMediaUrl } from "../utils/mediaOpener";
import { pickAndUploadDocuments } from "../utils/mediaPicker";
import ImageViewerModal from "./ImageViewerModal";
import { AttachFileIcon, AttachmentDocumentIcon, AttachmentRemoveIcon } from "./icons";
import MediaImage from "./MediaImage";
import { PHOTO_REMOVE_INSET, PhotoAddTile, PhotoRemoveBadge, usePhotoGridTile } from "./PhotoTiles";

type Props = {
  attachments: MediaAsset[];
  onChange: Dispatch<SetStateAction<MediaAsset[]>>;
  onUploadingChange: (uploading: boolean) => void;
  isPrivate?: boolean;
  disabled?: boolean;
  title?: string;
  /**
   * 업로드·열기 실패를 그대로 넘긴다. 토스트와 모달은 화면 전체를 기준으로
   * 떠야 해서 스크롤 안에 있는 이 컴포넌트가 직접 띄울 수 없다. 원인별 표시는
   * uploadFailureFeedback을 쓰는 화면이 정한다.
   */
  onError?: (error: unknown) => void;
  /** 첨부 영역과 첨부 버튼 행의 위치. 키보드 위로 버튼을 드러내려는 화면이 쓴다. */
  onLayout?: ViewProps["onLayout"];
  onActionsLayout?: ViewProps["onLayout"];
  /** 사진+문서 합친 최대 개수(피그마 12/09 글쓰기 20개). 있으면 사진 줄 끝에 추가 칸과 '개수/최대'를 보인다. */
  limit?: number;
  /** 이미 최대일 때 추가를 누르면 부른다. 안내는 화면이 띄운다. */
  onLimitReached?: () => void;
  /** 한 번에 남은 개수보다 많이 고르면 넘친 개수로 부른다. */
  onLimitSkipped?: (skippedCount: number) => void;
};

export default function PostAttachmentEditor({ attachments, onChange, onUploadingChange, isPrivate = false, disabled = false, title = "첨부파일", onError, onLayout, onActionsLayout, limit, onLimitReached, onLimitSkipped }: Props) {
  const [uploading, setUploading] = useState(false);
  const grid = usePhotoGridTile(74);
  const [preview, setPreview] = useState<MediaAsset | null>(null);
  const busy = useRef(false);
  const unavailable = disabled || uploading;
  const imageAttachments = attachments.filter((item) => item.content_type.startsWith("image/"));
  const fileAttachments = attachments.filter((item) => !item.content_type.startsWith("image/"));

  const upload = async (previous?: MediaAsset) => {
    if (disabled || busy.current) return;
    if (!previous && limit !== undefined && attachments.length >= limit) {
      onLimitReached?.();
      return;
    }
    Keyboard.dismiss();
    busy.current = true;
    setUploading(true);
    onUploadingChange(true);
    try {
      // 넘친 개수는 고를 때 세어 두고, 남은 파일이 다 올라간 뒤에 알린다(활동 인증과 같은 순서, 2026-12-09).
      // 올리다 실패하면 실패 안내만 보인다.
      let skippedCount = 0;
      const selected = await pickAndUploadDocuments(undefined, isPrivate, {
        multiple: !previous,
        maxSelection: !previous && limit !== undefined ? limit - attachments.length : undefined,
        onSkipped: (count) => { skippedCount = count; },
      });
      if (selected.length) {
        onChange((current) => previous
          ? current.map((item) => item.id === previous.id ? selected[0] : item)
          : [...current, ...selected]);
      }
      if (skippedCount > 0) onLimitSkipped?.(skippedCount);
    } catch (uploadError) {
      onError?.(uploadError);
    } finally {
      busy.current = false;
      setUploading(false);
      onUploadingChange(false);
    }
  };

  const open = async (item: MediaAsset) => {
    if (item.content_type.startsWith("image/")) {
      setPreview(item);
      return;
    }
    try {
      const url = await resolveMediaAccessUrl(item);
      if (!url) throw new Error("MISSING_MEDIA_URL");
      await openMediaUrl(url, {
        platform: Platform.OS,
        // The signed document endpoint responds with Content-Disposition:
        // attachment, keeping this form mounted while the browser downloads.
        assignWebLocation: (uri) => window.location.assign(uri),
        openExternalUrl: (uri) => Linking.openURL(uri),
      });
    } catch (openError) {
      // 원인을 특정할 수 없어 업로드 실패와 같은 Screen/Common/UploadFailModal로 알린다.
      onError?.(openError);
    }
  };

  if (isPrivate) {
    return (
      <View style={styles.section}>
        <Text style={styles.privateTitle}>{title} · {attachments.length}</Text>
        {attachments.map((item) => {
          const isImage = item.content_type.startsWith("image/");
          return (
            <View key={item.id} style={styles.privateRow}>
              <Pressable accessibilityRole="button" accessibilityLabel={`${item.original_filename} 열기`} onPress={() => open(item)} style={styles.privateFile}>
                {isImage ? <MediaImage media={item} style={styles.privateThumbnail} resizeMode="cover" /> : (
                  <View style={styles.privateDocument}><Ionicons name="document-text-outline" size={25} color="#526078" /></View>
                )}
                <View style={styles.privateDescription}>
                  <Text numberOfLines={2} style={styles.privateFilename}>{item.original_filename}</Text>
                  <Text style={styles.privateSize}>{item.file_size < 1024 * 1024 ? `${Math.max(1, Math.round(item.file_size / 1024))} KB` : `${(item.file_size / (1024 * 1024)).toFixed(1)} MB`}</Text>
                </View>
              </Pressable>
              <View style={styles.privateActions}>
                <Pressable accessibilityRole="button" accessibilityLabel={`${item.original_filename} 변경`} disabled={unavailable} onPress={() => upload(item)} style={[styles.privateAction, unavailable && styles.disabled]}>
                  <Text style={styles.privateChange}>변경</Text>
                </Pressable>
                <Pressable accessibilityRole="button" accessibilityLabel={`${item.original_filename} 삭제`} disabled={unavailable} onPress={() => onChange((current) => current.filter((value) => value.id !== item.id))} style={[styles.privateAction, unavailable && styles.disabled]}>
                  <Text style={styles.privateRemove}>삭제</Text>
                </Pressable>
              </View>
            </View>
          );
        })}
        <View style={styles.addActions}>
          <Pressable accessibilityRole="button" accessibilityLabel="파일 추가" disabled={unavailable} onPress={() => upload()} style={[styles.privateAdd, unavailable && styles.disabled]}>
            <Ionicons name="attach" size={20} color="#46556C" />
            <Text style={styles.privateAddText}>파일 추가</Text>
          </Pressable>
        </View>
        {preview ? <ImageViewerModal images={[preview]} initialIndex={0} onClose={() => setPreview(null)} /> : null}
      </View>
    );
  }

  return (
    <View style={styles.section} onLayout={onLayout}>
      <View style={styles.addActions} onLayout={onActionsLayout}>
        <Pressable accessibilityRole="button" accessibilityLabel="파일 첨부" disabled={unavailable} onPress={() => upload()} style={[styles.add, unavailable && styles.disabled]}>
          <View style={styles.addVisual}>
            <AttachFileIcon size={16} color="#6B7280" />
            <Text style={styles.addText}>파일 첨부</Text>
          </View>
        </Pressable>
      </View>
      <Text style={styles.extensionHint}>{limit !== undefined ? `※ JPG, PNG, PDF, DOCX 첨부 가능 (최대 ${limit}개)` : "※ JPG, PNG, PDF, DOCX 첨부 가능"}</Text>

      {imageAttachments.length > 0 ? (
        <View style={styles.imageGrid} onLayout={grid.onLayout}>
          {imageAttachments.map((item) => (
            <View key={item.id} style={[styles.imageItem, { width: grid.size, height: grid.size }]}>
              <Pressable accessibilityRole="button" accessibilityLabel={`${item.original_filename} 열기`} onPress={() => open(item)}>
                <MediaImage media={item} style={[styles.imageThumb, { width: grid.size, height: grid.size }]} resizeMode="cover" />
              </Pressable>
              <Pressable accessibilityRole="button" accessibilityLabel={`${item.original_filename} 삭제`} disabled={unavailable} onPress={() => onChange((current) => current.filter((value) => value.id !== item.id))} style={[styles.imageRemove, unavailable && styles.disabled]}>
                <PhotoRemoveBadge />
              </Pressable>
            </View>
          ))}
          {limit !== undefined && attachments.length < limit ? (
            <Pressable accessibilityRole="button" accessibilityLabel="첨부 추가" disabled={unavailable} onPress={() => upload()} style={unavailable && styles.disabled}>
              <PhotoAddTile size={grid.size} count={attachments.length} limit={limit} />
            </Pressable>
          ) : null}
        </View>
      ) : null}

      {fileAttachments.length > 0 ? (
        <View style={styles.fileList}>
          {fileAttachments.map((item) => (
            <View key={item.id} style={styles.fileRow}>
              <Pressable accessibilityRole="button" accessibilityLabel={`${item.original_filename} 열기`} onPress={() => open(item)} style={styles.fileOpen}>
                <AttachmentDocumentIcon />
                <Text numberOfLines={1} style={styles.filename}>{item.original_filename}</Text>
              </Pressable>
              <Pressable accessibilityRole="button" accessibilityLabel={`${item.original_filename} 삭제`} disabled={unavailable} onPress={() => onChange((current) => current.filter((value) => value.id !== item.id))} style={[styles.fileRemove, unavailable && styles.disabled]}>
                <AttachmentRemoveIcon />
              </Pressable>
            </View>
          ))}
        </View>
      ) : null}

      {preview ? <ImageViewerModal images={[preview]} initialIndex={0} onClose={() => setPreview(null)} /> : null}
    </View>
  );
}

const styles = StyleSheet.create({
  section: { alignItems: "flex-start", gap: 8 },
  addActions: { width: "100%", flexDirection: "row", gap: 8 },
  add: { minHeight: 44, justifyContent: "center" },
  addVisual: { flexDirection: "row", alignItems: "center", gap: 6, borderWidth: 0.5, borderColor: "#E1E4E9", borderRadius: 8, backgroundColor: "#FFFFFF", paddingHorizontal: 12, paddingVertical: 8 },
  addText: { color: "#6B7280", fontSize: 13, fontWeight: "400", lineHeight: 16 },
  extensionHint: { color: "#A6ACB7", fontSize: 12, fontWeight: "400", lineHeight: 15 },
  privateTitle: { fontSize: 14, fontWeight: "600", color: "#344054" },
  privateRow: { width: "100%", flexDirection: "row", alignItems: "center", gap: 4, padding: 10, borderWidth: 1, borderColor: "#E4E7EC", borderRadius: 12, backgroundColor: "#FFFFFF" },
  privateFile: { flex: 1, minWidth: 0, flexDirection: "row", alignItems: "center", gap: 10 },
  privateThumbnail: { width: 48, height: 48, borderRadius: 8, backgroundColor: "#F2F4F7" },
  privateDocument: { width: 48, height: 48, borderRadius: 8, alignItems: "center", justifyContent: "center", backgroundColor: "#F2F4F7" },
  privateDescription: { flex: 1, minWidth: 0, gap: 4 },
  privateFilename: { fontSize: 13, lineHeight: 18, color: "#344054" },
  privateSize: { fontSize: 12, color: "#667085" },
  privateActions: { flexDirection: "row" },
  privateAction: { minWidth: 44, minHeight: 44, alignItems: "center", justifyContent: "center" },
  privateChange: { fontSize: 13, fontWeight: "600", color: "#475467" },
  privateRemove: { fontSize: 13, fontWeight: "600", color: "#B42318" },
  privateAdd: { flex: 1, flexDirection: "row", alignItems: "center", justifyContent: "center", gap: 6, minHeight: 44, borderWidth: 1, borderColor: "#D0D5DD", borderRadius: 10, backgroundColor: "#FFFFFF", paddingHorizontal: 16 },
  privateAddText: { fontSize: 13, fontWeight: "600", color: "#46556C" },
  // 피그마 12/09: 한 줄 4칸 균등 + 간격 8(360 폭에서 74). 칸 크기는 usePhotoGridTile이 줄 폭으로 정한다.
  imageGrid: { width: "100%", flexDirection: "row", flexWrap: "wrap", gap: 8 },
  imageItem: { borderRadius: 8, overflow: "hidden", backgroundColor: "#E1E4E9" },
  imageThumb: { borderRadius: 8, backgroundColor: "#E1E4E9" },
  // ⓧ는 지름 16으로 사진 안쪽 위·오른쪽 4에 보이고, 누르는 범위만 44로 넓힌다.
  imageRemove: { position: "absolute", top: 0, right: 0, width: 44, height: 44, alignItems: "flex-end", paddingTop: PHOTO_REMOVE_INSET, paddingRight: PHOTO_REMOVE_INSET },
  fileList: { width: "100%", gap: 8 },
  // 피그마 '첨부파일미리보기': 320x42, 테두리 0.5 #E1E4E9, 둥글기 8, 여백 위아래 12·좌우 14, 바탕 없음.
  // 아이콘·파일 이름·X 사이는 실제 배치 기준 5px. 피그마 테두리는 안쪽에 그려져 크기에 안 들어가므로
  // 여백에서 테두리 두께 0.5를 빼 바깥 크기를 42로 맞춘다.
  fileRow: { flexDirection: "row", alignItems: "center", gap: 5, borderWidth: 0.5, borderColor: "#E1E4E9", borderRadius: 8, paddingVertical: 11.5, paddingHorizontal: 13.5 },
  // 파일 열기도 누르는 범위만 행 높이만큼 넓힌다.
  fileOpen: { flex: 1, minWidth: 0, flexDirection: "row", alignItems: "center", gap: 5, paddingVertical: 12, marginVertical: -12 },
  filename: { flex: 1, color: "#15171C", fontSize: 13, fontWeight: "400", lineHeight: 18 },
  // X는 18x18로 보이고, 누르는 범위만 행 높이만큼 넓힌다(배치에는 영향 없음).
  fileRemove: { width: 42, height: 42, margin: -12, alignItems: "center", justifyContent: "center" },
  disabled: { opacity: 0.45 },
});
