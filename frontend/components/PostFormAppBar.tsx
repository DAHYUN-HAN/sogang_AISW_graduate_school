import AppBar from "./AppBar";

// 글쓰기·글 수정 화면이 같이 쓰는 상단 바. 두 화면이 어긋나지 않게 한 곳에 둔다.
// 2026-10-15 피그마: 커뮤니티·스터디 모집·건의사항 글쓰기/수정도 제목 아래 구분선을 없앴다.
// - default·mutualAid: 닫기 ✕ (피그마 글쓰기·상조회 신청: 20 상자, 모양 12×12)
// - activity: 뒤로가기 < (Figma Verify-PhotoPreview)
// 2026-12-08 헤더 통일로 모양·위치는 모두 공통 AppBar가 정한다.
type Variant = "default" | "activity" | "mutualAid";

export default function PostFormAppBar({ title, onClose, variant = "default" }: { title: string; onClose: () => void; variant?: Variant }) {
  return <AppBar title={title} onBack={onClose} leftIcon={variant === "activity" ? "back" : "close"} backLabel="닫기" />;
}
