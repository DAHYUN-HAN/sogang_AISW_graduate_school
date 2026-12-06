import { useQueryClient } from "@tanstack/react-query";
import { useEffect, useRef, useState } from "react";
import { Image, Modal, StyleSheet, View } from "react-native";
import { AppText as Text } from "../AppTypography";
import MediaImage from "../MediaImage";
import { invalidatePostMutationCaches, postMutationCacheTargets } from "../../hooks/usePosts";
import { postApi } from "../../services/api";
import { useUserStore } from "../../stores/userStore";
import type { ApiSuccess, Board, MediaAsset, PostListItem } from "../../types";
import { adminRepresentativeImagePreview } from "../../utils/adminRepresentativeImagePreview";
import { assertUploadSize, inferDocumentContentType } from "../../utils/documentFiles";
import { pickContentImage, uploadPickedFile } from "../../utils/mediaPicker";
import { ActionButton, COLORS } from "./AdminControls";

export const adminBoardPostsTableQueryKey = ["admin-posts", "board-console"] as const;

type Props = {
  post: PostListItem;
  board: Board;
  sessionGeneration: number;
  onClose: () => void;
};

type Candidate = {
  version: number;
  file: NonNullable<Awaited<ReturnType<typeof pickContentImage>>>;
  uri: string;
  objectUrl?: string;
  preview: "loading" | "ready" | "failed";
};

