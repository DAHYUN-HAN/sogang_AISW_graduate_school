import { Ionicons } from "@expo/vector-icons";
import * as Clipboard from "expo-clipboard";
import { LinearGradient } from "expo-linear-gradient";
import { router as expoRouter, usePathname, useFocusEffect, useLocalSearchParams } from "expo-router";
import { Fragment, useCallback, useEffect, useMemo, useRef, useState } from "react";
import { Alert as NativeAlert, BackHandler, Image, Keyboard, Linking, PanResponder, Platform, Pressable, ScrollView, StyleSheet, type TextInputKeyPressEvent, type TextStyle, View } from "react-native";
import { AppText as Text, AppTextInput as TextInput } from "../../../../../components/AppTypography";
import { FieldInput } from "../../../../../components/FieldBorder";
import { NetworkErrorFallback } from "../../../../../components/NetworkErrorState";
import { useSafeAreaInsets } from "react-native-safe-area-context";

import CommentItem from "../../../../../components/CommentItem";
import EdgeSwipeBack from "../../../../../components/EdgeSwipeBack";
import NoticePollCard from "../../../../../components/NoticePollCard";
import { noticeBodyBlocks } from "../../../../../utils/noticeBody";
import ActivityCertificationMediaImage from "../../../../../components/ActivityCertificationMediaImage";
import LoadingState from "../../../../../components/LoadingState";
import Toast from "../../../../../components/Toast";
import ImageViewerModal from "../../../../../components/ImageViewerModal";
import MediaImage, { MediaImageBackground } from "../../../../../components/MediaImage";
import PhotoPager from "../../../../../components/PhotoPager";
import NaturalAspectMediaImage from "../../../../../components/NaturalAspectMediaImage";
import { AttachDocIcon, AttachLinkIcon, BackIcon, BookmarkIcon, CalendarSmallIcon, DownloadIcon, EmptyCalendarIcon, ExternalLinkIcon, FlagIcon, ImagePlaceholderIcon, MoreIcon, PencilIcon, SendIcon, SliderNextIcon, SliderPrevIcon, TrashIcon } from "../../../../../components/icons";
import { useBoardsQuery } from "../../../../../hooks/useApi";
import { useBoardTabHighlight } from "../../../../../hooks/useBoardTabHighlight";
import { useToast } from "../../../../../hooks/useToast";
import { resolveMediaAccessUrl, useMediaAccessUrl } from "../../../../../hooks/useMediaAccessUrl";
import type { MediaReference } from "../../../../../utils/mediaAccess";
import {
  useCreateComment,
  useDeleteComment,
  useDeletePost,
  usePostComments,
  usePostDetail,
  useToggleBookmark,
  useToggleLike,
  useUpdateComment,
  useUpdateMutualAid,
  useUpdateSuggestion,
} from "../../../../../hooks/usePosts";
import { reportApi } from "../../../../../services/api";
import { useUserStore } from "../../../../../stores/userStore";
import type { MutualAidStatus } from "../../../../../types";
import {
  navigateFromPostDetail,
  postEditRouteForPostDetail,
} from "../../../../../utils/appRoutes";
import { apiErrorCode, apiErrorData } from "../../../../../utils/authValidation";
import { navigateToRoute, replaceWithRoute } from "../../../../../utils/tabNavigation";
import { commentKeyAction, commentSubmissionValue } from "../../../../../utils/commentKeyboard";
import { formatBoardDate } from "../../../../../utils/dateFormat";
import { openMediaUrl } from "../../../../../utils/mediaOpener";
import { canDeleteMutualAidRequest, canEditMutualAidRequest } from "../../../../../utils/mutualAid";
import { isAdminUser } from "../../../../../utils/permissions";
import { formatCohortName } from "../../../../../utils/userLabel";
import {
  activityCertificationBadgeLabel,
  activityDetailParticipants,
  activityParticipantTextColor,
} from "../../../../../utils/activityCertification";
import { activityCertificationDetailHeading } from "../../../../../utils/activityDetailPresentation";
import { activityImageLayoutFromMetadata, resolveActivityImageRule } from "../../../../../utils/activityImageLayout";
import { createPhotoSwipeConfig } from "../../../../../utils/photoCarouselSwipe";
import { COMMENT_DELETE_COPY } from "../../../../../utils/commentPresentation";
import { TOAST_ERROR_MESSAGES, TOAST_INFO_MESSAGES, TOAST_SUCCESS_MESSAGES } from "../../../../../utils/toast";
import {
  noticeAttachmentFrameAspectRatio,
  postDetailImagePresentation,
  shouldOpenPostAttachment,
  VERTICAL_IMAGE_FRAME_ASPECT_RATIO,
} from "../../../../../utils/postDetailImagePresentation";
import { imageDimensionsFromLoadEvent } from "../../../../../utils/imageDimensions";
import { postDetailFocusDecision } from "../../../../../utils/postDetailCache";
import { participationGuideImageSections } from "../../../../../utils/postAttachments";
import { participationApplicationUrl } from "../../../../../utils/participationGuide";
import { shouldShowPostAuthorBlock } from "../../../../../utils/postMenu";
import { postShareLink } from "../../../../../utils/postShareLink";
import { REPORT_REASONS, getReportEntryState, getReportSubmission, type ReportReason } from "../../../../../utils/reportForm";
import { createReplyTarget, getReplyComposerState, type ReplyTarget } from "../../../../../utils/replyComposer";
import { resourceCategoryLabel, resourceDetailMeta } from "../../../../../utils/resourceBoards";
import { RESOURCE_SUBJECT_SEPARATOR, resourceSubjectSegments, type ResourceSubjectTone } from "../../../../../utils/resourcePostFields";
import { adminPostRouter } from "../../../../../utils/adminPostRouter";
import { useAdminAlert } from "../../../../../utils/adminAlert";
import { BUTTON_TEXT } from "../../../../../utils/buttonText";

const COLORS = {
  primary: "#2761FF",
  primary50: "#EDF2FE",
  text: "#15171C",
  muted: "#6B7280",
  subtle: "#8A919C",
  divider: "#EEF0F3",
  surface: "#FFFFFF",
  page: "#FFFFFF",
  danger: "#B91C1C",
  danger50: "#FFF1F2",
  cyan50: "#E6F9FB",
  cyan700: "#14788A",
  green50: "#EAF8EF",
  green700: "#1F7A46",
  pink50: "#FBEAF0",
  pink700: "#993556",
  lime50: "#EAF3DE",
  lime700: "#3B6D11",
  amber50: "#FAEEDA",
  amber700: "#854F0B",
  blue50: "#E6F1FB",
  blue700: "#0C447C",
  gray50: "#F1F3F5",
  indigo50: "#EEEDFE",
  indigo700: "#3C3489",
  purple50: "#F0EEF9",
  purple700: "#6543A2",
  yellow50: "#FFF6DC",
  yellow700: "#9A6B00",
};

const ALBUM_FALLBACK_GRADIENTS: readonly (readonly [string, string])[] = [
  ["#2761FF", "#86C8FF"],
  ["#5B49C8", "#B7A4F8"],
  ["#0E7B60", "#55C69A"],
  ["#B94A2F", "#F39A7D"],
];

type ReportTarget = {
  type: "post" | "comment";
  id: number;
  label: string;
};

type WebTextInputKeyPressEvent = TextInputKeyPressEvent & {
  key?: string;
  shiftKey?: boolean;
  nativeEvent: TextInputKeyPressEvent["nativeEvent"] & {
    isComposing?: boolean;
    keyCode?: number;
  };
};


const SUGGESTION_STATUSES = [
  { value: "received", label: "대기중" },
  { value: "answered", label: "답변완료" },
];

const MUTUAL_AID_STATUSES: { value: MutualAidStatus; label: string }[] = [
  { value: "processing", label: "처리중" },
  { value: "completed", label: "완료" },
  { value: "rejected", label: "반려" },
];

function categoryLabel(value?: string | null, fallback = "게시글") {
  const raw = value?.trim();
  if (!raw) return fallback;
  const lower = raw.toLowerCase();
  if (lower.includes("event") || lower.includes("webinar") || raw.includes("행사") || raw.includes("특강")) return "행사공지";
  if (lower.includes("academic") || raw.includes("학사")) return "학사공지";
  if (raw.includes("전체")) return "공지";
  if (lower === "all" || lower.includes("other") || lower.includes("general") || raw.includes("기타")) return "기타공지";
  return raw.length <= 8 ? raw : fallback;
}

function categoryTone(label: string) {
  if (label.includes("반려")) return { bg: COLORS.pink50, fg: COLORS.pink700 };
  if (label.includes("종합")) return { bg: COLORS.yellow50, fg: COLORS.yellow700 };
  if (label.includes("행사") || label.includes("시험") || label.includes("족보")) return { bg: COLORS.pink50, fg: COLORS.pink700 };
  if (label.includes("진행중")) return { bg: COLORS.lime50, fg: COLORS.lime700 };
  if (label === "마감") return { bg: COLORS.gray50, fg: COLORS.muted };
  if (label.includes("졸업") || label.includes("논문")) return { bg: COLORS.lime50, fg: COLORS.lime700 };
  if (label.includes("인증") || label.includes("완료")) return { bg: COLORS.green50, fg: COLORS.green700 };
  if (label.includes("대기")) return { bg: COLORS.yellow50, fg: COLORS.yellow700 };
  if (label.includes("건의") || label.includes("답변")) return { bg: COLORS.cyan50, fg: COLORS.cyan700 };
  if (label.includes("후기")) return { bg: COLORS.indigo50, fg: COLORS.indigo700 };
  if (label.includes("기타")) return { bg: COLORS.purple50, fg: COLORS.purple700 };
  return { bg: COLORS.blue50, fg: COLORS.blue700 };
}

function isAdminParticipationGuideBoard(board?: { slug?: string } | null) {
  return board?.slug === "club-promo" || board?.slug === "networking-programs";
}

// 글 화면 위 제목. 지워진 글도 서버가 알려 준 게시판으로 살아 있던 글과 같은 제목을 쓴다.
function postDetailTitle(
  board: { board_type?: string; slug?: string; name?: string } | undefined,
  post?: { title: string; isCouncilActivityEntry: boolean },
) {
  return board?.board_type === "album" && post
    ? post.title
    : isAdminParticipationGuideBoard(board)
      ? board?.slug === "networking-programs" ? "네트워킹" : "동아리"
      : post?.isCouncilActivityEntry
        ? "원우회 활동내역"
      : board?.board_type === "mutual_aid"
        ? "상조회 신청 상세"
      : board?.board_type === "activity_certification"
        ? "활동 인증"
        : board?.slug === "lecture-reviews"
          ? "강의후기"
          : board?.slug === "exam-archive"
            ? "시험족보"
        : board?.board_type === "notice"
          ? "공지사항"
          : board?.name ?? "게시글";
}

function firstUrlFromText(value: string) {
  return value.match(/https?:\/\/[^\s)]+/)?.[0];
}

// 뒤로가기는 Figma TopBar의 22x22 벡터를 그대로 옮긴 BackIcon을 쓴다. Ionicons의
// chevron-back은 획 두께와 꺾임 위치가 달라 일정 화면과 다르게 보였다.
function BackButton({ onPress }: { onPress: () => void }) {
  return (
    <Pressable accessibilityLabel="뒤로" onPress={onPress} style={styles.iconButton}>
      <BackIcon size={24} color={COLORS.text} />
    </Pressable>
  );
}

// Figma Detail-Image(Horizontal|Vertical)-Reordered: 참여활동 대표 이미지는
// 가로형이면 320x240(4:3), 세로형이면 320x452 고정 박스에 cover로 채운다.
function ParticipationHeroImage({ media }: { media: MediaReference }) {
  const [aspect, setAspect] = useState<number | null>(null);
  const { uri } = useMediaAccessUrl(media);

  useEffect(() => {
    if (!uri) return;
    let cancelled = false;
    Image.getSize(
      uri,
      (width, height) => {
        if (!cancelled && width > 0 && height > 0) setAspect(width / height);
      },
      () => undefined,
    );
    return () => {
      cancelled = true;
    };
  }, [uri]);

  return (
    <View style={[styles.participationHeroBox, { aspectRatio: aspect !== null && aspect < 1 ? VERTICAL_IMAGE_FRAME_ASPECT_RATIO : 4 / 3 }]}>
      <MediaImage media={media} resizeMode="cover" style={styles.participationHeroImage} />
    </View>
  );
}

function NoticeAttachmentImage({ media }: { media: MediaReference }) {
  const [sourceAspectRatio, setSourceAspectRatio] = useState<number | null>(null);
  const { uri } = useMediaAccessUrl(media);

  useEffect(() => {
    if (!uri) return;
    let cancelled = false;
    Image.getSize(
      uri,
      (width, height) => {
        if (!cancelled && width > 0 && height > 0) setSourceAspectRatio(width / height);
      },
      () => undefined,
    );
    return () => {
      cancelled = true;
    };
  }, [uri]);

  return (
    <View
      style={[
        styles.imageAttachment,
        styles.noticeImageAttachment,
        styles.noticeImageRadius,
        { aspectRatio: noticeAttachmentFrameAspectRatio(sourceAspectRatio) },
      ]}
    >
      <MediaImage
        media={media}
        onLoad={(event) => {
          const dimensions = imageDimensionsFromLoadEvent(event);
          if (dimensions) setSourceAspectRatio(dimensions.width / dimensions.height);
        }}
        resizeMode="contain"
        style={styles.noticeAttachmentImage}
      />
    </View>
  );
}

