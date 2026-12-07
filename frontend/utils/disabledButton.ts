// 누를 수 없는(비활성) 버튼 색. 피그마 2026-12-07: 회원가입·비밀번호 찾기·비밀번호 변경·회원 탈퇴·투표하기
// 비활성 버튼과 Component — Button 비활성이 모두 바탕 #E1E4E9 · 글자 #A6ACB7. 바꿀 일이 생기면 여기 한 곳만 고친다.
export const DISABLED_BUTTON = {
  bg: "#E1E4E9",
  fg: "#A6ACB7",
} as const;