export default function AdminClubRepresentativeImageDialog({ post, board, sessionGeneration, onClose }: Props) {
  const queryClient = useQueryClient();
  const [candidate, setCandidate] = useState<Candidate | null>(null);
  const [operation, setOperation] = useState<"picking" | "saving" | null>(null);
  const [error, setError] = useState<string | null>(null);
  const mounted = useRef(false);
  const inFlight = useRef<typeof operation>(null);
  const uploaded = useRef<MediaAsset | null>(null);
  const candidateVersion = useRef(0);

  useEffect(() => {
    mounted.current = true;
    return () => { mounted.current = false; };
  }, []);

  const objectUrl = candidate?.objectUrl;
  useEffect(() => () => {
    if (objectUrl) URL.revokeObjectURL(objectUrl);
  }, [objectUrl]);

  const ownsSession = () => {
    const session = useUserStore.getState();
    return session.isAuthenticated && session.user?.role === "admin" && session.sessionGeneration === sessionGeneration;
  };

  const begin = (next: NonNullable<typeof operation>) => {
    if (inFlight.current || !mounted.current || !ownsSession()) return false;
    inFlight.current = next;
    setOperation(next);
    setError(null);
    return true;
  };

  const finish = () => {
    inFlight.current = null;
    if (mounted.current && ownsSession()) setOperation(null);
  };

  const selectImage = async () => {
    if (!begin("picking")) return;
    try {
      const file = await pickContentImage();
      if (!file || !mounted.current || !ownsSession()) return;
      setCandidate(null);
      uploaded.current = null;
      assertUploadSize(file);
      const type = inferDocumentContentType(file.name, file.type);
      if (!type.startsWith("image/")) {
        setError("이미지 파일을 선택해 주세요.");
        return;
      }
      const version = ++candidateVersion.current;
      if ("uri" in file) {
        setCandidate({ version, file, uri: file.uri, preview: "loading" });
      } else {
        const normalizedFile = file.type === type ? file : new File([file], file.name, { type, lastModified: file.lastModified });
        const preview = await adminRepresentativeImagePreview(normalizedFile);
        if (!mounted.current || !ownsSession()) return;
        const previewUrl = URL.createObjectURL(preview);
        setCandidate({ version, file: normalizedFile, uri: previewUrl, objectUrl: previewUrl, preview: "loading" });
      }
    } catch (failure) {
      if (mounted.current && ownsSession()) {
        setError(failure instanceof Error && failure.message.startsWith("FILE_TOO_LARGE:")
          ? "10MB 이하의 이미지를 선택해 주세요." : "이미지를 선택하거나 미리 볼 수 없습니다. 다른 이미지를 선택해 주세요.");
      }
    } finally {
      finish();
    }
  };

  const save = async () => {
    if (candidate?.preview !== "ready" || !begin("saving")) return;
    const request = { sessionGeneration, skipAppErrorOverlay: true };
    try {
      const replacement = uploaded.current ?? await uploadPickedFile(candidate.file, undefined, false, request);
      if (!ownsSession()) return;
      uploaded.current = replacement;
      await postApi.replaceRepresentativeImage(post.id, replacement.id, request);
      if (!ownsSession()) return;

      await queryClient.cancelQueries({ queryKey: adminBoardPostsTableQueryKey });
      if (!ownsSession()) return;
      queryClient.setQueriesData<ApiSuccess<PostListItem[]>>({ queryKey: adminBoardPostsTableQueryKey }, (page) => page && ({
        ...page,
        data: page.data.map((item) => item.id === post.id ? {
          ...item, thumbnail_media_id: replacement.id, thumbnail_url: replacement.url ?? null,
        } : item),
      }));
      void Promise.allSettled([
        queryClient.invalidateQueries({ queryKey: ["admin-posts"] }),
        invalidatePostMutationCaches(queryClient, postMutationCacheTargets(post.board_id, board)),
        queryClient.invalidateQueries({ queryKey: ["post", post.id] }),
      ]);
      if (mounted.current && ownsSession()) onClose();
    } catch {
      if (mounted.current && ownsSession()) setError("대표 이미지를 저장하지 못했습니다. 다시 시도해 주세요.");
    } finally {
      finish();
    }
  };

  const updatePreview = (version: number, preview: "ready" | "failed") => {
    setCandidate((current) => current?.version === version && current.preview === "loading"
      ? { ...current, preview } : current);
  };

  const close = () => { if (inFlight.current !== "saving") onClose(); };
  const hasCurrent = Boolean(post.thumbnail_media_id || post.thumbnail_url);
  const heading = hasCurrent ? "대표 이미지 변경" : "대표 이미지 등록";

  return (
    <Modal visible transparent animationType="fade" accessibilityLabel={heading} onRequestClose={close}>
      <View style={styles.overlay}>
        <View accessibilityViewIsModal style={styles.dialog}>
          <View style={styles.heading}>
            <Text accessibilityRole="header" style={styles.title}>{heading}</Text>
            <Text style={styles.muted}>{post.title}</Text>
          </View>
          <View style={styles.previews}>
            <View style={styles.previewColumn}>
              <Text style={styles.label}>현재 대표 이미지</Text>
              <View style={styles.preview}>
                {hasCurrent ? (
                  <MediaImage accessible accessibilityLabel="현재 대표 이미지" media={{ id: post.thumbnail_media_id, url: post.thumbnail_url }}
                    resizeMode="contain" style={styles.image} />
                ) : <Text style={styles.muted}>등록된 이미지 없음</Text>}
              </View>
            </View>
            <View style={styles.previewColumn}>
              <Text style={styles.label}>새 이미지 미리보기</Text>
              <View style={styles.preview}>
                {!candidate ? <Text style={styles.muted}>선택한 이미지 없음</Text> : candidate.preview === "failed" ? (
                  <Text accessibilityRole="alert" style={styles.error}>미리보기를 표시할 수 없습니다. 다른 이미지를 선택해 주세요.</Text>
                ) : (
                  <Image key={candidate.version} accessible accessibilityLabel="새 대표 이미지 미리보기" source={{ uri: candidate.uri }}
                    resizeMode="contain" onLoad={() => updatePreview(candidate.version, "ready")}
                    onError={() => updatePreview(candidate.version, "failed")} style={styles.image} />
                )}
              </View>
              {candidate ? <Text style={styles.muted} numberOfLines={1}>{candidate.file.name}</Text> : null}
            </View>
          </View>
          {error ? <Text accessibilityRole="alert" style={styles.error}>{error}</Text> : null}
          <View style={styles.actions}>
            <ActionButton label={operation === "picking" ? "이미지 확인 중" : "이미지 선택"} tone="outline" disabled={operation !== null} onPress={selectImage} />
            <ActionButton label="취소" tone="outline" disabled={operation === "saving"} onPress={close} />
            <ActionButton label={operation === "saving" ? "저장 중" : "저장"} disabled={candidate?.preview !== "ready" || operation !== null} onPress={save} />
          </View>
        </View>
      </View>
    </Modal>
  );
}

const styles = StyleSheet.create({
  overlay: { flex: 1, justifyContent: "center", alignItems: "center", padding: 24, backgroundColor: "rgba(21,23,28,0.42)" },
  dialog: { width: "100%", maxWidth: 528, padding: 24, borderRadius: 12, backgroundColor: COLORS.surface, gap: 18 },
  heading: { gap: 4 },
  title: { color: COLORS.text, fontSize: 20, fontWeight: "600" },
  muted: { color: COLORS.muted, fontSize: 13, lineHeight: 19 },
  label: { color: COLORS.text, fontSize: 13, fontWeight: "600" },
  previews: { flexDirection: "row", flexWrap: "wrap", gap: 12 },
  previewColumn: { flexGrow: 1, flexBasis: 155, minWidth: 0, gap: 7 },
  preview: { height: 146, alignItems: "center", justifyContent: "center", paddingHorizontal: 8, overflow: "hidden",
    borderWidth: 1, borderColor: COLORS.border, borderRadius: 8, backgroundColor: COLORS.surfaceAlt },
  image: { width: "100%", height: "100%" },
  actions: { flexDirection: "row", flexWrap: "wrap", justifyContent: "flex-end", gap: 8 },
  error: { color: COLORS.error, fontSize: 13, lineHeight: 19 },
});