export default function PostDetailScreen() {
  const adminAlert = useAdminAlert();
  const adminPathname = usePathname();
  const Alert = adminPathname.startsWith("/admin/") ? adminAlert : NativeAlert;
  const adminWorkspace = adminPathname.startsWith("/admin/");
  const { toast, showToast, hideToast } = useToast();
  const router = useMemo(() => adminPostRouter(expoRouter, adminWorkspace), [adminWorkspace]);
  const params = useLocalSearchParams<{ postId: string; fromBoardId?: string; returnTo?: string }>();
  const insets = useSafeAreaInsets();
  const postId = Number(params.postId);
  const lastFocusedPostIdRef = useRef<number | null>(null);
  const userId = useUserStore((state) => state.userId);
  const currentUser = useUserStore((state) => state.user);

  const { data: postRes, isError, error, isLoading, refetch } = usePostDetail(postId);
  const { data: boardsRes } = useBoardsQuery();

  const post = postRes?.data;
  const boards = boardsRes?.data.flatMap((group) => group.boards) ?? [];
  const board = boards.find((item) => item.id === post?.board_id);
  // 피그마 Screen/Notice/Detail-Deleted: 지워진 글은 서버가 게시판을 알려 준다.
  const deletedBoardId = apiErrorCode(error) === "POST_DELETED" ? apiErrorData(error)?.board_id : undefined;
  const deletedBoard = deletedBoardId === undefined ? undefined : boards.find((item) => item.id === deletedBoardId);
  useBoardTabHighlight(board);
  const isMutualAidRequest = board?.board_type === "mutual_aid";
  const isSuggestionRequest = board?.board_type === "suggestion";
  const isNotice = board?.board_type === "notice" || post?.is_notice === true;
  const isResource = board?.board_type === "resource";
  // 강의후기·시험족보의 교수명·난이도·만족도. 값이 없는 예전 글은 빈 배열이라 줄이 빠진다.
  const subjectSegments = resourceSubjectSegments(board?.slug, post?.metadata);
  const commentsDisabled = isMutualAidRequest || isSuggestionRequest || isNotice || board?.board_type === "activity_certification" || board?.board_type === "activity_history";
  const { data: commentRes } = usePostComments(postId, Boolean(board) && !commentsDisabled);
  const comments = commentRes?.data ?? [];

  const [commentText, setCommentText] = useState("");
  const [commentInputHeight, setCommentInputHeight] = useState(36); // Figma: 입력창 36h
  const commentSubmitLockRef = useRef(false);
  const commentInputRef = useRef<TextInput>(null);
  const [replyTarget, setReplyTarget] = useState<ReplyTarget | null>(null);
  const replyComposer = getReplyComposerState(replyTarget);
  const [isLiked, setIsLiked] = useState(false);
  const [isBookmarked, setIsBookmarked] = useState(false);
  const [likeCount, setLikeCount] = useState(0);
  const [reportTarget, setReportTarget] = useState<ReportTarget | null>(null);
  const [reportReason, setReportReason] = useState<ReportReason>(REPORT_REASONS[0].value);
  const [reportDetail, setReportDetail] = useState("");
  const [isReporting, setIsReporting] = useState(false);
  const [reportedTargets, setReportedTargets] = useState<Record<string, boolean>>({});
  const [suggestionStatus, setSuggestionStatus] = useState("received");
  const [suggestionReply, setSuggestionReply] = useState("");
  const [mutualAidStatus, setMutualAidStatus] = useState<MutualAidStatus>("processing");
  const [mutualAidRejectionReason, setMutualAidRejectionReason] = useState("");
  const [showPostMenu, setShowPostMenu] = useState(false);
  const [showDeleteConfirm, setShowDeleteConfirm] = useState(false);
  const [pendingDeleteCommentId, setPendingDeleteCommentId] = useState<number | null>(null);
  const [galleryIndex, setGalleryIndex] = useState(0);
  const [viewerIndex, setViewerIndex] = useState<number | null>(null);

  // 사진을 좌우로 쓸어 넘긴다. 제스처를 '움직였을 때만' 가져오므로 그냥 탭하면
  // 지금처럼 확대 보기가 열리고, 쓸기 시작하면 그 누름이 취소되어 확대 보기가
  // 열리지 않는다. 갤러리가 아닌 화면(공지·참여활동 안내)에서는 0을 넣어 끈다.
  // 훅은 아래 early return보다 먼저 있어야 해서, 개수는 ref로 넘긴다.
  // 활동인증은 사진 방향에 따라 프레임이 240(가로)/400(세로)으로 갈린다. 넘기는
  // 동안 높이가 출렁이지 않도록 이 글에서 가장 큰 프레임에 맞춘다. 방향은 사진을
  // 불러와야 알 수 있어, 각 장이 알려준 높이의 최댓값을 쓴다.
  const [activityFrameHeight, setActivityFrameHeight] = useState<number | null>(null);
  const reportActivityFrameHeight = useCallback((height: number) => {
    setActivityFrameHeight((prev) => (prev === null || height > prev ? height : prev));
  }, []);
  useEffect(() => {
    setActivityFrameHeight(null);
  }, [postId]);

  const gallerySwipeCountRef = useRef(0);
  const gallerySwipe = useMemo(
    () => PanResponder.create(createPhotoSwipeConfig(() => gallerySwipeCountRef.current, setGalleryIndex)),
    []
  );

  const likeMutation = useToggleLike(postId, post?.board_id ?? 0, board);
  const bookmarkMutation = useToggleBookmark(postId);
  const createCommentMutation = useCreateComment(postId);
  const updateCommentMutation = useUpdateComment(postId);
  const deleteCommentMutation = useDeleteComment(postId);
  const deletePostMutation = useDeletePost(postId, post?.board_id ?? 0, board);
  const updateSuggestionMutation = useUpdateSuggestion(postId);
  const updateMutualAidMutation = useUpdateMutualAid(postId);
  const caseDraft = useRef<{ postId: number; revision: number | undefined; editing: boolean } | null>(null);
  const [caseConflict, setCaseConflict] = useState(false);
  const [caseReloading, setCaseReloading] = useState(false);

  useEffect(() => {
    if (!post) return;
    setIsLiked(post.is_liked);
    setIsBookmarked(post.is_bookmarked);
    setLikeCount(post.like_count);
  }, [post]);

  useEffect(() => {
    if (!post) return;
    if (caseDraft.current?.postId === post.id && caseDraft.current.editing) return;
    caseDraft.current = {
      postId: post.id, revision: post.suggestion?.revision ?? post.mutual_aid?.revision, editing: false,
    };
    setCaseConflict(false);
    setSuggestionStatus(post.suggestion?.status ?? post.status ?? "received");
    setSuggestionReply(post.suggestion?.admin_reply ?? "");
    setMutualAidStatus(post.mutual_aid?.status ?? "processing");
    setMutualAidRejectionReason(post.mutual_aid?.rejection_reason ?? "");
  }, [post]);

  const trackCaseEdit = () => {
    if (caseDraft.current?.postId === postId) caseDraft.current.editing = true;
  };
  const finishCaseSave = (revision: number | undefined) => {
    if (caseDraft.current?.postId === postId) {
      caseDraft.current = { postId, revision, editing: false };
    }
  };
  const handleCaseSaveError = (error: unknown) => {
    if (caseDraft.current?.postId !== postId) return;
    if (apiErrorCode(error) === "CASE_CONFLICT") {
      caseDraft.current.editing = true;
      setCaseConflict(true);
      return;
    }
    showToast(TOAST_ERROR_MESSAGES.postEdit);
  };
  const reloadCase = async () => {
    setCaseReloading(true);
    try {
      const result = await refetch({ throwOnError: true });
      const fresh = result.data?.data;
      if (!fresh || caseDraft.current?.postId !== fresh.id) return;
      caseDraft.current.revision = fresh.suggestion?.revision ?? fresh.mutual_aid?.revision;
      setCaseConflict(false);
      showToast("최신 상태를 불러왔어요. 입력 내용을 확인해 주세요.", "info");
    } catch {
      showToast(TOAST_ERROR_MESSAGES.postEdit);
    } finally {
      setCaseReloading(false);
    }
  };

  useEffect(() => {
    setGalleryIndex(0);
    setViewerIndex(null);
  }, [postId]);

  useFocusEffect(
    useCallback(() => {
      const decision = postDetailFocusDecision(lastFocusedPostIdRef.current, postId);
      lastFocusedPostIdRef.current = decision.nextFocusedPostId;
      if (decision.shouldRefetch) {
        void refetch();
      }
    }, [postId, refetch])
  );

  const handlePostBack = useCallback(() => {
    // These overlays are in-screen views, so consume Back before navigating.
    if (pendingDeleteCommentId !== null) {
      if (!deleteCommentMutation.isPending) {
        setPendingDeleteCommentId(null);
      }
      return;
    }
    if (showDeleteConfirm) {
      if (!deletePostMutation.isPending) setShowDeleteConfirm(false);
      return;
    }
    if (reportTarget) {
      setReportTarget(null);
      return;
    }
    if (showPostMenu) {
      setShowPostMenu(false);
      return;
    }
    navigateFromPostDetail(board, params.fromBoardId, params.returnTo, {
      canGoBack: () => router.canGoBack(),
      back: () => router.back(),
      navigate: navigateToRoute,
      replace: replaceWithRoute,
    });
  }, [board, deleteCommentMutation.isPending, deletePostMutation.isPending, params.fromBoardId, params.returnTo, pendingDeleteCommentId, reportTarget, showDeleteConfirm, showPostMenu, router]);

  // ⋯ 메뉴·삭제·신고·댓글 삭제 확인창이 열려 있으면 iOS 가장자리 스와이프도
  // 안드로이드 뒤로가기처럼 그것부터 닫는다.
  const hasOpenOverlay = pendingDeleteCommentId !== null || showDeleteConfirm || Boolean(reportTarget) || showPostMenu;

  useFocusEffect(
    useCallback(() => {
      if (Platform.OS !== "android") return undefined;
      const subscription = BackHandler.addEventListener("hardwareBackPress", () => {
        handlePostBack();
        return true;
      });
      return () => subscription.remove();
    }, [handlePostBack])
  );

  const navigationHeader = (
    <View style={[styles.appBar, { paddingTop: Math.max(insets.top, 10) }]}>
      <View style={styles.appBarRow}>
        <BackButton onPress={handlePostBack} />
        <Text numberOfLines={1} style={styles.appBarTitle}>{deletedBoardId === undefined ? board?.name ?? "게시글" : postDetailTitle(deletedBoard)}</Text>
        <View style={styles.iconButton} />
      </View>
    </View>
  );

  if (isLoading) {
    return <View style={styles.screen}>{navigationHeader}<LoadingState /></View>;
  }

  if (isError && deletedBoardId !== undefined) {
    return (
      <View style={styles.screen}>
        {navigationHeader}
        <View style={styles.deletedState}>
          <EmptyCalendarIcon size={32} />
          <Text style={styles.deletedTitle}>삭제된 게시물이에요</Text>
        </View>
      </View>
    );
  }

  if (isError || !post) {
    return (
      <View style={styles.screen}>
        {navigationHeader}
        <NetworkErrorFallback error={error} onRetry={() => void refetch()}>
          <View style={styles.center}>
            <Text style={styles.loadErrorText}>게시글을 불러오지 못했습니다.</Text>
            <Pressable accessibilityRole="button" onPress={() => void refetch()} style={styles.retryButton}>
              <Text style={styles.retryButtonText}>다시 시도</Text>
            </Pressable>
          </View>
        </NetworkErrorFallback>
      </View>
    );
  }

  const isMine = post.author_id === userId;
  const isAdmin = isAdminUser(currentUser);
  const isCouncilActivity = board?.board_type === "activity_history";
  const isPhotoAlbum = board?.board_type === "album";
  const showExistingPostActions = !isPhotoAlbum && !isCouncilActivity;
  const postLink = postShareLink(post, board);
  const hasLockedSuggestion = Boolean(post.suggestion?.admin_reply);
  const metadata = post.metadata ?? {};
  const isCouncilActivityEntry = metadata.show_in_council_activity === true;
  const isAdminParticipationGuide = isAdminParticipationGuideBoard(board);
  const applicationButtonLabel = board?.slug === "networking-programs" ? "참가 신청" : "가입 신청";
  const resourceLabel = isResource ? resourceCategoryLabel(board, post.category) : null;
  const label = isMutualAidRequest
    ? MUTUAL_AID_STATUSES.find((status) => status.value === post.mutual_aid?.status)?.label ?? "처리중"
    : isSuggestionRequest
      ? SUGGESTION_STATUSES.find((status) => status.value === post.suggestion?.status)?.label ?? "대기중"
      : board?.board_type === "activity_certification"
        ? activityCertificationBadgeLabel(post, board?.slug)
      : resourceLabel
        ? resourceLabel
      : board?.slug === "study-recruit"
        ? String(metadata.recruitment_status ?? post.category ?? "").toLowerCase().includes("closed") || post.category?.includes("마감")
          ? "마감"
          : "진행중"
      : categoryLabel(post.category, isAdminParticipationGuide ? "모집중" : board?.board_type === "notice" ? "공지" : board?.name ?? "게시글");
  const tone = isSuggestionRequest
    ? post.suggestion?.status === "answered"
      ? { bg: COLORS.lime50, fg: COLORS.lime700 }
      : { bg: COLORS.amber50, fg: COLORS.amber700 }
    : isMutualAidRequest
      ? post.mutual_aid?.status === "completed"
        ? { bg: COLORS.lime50, fg: COLORS.lime700 }
        : post.mutual_aid?.status === "rejected"
          ? { bg: COLORS.pink50, fg: COLORS.pink700 }
          : { bg: COLORS.blue50, fg: COLORS.blue700 }
      : categoryTone(label);
  const applicationUrl = participationApplicationUrl(metadata);
  const isRecruitmentClosed =
    String(metadata.recruitment_status ?? post.category ?? "").toLowerCase().includes("closed") ||
    Boolean(post.category?.includes("마감"));
  const contentUrl = firstUrlFromText(post.content);
  const canManagePost = (isMine || isAdmin) && !hasLockedSuggestion;
  const canEditOwn =
    showExistingPostActions &&
    isMine &&
    !hasLockedSuggestion &&
    !isNotice &&
    (!isMutualAidRequest || canEditMutualAidRequest(post.mutual_aid?.status));
  const canDeleteOwn =
    showExistingPostActions &&
    isMine &&
    !hasLockedSuggestion &&
    !isNotice &&
    (!isMutualAidRequest || canDeleteMutualAidRequest(post.mutual_aid?.status));
  // 관리자만 작성하는 게시판(공지사항, 동아리 홍보, 네트워킹, 원우회 활동내역 등)은 신고 대상이 아니다.
  const isAdminOnlyBoard = board?.write_permission === "admin";
  const postReportEntry = getReportEntryState({
    isMine,
    isReported: Boolean(reportedTargets[`post:${post.id}`]),
    isAllowedTarget: !isAdminOnlyBoard,
  });
  const showReportItem = showExistingPostActions && postReportEntry.visible;
  const showBlockItem = showExistingPostActions && shouldShowPostAuthorBlock({
    authorId: post.author_id,
    isMine,
    canManagePost,
    isSuggestionRequest,
    isAdminOnlyBoard,
    boardSlug: board?.slug,
  });
  // 더보기 시트의 마지막 항목에는 구분선을 그리지 않는다 (Figma Report/MoreMenu)
  const lastMenuItem = [canEditOwn && "edit", canDeleteOwn && "delete", showReportItem && "report", postLink && "copy"]
    .filter(Boolean)
    .pop();
  const hasPostMenu = Boolean(postLink) || canEditOwn || canDeleteOwn || showReportItem || showBlockItem;
  const currentSuggestionLabel =
    SUGGESTION_STATUSES.find((status) => status.value === (post.suggestion?.status ?? suggestionStatus))?.label ??
    post.suggestion?.status ??
    suggestionStatus;
  const currentMutualAidLabel =
    MUTUAL_AID_STATUSES.find((status) => status.value === post.mutual_aid?.status)?.label ?? "처리중";
  const detailRows: [string, unknown][] =
    board?.board_type === "activity_certification"
      ? [
          ["활동일", metadata.activity_date],
          ["참가자", metadata.participants],
          ...(isAdmin ? ([["계좌번호", metadata.bank_account]] as [string, unknown][]) : []),
        ]
      : board?.board_type === "mutual_aid"
        ? [
            ["경조사 종류", post.mutual_aid?.event_type ?? post.category],
            [
              "날짜",
              formatBoardDate(
                post.mutual_aid?.event_date ??
                  (typeof metadata.event_date === "string" ? metadata.event_date : undefined),
              ),
            ],
            ["관계", post.mutual_aid?.relation ?? metadata.relation],
          ]
        : board?.slug === "study-recruit"
          ? [["스터디장 연락수단", metadata.contact]]
        : [];
  const visibleDetailRows = detailRows.filter(
    (row): row is [string, string] => typeof row[1] === "string" && row[1].trim().length > 0,
  );
  const hasMutualAidNote = isMutualAidRequest && post.content.trim().length > 0;
  // Figma 상세(링크 버전): 증빙서류 항목에 첨부 링크 행을 정보목록 마지막에 표시한다.
  const mutualAidProofUrl = isMutualAidRequest && typeof metadata.proof_url === "string" && metadata.proof_url.trim() ? metadata.proof_url.trim() : null;
  const imageAttachments = post.attachments.filter((attachment) => attachment.content_type.startsWith("image/"));
  const noticeBody = isNotice ? noticeBodyBlocks(post.content, metadata.notice_body, post.attachments) : null;
  const inlineNoticeImageIds = new Set(noticeBody?.flatMap(block => block.type === "image" ? [block.media_id] : []) ?? []);
  // Linked notices with inline images use the body layout once; legacy notices retain their hero gallery.
  const hasCouncilGallery = isCouncilActivityEntry && inlineNoticeImageIds.size === 0;
  const normalizedGalleryIndex = Math.min(galleryIndex, Math.max(imageAttachments.length - 1, 0));
  const isActivityCertification = board?.board_type === "activity_certification";
  const activityParticipants = isActivityCertification
    ? activityDetailParticipants(post.activity_participants, metadata)
    : [];
  const activityImageLayout = activityImageLayoutFromMetadata(board?.metadata?.activity_image_layout);
  const isStudyRecruit = board?.slug === "study-recruit";
  const activityDetailHeading = isActivityCertification
    ? activityCertificationDetailHeading(board?.slug, post.title, label)
    : null;
  const heroAttachment =
    board?.board_type === "album" || isActivityCertification || hasCouncilGallery
      ? imageAttachments[normalizedGalleryIndex]
      : imageAttachments[0];
  const galleryTotal = Math.max(imageAttachments.length, 1);
  const hasVisualHero = board?.board_type === "album" || isActivityCertification || hasCouncilGallery;
  // 사진첩·활동인증은 PhotoPager가 네이티브 스크롤로 처리하므로 여기서는 끈다.
  // 원우회 활동만 사진 원래 비율로 보여 주는 디자인이라 아직 PanResponder를 쓴다.
  const usesPhotoPager = isPhotoAlbum || isActivityCertification;
  gallerySwipeCountRef.current = hasVisualHero && !usesPhotoPager ? imageAttachments.length : 0;
  // 페이저는 모든 페이지가 같은 높이여야 한다. 활동인증은 이 글에서 가장 큰
  // 프레임에 맞추고, 아직 모를 때는 기본 규칙 높이로 시작한다.
  const activityPagerHeight = activityFrameHeight
    ?? resolveActivityImageRule(activityImageLayout, "default").height
    ?? undefined;
  const heroImagePresentation = postDetailImagePresentation({
    placement: "hero",
    boardType: board?.board_type,
    boardSlug: board?.slug,
    isCouncilActivityEntry,
  });
  const hasNaturalHero = heroImagePresentation === "natural";
  const visibleAttachments = isPhotoAlbum
    ? []
    : isAdminParticipationGuide
      ? post.attachments.filter((attachment) => !attachment.content_type.startsWith("image/"))
    : hasVisualHero
      ? post.attachments.filter((attachment) => !attachment.content_type.startsWith("image/"))
      : post.attachments.filter(attachment => !inlineNoticeImageIds.has(attachment.id));
  // 상조회 증빙 파일은 원본을 펼치지 않고 96×96 플레이스홀더 타일로만 보여 준다(Figma MutualAidDetail-V2).
  const hasMutualAidEvidenceFiles = isMutualAidRequest && visibleAttachments.length > 0;
  const appBarTitle = postDetailTitle(board, { title: post.title, isCouncilActivityEntry });

  const requireLogin = () => {
    if (!userId) {
      router.push("/auth/login");
      return false;
    }
    return true;
  };

  const showPreviousImage = () => {
    if (imageAttachments.length < 2) return;
    setGalleryIndex((current) => (current - 1 + imageAttachments.length) % imageAttachments.length);
  };

  const showNextImage = () => {
    if (imageAttachments.length < 2) return;
    setGalleryIndex((current) => (current + 1) % imageAttachments.length);
  };

  const startReport = (target: ReportTarget) => {
    if (!requireLogin()) return;
    // 이번에 신고한 댓글을 다시 누르면 신고 창 없이 바로 알린다. 예전에 신고한 댓글은 서버가 중복으로 알려 준다.
    if (target.type === "comment" && reportedTargets[`comment:${target.id}`]) {
      showToast(TOAST_INFO_MESSAGES.alreadyReportedComment, "info");
      return;
    }
    setReportTarget(target);
    setReportReason(REPORT_REASONS[0].value);
    setReportDetail("");
  };

  const reportSubmission = getReportSubmission(reportReason, reportDetail);
  const canSubmitReport = reportSubmission !== null;

  const submitReport = async () => {
    if (!reportTarget || !reportSubmission || !requireLogin()) return;
    try {
      setIsReporting(true);
      const response =
        reportTarget.type === "post"
          ? await reportApi.reportPost(reportTarget.id, reportSubmission)
          : await reportApi.reportComment(reportTarget.id, reportSubmission);
      setReportedTargets((current) => ({ ...current, [`${reportTarget.type}:${reportTarget.id}`]: true }));
      setReportTarget(null);
      setReportDetail("");
      if (!response.data.duplicate) showToast(TOAST_SUCCESS_MESSAGES.reportSubmitted, "success");
      else if (reportTarget.type === "comment") showToast(TOAST_INFO_MESSAGES.alreadyReportedComment, "info");
      else showToast(TOAST_INFO_MESSAGES.alreadyReported, "info");
    } catch {
      showToast(TOAST_ERROR_MESSAGES.report);
    } finally {
      setIsReporting(false);
    }
  };

  const handleLike = async () => {
    if (!requireLogin() || likeMutation.isPending) return;
    try {
      const response = await likeMutation.mutateAsync();
      setIsLiked(response.data.is_liked);
      setLikeCount(response.data.like_count);
    } catch {
      showToast(TOAST_ERROR_MESSAGES.like);
    }
  };

  const handleBookmark = async () => {
    if (!requireLogin() || bookmarkMutation.isPending) return;
    try {
      const response = await bookmarkMutation.mutateAsync();
      setIsBookmarked(response.data.is_bookmarked);
    } catch {
      showToast(TOAST_ERROR_MESSAGES.bookmark);
    }
  };

  const handleCopyPostLink = async (link: string) => {
    setShowPostMenu(false);
    try {
      // Expo SDK 54's legacy web copy can report success when execCommand returns false.
      const copied = await (Platform.OS === "web"
        ? globalThis.navigator?.clipboard?.writeText?.(link).then(() => true)
        : Clipboard.setStringAsync(link));
      if (copied) {
        showToast(TOAST_SUCCESS_MESSAGES.postLinkCopied, "success");
        return;
      }
    } catch {
      // Web clipboard access can also reject when the browser denies permission.
    }
    showToast(TOAST_ERROR_MESSAGES.postLinkCopy);
  };

  const handleParticipationApply = () => {
    if (applicationUrl) {
      Linking.openURL(applicationUrl);
      return;
    }
    showToast(TOAST_INFO_MESSAGES.applicationLinkMissing, "info");
  };

  const handleDeletePost = () => {
    setShowDeleteConfirm(true);
  };

  const confirmDeletePost = () => {
    deletePostMutation.mutate(undefined, {
      onSuccess: () => {
        setShowDeleteConfirm(false);
        setShowPostMenu(false);
        navigateFromPostDetail(board, params.fromBoardId, params.returnTo, {
          canGoBack: () => router.canGoBack(),
          back: () => router.back(),
          navigate: (route) => {
            if (route.startsWith("/board/")) router.dismissTo(route as never);
            else navigateToRoute(route);
          },
          replace: replaceWithRoute,
        });
      },
      onError: () => showToast(TOAST_ERROR_MESSAGES.postDelete),
    });
  };

  const handleDeleteComment = (commentId: number) => {
    if (deleteCommentMutation.isPending) return;
    setPendingDeleteCommentId(commentId);
  };

  const closeCommentDeleteConfirm = () => {
    if (deleteCommentMutation.isPending) return;
    setPendingDeleteCommentId(null);
  };

  const confirmDeleteComment = () => {
    if (pendingDeleteCommentId === null || deleteCommentMutation.isPending) return;
    deleteCommentMutation.mutate(pendingDeleteCommentId, {
      onSuccess: () => {
        setPendingDeleteCommentId(null);
        setReplyTarget(null);
      },
      onError: () => {
        setPendingDeleteCommentId(null);
        showToast(TOAST_ERROR_MESSAGES.commentDelete);
      },
    });
  };

  const handleCreateComment = () => {
    if (!requireLogin()) return;
    const trimmed = commentSubmissionValue({
      text: commentText,
      isPending: createCommentMutation.isPending,
      isLocked: commentSubmitLockRef.current,
    });
    if (!trimmed) return;
    commentSubmitLockRef.current = true;
    createCommentMutation.mutate(
      { content: trimmed, parent_id: replyComposer.parentId },
      {
        onSuccess: () => {
          setCommentText("");
          setCommentInputHeight(38);
          setReplyTarget(null);
          Keyboard.dismiss();
        },
        onError: () => showToast(TOAST_ERROR_MESSAGES.commentCreate),
        onSettled: () => {
          commentSubmitLockRef.current = false;
        },
      }
    );
  };

  const handleCommentKeyPress = (event: TextInputKeyPressEvent) => {
    if (Platform.OS !== "web") return;
    const webEvent = event as WebTextInputKeyPressEvent;
    const action = commentKeyAction({
      key: webEvent.key ?? webEvent.nativeEvent.key,
      shiftKey: webEvent.shiftKey,
      isComposing: webEvent.nativeEvent.isComposing,
      keyCode: webEvent.nativeEvent.keyCode,
    });
    if (action !== "submit") return;
    event.preventDefault();
    handleCreateComment();
  };

  // 동아리/네트워킹 안내: 대표 이미지(첫 번째)는 목록 카드에서 쓰므로 제외하고,
  // 나머지 상세 이미지만 제목과 본문 사이에 세로로 나열한다.
  const participationDetailImages = isAdminParticipationGuide
    ? participationGuideImageSections(post.attachments).detailImages
    : [];
  const viewerImages = isAdminParticipationGuide ? participationDetailImages : imageAttachments;
  const participationImagesSection =
    participationDetailImages.length > 0 ? (
      <View style={styles.participationImagesBlock}>
        {participationDetailImages.map((image, index) => (
          <Pressable key={image.id} accessibilityRole="button" accessibilityLabel={`${index + 1}번째 사진 크게 보기`} onPress={() => setViewerIndex(index)}>
            <ParticipationHeroImage media={image} />
          </Pressable>
        ))}
      </View>
    ) : null;

  const visualHeroSection = hasVisualHero ? (
    <View style={[
      styles.visualHeroBlock,
      isAdminParticipationGuide ? styles.visualHeroBlockInset : null,
    ]}>
      <View
        {...gallerySwipe.panHandlers}
        style={[
          hasNaturalHero ? styles.visualHeroNatural : styles.visualHero,
          isPhotoAlbum ? styles.visualHeroAlbum : null,
          isActivityCertification && imageAttachments.length > 0 && activityPagerHeight !== undefined
            ? { height: activityPagerHeight }
            : null,
        ]}
      >
        {isPhotoAlbum && imageAttachments.length > 0 ? (
          // 사진첩은 높이가 240으로 고정이라 페이지마다 높이가 같다. 그래서 네이티브
          // 가로 스크롤 페이징을 쓸 수 있고, 손가락을 따라 사진이 밀린다.
          <PhotoPager
            index={normalizedGalleryIndex}
            items={imageAttachments}
            itemKey={(attachment) => String(attachment.id)}
            onIndexChange={setGalleryIndex}
            renderItem={(attachment, itemIndex) => (
              <Pressable
                accessibilityRole="button"
                accessibilityLabel={`${itemIndex + 1}번째 사진 크게 보기`}
                onPress={() => setViewerIndex(itemIndex)}
                style={styles.albumPage}
              >
                <MediaImage media={attachment} resizeMode="contain" style={styles.visualHeroImage} />
              </Pressable>
            )}
          />
        ) : isActivityCertification && imageAttachments.length > 0 ? (
          // 활동인증도 고정 프레임 안에 사진이 들어가는 디자인이라 사진첩과 같은
          // 방식으로 넘긴다. 프레임 높이만 이 글 기준으로 맞춰 준다.
          <PhotoPager
            index={normalizedGalleryIndex}
            items={imageAttachments}
            itemKey={(attachment) => String(attachment.id)}
            onIndexChange={setGalleryIndex}
            renderItem={(attachment, itemIndex) => (
              <Pressable
                accessibilityRole="button"
                accessibilityLabel={`${itemIndex + 1}번째 사진 크게 보기`}
                onPress={() => setViewerIndex(itemIndex)}
                style={styles.albumPage}
              >
                <ActivityCertificationMediaImage
                  layout={activityImageLayout}
                  media={attachment}
                  onFrameHeight={reportActivityFrameHeight}
                />
              </Pressable>
            )}
          />
        ) : heroAttachment ? (
          <Pressable accessibilityRole="button"
            accessibilityLabel={`${normalizedGalleryIndex + 1}번째 사진 크게 보기`}
            onPress={() => setViewerIndex(normalizedGalleryIndex)}
            style={hasNaturalHero ? undefined : StyleSheet.absoluteFill}>
          {isAdminParticipationGuide ? (
            <ParticipationHeroImage key={heroAttachment.id} media={heroAttachment} />
          ) : isActivityCertification ? (
            <ActivityCertificationMediaImage
              key={heroAttachment.id}
              layout={activityImageLayout}
              media={heroAttachment}
            />
          ) : hasNaturalHero ? (
            <NaturalAspectMediaImage key={heroAttachment.id} media={heroAttachment}
              style={styles.visualHeroNaturalImage}
            />
          ) : (
            <MediaImage
              media={heroAttachment}
              resizeMode={heroImagePresentation === "fixed-contain" ? "contain" : "cover"}
              style={styles.visualHeroImage}
            />
          )}
          </Pressable>
        ) : isAdminParticipationGuide ? (
          <View style={styles.participationHeroPlaceholder}>
            <ImagePlaceholderIcon size={36} />
          </View>
        ) : (
          <LinearGradient
            colors={
              board?.board_type === "album"
                ? ALBUM_FALLBACK_GRADIENTS[
                    normalizedGalleryIndex % ALBUM_FALLBACK_GRADIENTS.length
                  ]
                : ["#2761FF", "#86C8FF"]
            }
            start={{ x: 0, y: 0 }}
            end={{ x: 1, y: 1 }}
            style={[
              styles.visualHeroFallback,
              hasNaturalHero ? styles.visualHeroFallbackNatural : null,
            ]}
          />
        )}
        {hasVisualHero ? (
          <>
            {imageAttachments.length > 1 ? (
              <>
                <Pressable accessibilityLabel="이전 사진" onPress={showPreviousImage} style={[styles.galleryArrow, styles.galleryArrowLeft]}>
                  <SliderPrevIcon size={28} />
                </Pressable>
                <Pressable accessibilityLabel="다음 사진" onPress={showNextImage} style={[styles.galleryArrow, styles.galleryArrowRight]}>
                  <SliderNextIcon size={28} />
                </Pressable>
              </>
            ) : null}
            {!isPhotoAlbum || imageAttachments.length > 0 ? (
              <View pointerEvents="none" style={[styles.galleryCount, isPhotoAlbum ? styles.albumGalleryCount : null]}>
                <Text style={[styles.galleryCountText, isPhotoAlbum ? styles.albumGalleryCountText : null]}>{normalizedGalleryIndex + 1} / {galleryTotal}</Text>
              </View>
            ) : null}
          </>
        ) : null}
      </View>
      {board?.board_type === "album" && imageAttachments.length > 1 ? (
        <ScrollView horizontal showsHorizontalScrollIndicator={false} contentContainerStyle={styles.galleryThumbs}>
          {(imageAttachments.length > 0 ? imageAttachments : [null, null, null, null]).map((attachment, index) => {
            return (
              <Pressable
                key={attachment?.id ?? `fallback-${index}`}
                accessibilityLabel={`${index + 1}번째 사진`}
                disabled={!attachment}
                onPress={() => setGalleryIndex(index)}
                style={[styles.galleryThumb, index === normalizedGalleryIndex ? styles.galleryThumbActive : null]}
              >
                {attachment ? (
                  <MediaImage media={attachment} style={styles.galleryThumbImage} />
                ) : (
                  <LinearGradient
                    colors={ALBUM_FALLBACK_GRADIENTS[index % ALBUM_FALLBACK_GRADIENTS.length]}
                    style={styles.galleryThumbFallback}
                  />
                )}
              </Pressable>
            );
          })}
        </ScrollView>
      ) : null}
    </View>
  ) : null;

  return (
    <EdgeSwipeBack active={hasOpenOverlay} onBack={handlePostBack} style={styles.screen}>
      {viewerIndex !== null && viewerImages.length > 0 ? (
        <ImageViewerModal key={postId} images={viewerImages} initialIndex={viewerIndex} onClose={() => setViewerIndex(null)} />
      ) : null}
      <View style={[styles.appBar, { paddingTop: Math.max(insets.top, 10) }]}>
        <View style={styles.appBarRow}>
          <BackButton onPress={handlePostBack} />
          {/* 제목은 오른쪽 버튼 수와 무관하게 화면 정중앙에 와야 해서 좌우를 고정한 절대
              배치를 쓴다. 다만 세로는 계산하지 않고 이 행을 꽉 채워, 뒤로 버튼과 같은
              중심을 공유하게 한다. safe-area 값을 더해 세로 위치를 잡으면 노치가 있는
              기기에서만 어긋난다. */}
          <View pointerEvents="none" style={styles.appBarTitleWrap}>
            <Text numberOfLines={1} style={styles.appBarTitle}>
              {appBarTitle}
            </Text>
          </View>
          <View style={styles.appBarActions}>
            {!isPhotoAlbum && !isAdminParticipationGuide && !isActivityCertification && !isStudyRecruit && !isCouncilActivity && !isMutualAidRequest ? (
              <Pressable accessibilityLabel="북마크" onPress={handleBookmark} style={[styles.iconButton, styles.appBarActionButton]}>
                <BookmarkIcon filled={isBookmarked} color={isBookmarked ? COLORS.primary : COLORS.text} size={20} />
              </Pressable>
            ) : null}
            {hasPostMenu ? (
              <Pressable accessibilityRole="button" accessibilityLabel="더보기" onPress={() => setShowPostMenu(true)} style={[styles.iconButton, styles.appBarActionButton]}>
                <MoreIcon color={COLORS.text} />
              </Pressable>
            ) : null}
          </View>
        </View>
      </View>

      <ScrollView keyboardShouldPersistTaps="handled" style={styles.scroller} contentContainerStyle={[styles.content, isAdminParticipationGuide || isCouncilActivityEntry || isPhotoAlbum || commentsDisabled ? styles.contentWithoutCommentBar : null]}>
        {!isAdminParticipationGuide ? visualHeroSection : null}

        {board?.board_type !== "album" ? (
          <>
            {activityDetailHeading?.titleText ? (
              <Text style={styles.activityStudyTitle}>{activityDetailHeading.titleText}</Text>
            ) : activityDetailHeading?.tagText ? (
              <View style={[styles.categoryPill, { backgroundColor: tone.bg }]}>
                <Text style={[styles.categoryText, { color: tone.fg }]}>{activityDetailHeading.tagText}</Text>
              </View>
            ) : isCouncilActivity ? null : (
              <View style={[styles.categoryPill, isMutualAidRequest ? styles.mutualAidPill : null, { backgroundColor: tone.bg }]}>
                <Text style={[styles.categoryText, isMutualAidRequest ? styles.mutualAidPillText : null, { color: tone.fg }]}>{label}</Text>
              </View>
            )}

            {!isActivityCertification ? (
              <Text style={[styles.title, board?.board_type === "notice" ? styles.titleNotice : isMutualAidRequest ? styles.titleMutualAid : (isAdminParticipationGuide || isStudyRecruit || isCouncilActivity) ? styles.titleGuide : null]}>{post.title}</Text>
            ) : null}
            {isAdminParticipationGuide ? participationImagesSection : null}
            {!isAdminParticipationGuide && !isActivityCertification && !isCouncilActivity && !isCouncilActivityEntry ? (
              <Text style={[styles.meta, board?.board_type === "notice" ? styles.metaNotice : isMutualAidRequest ? styles.metaMutualAid : null]}>
                {board?.board_type === "notice"
                  ? `${formatBoardDate(post.created_at)} · 조회 ${post.view_count}`
                  : isMutualAidRequest
                    ? `${formatCohortName(post.author_cohort, post.author_nickname)} · ${formatBoardDate(post.created_at)}`
                  : isResource
                    ? resourceDetailMeta({
                        boardSlug: board?.slug,
                        authorCohort: post.author_cohort,
                        authorNickname: post.author_nickname,
                        createdAt: post.created_at,
                      })
                  : commentsDisabled
                    ? formatBoardDate(post.created_at)
                  : isStudyRecruit
                    ? `${formatCohortName(post.author_cohort, post.author_nickname)} · ${formatBoardDate(post.created_at)}`
                  : `${post.author_nickname} · ${formatBoardDate(post.created_at)}`}
              </Text>
            ) : null}

            {subjectSegments.length > 0 ? (
              <Text style={styles.subjectInfo}>
                {subjectSegments.map((segment, index) => (
                  <Text key={segment.tone}>
                    {index > 0 ? <Text style={styles.subjectSeparator}>{RESOURCE_SUBJECT_SEPARATOR}</Text> : null}
                    <Text style={SUBJECT_TONE_STYLES[segment.tone]}>{segment.text}</Text>
                  </Text>
                ))}
              </Text>
            ) : null}

            {!isAdminParticipationGuide && !isActivityCertification ? (
              <View style={[styles.bodyDivider, isMutualAidRequest ? styles.mutualAidBodyDivider : null]} />
            ) : null}
          </>
        ) : null}
        {noticeBody ? <View style={{gap: 16}}>{noticeBody.map((block, index) => block.type === "text"
          ? block.text.trim() ? <Text key={`text-${index}`} style={styles.body}>{block.text}</Text> : null
          : <Pressable key={`inline-${block.media_id}`} accessibilityRole="button"
              accessibilityLabel={`${viewerImages.findIndex(image => image.id === block.media_id) + 1}번째 사진 크게 보기`}
              onPress={() => setViewerIndex(viewerImages.findIndex(image => image.id === block.media_id))}>
              <NoticeAttachmentImage media={post.attachments.find(a => a.id === block.media_id)!} />
            </Pressable>
        )}</View> : !isPhotoAlbum && !isMutualAidRequest && post.content.trim() ? <Text style={[styles.body, isActivityCertification ? styles.bodyTopGapCert : isAdminParticipationGuide ? styles.bodyTopGap : null]}>{post.content}</Text> : null}


        {isActivityCertification ? (
          <>
            {typeof metadata.activity_date === "string" && metadata.activity_date.trim() ? (
              <View style={styles.certDateRow}>
                <CalendarSmallIcon size={16} color={COLORS.muted} />
                <Text style={styles.certDateText}>{formatBoardDate(metadata.activity_date)}</Text>
              </View>
            ) : null}
            {activityParticipants.length > 0 ? (
              <>
                <Text style={styles.certParticipantLabel}>참가자</Text>
                <View style={styles.certParticipantList}>
                  {activityParticipants.map((participant, index) => (
                      <View key={`${participant.id ?? participant.label}-${index}`} style={styles.certParticipantChip}>
                        <Text
                          style={[
                            styles.certParticipantChipText,
                            { color: activityParticipantTextColor(participant) },
                          ]}
                        >
                          {participant.label}
                        </Text>
                      </View>
                    ))}
                </View>
              </>
            ) : null}
          </>
        ) : isStudyRecruit ? (
          typeof metadata.contact === "string" && metadata.contact.trim() ? (
            <View style={[styles.certDateRow, styles.studyContactRow]}>
              <Ionicons name="mail-outline" size={15} color={COLORS.muted} />
              <Text style={styles.certDateText}>스터디장 연락수단 {metadata.contact}</Text>
            </View>
          ) : null
        ) : detailRows.length > 0 ? (
          <View style={[styles.infoBox, isMutualAidRequest ? styles.mutualAidInfoBox : null]}>
            {visibleDetailRows
              .map(([rowLabel, value], index) => (
                <View
                  key={rowLabel}
                  style={[
                    styles.infoRow,
                    isMutualAidRequest ? styles.mutualAidInfoRow : null,
                    // Figma: 증빙서류는 별도 항목이라 바로 위 행에도 구분선을 긋지 않는다.
                    isMutualAidRequest && !hasMutualAidNote && index === visibleDetailRows.length - 1
                      ? styles.mutualAidInfoRowLast
                      : null,
                  ]}
                >
                  <Text style={[styles.infoLabel, isMutualAidRequest ? styles.mutualAidInfoLabel : null]}>{rowLabel}</Text>
                  <Text style={[styles.infoValue, isMutualAidRequest ? styles.mutualAidInfoValue : null]}>
                    {isMutualAidRequest && rowLabel === "날짜" ? formatBoardDate(value) : value}
                  </Text>
                </View>
              ))}
          </View>
        ) : null}

        {/* Figma 정보목록: 비고 항목에는 구분선이 없다(증빙서류 항목이 이어져도 줄을 긋지 않는다). */}
        {isMutualAidRequest && post.content.trim() ? (
          <View style={[styles.infoRow, styles.mutualAidInfoRow, styles.mutualAidInfoRowLast]}>
            <Text style={[styles.infoLabel, styles.mutualAidInfoLabel]}>비고</Text>
            <Text style={[styles.infoValue, styles.mutualAidInfoValue]}>{post.content}</Text>
          </View>
        ) : null}
        {mutualAidProofUrl ? (
          <View style={[styles.infoRow, styles.mutualAidInfoRow, styles.mutualAidInfoRowLast]}>
            <Text style={[styles.infoLabel, styles.mutualAidInfoLabel]}>증빙서류</Text>
            {/* Figma 첨부링크: 42h, padding 12/14, gap 10, 링크 아이콘 16 + URL 13/16 + 외부링크 아이콘 18 */}
            <Pressable accessibilityRole="link" onPress={() => Linking.openURL(mutualAidProofUrl)} style={styles.mutualAidLinkRow}>
              <AttachLinkIcon size={16} color="#6B7280" />
              <Text numberOfLines={1} style={styles.mutualAidLinkText}>{mutualAidProofUrl}</Text>
              <ExternalLinkIcon size={18} color={COLORS.primary} />
            </Pressable>
          </View>
        ) : null}
        {hasMutualAidEvidenceFiles ? (
          <View style={[styles.infoRow, styles.mutualAidInfoRow, styles.mutualAidInfoRowLast]}>
            <Text style={[styles.infoLabel, styles.mutualAidInfoLabel]}>증빙서류</Text>
            {/* Figma 증빙이미지: 96×96, #EDF0F5, 테두리 1 #E1E4E9, r8, 이미지 아이콘 24 #999EA8. 원본은 표시하지 않는다. */}
            <View style={styles.mutualAidEvidenceTiles}>
              {visibleAttachments.map((attachment) => (
                <Pressable
                  key={attachment.id}
                  accessibilityLabel={`${attachment.original_filename} 열기`}
                  accessibilityRole="button"
                  onPress={async () => {
                    if (attachment.content_type.startsWith("image/")) {
                      setViewerIndex(viewerImages.findIndex((image) => image.id === attachment.id));
                      return;
                    }
                    try {
                      const accessUrl = await resolveMediaAccessUrl(attachment);
                      if (accessUrl) {
                        await openMediaUrl(accessUrl, {
                          platform: Platform.OS,
                          assignWebLocation: (url) => window.location.assign(url),
                          openExternalUrl: (url) => Linking.openURL(url),
                        });
                      }
                    } catch {
                      showToast(TOAST_INFO_MESSAGES.attachmentOpenFailed, "info");
                    }
                  }}
                  style={styles.mutualAidEvidenceTile}
                >
                  <ImagePlaceholderIcon size={24} color="#999EA8" />
                  {attachment.content_type.startsWith("image/") ? (
                    <MediaImageBackground media={attachment} imageStyle={styles.mutualAidEvidenceTileImage} style={styles.mutualAidEvidenceTileFill} />
                  ) : null}
                </Pressable>
              ))}
            </View>
          </View>
        ) : null}

        {visibleAttachments.length > 0 && !isMutualAidRequest ? (
          <View style={styles.attachmentsList}>
            {visibleAttachments.map((attachment) => {
              const isImage = attachment.content_type.startsWith("image/");
              const canOpenAttachment = shouldOpenPostAttachment({
                isNotice,
                contentType: attachment.content_type,
              });
              return !canOpenAttachment ? (
                <Pressable key={attachment.id} accessibilityRole="button"
                  accessibilityLabel={`${viewerImages.findIndex((image) => image.id === attachment.id) + 1}번째 사진 크게 보기`}
                  onPress={() => setViewerIndex(viewerImages.findIndex((image) => image.id === attachment.id))}
                  style={isNotice ? undefined : styles.imageAttachment}>
                  {isNotice ? <NoticeAttachmentImage media={attachment} /> : (
                    <NaturalAspectMediaImage media={attachment} style={styles.attachmentImage} />
                  )}
                </Pressable>
              ) : (
                <Pressable
                  key={attachment.id}
                  onPress={async () => {
                    try {
                      const accessUrl = await resolveMediaAccessUrl(attachment);
                      if (accessUrl) {
                        await openMediaUrl(accessUrl, {
                          platform: Platform.OS,
                          assignWebLocation: (url) => window.location.assign(url),
                          openExternalUrl: (url) => Linking.openURL(url),
                        });
                      }
                    } catch {
                      showToast(TOAST_INFO_MESSAGES.attachmentOpenFailed, "info");
                    }
                  }}
                  style={isImage ? styles.imageAttachment : styles.fileAttachment}
                >
                  {isImage ? (
                    <NaturalAspectMediaImage
                      media={attachment}
                      style={styles.attachmentImage}
                    />
                  ) : null}
                  {!isImage ? (
                    <>
                      <AttachDocIcon size={18} />
                      <Text numberOfLines={1} style={styles.fileName}>
                        {attachment.original_filename}
                      </Text>
                      <DownloadIcon size={18} />
                    </>
                  ) : null}
                </Pressable>
              );
            })}
          </View>
        ) : null}

        {board?.board_type === "notice" && contentUrl ? (
          <View style={[styles.attachmentsList, visibleAttachments.length > 0 ? styles.attachmentsFollowup : null]}>
            <Pressable onPress={() => Linking.openURL(contentUrl)} style={styles.fileAttachment}>
              <AttachLinkIcon size={16} />
              <Text numberOfLines={1} style={styles.fileName}>{contentUrl}</Text>
              <ExternalLinkIcon size={18} />
            </Pressable>
          </View>
        ) : null}

                {post.poll && isNotice ? <NoticePollCard key={`${userId}:${post.id}`} postId={post.id} adminWorkspace={adminWorkspace}
                  onSaveError={() => showToast(TOAST_ERROR_MESSAGES.pollVote)} /> : null}

        {isAdminParticipationGuide ? (
          isRecruitmentClosed ? (
            <View style={[styles.joinButton, styles.joinButtonClosed]}>
              <Text style={[styles.joinButtonText, styles.joinButtonClosedText]}>모집 마감</Text>
            </View>
          ) : (
            <Pressable onPress={handleParticipationApply} style={styles.joinButton}>
              <Text style={styles.joinButtonText}>{applicationButtonLabel}</Text>
            </Pressable>
          )
        ) : null}

        {post.suggestion?.admin_reply ? (
          <View style={styles.officialReplyBox}>
            <View style={styles.officialReplyTitleRow}>
              <Text style={styles.officialReplyTitle}>원우회 답변</Text>
            </View>
            <Text style={styles.officialReplyBody}>{post.suggestion.admin_reply}</Text>
            {post.suggestion.replied_at ? <Text style={styles.officialReplyDate}>{formatBoardDate(post.suggestion.replied_at)}</Text> : null}
          </View>
        ) : null}

        {post.suggestion && isAdmin ? (
          <View style={styles.suggestionBox}>
            <Text style={styles.suggestionTitle}>관리자 답변 관리</Text>
            <Text style={styles.suggestionStatus}>{currentSuggestionLabel}</Text>
            <View style={styles.adminReplyBox}>
                <View style={styles.statusRow}>
                  {SUGGESTION_STATUSES.map((status) => (
                    <Pressable
                      key={status.value}
                      disabled={updateSuggestionMutation.isPending}
                      onPress={() => { trackCaseEdit(); setSuggestionStatus(status.value); }}
                      style={[styles.statusChip, suggestionStatus === status.value ? styles.statusChipActive : null]}
                    >
                      <Text style={[styles.statusChipText, suggestionStatus === status.value ? styles.statusChipTextActive : null]}>{status.label}</Text>
                    </Pressable>
                  ))}
                </View>
                <TextInput
                  multiline
                  value={suggestionReply}
                  editable={!updateSuggestionMutation.isPending}
                  onChangeText={(value) => { trackCaseEdit(); setSuggestionReply(value); }}
                  placeholder="공식 답변"
                  placeholderTextColor={COLORS.subtle}
                  style={styles.replyTextarea}
                />
                <Pressable
                  disabled={updateSuggestionMutation.isPending || caseConflict || caseReloading}
                  onPress={() => {
                    if (suggestionStatus === "answered" && !suggestionReply.trim()) {
                      Alert.alert("답변 내용 필요", "답변완료 처리하려면 공식 답변을 입력해주세요.");
                      return;
                    }
                    trackCaseEdit();
                    updateSuggestionMutation.mutate({
                      status: suggestionStatus,
                      admin_reply: suggestionReply.trim() || undefined,
                      expected_revision: caseDraft.current?.revision,
                    }, {
                      onSuccess: (result) => finishCaseSave(result.data.suggestion?.revision),
                      onError: handleCaseSaveError,
                    });
                  }}
                  style={styles.replySaveButton}
                >
                  <Text style={styles.replySaveText}>{updateSuggestionMutation.isPending ? "저장 중" : "답변 저장"}</Text>
                </Pressable>
            </View>
          </View>
        ) : null}

        {post.mutual_aid?.rejection_reason && !isAdmin ? (
          <View style={styles.mutualAidRejectionBox}>
            <Text style={styles.mutualAidRejectionTitle}>반려 사유</Text>
            <Text style={styles.mutualAidRejectionBody}>{post.mutual_aid.rejection_reason}</Text>
          </View>
        ) : null}

        {post.mutual_aid && isAdmin ? (
          <View style={styles.suggestionBox}>
            <Text style={styles.suggestionTitle}>상조회 처리 상태</Text>
            <Text style={styles.suggestionStatus}>{currentMutualAidLabel}</Text>
            {post.mutual_aid.rejection_reason ? (
              <Text style={styles.suggestionBody}>반려 사유: {post.mutual_aid.rejection_reason}</Text>
            ) : null}
            {isAdmin ? (
              <View style={styles.adminReplyBox}>
                <View style={styles.statusRow}>
                  {MUTUAL_AID_STATUSES.map((status) => (
                    <Pressable
                      key={status.value}
                      disabled={updateMutualAidMutation.isPending}
                      onPress={() => { trackCaseEdit(); setMutualAidStatus(status.value); }}
                      style={[styles.statusChip, mutualAidStatus === status.value ? styles.statusChipActive : null]}
                    >
                      <Text style={[styles.statusChipText, mutualAidStatus === status.value ? styles.statusChipTextActive : null]}>
                        {status.label}
                      </Text>
                    </Pressable>
                  ))}
                </View>
                {mutualAidStatus === "rejected" ? (
                  <TextInput
                    multiline
                    value={mutualAidRejectionReason}
                    editable={!updateMutualAidMutation.isPending}
                    onChangeText={(value) => { trackCaseEdit(); setMutualAidRejectionReason(value); }}
                    placeholder="반려 사유를 입력하세요"
                    placeholderTextColor={COLORS.subtle}
                    style={styles.replyTextarea}
                  />
                ) : null}
                <Pressable
                  disabled={updateMutualAidMutation.isPending || caseConflict || caseReloading}
                  onPress={() => {
                    if (mutualAidStatus === "rejected" && !mutualAidRejectionReason.trim()) {
                      Alert.alert("반려 사유 필요", "반려 사유를 입력해주세요.");
                      return;
                    }
                    trackCaseEdit();
                    updateMutualAidMutation.mutate(
                      {
                        status: mutualAidStatus,
                        rejection_reason: mutualAidStatus === "rejected" ? mutualAidRejectionReason.trim() : undefined,
                        expected_revision: caseDraft.current?.revision,
                      },
                      {
                        onSuccess: (result) => {
                          finishCaseSave(result.data.mutual_aid?.revision);
                          Alert.alert("상태 저장", "상조회 처리 상태가 저장되었습니다.");
                        },
                        onError: handleCaseSaveError,
                      }
                    );
                  }}
                  style={styles.replySaveButton}
                >
                  <Text style={styles.replySaveText}>{updateMutualAidMutation.isPending ? "저장 중" : "상태 저장"}</Text>
                </Pressable>
              </View>
            ) : null}
          </View>
        ) : null}

        {caseConflict && isAdmin && (post.suggestion || post.mutual_aid) ? (
          <View style={styles.adminReplyBox}>
            <Text accessibilityRole="alert">다른 관리자가 이 접수 건을 처리했습니다. 현재 입력은 유지됩니다.</Text>
            <Pressable accessibilityRole="button" disabled={caseReloading} onPress={() => void reloadCase()} style={styles.replySaveButton}>
              <Text style={styles.replySaveText}>{caseReloading ? "불러오는 중" : "최신 상태 불러오기"}</Text>
            </Pressable>
          </View>
        ) : null}

        {!isAdminParticipationGuide && !isCouncilActivityEntry && !isPhotoAlbum && !isMutualAidRequest && !isSuggestionRequest && !isNotice && !isActivityCertification && !isStudyRecruit && !isCouncilActivity ? (
          <View style={styles.actionRow}>
            <Pressable disabled={likeMutation.isPending} onPress={handleLike} style={styles.iconAction}>
              <Ionicons name={isLiked ? "heart" : "heart-outline"} size={16} color={isLiked ? COLORS.primary : COLORS.muted} />
              <Text style={styles.actionText}>추천 {likeCount}</Text>
            </Pressable>
            {!commentsDisabled ? (
              <Pressable
                accessibilityLabel="댓글 쓰기"
                // 댓글 수를 누르면 하단 입력창이 바로 열리도록 커서를 준다.
                onPress={() => {
                  setReplyTarget(null);
                  commentInputRef.current?.focus();
                }}
                style={styles.iconAction}
              >
                <Ionicons name="chatbubble-outline" size={16} color={COLORS.muted} />
                <Text style={styles.actionText}>댓글 {post.comment_count}</Text>
              </Pressable>
            ) : null}
          </View>
        ) : null}

        {!isAdminParticipationGuide && !isCouncilActivityEntry && !isPhotoAlbum && !commentsDisabled ? (
          <View style={styles.commentSection}>
            <Text style={styles.commentTitle}>댓글 {post.comment_count}</Text>
            {comments.length === 0 ? <Text style={styles.emptyComment}>아직 댓글이 없어요. 첫 댓글을 남겨보세요!</Text> : null}
            {comments.map((comment, index) => (
              <Fragment key={comment.id}>
                {/* 스터디 모집 댓글은 Figma에서 구분선 없이 12px 간격으로만 이어진다. */}
                {index > 0 && !isStudyRecruit ? <View style={styles.commentThreadDivider} /> : null}
              <CommentItem
                comment={comment}
                currentUserId={userId}
                flat={isStudyRecruit}
                onDelete={handleDeleteComment}
                onEdit={async (commentId, content) => {
                  try {
                    await updateCommentMutation.mutateAsync({ commentId, content });
                  } catch (error) {
                    showToast(TOAST_ERROR_MESSAGES.commentEdit);
                    throw error;
                  }
                }}
                onReport={startReport}
                // 스터디 모집 댓글에는 답글(대댓글)을 제공하지 않는다.
                onReply={
                  isStudyRecruit
                    ? undefined
                    : (comment) => {
                        setReplyTarget(createReplyTarget(comment));
                        // 답글을 누르면 바로 입력창에 커서를 준다.
                        commentInputRef.current?.focus();
                      }
                }
              />
              </Fragment>
            ))}
          </View>
        ) : null}
      </ScrollView>

      {!isAdminParticipationGuide && !isCouncilActivityEntry && !isPhotoAlbum && !commentsDisabled ? (
        <View style={[styles.commentBar, { paddingBottom: Math.max(insets.bottom, 12) }]}>
          {replyComposer.noticeText ? (
            <View style={styles.replyNotice}>
              <Text style={styles.replyNoticeText}>{replyComposer.noticeText}</Text>
              <Pressable accessibilityLabel="댓글 대상 취소" onPress={() => setReplyTarget(null)}>
                <Text style={styles.replyCancelText}>취소</Text>
              </Pressable>
            </View>
          ) : null}
          <View style={styles.commentInputRow}>
            <FieldInput
              ref={commentInputRef}
              blurOnSubmit={Platform.OS === "web" ? false : undefined}
              multiline
              value={commentText}
              onChangeText={setCommentText}
              onContentSizeChange={(event) => {
                setCommentInputHeight(Math.min(88, Math.max(36, event.nativeEvent.contentSize.height)));
              }}
              onKeyPress={handleCommentKeyPress}
              onSubmitEditing={Platform.OS === "web" ? undefined : handleCreateComment}
              placeholder={replyComposer.placeholder}
              placeholderTextColor="#A6ACB7"
              returnKeyType="send"
              scrollEnabled={commentInputHeight >= 88}
              style={[styles.commentInput, { height: commentInputHeight }]}
              submitBehavior={Platform.OS === "web" ? "newline" : "submit"}
            />
            <Pressable accessibilityLabel="댓글 등록" disabled={createCommentMutation.isPending} onPress={handleCreateComment}>
              <SendIcon size={36} />
            </Pressable>
          </View>
        </View>
      ) : null}

      {showPostMenu ? (
        <Pressable accessibilityLabel="더보기 메뉴 닫기" onPress={() => setShowPostMenu(false)} style={styles.modalBackdrop}>
          <Pressable onPress={(event) => event.stopPropagation()} style={styles.menuSheet}>
            <View style={styles.sheetHandle} />
            {canEditOwn ? (
              <Pressable
                onPress={() => {
                  setShowPostMenu(false);
                  router.push(
                    postEditRouteForPostDetail(
                      board,
                      post.board_id,
                      post.id,
                      params.fromBoardId,
                      params.returnTo,
                    ) as never,
                  );
                }}
                style={[styles.sheetMenuItem, lastMenuItem === "edit" ? styles.sheetMenuItemLast : null]}
              >
                <PencilIcon size={20} color={COLORS.text} />
                <Text style={styles.sheetMenuText}>수정</Text>
              </Pressable>
            ) : null}
            {canDeleteOwn ? (
              <Pressable
                onPress={() => {
                  setShowPostMenu(false);
                  handleDeletePost();
                }}
                style={[styles.sheetMenuItem, lastMenuItem === "delete" ? styles.sheetMenuItemLast : null]}
              >
                <TrashIcon size={20} color="#D64545" />
                <Text style={[styles.sheetMenuText, styles.sheetMenuDangerText]}>삭제</Text>
              </Pressable>
            ) : null}
            {showReportItem ? (
              <Pressable
                disabled={postReportEntry.action === "none"}
                onPress={() => {
                  setShowPostMenu(false);
                  startReport({ type: "post", id: post.id, label: "게시글" });
                }}
                style={[styles.sheetMenuItem, lastMenuItem === "report" ? styles.sheetMenuItemLast : null]}
              >
                <FlagIcon size={20} color={COLORS.text} />
                <Text style={styles.sheetMenuText}>{postReportEntry.label}</Text>
              </Pressable>
            ) : null}
            {postLink ? (
              <Pressable
                accessibilityRole="button"
                onPress={() => void handleCopyPostLink(postLink)}
                style={[styles.sheetMenuItem, styles.sheetMenuItemLast]}
              >
                <AttachLinkIcon size={20} color={COLORS.text} />
                <Text style={styles.sheetMenuText}>링크 복사</Text>
              </Pressable>
            ) : null}
          </Pressable>
        </Pressable>
      ) : null}

      {reportTarget ? (
        <Pressable accessibilityLabel="신고하기 닫기" onPress={() => setReportTarget(null)} style={styles.modalBackdrop}>
          <Pressable onPress={(event) => event.stopPropagation()} style={styles.reportSheet}>
            <ScrollView keyboardShouldPersistTaps="handled" style={styles.reportScroller} contentContainerStyle={styles.reportContent}>
              <View style={styles.sheetHandle} />
              <Text style={styles.reportSheetTitle}>신고하기</Text>
              <Text style={styles.reportSheetSubtitle}>신고 사유를 선택해주세요</Text>
              <View style={styles.reportReasonList}>
                {REPORT_REASONS.map((reason, index) => {
                  const selected = reportReason === reason.value;
                  const isLast = index === REPORT_REASONS.length - 1;
                  return (
                    <Pressable
                      accessibilityRole="radio"
                      accessibilityState={{ checked: selected }}
                      key={reason.value}
                      onPress={() => setReportReason(reason.value)}
                      style={[styles.reportReasonItem, isLast ? styles.reportReasonItemLast : null, { outlineStyle: "none" } as never]}
                    >
                      <View style={[styles.radioOuter, selected ? styles.radioOuterSelected : null]}>
                        {selected ? <View style={styles.radioInner} /> : null}
                      </View>
                      <Text style={[styles.reportReasonText, selected ? styles.reportReasonTextSelected : null]}>{reason.label}</Text>
                    </Pressable>
                  );
                })}
              </View>
              {reportReason === "other" ? (
                <FieldInput
                  maxLength={1000}
                  multiline
                  value={reportDetail}
                  onChangeText={setReportDetail}
                  placeholder="구체적인 사유를 입력해주세요"
                  placeholderTextColor={COLORS.subtle}
                  style={styles.reportDetailInput}
                  textAlignVertical="top"
                />
              ) : null}
              <Pressable
                disabled={isReporting || !canSubmitReport}
                onPress={submitReport}
                style={[styles.reportPrimaryButton, isReporting || !canSubmitReport ? styles.buttonDisabled : null]}
              >
                <Text style={styles.reportPrimaryButtonText}>{isReporting ? "제출 중" : "제출"}</Text>
              </Pressable>
            </ScrollView>
          </Pressable>
        </Pressable>
      ) : null}

      {showDeleteConfirm ? (
        <Pressable
          accessibilityLabel="게시물 삭제 닫기"
          onPress={() => {
            if (!deletePostMutation.isPending) setShowDeleteConfirm(false);
          }}
          style={styles.confirmBackdrop}
        >
          <Pressable onPress={(event) => event.stopPropagation()} style={styles.confirmCard}>
            <Text style={styles.confirmTitle}>게시물 삭제</Text>
            <Text style={styles.confirmBody}>삭제한 게시물은 복구할 수 없어요.{"\n"}작성한 댓글도 함께 삭제돼요.</Text>
            <View style={styles.confirmActions}>
              <Pressable
                disabled={deletePostMutation.isPending}
                onPress={() => {
                  if (!deletePostMutation.isPending) setShowDeleteConfirm(false);
                }}
                style={styles.confirmCancelButton}
              >
                <Text style={styles.confirmCancelText}>취소</Text>
              </Pressable>
              <Pressable disabled={deletePostMutation.isPending} onPress={confirmDeletePost} style={[styles.confirmDeleteButton, deletePostMutation.isPending ? styles.buttonDisabled : null]}>
                <Text style={styles.confirmDeleteText}>{deletePostMutation.isPending ? "삭제 중" : "삭제"}</Text>
              </Pressable>
            </View>
          </Pressable>
        </Pressable>
      ) : null}

      {pendingDeleteCommentId !== null ? (
        <Pressable accessibilityLabel="댓글 삭제 닫기" onPress={closeCommentDeleteConfirm} style={styles.confirmBackdrop}>
          <Pressable onPress={(event) => event.stopPropagation()} style={styles.confirmCard}>
            <Text style={styles.confirmTitle}>{COMMENT_DELETE_COPY.title}</Text>
            <Text style={styles.confirmBody}>{COMMENT_DELETE_COPY.body}</Text>
            <View style={styles.confirmActions}>
              <Pressable disabled={deleteCommentMutation.isPending} onPress={closeCommentDeleteConfirm} style={styles.confirmCancelButton}>
                <Text style={styles.confirmCancelText}>취소</Text>
              </Pressable>
              <Pressable
                disabled={deleteCommentMutation.isPending}
                onPress={confirmDeleteComment}
                style={[styles.confirmDeleteButton, deleteCommentMutation.isPending ? styles.buttonDisabled : null]}
              >
                <Text style={styles.confirmDeleteText}>{deleteCommentMutation.isPending ? "삭제 중" : "삭제"}</Text>
              </Pressable>
            </View>
          </Pressable>
        </Pressable>
      ) : null}
      <Toast toast={toast} onHide={hideToast} />
    </EdgeSwipeBack>
  );
}

