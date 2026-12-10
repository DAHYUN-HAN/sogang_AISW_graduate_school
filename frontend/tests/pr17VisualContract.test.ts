import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import test from "node:test";

const notification = readFileSync("components/NotificationBootstrap.tsx", "utf8");
const board = readFileSync("app/(tabs)/(home,notices,community,participation,council)/board/[boardId].tsx", "utf8");
const create = readFileSync("app/(tabs)/(home,notices,community,participation,council)/board/post/create.tsx", "utf8");

test("모든 알림은 PR 원본 토스트 디자인을 쓰고 상단바 아래에 뜬다", () => {
  assert.doesNotMatch(notification, /notificationToastKind\(visibleNotification\.notification_type\)/);
  assert.match(notification, /top: insets\.top \+ 8,/);
  assert.doesNotMatch(notification, /notificationToastTop/);
  assert.match(notification, /<NoticeToastIcon size=\{32\}/);
  assert.match(notification, /<Pressable\s+accessibilityRole="button"\s+onPress=\{openVisibleNotification\}/);
  assert.doesNotMatch(notification, /accessibilityLabel="알림 닫기"|stopPropagation\(\)/);
  assert.match(notification, /onPress=\{openVisibleNotification\}/);
});

test("모든 알림 토스트는 PR의 2px 텍스트 간격과 muted 한 줄 메시지를 사용한다", () => {
  assert.match(notification, /<View style=\{\{ flex: 1, gap: 2 \}\}>/);
  assert.match(notification, /<Text style=\{\{ color: "#15171C", fontSize: 13, lineHeight: 16, fontWeight: "500" \}\}>/);
  assert.match(notification, /<Text numberOfLines=\{1\} style=\{\{ color: "#6B7280", fontSize: 13, lineHeight: 16, fontWeight: "400" \}\}>/);
  assert.doesNotMatch(notification, /const isNotice =/);
});

test("참여활동 카드는 PR 원본처럼 마지막 구분선을 숨긴다", () => {
  assert.match(board, /function ActivityTile[\s\S]*?<Pressable onPress=\{\(\) => onPress\(post\.id\)\} style=\{\[styles\.activityCard, isLast \? styles\.activityCardLast : null\]\}>/);
  assert.match(board, /<ActivityTile post=\{item\} boardSlug=\{itemBoard\?\.slug \?\? board\?\.slug\} index=\{index\} isLast=\{index === posts\.length - 1\} onPress=/);
  assert.match(board, /activityCardLast:[\s\S]*borderBottomWidth: 0/);
});

