# 게시글 공유 링크 구현 계획

> 작업 단위마다 테스트로 확인합니다. WP5 인증·게시글과 WP9 통합 검증에 해당합니다.

공유 주소는 `https://www.aisw-campus.com/share/post/<글 ID>` 한 가지로 발급합니다. 앱과 PC 웹은 이 주소의 게시글 ID를 기존 상세 화면인 `/board/post/<글 ID>`에 전달합니다. 모바일 브라우저에서 열린 공유 주소는 앱 실행과 설치를 안내합니다. 로그인과 게시글 조회 권한은 기존 정책을 사용합니다.

기준 문서 [프런트엔드 라우트](../../phase2/FRONTEND_ROUTE_SPEC.md) · [인증 및 권한](../../phase2/AUTH_PERMISSION_SPEC.md)

## 완료 기준

| 진입 상황 | 결과 |
|---|---|
| 모바일에 새 버전의 앱이 있고 OS에서 연결을 허용 | 해당 글을 앱에서 엽니다. 로그아웃 상태라면 앱 로그인 뒤 같은 글을 엽니다. |
| 모바일에 앱이 없거나 인앱 브라우저에서 실행이 차단 | 앱 실행·설치 안내 화면을 표시합니다. 설치 버튼은 기기에 맞는 공식 스토어로 이동합니다. |
| PC 카카오톡 또는 PC 브라우저에서 로그인된 상태 | 해당 글을 웹에서 엽니다. |
| PC 카카오톡 또는 PC 브라우저에서 로그아웃 상태 | 로그인을 마친 뒤 공유된 글을 엽니다. 로그인 실패 후 재시도하거나 로그인 화면을 새로고침해도 같은 글을 기억합니다. |

설치 직후 글을 여는 방법은 원래 메시지의 링크를 다시 누르는 것으로 정합니다. 모바일 앱 우선 정책은 새 공유 주소에 적용합니다. 기존 게시글 주소, 회원용 모바일 웹의 다른 화면과 일정 등록 작업을 보존합니다.

## 1. 공유 주소와 링크 복사

- [ ] `frontend/utils/postShareLink.ts`와 `frontend/tests/postShareLink.test.ts`의 중단된 초안을 확인합니다. 게시글 ID가 양의 안전한 정수일 때만 공유 주소를 만들고 별도의 쿼리나 인증값을 붙이지 않습니다.
- [ ] 게시글 상세 `board/post/[postId].tsx`의 **⋯ → 링크 복사**를 완성합니다. 공지와 사진첩 등 회원이 읽을 수 있는 게시 중인 글을 포함하고, 기존 더보기 권한과 동작을 확인합니다. 브라우저와 모바일에서 복사된 주소, 성공 안내와 복사 실패 상태를 각각 확인합니다.
- [ ] `frontend/app/share/post/[postId].tsx`에서 공유 경로를 처리합니다. 잘못된 ID는 안내 화면에서 종료합니다. 비로그인 공유 진입과 카카오톡 미리보기에는 캠퍼스 공통 정보만 제공하고 게시글 제목·본문·이미지를 조회하지 않습니다.

## 2. PC 웹과 앱에서 로그인 후 같은 글 열기

- [ ] `frontend/app/_layout.tsx`, `frontend/app/auth/login.tsx`, `frontend/utils/postLinkContinuation.ts`에서 중단된 로그인 복귀 코드를 검증합니다. 게스트에게 `/auth/login?sharedPostId=<글 ID>`를 할당하고, 로그인으로 보호된 화면이 준비되면 한 번만 해당 글로 이동합니다. 일반 로그인은 기존 홈으로 이동합니다.
- [ ] `frontend/app/+native-intent.tsx`에서 새 HTTPS 공유 경로와 앱 열기 버튼의 캠퍼스 스킴을 같은 게시글 ID로 해석합니다. 앱이 종료된 상태와 켜진 상태, 로그인 전후를 검증합니다. 이동 경로는 확인된 ID를 기반으로 작성하고, 외부 주소와 중복·잘못된 ID는 거부합니다.
- [ ] `frontend/tests/postLinkContinuation.test.ts`로 ID 파싱과 1회 복귀를 확인합니다. 브라우저에서는 링크 직접 진입, 로그인 실패 → 새로고침 → 재시도, 일반 로그인, 로그아웃 후 목적지 재사용 방지, 권한이 없거나 삭제된 글을 확인합니다.

## 3. 모바일 앱 연결과 설치 안내

- [ ] `frontend/app.json`, `frontend/android/app/src/main/AndroidManifest.xml`, `frontend/public/.well-known/apple-app-site-association`의 연결 범위를 `/share/post/`로 맞춥니다. iOS는 서명된 배포본에서 확인한 `5L3DSG848V.kr.ac.sogang.aisw.campus`를 사용하고, Android `assetlinks.json`에는 Play Console의 **앱 서명 키 인증서 SHA-256**을 사용합니다.
- [ ] `frontend/nginx.conf`와 배포 웹에서 두 검증 파일이 `www` HTTPS 주소에서 각각 JSON으로 직접 응답하는지 확인합니다. `frontend/tests/postAppLinksConfiguration.test.ts`의 범위 검사와 실제 Android 병합 매니페스트 및 iOS 서명 권한을 점검합니다. [Android 도메인 연결](https://developer.android.com/training/app-links/configure-assetlinks) · [Apple 앱 연결 점검](https://developer.apple.com/documentation/technotes/tn3155-debugging-universal-links)
- [ ] 모바일 브라우저에 도달하면 **앱에서 열기**와 **앱 설치**를 제공하고 한국 App Store와 Google Play에서 설치 링크가 열리는지 확인합니다. 인앱 브라우저에서 앱 실행이 실패하면 같은 화면에서 설치나 외부 브라우저 열기로 이어갈 수 있게 합니다. 브라우저는 앱 미설치와 실행 차단을 구분하기 어려우므로, 일반 HTTPS 주소의 스토어 자동 이동은 실제 기기에서 확인된 환경에만 적용합니다.
- [ ] 리마인드를 보낼 채널에서 자동 앱 실행·스토어 이동이 필수이고 일반 링크가 실기기 기준을 충족하지 못하면, 별도 **카카오톡 공유 카드 버튼**의 앱 실행·스토어·PC 웹 분기를 검토합니다. 카드 버튼과 붙여넣은 일반 링크는 각각 검증합니다. [카카오톡 메시지 링크 동작](https://developers.kakao.com/docs/ko/message-template/common#link)

## 4. 검증과 공개 순서

- [ ] 링크 변경을 일정 등록 작업과 분리합니다. 프런트엔드 테스트, 타입 검사, 웹 빌드를 실행합니다. Windows 또는 macOS의 PC 카카오톡과 브라우저, Android·iOS 실기기의 카카오톡과 기본 브라우저에서 공유 결과를 확인합니다. 앱 설치·미설치·구버전과 로그인 여부를 조합해 테스트합니다.
- [ ] GCP에 공유 진입 경로와 운영 도메인 연결 파일을 먼저 반영하고, 운영 HTTPS와 기존 게시글 경로를 확인합니다. 그 뒤 테스트 빌드로 앱 열기를 검증하고 새 버전을 배포합니다. 리마인드에 링크를 사용할 시점은 스토어 새 버전 공개와 실제 업데이트 검증 후 정합니다.

현재 로컬에는 링크 복사, 로그인 복귀, 앱 연결 설정의 초안이 있습니다. Android Play 앱 서명 SHA-256과 실제 한국 스토어 진입은 확인이 필요합니다. 이 문서는 계획이며 코드 적용이나 배포를 수행한 기록이 아닙니다.
