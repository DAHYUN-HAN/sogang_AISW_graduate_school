// 상단 바(헤더) 공통 규칙 — 피그마 2026-12-08 헤더 통일(140개 화면).
// 상태 표시줄 아래 높이 52, 제목·아이콘의 세로 가운데는 위에서 28(제목 글자 칸 18~39).
// 로그인·회원가입·비밀번호 찾기는 제목 줄 높이가 26이라 피그마에서 제목 가운데가 30이다.
// 뒤로 화살표는 이 화면들도 다른 화면과 같은 자리(가운데 28, 모양 위 21)다(피그마 12/09).
export const APP_BAR_HEIGHT = 52;
export const APP_BAR_CONTENT_CENTER = 28;
export const AUTH_APP_BAR_CONTENT_CENTER = 30;

// 상태 표시줄이 없는 웹에서도 위에 10은 남긴다(기존 동작 유지).
const MIN_TOP_INSET = 10;

/**
 * 상단 바 바깥 틀. 각 화면의 appBar 스타일 뒤에 덧붙여 높이·위아래 여백만 덮어쓴다.
 * 안쪽 줄(alignItems: "center")은 위 여백 아래 칸의 가운데에 오므로, 칸을 가운데 기준의 두 배로
 * 잡아 제목·아이콘 가운데가 정확히 center에 온다.
 */
export function appBarFrame(topInset: number, center: number = APP_BAR_CONTENT_CENTER) {
  const top = Math.max(topInset, MIN_TOP_INSET);
  const contentBand = (APP_BAR_HEIGHT - center) * 2;
  return {
    height: top + APP_BAR_HEIGHT,
    minHeight: 0,
    paddingTop: top + APP_BAR_HEIGHT - contentBand,
    paddingBottom: 0,
  };
}