test("활동 인증 폼은 PR 원본 문구를 표시한다", () => {
  // 상단 바는 글쓰기·글 수정 공용 PostFormAppBar가 그린다.
  const appBar = readFileSync("components/PostFormAppBar.tsx", "utf8");
  // 2026-12-10 피그마: 활동 인증 글쓰기·수정도 왼쪽 위가 ✕라 게시판별 구분이 없다.
  assert.match(create, /<PostFormAppBar title=\{labels\.screenTitle\} onClose=\{handleCreateBack\} \/>/);
  assert.doesNotMatch(create, /<PostFormAppBar[^>]*variant=/);
  assert.match(appBar, /leftIcon="close"/);
  // 2026-10-15 피그마: 글쓰기·글 수정 상단 바는 모양과 관계없이 제목 아래 구분선이 없다.
  assert.doesNotMatch(appBar, /borderBottomWidth/);
  // 2026-12-08 헤더 통일: 제목 글자·닫기 위치는 공통 AppBar가 정한다.
  assert.match(appBar, /<AppBar title=\{title\} onBack=\{onClose\}/);
  assert.match(create, /placeholder="이름으로 검색"/);
  assert.doesNotMatch(create, /이름 또는 학번으로 검색/);
  assert.match(create, /attachExtensionHint:[\s\S]*fontSize: 12[\s\S]*lineHeight: 15/);
  // 2026-12-09 피그마 Activity/Verify: '활동 사진을 추가하세요' 아래 '(최대 20장)'.
  assert.match(create, /<Text style=\{styles\.activityPhotoText\}>\s*활동 사진을 추가하세요\s*<\/Text>/);
  assert.match(create, /activityPhotoText:[\s\S]*color: "#A6ACB7",[\s\S]*fontSize: 13,[\s\S]*fontWeight: "400",[\s\S]*lineHeight: 16/);
  assert.match(create, /!isAdminParticipationPost \? \(\s*<>\s*<View style=\{styles\.compactAttachActions\}>[\s\S]*?<\/View>\s*<Text style=\{styles\.attachExtensionHint\}>이미지: JPG, PNG \| 파일: PDF, DOCX<\/Text>/);
  assert.match(create, /input:[\s\S]*fontSize: 14[\s\S]*lineHeight: 17/);
});

const detail = readFileSync("app/(tabs)/(home,notices,community,participation,council)/board/post/[postId].tsx", "utf8");

const notices = readFileSync("app/(tabs)/(home,notices,community,participation,council)/notices.tsx", "utf8");

test("공지 목록 정리 후에도 검색과 네 필터 새로고침이 남는다", () => {
  assert.match(notices, /<AppBarIconButton label="검색" onPress=\{\(\) => setShowSearch\(true\)\}>/);
  assert.match(notices, /NOTICE_FILTERS\.map/);
  assert.match(notices, /selectNoticeFilterAndRefresh/);
});

test("참여활동 상세는 PR 순서를 유지하고 활동 인증 이미지는 관리자 규칙을 사용한다", () => {
  assert.match(detail, /const visualHeroSection =/);
  assert.match(detail, /\{!isAdminParticipationGuide \? visualHeroSection : null\}/);
  // 동아리/네트워킹은 관리자 등록 이미지를 제목과 본문 사이에 세로로 모두 나열한다.
  assert.match(detail, /\{isAdminParticipationGuide \? participationImagesSection : null\}/);
  assert.match(detail, /const participationImagesSection =/);
  assert.match(detail, /function ParticipationHeroImage/);
  assert.match(detail, /aspectRatio: aspect !== null && aspect < 1 \? VERTICAL_IMAGE_FRAME_ASPECT_RATIO : 4 \/ 3/);
  assert.match(detail, /activityImageLayoutFromMetadata\(board\?\.metadata\?\.activity_image_layout\)/);
  assert.match(detail, /<ActivityCertificationMediaImage[\s\S]*?layout=\{activityImageLayout\}/);
  assert.match(detail, /isPhotoAlbum \? \{ height: albumPhotoHeight \} : null/);
  assert.doesNotMatch(detail, /const hasExpandableHero = isActivityCertification/);
});

test("공지 이미지는 가로 4:3·세로 320x452 프레임만 사용하고 PR 첨부 타이포를 유지한다", () => {
  assert.match(detail, /function NoticeAttachmentImage/);
  assert.match(detail, /noticeAttachmentFrameAspectRatio\(sourceAspectRatio\)/);
  assert.doesNotMatch(detail, /사진 전체보기/);
  assert.match(detail, /attachmentsList:[\s\S]*gap: 12/);
  assert.match(detail, /fileName:[\s\S]*fontSize: 13[\s\S]*lineHeight: 16/);
});

test("공식 답변 제목은 이모지를 제외하고 빈 대표 이미지는 벡터 아이콘을 사용한다", () => {
  assert.match(detail, /<ImagePlaceholderIcon size=\{36\}/);
  assert.doesNotMatch(detail, /council-reply\.png/);
  assert.doesNotMatch(detail, /<CouncilReplyIcon/);
});

test("활동 인증 참가자 검색 결과는 학번을 노출하지 않고 기수+이름과 전공만 표시한다", () => {
  assert.match(create, /queryKey: activityParticipantSearchKey\(boardId, trimmedParticipantQuery\)/);
  assert.match(create, /const participantColor = activityParticipantTextColor\(participant\)/);
  assert.match(create, /<Text style=\{\[styles\.participantName, \{ color: participantColor \}\]\}>/);
  // 피그마: 전공은 지원금 여부와 상관없이 늘 #6B7280(participantMeta 기본색)이라 이름 색을 따르지 않는다.
  assert.match(create, /<Text style=\{styles\.participantMeta\}>\{participant\.major\}<\/Text>/);
  assert.doesNotMatch(create, /styles\.participantMeta, \{ color: participantColor \}/);
  assert.doesNotMatch(create, /participantMeta\}>\{\[participant\.major, participant\.student_number\]/);
});