const styles = StyleSheet.create({
  screen: {
    flex: 1,
    backgroundColor: COLORS.page,
  },
  center: {
    flex: 1,
    alignItems: "center",
    justifyContent: "center",
    gap: 12,
    backgroundColor: COLORS.page,
  },
  deletedState: {
    flex: 1,
    alignItems: "center",
    justifyContent: "center",
    gap: 8,
    padding: 24,
    backgroundColor: COLORS.page,
  },
  deletedTitle: {
    color: "#2C3038",
    fontSize: 18,
    fontWeight: "500",
    lineHeight: 26,
  },
  loadErrorText: {
    color: COLORS.muted,
    fontSize: 14,
  },
  retryButton: {
    borderRadius: 8,
    backgroundColor: COLORS.primary,
    paddingHorizontal: 18,
    paddingVertical: 10,
  },
  retryButtonText: {
    color: "#FFFFFF",
    fontSize: 13,
    fontWeight: "700",
  },
  appBar: {
    minHeight: 62,
    backgroundColor: COLORS.surface,
    paddingHorizontal: 16,
    paddingBottom: 10,
  },
  // 제목의 절대 배치 기준이 되는 행. 여백이 없어야 left/right/top/bottom이
  // 플랫폼과 무관하게 같은 뜻을 갖는다.
  appBarRow: {
    width: "100%",
    flexDirection: "row",
    alignItems: "center",
    justifyContent: "space-between",
  },
  iconButton: {
    width: 42,
    height: 42,
    alignItems: "center",
    justifyContent: "center",
    borderRadius: 21,
  },
  appBarTitleWrap: {
    position: "absolute",
    left: 72, // appBar paddingHorizontal 16을 더해 화면 기준 88
    right: 72,
    top: 0,
    bottom: 0,
    justifyContent: "center",
    alignItems: "center",
  },
  appBarTitle: {
    textAlign: "center",
    color: COLORS.text,
    fontSize: 18,
    fontWeight: "500",
  },
  appBarActions: {
    flexDirection: "row",
    alignItems: "center",
  },
  appBarActionButton: {
    width: 32,
  },
  modalBackdrop: {
    ...StyleSheet.absoluteFillObject,
    justifyContent: "flex-end",
    backgroundColor: "rgba(17, 24, 39, 0.38)",
    zIndex: 50,
  },
  menuOverlay: {
    ...StyleSheet.absoluteFillObject,
    alignItems: "flex-end",
    backgroundColor: "rgba(17, 24, 39, 0.15)",
    zIndex: 50,
  },
  menuCard: {
    minWidth: 190,
    marginRight: 12,
    borderRadius: 12,
    backgroundColor: COLORS.surface,
    paddingVertical: 4,
    overflow: "hidden",
    shadowColor: "#0F172A",
    shadowOffset: { width: 0, height: 8 },
    shadowOpacity: 0.12,
    shadowRadius: 24,
    elevation: 8,
  },
  menuItem: {
    height: 50,
    flexDirection: "row",
    alignItems: "center",
    gap: 12,
    paddingHorizontal: 16,
  },
  menuItemText: {
    color: COLORS.text,
    fontSize: 15,
    fontWeight: "500",
  },
  menuItemDanger: {
    color: "#D64545",
  },
  menuDivider: {
    height: 1,
    backgroundColor: "#EAECEF",
  },
  menuSheet: {
    width: "100%",
    maxWidth: 480,
    alignSelf: "center",
    borderTopLeftRadius: 20,
    borderTopRightRadius: 20,
    backgroundColor: COLORS.surface,
    paddingHorizontal: 16,
    paddingTop: 12,
    paddingBottom: 20,
  },
  sheetHandle: {
    width: 36,
    height: 4,
    alignSelf: "center",
    borderRadius: 2,
    backgroundColor: "#C7CCD4",
    marginBottom: 16,
  },
  sheetMenuItem: {
    minHeight: 50,
    paddingVertical: 14,
    flexDirection: "row",
    alignItems: "center",
    gap: 12,
    borderBottomWidth: 1,
    borderBottomColor: "#EAECEF",
  },
  sheetMenuText: {
    color: COLORS.text,
    fontSize: 15,
    fontWeight: "500",
    lineHeight: 18,
  },
  sheetMenuDangerText: {
    color: "#D64545",
  },
  reportSheet: {
    width: "100%",
    maxWidth: 480,
    maxHeight: "100%",
    alignSelf: "center",
    borderTopLeftRadius: 20,
    borderTopRightRadius: 20,
    backgroundColor: COLORS.surface,
    overflow: "hidden",
  },
  reportScroller: { flexGrow: 0 },
  reportContent: {
    paddingHorizontal: 16,
    paddingTop: 12,
    paddingBottom: 20,
  },
  reportSheetTitle: {
    color: COLORS.text,
    fontSize: 18,
    fontWeight: "600",
    marginTop: 6,
  },
  reportSheetSubtitle: {
    color: "#6B727D",
    fontSize: 13,
    fontWeight: "400",
    marginTop: 4,
    marginBottom: 12,
  },
  reportReasonList: {
    marginTop: 4,
  },
  reportReasonItem: {
    minHeight: 50,
    flexDirection: "row",
    alignItems: "center",
    gap: 10,
    borderBottomWidth: 1,
    borderBottomColor: "#EAECEF",
  },
  reportReasonItemLast: {
    borderBottomWidth: 0,
  },
  radioOuter: {
    width: 18,
    height: 18,
    alignItems: "center",
    justifyContent: "center",
    borderRadius: 9,
    borderWidth: 1.5,
    borderColor: "#CBD1DA",
  },
  radioOuterSelected: {
    borderColor: COLORS.primary,
  },
  radioInner: {
    width: 9,
    height: 9,
    borderRadius: 5,
    backgroundColor: COLORS.primary,
  },
  reportReasonText: {
    flex: 1,
    color: COLORS.text,
    fontSize: 14,
    fontWeight: "400",
  },
  reportReasonTextSelected: {
    fontWeight: "500",
  },
  reportDetailInput: {
    minHeight: 88,
    // 테두리는 FieldBorder 공통 원칙을 따른다(Figma ReasonSheet-OtherInput 평소 0.5).
    borderRadius: 8,
    color: COLORS.text,
    fontSize: 13,
    padding: 12,
    marginTop: 12,
  },
  reportPrimaryButton: {
    minHeight: 48,
    alignItems: "center",
    justifyContent: "center",
    borderRadius: 8,
    backgroundColor: COLORS.primary,
    paddingVertical: 14,
    marginTop: 16,
  },
  reportPrimaryButtonText: {
    ...BUTTON_TEXT,
    color: "#FFFFFF",
    fontWeight: "500",
  },
  buttonDisabled: {
    opacity: 0.55,
  },
  confirmBackdrop: {
    ...StyleSheet.absoluteFillObject,
    alignItems: "center",
    justifyContent: "center",
    backgroundColor: "rgba(0, 0, 0, 0.4)", // Figma 딤드배경
    paddingHorizontal: 28,
    zIndex: 60,
  },
  confirmCard: {
    width: "100%",
    maxWidth: 280, // Figma 댓글삭제확인모달 280w
    borderRadius: 16,
    backgroundColor: COLORS.surface,
    padding: 20,
    shadowColor: "#0F172A",
    shadowOffset: { width: 0, height: 8 },
    shadowOpacity: 0.12,
    shadowRadius: 24,
    elevation: 12,
  },
  confirmTitle: {
    color: COLORS.text,
    fontSize: 18,
    fontWeight: "500",
    lineHeight: 26,
    textAlign: "center",
  },
  confirmBody: {
    color: "#4B5160",
    fontSize: 14,
    fontWeight: "400",
    lineHeight: 22,
    textAlign: "center",
    marginTop: 16,
  },
  sheetMenuItemLast: {
    borderBottomWidth: 0,
  },
  confirmActions: {
    flexDirection: "row",
    justifyContent: "center",
    gap: 8,
    marginTop: 16,
  },
  confirmCancelButton: {
    height: 40,
    alignItems: "center",
    justifyContent: "center",
    borderRadius: 8,
    borderWidth: 1,
    borderColor: "#E1E4E9",
    backgroundColor: "#FFFFFF",
    paddingHorizontal: 14,
  },
  confirmCancelText: {
    ...BUTTON_TEXT,
    color: "#4B5160",
    fontWeight: "500",
  },
  confirmDeleteButton: {
    height: 40,
    alignItems: "center",
    justifyContent: "center",
    borderRadius: 8,
    backgroundColor: "#D64545",
    paddingHorizontal: 14,
  },
  confirmDeleteText: {
    ...BUTTON_TEXT,
    color: "#FFFFFF",
    fontWeight: "500",
  },
  postMenu: {
    position: "absolute",
    right: 18,
    zIndex: 20,
    minWidth: 152,
    borderRadius: 9,
    borderWidth: 1,
    borderColor: COLORS.divider,
    backgroundColor: COLORS.surface,
    paddingVertical: 5,
    shadowColor: "#111827",
    shadowOffset: { width: 0, height: 5 },
    shadowOpacity: 0.14,
    shadowRadius: 14,
    elevation: 8,
  },
  postMenuItem: {
    minHeight: 42,
    flexDirection: "row",
    alignItems: "center",
    gap: 9,
    paddingHorizontal: 14,
  },
  postMenuText: {
    color: COLORS.text,
    fontSize: 14,
    fontWeight: "800",
  },
  scroller: {
    flex: 1,
  },
  content: {
    paddingHorizontal: 20,
    paddingTop: 8,
    paddingBottom: 116,
  },
  contentWithoutCommentBar: {
    paddingBottom: 44,
  },
  categoryPill: {
    alignSelf: "flex-start",
    justifyContent: "center",
    borderRadius: 8,
    paddingHorizontal: 8,
    paddingVertical: 2,
  },
  categoryText: {
    fontSize: 11,
    fontWeight: "400",
    lineHeight: 13,
  },
  visualHeroBlock: {
    marginHorizontal: -20,
    marginTop: -8,
    marginBottom: 18,
  },
  visualHeroBlockInset: {
    marginHorizontal: 0,
    marginTop: 14,
    marginBottom: 16,
    borderRadius: 12,
    overflow: "hidden",
  },
  visualHero: {
    position: "relative",
    height: 230,
    overflow: "hidden",
    backgroundColor: "#EEF2F7",
  },
  visualHeroAlbum: {
    height: 240, // Figma: 사진첩 큰사진 슬라이더 240h
  },
  visualHeroNatural: {
    position: "relative",
    width: "100%",
    overflow: "hidden",
    backgroundColor: "#EEF2F7",
  },
  visualHeroImage: {
    width: "100%",
    height: "100%",
  },
  // 사진첩 페이저의 한 장. 페이지 크기를 그대로 채운다.
  albumPage: {
    width: "100%",
    height: "100%",
  },
  visualHeroNaturalImage: {
    width: "100%",
  },
  visualHeroFallback: {
    flex: 1,
  },
  visualHeroFallbackNatural: {
    flex: 0,
    width: "100%",
    aspectRatio: 360 / 230,
  },
  participationHeroPlaceholder: {
    width: "100%",
    aspectRatio: 4 / 3,
    borderRadius: 12,
    backgroundColor: "#F1F0E8",
    alignItems: "center",
    justifyContent: "center",
  },
  // 스크롤 콘텐츠(content)가 이미 좌우 20px 여백을 가지므로 여기서는 더하지 않는다.
  // 디자인: 이미지 폭 320(좌우 20), 제목 아래 14, 이미지 아래 16.
  participationImagesBlock: {
    marginTop: 14,
    marginBottom: 16,
    gap: 12,
  },
  participationHeroBox: {
    width: "100%",
    borderRadius: 12,
    overflow: "hidden",
    backgroundColor: "#F1F0E8",
  },
  participationHeroImage: {
    width: "100%",
    height: "100%",
  },
  galleryArrow: {
    // Reuse the existing gray-circle slider icons; keep the current hit areas.
    position: "absolute",
    top: 0,
    bottom: 0,
    width: 44,
    alignItems: "center",
    justifyContent: "center",
    zIndex: 2,
  },
  galleryArrowLeft: {
    left: 0,
    paddingLeft: 8,
    alignItems: "flex-start",
  },
  galleryArrowRight: {
    right: 0,
    paddingRight: 8,
    alignItems: "flex-end",
  },
  galleryCount: {
    // Figma: 페이지 인디케이터 우16/하16, 검정 40%, radius 999, padding 4/10
    position: "absolute",
    right: 16,
    bottom: 16,
    borderRadius: 999,
    backgroundColor: "rgba(0,0,0,0.4)",
    paddingHorizontal: 10,
    paddingVertical: 4,
  },
  albumGalleryCount: {
    right: 17,
    bottom: 17,
    zIndex: 4,
  },
  albumGalleryCountText: {
    lineHeight: 14,
  },
  galleryCountText: {
    color: "#FFFFFF",
    fontSize: 12,
    fontWeight: "400",
    lineHeight: 15,
  },
  galleryThumbs: {
    // Figma: 썸네일 스트립 52px, gap 8, padding 12/16/16
    gap: 8,
    paddingHorizontal: 16,
    paddingTop: 12,
    paddingBottom: 16,
  },
  galleryThumb: {
    width: 52,
    height: 52,
    borderRadius: 6,
    // Keep the width set when deselecting; Android can otherwise clip the image.
    borderWidth: 2,
    borderColor: "transparent",
    overflow: "hidden",
    backgroundColor: "#E5E7EB",
  },
  galleryThumbActive: {
    borderColor: COLORS.primary,
  },
  galleryThumbImage: {
    width: "100%",
    height: "100%",
  },
  galleryThumbFallback: {
    flex: 1,
  },
  title: {
    color: COLORS.text,
    fontSize: 19,
    fontWeight: "400",
    lineHeight: 27,
    marginTop: 12,
  },
  titleNotice: {
    fontSize: 20,
    fontWeight: "400",
    lineHeight: 28,
  },
  titleMutualAid: {
    fontSize: 19, // Figma: Medium 19/23
    fontWeight: "500",
    lineHeight: 23,
  },
  titleGuide: {
    fontWeight: "500",
  },
  meta: {
    color: "#A6ACB7",
    fontSize: 12,
    fontWeight: "400",
    lineHeight: 15,
    marginTop: 8,
  },
  metaNotice: {
    color: COLORS.muted,
    fontSize: 13,
  },
  // Figma 과목정보 래퍼: 14/Medium, 항목마다 색이 다르고 구분점은 연한 회색.
  // 메타(날짜)와의 간격은 Figma 좌표 기준 16 (메타 텍스트 하단 86 → 과목정보 상단 102).
  subjectInfo: {
    color: COLORS.muted,
    fontSize: 14,
    fontWeight: "500",
    lineHeight: 17,
    marginTop: 16,
  },
  subjectSeparator: {
    color: "#C7CCD4",
  },
  subjectProfessor: {
    color: COLORS.muted,
  },
  subjectDifficulty: {
    color: "#1F4E8C",
  },
  subjectSatisfaction: {
    color: COLORS.lime700,
  },
  metaMutualAid: {
    color: "#A6ACB7", // Figma: Regular 12/14
    fontSize: 12,
    lineHeight: 14,
    marginTop: 8,
  },
  mutualAidInfoLabel: {
    color: "#A6ACB7", // Figma: Regular 12/14
    fontSize: 12,
    lineHeight: 14,
  },
  mutualAidLinkRow: {
    marginTop: 6,
    minHeight: 42,
    flexDirection: "row",
    alignItems: "center",
    gap: 10,
    borderWidth: 0.5,
    borderColor: "#E1E4E9",
    borderRadius: 8,
    paddingHorizontal: 14,
    paddingVertical: 12,
  },
  mutualAidLinkText: {
    flex: 1,
    minWidth: 0,
    color: "#15171C",
    fontSize: 13,
    fontWeight: "400",
    lineHeight: 16,
  },
  mutualAidEvidenceTiles: {
    flexDirection: "row",
    flexWrap: "wrap",
    gap: 8,
    marginTop: 6,
  },
  mutualAidEvidenceTile: {
    width: 96,
    height: 96,
    alignItems: "center",
    justifyContent: "center",
    borderRadius: 8,
    borderWidth: 1,
    borderColor: "#E1E4E9",
    backgroundColor: "#EDF0F5",
    overflow: "hidden",
  },
  // 사진은 타일 안에 작게 꽉 채워 보여 주고, 로딩 전에는 뒤의 이미지 아이콘이 보인다.
  mutualAidEvidenceTileFill: {
    position: "absolute",
    top: 0,
    left: 0,
    right: 0,
    bottom: 0,
  },
  mutualAidEvidenceTileImage: {
    borderRadius: 7,
  },
  mutualAidInfoValue: {
    fontSize: 14, // Figma: Regular 14/17, label과 gap 6
    lineHeight: 17,
    marginTop: 6,
  },
  bodyDivider: {
    height: 1,
    backgroundColor: "#E1E4E9",
    marginTop: 16,
    marginBottom: 16,
  },
  mutualAidBodyDivider: {
    height: 0.5, // Figma: 메타래퍼 border-bottom 0.5, 곧바로 정보목록 시작
    marginBottom: 0,
  },
  body: {
    color: COLORS.text,
    fontSize: 14,
    fontWeight: "400",
    lineHeight: 23,
  },
  bodyTopGap: {
    marginTop: 16,
  },
  bodyTopGapCert: {
    marginTop: 12, // Figma: 활동 인증 태그→내용 12
  },
  activityStudyTitle: {
    width: "100%",
    color: COLORS.text,
    fontSize: 17,
    fontWeight: "500",
    lineHeight: 21, // Figma: 17/21
  },
  studyContactRow: {
    gap: 6, // Figma: 스터디 연락처행 gap 6
  },
  certDateRow: {
    flexDirection: "row",
    alignItems: "center",
    gap: 8,
    borderBottomWidth: 0.5,
    borderBottomColor: "#E1E4E9",
    paddingBottom: 16,
    marginTop: 16,
  },
  certDateText: {
    color: COLORS.muted,
    fontSize: 13,
    fontWeight: "400",
    lineHeight: 16,
  },
  certParticipantLabel: {
    color: COLORS.muted,
    fontSize: 13,
    fontWeight: "500",
    lineHeight: 16,
    marginTop: 16,
    marginBottom: 10,
  },
  certParticipantList: {
    flexDirection: "row",
    flexWrap: "wrap",
    gap: 8,
  },
  certParticipantChip: {
    borderWidth: 0.5,
    borderColor: "#E1E4E9",
    borderRadius: 999,
    paddingHorizontal: 12,
    paddingVertical: 7,
  },
  certParticipantChipText: {
    color: COLORS.text,
    fontSize: 13,
    fontWeight: "400",
    lineHeight: 16,
  },
  galleryCaption: {
    marginTop: 4,
  },
  joinButton: {
    height: 48,
    alignItems: "center",
    justifyContent: "center",
    borderRadius: 8,
    backgroundColor: COLORS.primary,
    marginTop: 20,
  },
  joinButtonText: {
    ...BUTTON_TEXT,
    color: "#FFFFFF",
    fontWeight: "500",
  },
  joinButtonClosed: {
    backgroundColor: "#E4E6EA", // Figma: 마감 버튼 배경
  },
  joinButtonClosedText: {
    color: "#999EA8", // Figma: 마감 버튼 텍스트
  },
  infoBox: {
    borderTopWidth: 1,
    borderBottomWidth: 1,
    borderColor: COLORS.divider,
    marginTop: 22,
  },
  infoRow: {
    paddingVertical: 12,
  },
  infoLabel: {
    color: COLORS.subtle,
    fontSize: 12,
    fontWeight: "400",
  },
  infoValue: {
    color: COLORS.text,
    fontSize: 14,
    fontWeight: "400",
    marginTop: 5,
  },
  mutualAidInfoBox: {
    borderTopWidth: 0,
    borderBottomWidth: 0,
    marginTop: 0,
  },
  mutualAidInfoRow: {
    borderBottomWidth: 0.5, // Figma: 0.5 #E1E4E9
    borderBottomColor: "#E1E4E9",
    paddingVertical: 14,
  },
  mutualAidInfoRowLast: {
    borderBottomWidth: 0,
  },
  mutualAidPill: {
    flexDirection: "row",
    alignItems: "center",
    borderRadius: 999,
    paddingHorizontal: 10,
    paddingVertical: 5,
  },
  mutualAidPillText: {
    fontSize: 12,
    fontWeight: "500",
    lineHeight: 14,
  },
  attachmentsList: {
    gap: 12,
    marginTop: 24,
  },
  fileAttachment: {
    minHeight: 42, // Figma 첨부파일/첨부링크 42h
    flexDirection: "row",
    alignItems: "center",
    gap: 10,
    borderWidth: 0.5,
    borderColor: "#E1E4E9",
    borderRadius: 8,
    paddingHorizontal: 14,
    paddingVertical: 12,
  },
  imageAttachment: {
    borderRadius: 8,
    overflow: "hidden",
    backgroundColor: "#F3F4F6",
  },
  noticeImageAttachment: {
    width: "100%",
    backgroundColor: "#F1F0E8",
  },
  noticeImageRadius: {
    borderRadius: 12,
  },
  noticeAttachmentImage: {
    width: "100%",
    height: "100%",
  },
  attachmentsFollowup: {
    marginTop: 12, // 첨부목록과의 간격 (Figma gap 12)
  },
  attachmentImage: {
    width: "100%",
  },
  fileName: {
    flex: 1,
    color: COLORS.text,
    fontSize: 13,
    fontWeight: "400",
    lineHeight: 16, // Figma: 첨부 파일명 13/16
  },
  suggestionBox: {
    borderRadius: 8,
    backgroundColor: COLORS.cyan50,
    padding: 14,
    marginTop: 24,
  },
  suggestionTitle: {
    color: COLORS.cyan700,
    fontSize: 15,
    fontWeight: "900",
  },
  officialReplyBox: {
    borderRadius: 12,
    backgroundColor: "#F7F8FA", // Figma 236:39
    padding: 16,
    marginTop: 24,
    gap: 8,
  },
  officialReplyTitleRow: {
    flexDirection: "row",
    alignItems: "center",
    gap: 4,
  },
  officialReplyTitle: {
    color: "#2761FF",
    fontSize: 13,
    fontWeight: "500", // Figma: Medium
    lineHeight: 16,
  },
  officialReplyBody: {
    color: COLORS.text,
    fontSize: 14,
    fontWeight: "400", // Figma: Regular
    lineHeight: 17,
  },
  officialReplyDate: {
    color: "#A6ACB7",
    fontSize: 12,
    fontWeight: "400",
  },
  suggestionStatus: {
    color: COLORS.text,
    fontSize: 14,
    fontWeight: "900",
    marginTop: 7,
  },
  suggestionBody: {
    color: COLORS.text,
    fontSize: 14,
    fontWeight: "700",
    lineHeight: 22,
    marginTop: 9,
  },
  // Figma MutualAidDetail-V2-Rejected 반려사유: 상태칩과 같은 분홍(pink50)·자주(pink700), gap 6, 부제 13 Medium, 본문 14 Regular(행간 기본).
  mutualAidRejectionBox: {
    borderRadius: 12,
    backgroundColor: COLORS.pink50,
    padding: 16,
    // Figma: 증빙서류 항목(아래 여백 14) 다음 정보목록 아래 여백 16 뒤에 박스가 온다.
    marginTop: 16,
    gap: 6,
  },
  mutualAidRejectionTitle: {
    color: COLORS.pink700,
    fontSize: 13,
    fontWeight: "500",
  },
  mutualAidRejectionBody: {
    color: COLORS.text,
    fontSize: 14,
    fontWeight: "400",
  },
  adminReplyBox: {
    gap: 10,
    marginTop: 12,
  },
  statusRow: {
    flexDirection: "row",
    gap: 8,
  },
  statusChip: {
    borderRadius: 16,
    backgroundColor: "#FFFFFF",
    paddingHorizontal: 12,
    paddingVertical: 8,
  },
  statusChipActive: {
    backgroundColor: COLORS.cyan700,
  },
  statusChipText: {
    color: COLORS.cyan700,
    fontWeight: "900",
  },
  statusChipTextActive: {
    color: "#FFFFFF",
  },
  replyTextarea: {
    minHeight: 86,
    borderRadius: 8,
    backgroundColor: "#FFFFFF",
    color: COLORS.text,
    padding: 12,
    textAlignVertical: "top",
  },
  replySaveButton: {
    alignItems: "center",
    borderRadius: 8,
    backgroundColor: COLORS.cyan700,
    paddingVertical: 11,
  },
  replySaveText: {
    color: "#FFFFFF",
    fontWeight: "900",
  },
  actionRow: {
    flexDirection: "row",
    flexWrap: "wrap",
    gap: 16,
    borderBottomWidth: 0.5,
    borderColor: "#E1E4E9",
    paddingBottom: 16,
    marginTop: 20,
  },
  iconAction: {
    flexDirection: "row",
    alignItems: "center",
    gap: 5,
  },
  actionText: {
    color: COLORS.muted,
    fontSize: 13,
    fontWeight: "400",
  },
  ownerActions: {
    flexDirection: "row",
    gap: 8,
    marginTop: 14,
  },
  ownerButton: {
    flex: 1,
    alignItems: "center",
    borderRadius: 8,
    borderWidth: 1,
    borderColor: COLORS.divider,
    paddingVertical: 11,
  },
  ownerButtonText: {
    color: COLORS.text,
    fontWeight: "900",
  },
  deleteButton: {
    borderColor: "#FECACA",
  },
  deleteButtonText: {
    color: COLORS.danger,
    fontWeight: "900",
  },
  reportBox: {
    borderRadius: 8,
    borderWidth: 1,
    borderColor: "#FECACA",
    backgroundColor: COLORS.danger50,
    padding: 14,
    marginTop: 18,
  },
  reportTitle: {
    color: COLORS.danger,
    fontSize: 15,
    fontWeight: "900",
  },
  reasonGrid: {
    flexDirection: "row",
    flexWrap: "wrap",
    gap: 8,
    marginTop: 10,
  },
  reasonChip: {
    borderRadius: 16,
    backgroundColor: "#FFFFFF",
    paddingHorizontal: 11,
    paddingVertical: 7,
  },
  reasonChipActive: {
    backgroundColor: COLORS.danger,
  },
  reasonText: {
    color: COLORS.danger,
    fontSize: 12,
    fontWeight: "900",
  },
  reasonTextActive: {
    color: "#FFFFFF",
  },
  reportInput: {
    minHeight: 76,
    borderRadius: 8,
    backgroundColor: "#FFFFFF",
    color: COLORS.text,
    padding: 12,
    marginTop: 10,
    textAlignVertical: "top",
  },
  reportActions: {
    flexDirection: "row",
    gap: 8,
    marginTop: 10,
  },
  reportSubmit: {
    flex: 1,
    alignItems: "center",
    borderRadius: 8,
    backgroundColor: COLORS.danger,
    paddingVertical: 11,
  },
  reportSubmitText: {
    color: "#FFFFFF",
    fontWeight: "900",
  },
  reportCancel: {
    flex: 1,
    alignItems: "center",
    borderRadius: 8,
    backgroundColor: "#FFFFFF",
    paddingVertical: 11,
  },
  reportCancelText: {
    color: COLORS.text,
    fontWeight: "900",
  },
  commentSection: {
    marginTop: 16,
  },
  commentTitle: {
    color: COLORS.text,
    fontSize: 14,
    fontWeight: "500",
    lineHeight: 17,
    marginBottom: 10, // Figma 댓글 라벨: padding 16/0/10
  },
  commentThreadDivider: {
    height: 1,
    backgroundColor: "#E1E4E9",
  },
  emptyComment: {
    color: "#A6ACB7",
    fontSize: 13,
    fontWeight: "400",
    textAlign: "center",
    paddingVertical: 24,
  },
  commentBar: {
    borderTopWidth: 0.5,
    borderTopColor: "#E1E4E9",
    backgroundColor: COLORS.surface,
    paddingHorizontal: 16,
    paddingTop: 10,
  },
  replyNotice: {
    // Figma 답글대상표시: 풀폭 #F7F7F5 바, padding 10/16, 상단 0.5 구분선
    flexDirection: "row",
    justifyContent: "space-between",
    alignItems: "center",
    gap: 8,
    marginHorizontal: -16,
    marginTop: -10,
    marginBottom: 10,
    paddingHorizontal: 16,
    paddingVertical: 10,
    backgroundColor: "#F7F7F5",
    // 상단 선은 commentBar의 borderTop이 그려주므로 여기서는 입력창과의 경계선만 긋는다
    borderBottomWidth: 0.5,
    borderBottomColor: "#E1E4E9",
  },
  replyNoticeText: {
    color: "#6B7280",
    fontSize: 12,
    fontWeight: "400",
    lineHeight: 15,
  },
  replyCancelText: {
    color: "#A6ACB7",
    fontSize: 12,
    fontWeight: "500",
    lineHeight: 15,
  },
  commentInputRow: {
    flexDirection: "row",
    alignItems: "flex-end",
    gap: 10,
  },
  commentInput: {
    flex: 1,
    minHeight: 36,
    maxHeight: 88,
    // 테두리는 FieldBorder 공통 원칙을 따른다.
    borderRadius: 999,
    color: COLORS.text,
    fontSize: 13,
    fontWeight: "400",
    lineHeight: 16,
    paddingHorizontal: 14,
    paddingVertical: 9,
    textAlignVertical: "top",
  },
  sendButton: {
    width: 36,
    height: 36,
    alignItems: "center",
    justifyContent: "center",
    borderRadius: 18,
    backgroundColor: COLORS.primary,
  },
});

const SUBJECT_TONE_STYLES: Record<ResourceSubjectTone, TextStyle> = {
  professor: styles.subjectProfessor,
  difficulty: styles.subjectDifficulty,
  satisfaction: styles.subjectSatisfaction,
};
