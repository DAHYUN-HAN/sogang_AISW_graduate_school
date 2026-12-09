# Codex Work Backlog

2026-12-09 WP8/WP9: paginate the administrator board-management views for
mutual-aid requests, suggestions, and linked council activity notices.
Apply status and notice filters before counting and selecting each page.

2026-12-09 WP3/WP5/WP8/WP9: retire the ten designated legacy boards after
verifying a private database and attachment backup. Remove the Home popular
posts section and ordinary post-card pin badge. Keep pinned notices and existing
event links. Normalize the combined registration major and existing user
profiles to `데이터사이언스·인공지능`. Limit suggestion replies and mutual-aid
status editing to the administrator web workspace. The native source changes
ship with the next app release.

2026-12-09 WP3/WP9: support exact-address signup verification mail suppression through
`REGISTRATION_VERIFICATION_SUPPRESSED_EMAILS` in the private API environment. The default
list is empty. Editing the setting and recreating the API container changes the suppression list.

2026-12-09 WP8/WP9: use `boards.metadata.admin_hidden` to retire designated legacy boards
from administrator board management and its web post routes while preserving all content.

2026-12-09 WP5/WP9: remove the empty `post_lecture_reviews` table and the duplicate
`push_deliveries.token_snapshot` column through `0045_push_snapshot_default` and
`0046_remove_unused_schema`. Keep lecture review content, push delivery history, and
the installed app's API contract. See `docs/phase2/DB_SCHEMA_DECISIONS.md`.

2026-11-12 WP1/WP9 local image delivery and VM right-sizing completed: user
authorized local builds and delegated the 4GiB-versus-6GiB choice. Source
`8f1ab4a` built/exported locally; verified backend/worker images deployed without
any new server build. Production Config/Up now require local images. Existing
environment values/files, data mounts, ports and frontend image were preserved.
VM is now `e2-custom-medium-6144` (6GiB), retaining its instance ID, 50GB disk,
reserved IP and DB `172.18.0.2:5432`. Post-boot services/HTTPS/DB checks pass;
RAM use was about 0.9GB, swap remained unused and no startup OOM was found.
Windows focused tests 68 passed; isolated Linux suite 706 passed, 7 skipped.
Evidence: `docs/qa/LOCAL_IMAGE_DEPLOYMENT_RESIZE_2026-11-12.md`. Plan:
[`2026-11-12-local-image-deployment-resize.md`](https://github.com/JinSan-RM/sogang_AISW_graduate_school/blob/85f6e8bf94b9d319804fc0e00a2c3f00aac706e3/docs/superpowers/plans/2026-11-12-local-image-deployment-resize.md); operator steps:
`docs/LOCAL_IMAGE_PRODUCTION_DEPLOYMENT.md`. No GitHub push.

2026-11-12 WP1/WP9 operational configuration: user-requested production DB
address is fixed at `172.18.0.2:5432` for the existing SSH-tunnel client. The
default bridge keeps `172.18.0.0/16` and gateway `.1`, with automatic allocations
restricted to `172.18.128.0/17`. A checked private DB backup preceded the network
replacement; two actual DB recreations retained `.2`, all 40 public-table counts,
and exact runtime images/environment/mounts/ports. Backend DNS/TCP and both HTTPS
readiness/web checks passed; maintenance took 43.08 seconds. Targeted deployment
tests: 19 passed. Source and evidence:
`docs/qa/STATIC_PRODUCTION_DB_IP_2026-11-12.md`. No schema/application release.

2026-10-28 WP5/WP9 P0 HEIC display compatibility: implemented protected JPEG
display copies for new and existing HEIC/HEIF assets while retaining originals,
IDs, original metadata and access policy. Representation-scoped signatures,
atomic bounded conversion, private cache/deletion rollback and async upload
offloading are covered by API/lifecycle regressions. The three affected legacy
HEIC copies decode as JPEG in Chromium without changing original hashes. Local
verification and remaining native QA: `docs/qa/HEIC_DISPLAY_2026-10-28.md`.
User-authorized production deployment completed with candidate `68ae289`;
Linux 658 tests, live member API checks and six browser loads across domain/IP pass.
Evidence: `docs/qa/HEIC_DEPLOYMENT_2026-10-28.md`.

2026-10-20 WP9 release/deployment completed: candidate `1550166` contains merged
PR #32/#33 and version 1.0.5, with existing EAS signing and Android15/iOS17 counters.
Frontend1001/typecheck/lint/release-config/web and full candidate CI pass; compatible shell-quote
1.12.0 removes the critical audit finding. GCP runs the verified candidate with
single head0035 after coordinated DB/media backups and actual restore/migration
rehearsals, including the exact running image. Public HTTPS, client-compatibility,
bundle/source and unchanged-private-environment checks pass. IPA/AAB identity,
source, signing/profile and Android16KB checks pass. Apple build17 is VALID and
1.0.5 is WAITING_FOR_REVIEW; Google shows release6/code15 under review on the final
reload, with no pending pre-review banner. Existing reviewer username/password matched
the same production account; only store login instructions were corrected to its
registered email, with no account/password change. Approval/public availability
remain external store steps. Evidence: `docs/qa/RELEASE_1_0_5_GCP_2026-10-20.md`;
plan: [`2026-10-20-release-1.0.5-gcp.md`](https://github.com/JinSan-RM/sogang_AISW_graduate_school/blob/85f6e8bf94b9d319804fc0e00a2c3f00aac706e3/docs/superpowers/plans/2026-10-20-release-1.0.5-gcp.md).

2026-10-09 WP9 store follow-up: user explicitly requested store submission and
approved 1.0.4 for public review. ASC currently reports live 1.0.3/build 14;
1.0.3/build 15 was uploaded via EAS submission `6a91c47b` (FINISHED), with
Apple processing unverified. Version change committed/pushed as `cee7d48`.
1.0.4/build16 IPA finished, package checks pass, EAS upload `a2789199` finished,
and Apple VALID build is attached to the 1.0.4 draft with MANUAL release.
Review is blocked by the inherited non-email demo login; valid review access
requested. Android 1.0.4/code14 AAB finished; downloaded source/identity/version,
CRC/font/API, signature/certificate, bundletool and16KB checks pass.
User-provided Play Console login resolved Android access. Exact AAB14/1.0.4
uploaded and saved as production release5; highest existing code was11.
No supported devices were lost; one missing mapping-file warning and a running
automatic pre-review check were recorded. Google reviewer login also has no
email, so both stores await valid production review access. Google managed
publishing remains disabled; review-only scope needs reconciliation before
final submission. No final App Review/Play submission or public release is
claimed. Evidence:
[`STORE_SUBMISSION_1_0_4_2026-10-09.md`](https://github.com/JinSan-RM/sogang_AISW_graduate_school/blob/85f6e8bf94b9d319804fc0e00a2c3f00aac706e3/docs/qa/STORE_SUBMISSION_1_0_4_2026-10-09.md); plan:
[`2026-10-09-store-submission.md`](https://github.com/JinSan-RM/sogang_AISW_graduate_school/blob/85f6e8bf94b9d319804fc0e00a2c3f00aac706e3/docs/superpowers/plans/2026-10-09-store-submission.md).

2026-10-09 WP9 native artifact follow-up: per the user's IPA/AAB/APK request,
built all three from clean main `8e6107a`, including the poll reference UI and
merged PR #31. Preserve display version 1.0.3; EAS remote counters advance to
Android 13 and iOS 15, with APK sharing AAB's Android number. Production EAS
public URLs now use canonical www.aisw-campus.com. All builds finished and
downloaded archives passed version/identity/CRC/font/API checks; Android
signatures, certificate, bundletool and 16KB checks pass. APK/AAB Hermes bundles
match. Fresh 966 frontend tests, typecheck, lint and strict release config pass.
Independent macOS codesign and physical native runtime remain Phase 5 QA;
store submission is separate. Evidence: [`RELEASE_1_0_3_2026-10-09.md`](https://github.com/JinSan-RM/sogang_AISW_graduate_school/blob/85f6e8bf94b9d319804fc0e00a2c3f00aac706e3/docs/qa/RELEASE_1_0_3_2026-10-09.md).

2026-10-09 WP6/WP9 P0 poll participant sheet width follow-up: reproduced the
420px sheet protruding 7.5px on each side of the 405px member web frame. Match
the frame above the existing 430px web breakpoint; smaller web and native
widths keep the previous cap. Browser geometry at 320/390/430/431/669/1280px,
option-tab switching and dismissal pass; 12 poll tests, typecheck and scoped
lint pass. Committed/pushed as `8d54268`; GCP frontend-only deployment passed
HTTPS/deep-link/auth-guard checks and served asset hash verification. Backend,
worker, DB and ingress containers and private environment files are unchanged.
Verification: [`POLL_REFERENCE_ALIGNMENT_2026-10-08.md`](https://github.com/JinSan-RM/sogang_AISW_graduate_school/blob/85f6e8bf94b9d319804fc0e00a2c3f00aac706e3/docs/qa/POLL_REFERENCE_ALIGNMENT_2026-10-08.md).

2026-10-09 WP6/WP8/WP9 P0 GCP deployment completed: runtime `462c826` includes
merged PR #31 and the supplied-reference poll follow-up. Candidate Docker builds,
coordinated DB/media backup and actual isolated database restore passed. All 134
tracked backend/worker source hashes match; production remains at the single
`0034_attendance_polls` head with no schema drift. Public HTTPS/deep links,
unauthenticated API guards and served-bundle hashes pass; services run with zero
restarts and no post-switch backend/worker error markers. No native/store release.
Evidence: [`POLL_REFERENCE_ALIGNMENT_2026-10-08.md`](https://github.com/JinSan-RM/sogang_AISW_graduate_school/blob/85f6e8bf94b9d319804fc0e00a2c3f00aac706e3/docs/qa/POLL_REFERENCE_ALIGNMENT_2026-10-08.md) (GCP follow-up).

2026-10-09 WP6/WP8/WP9 P0 poll integration for commit/push: pulled the user's
merged PR #31 main (`3b32d6a`) and restored the supplied-reference poll changes
without conflicts. Preserve the merged shared-route/tab-stack design. Fresh
frontend 966/966, backend 626 passed/3 PostgreSQL-only skips, typecheck, full
lint, backend compile and Expo web export pass. Independent read-only review
found no actionable issues. No GCP deployment or native release is included.
Evidence: [`POLL_REFERENCE_ALIGNMENT_2026-10-08.md`](https://github.com/JinSan-RM/sogang_AISW_graduate_school/blob/85f6e8bf94b9d319804fc0e00a2c3f00aac706e3/docs/qa/POLL_REFERENCE_ALIGNMENT_2026-10-08.md) (2026-10-09 follow-up).

2026-10-08 WP6/WP8/WP9 P0 supplied-reference poll UI completed: follow the user's two
attached screenshots in the existing notice flow. Immediate option-tap voting;
compact full-row result fills, saved-answer outline/check, total count and only
post-vote/closed participant access; closed badge and no closed revote. Remove
member progress, receipts, rankings, refresh, submit/result buttons and extra
participant tabs. Show option-tab bottom sheets with cohort/name/major/avatar
cards and scrolling pagination. Align the read-only admin preview; preserve
manual closure, first-vote lock, legacy results and account-scoped caching.
Voted participant summaries add only current major; no schema migration.
Final frontend938/backend626 tests pass (three PostgreSQL lock tests skipped in
local SQLite), typecheck/lint/web export and browser state/paging checks pass.
Independent review approved the corrected diff. Verification:
[`POLL_REFERENCE_ALIGNMENT_2026-10-08.md`](https://github.com/JinSan-RM/sogang_AISW_graduate_school/blob/85f6e8bf94b9d319804fc0e00a2c3f00aac706e3/docs/qa/POLL_REFERENCE_ALIGNMENT_2026-10-08.md). The subsequent GCP deployment
is recorded in its 2026-10-09 follow-up.

2026-10-08 WP5/WP6/WP8/WP9 integration completed: administrator/poll development and latest main are committed/pushed; merged local5/remote3 branches removed with worktrees preserved. GCP runs the verified code with single database head `0034_attendance_polls` after coordinated backup and actual restore/migration rehearsal. Final frontend940 and PostgreSQL629 tests pass; typecheck/lint/web build and read-only live verification pass. Native device/store QA remains Phase5. Evidence: [`INTEGRATION_GCP_2026-10-08.md`](https://github.com/JinSan-RM/sogang_AISW_graduate_school/blob/85f6e8bf94b9d319804fc0e00a2c3f00aac706e3/docs/qa/INTEGRATION_GCP_2026-10-08.md).

2026-10-08 WP5/WP8/WP9 integration/deployment: harden credential deletion races and mutual-aid evidence policy, isolate administrator dialogs across sessions, preserve notice body anchors via dedicated editing, and serialize PostgreSQL board hierarchy writes. Consolidate current administrator/usage/poll work with latest main; preserve every named branch tip before deletion. Execute isolated PostgreSQL migration/API tests, full merged-tree checks and a verified production DB/media backup before GCP synchronization. Plan: [`2026-10-08-integrate-admin-polls-deploy.md`](https://github.com/JinSan-RM/sogang_AISW_graduate_school/blob/85f6e8bf94b9d319804fc0e00a2c3f00aac706e3/docs/superpowers/plans/2026-10-08-integrate-admin-polls-deploy.md).

This file turns the Notion Phase 1-4 planning into concrete work for coding agents.

## Immediate Goal

- 2026-09-17 WP5/WP9 P0: completed community existing photo/document editing and processing-owner mutual-aid evidence editing. Shared rows expose open/change/delete/add, explicit evidence replacement preserves legacy clients, and account-scoped caches plus fresh edit hydration prevent private-data reuse and stale attachment overwrite. Full frontend 640 tests and backend 422 tests (1 skipped) pass; desktop/mobile-web UI save/reopen, signed download and file/link roundtrips pass. Native package/physical-device validation remains Phase 5 QA. Details: [`ATTACHMENT_EDIT_2026-09-17.md`](https://github.com/JinSan-RM/sogang_AISW_graduate_school/blob/85f6e8bf94b9d319804fc0e00a2c3f00aac706e3/docs/qa/ATTACHMENT_EDIT_2026-09-17.md).

Use the Phase 2 contracts as the foundation, then execute Notion Phase 3 and Phase 4 as development sprints.

2026-07-05 policy alignment: implement against `정책_정의서_260705.pdf` and AISW UI/design PDFs where they are more specific than Phase 2. Content routes are member-only; guest access is limited to login, signup/email verification, password recovery, refresh, registration options, legal screens, and health/docs.

## Required Reading Before Coding

- Product plan: `PLAN.md`
- Agent rules: `AGENTS.md`
- API changes: `docs/phase2/API_CONTRACT.md`
- DB changes: `docs/phase2/DB_SCHEMA_DECISIONS.md`
- Auth and permissions: `docs/phase2/AUTH_PERMISSION_SPEC.md`
- Frontend routes/screens: `docs/phase2/FRONTEND_ROUTE_SPEC.md`

## Current Baseline

Already implemented or partially implemented:

- Boards, posts, comments, likes, bookmarks.
- Auth backend: login, register, email verification, refresh, logout, password reset.
- User profile backend.
- Search backend and global search screen.
- Media upload backend/client foundation.
- Completed issue #119: aligned the Figma attachment copy and enforced a global 10 MiB (`10485760` bytes) upload cap across backend configuration, environment examples, API contract, and the production Nginx multipart envelope.
- Events backend, Home calendar, and day/detail screens.
- FAQ backend and screen.
- Notifications backend, settings API, notification settings screen.

Known gaps:

- The 2026-07-27 current-worktree verification reached `0021_account_deletion_receipts`: 104/104 backend tests passed on both SQLite and isolated PostgreSQL. Clean migration, `0019`→head, `0021`→`0019`→`0021`, exact unversioned `0001` recovery, and unknown-schema fail-closed checks passed.
- Frontend verification passed 7/7 tests, typecheck, Expo Doctor 17/17, web export, and lint with zero errors and zero warnings. After the lockfile update, a clean `npm ci --legacy-peer-deps` install re-passed tests 7/7, typecheck, and lint 0/0.
- Local production Compose config/build, backend/worker/database health, UID 10001, readiness, guest/user/admin HTTP checks, one-shot worker, and web `/healthz` plus deep-link fallback passed. An isolated Windows short-path build also produced and validated an unsigned Android release AAB from the same 115 frontend source files. A signed production Android AAB was subsequently generated and verified on 2026-09-09 (see WP9); physical-device checks remain open.
- Backend `pip-audit` reports zero known vulnerabilities. After the safe `postcss` 8.5.18 update, frontend runtime dependencies (`npm audit --omit=dev`) report 33 affected entries: critical 0, high 19, moderate 14; the all-dependency audit reports 40: critical 0, high 26, moderate 14. The remaining automated remediation requires incompatible major overrides or a breaking Expo 57 / React Native 0.86 upgrade, so release remains blocked until the owner accepts the risk with a deadline or approves the upgrade.
- Production startup uses non-authoritative reference seeding: it creates no demo user, preserves operator edits, and leaves custom boards active. Deterministic demo credentials remain non-production-only. A production-only, advisory-lock-protected one-time command promotes an existing active member as the first administrator and records a detail-free audit event.
- CI declares `permissions: contents: read` and installs pinned `pip-audit==2.10.1` through `requirements-test.txt`; the daily worker receives the approved account-deletion receipt retention value and reports its cleanup count.
- Checksum-verified Gitleaks 8.30.1 found zero findings across 43 commits and 298 current non-ignored files, and CI now scans full history. The final signed artifact still needs an independent secret scan.
- Reproducible CycloneDX 1.6 SBOM and license review passed for the production backend image and frontend production tree: forbidden, strong-copyleft-only, and unknown licenses are all zero. Weak/file-level copyleft, dual-license, font exceptions, and final signed native notices remain artifact-level review items.
- Local Android release rehearsal: `:app:bundleRelease` succeeded after using a short CMake staging path; bundletool 1.18.3 validation passed, API 36 and 16 KB page alignment were confirmed, and the extracted unsigned AAB had zero Gitleaks findings. Its placeholder package/version and bundled localhost/development-client strings make it explicitly non-candidate evidence.
- A provider-neutral operational-alert adapter sends structured non-PII events for unhandled API exceptions, notification-worker failures, and push send/ticket/receipt failures. Production requires an approved HTTPS webhook in both backend and worker environments; provider setup and live alert delivery are deployment blockers.
- Mobile password reset screen exists.
- Profile edit and account management screens exist; profile image selection, protected upload, display, replacement, and removal are implemented.
- Post create/edit attachment linking and native document/image picking are implemented; upload-progress and physical-device edge cases remain Phase 5 QA.
- Home calendar/day/detail routes, admin event CRUD, and idempotent D-day/D-1 notification hooks exist; recurring events are deferred to v1.1 and physical-device QA remains.
- Expo push registration, ticket/receipt logging, retry and invalid-token cleanup exist. Android also supports direct FCM HTTP v1 with short-lived authentication. Worker identity and device delivery are tracked in Phase 5 QA.
- Admin route now covers banners, launch-critical notice posts, board settings, accounts, separate permanent student-roster and current-term dues-payment tabs, reports, FAQ, and events.
- My activity screen exists; guide cards are not fully implemented.
- Figma function-alignment pass 1-5 is implemented: five-tab IA (Home, Notices, Community, Participation, Student Council), direct community feed, private activity bank-account metadata, dedicated council notification setting, structured mutual-aid status/rejection workflow, activity source selection sheets, and study recruitment status/contact fields.
- Legacy Swing2App reconciliation now uses the cleaned article/comment workbooks, strict local `fileStorageId` attachment lookup, explicit dry-run/apply modes, isolated-target guards, idempotent source hashes, PII redaction, same-post content-hash deduplication, FAQ media links, author name/cohort snapshots from `0025_author_content_snapshots`, and an admin-only provenance ledger. Current Alembic head is `0029_roster_dues_separation`. Raw XLSX/CSV/attachment sources remain local-only because this repository is public and the files contain personal data.
- Board IA now includes legacy notice, webinar, academic schedule, alumni directory, GSA intro/cohort, and roadmap/benefit boards from the production app review.
- Post/report UX now includes post and comment report submission hooks plus admin report review/status handling.
- Author blocking API/UI is now implemented for post lists, comments, and search results.
- Admin user management now supports member search, role changes, and activation status changes.
- Design gate is intentionally deferred for Phase 3 UI polish.
- Native session persistence uses Expo SecureStore; web keeps the existing localStorage fallback.
- PostgreSQL-backed production rate limiting covers auth, reports, post/comment writes, and media upload.
- Protected local storage with signed access URLs is the v1 decision. Object storage is a future deployment enhancement, not a Phase 5 entry blocker.

## Launch Replacement Readiness

Updated: 2026-07-27

Goal: replace the existing Sogang app for day-to-day production use, then move into formal store release QA.

P0 already covered:

- Legacy production app IA was reviewed against the new board IA.
- Legacy Excel/CSV board data was imported into local Docker PostgreSQL.
- Authenticated member board browsing, post detail, comments, likes, bookmarks, search, notifications, events, FAQ, reports, and basic admin workflows exist.
- Admin can review reports, delete reported targets through protected APIs, manage events, and manage users.
- Users can block authors; blocked authors are hidden from post lists, comments, and search.
- Users can manage blocked authors from settings.
- Native/web document attachment picking is connected to media upload for post create and edit.
- Profile image selection, upload, save, display, and removal are connected.
- Admin can manage FAQ content from the app without direct DB edits.
- Admin can manage home banners, notice posts, board settings, and account status/roles from the app.
- Completed P0 Figma alignment: home/notice sample fallbacks were removed, home banners are administrator-uploaded image-only assets, and notice deadlines are driven by admin data with D-day display and notification dispatch.
- Completed P0 board-presentation alignment: member board dates follow the per-surface Figma matrix (`YY.MM.DD(weekday)` by default, schedule/home/notification exceptions documented in `docs/phase2/FRONTEND_ROUTE_SPEC.md`), activity-certification feeds use the post creation date per the 2026-10-06 user update, Past Council activity dates survive admin edits, and comment timestamps switch from recent minutes to `HH:mm` as captured. Study recruitment and council activity rows match the approved variants, while `lecture-reviews` remains anonymous and comment-free.
- Completed P0 privacy alignment: mutual-aid evidence uses private storage and short-lived signed downloads limited to administrators; members receive neither evidence metadata nor a usable direct media lookup.
- Completed P0 roster/payment separation: participant identity no longer comes from member accounts. `student_roster` permanently accumulates everyone who passed through the school; the headerless `name`, `major`, `student number` XLSX import inserts new student numbers and overwrites name/major for existing numbers without deleting omitted rows or touching payment state. `dues_payments` is the current-term sparse payment table. Its upload validates every name/student-number pair against the roster before deleting all prior `ALL` and `ONCE` rows and registering every uploaded row as `ALL`. Per-person editing keeps identity read-only and assigns `ALL`, one active activity-board `ONCE`, or `UNPAID` (absence of a payment row). The board-aware activity picker searches every roster row by name, exposes only `is_paid_for_board`, renders `ALL`/matching `ONCE` black and unpaid/different-board `ONCE` gray, and permits every result to be selected. Visual verification: [`ROSTER_DUES_SEPARATION_2026-09-23.md`](https://github.com/JinSan-RM/sogang_AISW_graduate_school/blob/85f6e8bf94b9d319804fc0e00a2c3f00aac706e3/docs/qa/ROSTER_DUES_SEPARATION_2026-09-23.md) and `docs/qa/evidence/roster-dues-separation/`.
- Completed P0 account/calendar alignment: password changes revoke refresh sessions, event categories match the mobile UI, and month-end event queries include the final day.
- Completed P0 account-deletion alignment: authenticated deletion requires the current password and the public email request/verify path is non-enumerating. User PII, sessions, likes, bookmarks, searches, notifications, and unattached uploads are deleted. All authored posts/comments and connected media remain regardless of visibility/status, their account links are cleared, and writing-time name/cohort snapshots preserve the author display. This includes mutual-aid applications and evidence. Migration `0021` records a non-identifying receipt; migration `0025` adds and backfills the author snapshots.
- Completed P0 account-deletion completion UI alignment: the existing acknowledgement, retention notices, destructive action, and current-password security step remain unchanged; authenticated `completed=1` now uses the approved minimal check/title/`확인` state, while the public email-deletion completion retains its detailed guidance.
- Completed production bootstrap hardening: startup creates no demo credential and non-authoritative reference seeding preserves operator-managed content and custom boards. The first administrator must be an existing active member promoted once with the production-only advisory-lock-protected bootstrap command.
- Completed participation club alignment: only admins manage club guide posts, every club post requires a representative image, and admins configure the detail CTA through `metadata.application_url`.
- Completed activity-certification alignment: all authenticated members can submit image-only certifications, receive a dedicated completion state, page through detail images, and only admins can read the stored bank-account metadata.
- Completed P0 detail-return alignment (QA 140): post detail header back and Android hardware back now reactivate the validated originating list across study, club, networking, notices, community, search, notifications, and My Activity, preserving selected tabs, filters, search/sort state, and scroll position; direct links use navigation history, then an explicit source-board or product-hub fallback.
- Completed QA 198 member-post return alignment: member-writable community, participation, suggestion, and mutual-aid edits opened from detail dismiss both edit and detail after save and restore the validated originating list. Create/detail Back keeps the same list target, push-notification post links now preserve Notifications as their origin, while unsaved edit Back, direct-entry fallbacks, administrator-authored boards, albums, and admin-console navigation remain unchanged.
- Completed P0 activity-account edit alignment (QA 143): club, study, and networking certification edits expose an empty optional replacement field without returning the stored account to the client; blank submissions preserve the existing account and a new non-empty value replaces it.
- Completed participation write-policy alignment: study recruitment and every activity certification are member-writable; club/networking guide posts, representative images, and application CTA links are admin-managed.
- Completed P0 bug #26 alignment, revised by the 2026-09-17 user correction: the club-certification picker loads every published `club-promo` page and offers every operating administrator-managed club by source ID/current title in guide API order. The separate `club_operation_status` setting excludes operation-ended clubs but retains recruitment-closed clubs; missing legacy state defaults to operating. The former seven-name restriction and name-based deduplication are removed, so new and renamed clubs appear automatically. Existing club guide posts and legacy certification links remain readable and unchanged; study/networking source selection is unchanged. The API validates and canonicalizes the source, and guide renames update existing list/detail tags while retired guides retain their last official historical name.
- Completed participation activity-form alignment: club, study, and networking certifications keep `활동 사진` and `활동 소감` labels visible, allow only KST today and past activity dates in both the calendar and submission validation, and disable navigation beyond the current month. Study list cards omit the redundant certification badge while club cards retain the canonical club-name badge; mutual-aid date rules remain unchanged.
- Completed council content alignment: only suggestions and mutual-aid submissions are member-writable; admins manage one current-council introduction plus cohort-leader and past-council summary/detail entries. The current-council route opens directly, cohort/past routes select an entry first, and all three details share representative image, greeting, and introduction. Member profile cards remain in administrator data and the list summary count but are hidden from member-facing detail screens. Notice photo/text posts can be opted into the council activity history without duplicate content.
- Completed council organization-introduction multi-image alignment: current council, cohort leaders, and past councils use one ordered `photo_urls[]` gallery; its first image is the representative image mirrored to `banner_image_url`. Member reads resolve `photo_urls[]`, then legacy `attachment_urls[]`, then `banner_image_url`. The admin editor supports multi-select, add, individual removal, and up/down ordering while preserving the ordered array; this reuses `boards.metadata` JSONB and requires no Alembic migration. `attachment_urls[]` remains read-compatible legacy data, and legacy import links only image MIME types into organization galleries.
- Completed mutual-aid privacy/UI alignment: authenticated members can read application content, admins can review all private evidence, evidence is API-required, and non-admin detail/media responses never expose evidence filenames, links, or signed URLs.
- Completed P0 bug #28 alignment: mutual-aid remarks are optional end to end, while ordinary post content remains required by board-aware API validation.
- Completed web keyboard-submit alignment for bug-report items #52 and #53: Enter on the login password field runs the guarded login action; the multiline comment field submits on Enter, preserves Shift+Enter newlines, ignores Korean IME composition Enter/229 events, rejects whitespace-only text, and uses a synchronous ref lock against rapid duplicate submissions.
- Completed P1 bug #104 alignment: reply composition identifies the selected comment by its visible cohort/author label, hides the internal parent comment ID and `작성 중`, switches to the reply placeholder, and keeps a clear cancel action.
- Completed P0 bug #13 alignment: comment authors can delete their own comments through an in-app confirmation that works on native and web; backend author permission and comment-count updates have regression coverage.
- Completed P0 comment/report UI alignment: root comments and two-depth replies match the approved divider, neutral reply-row, inline edit, action, and right-aligned report states; post and comment reports share the approved radio-reason bottom sheet with conditional `기타` detail; post/comment delete confirmations use the approved centered destructive treatment. Owner report attempts remain API-blocked and now show local explanatory feedback.
- Completed P0 bug #92 alignment: comprehensive-exam and graduation-thesis post-detail menus omit the design-excluded author-block action while preserving report, owner actions, and global block semantics.
- Completed bug #16 navigation alignment: post links opened from a board retain the originating board ID, direct post links fall back to the post's own board, header and Android hardware back share that behavior, and no user-facing fallback routes to the hidden all-boards tab.
- Completed bug #12 schedule alignment: Home month arrows update the embedded calendar and its API range without navigating, empty upcoming-schedule rows are inert, and inclusive multi-day overlap rules are shared by the Home calendar and day API queries.
- Completed bug #51 navigation alignment: My Posts, My Comments, and Bookmarks return to My Page from both the header and Android hardware back instead of exposing the tab that happened to be behind the profile drawer.
- Completed QA 145-147 navigation alignment: opening the My Page drawer records the mounted Home, Notices, Community, Participation, or Council origin; Profile, Notifications, and Account header Back and Android hardware Back explicitly reactivate that same mounted tab and reopen the drawer, ignoring unrelated settings history and using Home only when no valid origin exists. Repeated Back is guarded, and the mounted tab's filters, nested list state, and scroll state are not reset.
- Completed P0 bugs #10, #12, #20, #24, #34, and #37 alignment: exam-archive tags are normalized to `시험족보`, duplicate cohort prefixes are removed from author labels, edit success no longer stacks duplicate detail routes, the activity account placeholder matches the approved copy, suggestion details omit author blocking, and mutual-aid detail labels use regular font weight.
- Completed P1 bugs #69 and #70 alignment: activity-certification edits hydrate and update the participant picker and activity calendar while preserving attachments, source linkage, and hidden bank-account metadata.
- Aligned the activity-certification participant design: eligible authors can find and add themselves through the existing name search, and the form explicitly reminds them to do so for support-payment eligibility.
- Completed P1 bug #36 alignment: profile photo selection uploads a real browser `File` on web and a native file descriptor on iOS/Android; image-only changes no longer resubmit or validate unchanged legacy profile fields, and the refreshed profile cache is committed before returning to My Page.
- Completed QA 148 avatar alignment: a positive profile media ID or trimmed nonempty profile URL renders the image in My Page surfaces; absent, blank, or invalid media uses `DefaultAvatarIcon`, with no nickname initial or `?` fallback inside the avatar.
- Completed functional bugs #3 and #4: the notice feed now combines every active notice board, excludes the calendar board, and applies academic/event/webinar/other filtering consistently so the all/other tabs no longer omit valid posts. Home uses the same active notice-board set and shows the two newest deduplicated notices without pin priority. Home notice metadata resolves post and board aliases to user-facing tags, groups webinar and special-lecture notices under `행사공지`, and replaces raw `other` with `기타공지`.
- Completed functional bugs #9, #14, and #15: the resource board set now seeds and routes the member-writable `graduation-thesis` board, and the home event-album shortcut returns to the community tab root so the bottom navigation and back behavior remain intact.
- Completed resource-post edit alignment: authors and administrators can move an existing resource-sharing post among the active resource boards; the API enforces target permissions, preserves the post's related content, and canonicalizes the stored/displayed tag from the target board (`강의후기`, `시험족보`, `종합시험`, or `졸업논문`).
- Verified completion candidates #19, #22, #27, and #32: the in-progress tag uses the approved green state, activity dates share the `YY.MM.DD` formatter, mutual-aid cards expose processing/completed/rejected states, and member detail shows the rejection reason in the pink rejection panel. Regression contracts cover each behavior.
- Completed admin mutual-aid workflow: dedicated processing queue, status filters, private evidence review, required rejection reason, and user notification for processing/completed/rejected changes.
- Completed suggestion workflow: anonymous pending/answered list states, dedicated creation completion, admin reply queue, reply-required answered validation, and author notification.
- Completed cohort-leader administration: admin-only structured multi-cohort registration with captain/vice-captain profiles, representative images, greeting/intro content, and legacy content fallback.
- Completed past-council/FAQ separation: new admin-only past-council board and structured management UI, member read-only list/detail, while FAQ remains on dedicated admin CRUD and user route.
- Completed QA 181/183 council ordering alignment: member-facing past-council and cohort-leader lists sort numeric council/cohort labels descending while leaving database metadata and administrator-managed storage order unchanged; nonnumeric legacy labels remain stable after numeric entries.
- Completed notification surface audit: Expo project/channel/plugin configuration, native token cleanup on logout, browser permission/test notification and open-site web system notifications. Closed-site web push remains a separate provider/service-worker integration.
- Completed QA 161 refresh alignment: Home, Notices, and shared board lists use pull-to-refresh while retaining their cached content and current filters/search/scroll state; a successful paginated-post refresh replaces all accumulated pages with the refreshed page 1 and restarts pagination at page 2, while a failed refresh keeps the previous rows. Protected media URLs remain stable until an image load failure explicitly refreshes them, and notification delivery/bootstrap refresh remains independent.
- Completed QA 173/188 bottom-tab root alignment: every explicit press of Home, Notices, Community, Participation, or Council navigates to that tab root even when it is already active or only visually highlighted by a detail route. Notices, Community, and Participation recreate `전체`, `행사 사진첩`, or `동아리 > 안내` at the top; Home opens its main screen and Council opens its menu list. Detail Back and programmatic My Page returns remain state-preserving because they do not emit a bottom-tab press.
- Completed QA 175/176 code alignment: deployed media allowlists cover images, PDF, Office/PPT, HWP, ZIP, text, and Jupyter notebook attachments, and production startup rejects a stale incomplete allowlist. The already-linked HWP keeps its existing DB row, post link, `.doc` storage name, and bytes while signed download responses expose the correct HWP MIME and `.hwp` filename. A dry-run-first repair validates that unchanged HWP and inserts only the seven missing ZIP/TXT/IPYNB media rows, files, and post links; production apply remains an operator step after coordinated database and media backups.
- Completed QA 177/185 follow-up alignment: exam-archive list and detail metadata expose the cohort/author while lecture reviews remain anonymous, and a retained post-detail route performs exactly one fresh detail read on refocus without duplicating its initial read so the displayed notice view count updates on each visit.
- Completed QA 186 home-notice alignment: the Home notice `더보기` action recreates the Notices root at `전체` before navigating, without changing detail Back or any other state-preserving return flow.
- Completed QA 187 home-alumni alignment: Home ends with the approved `동문회 주소록` row and always opens the fixed Rembr directory URL `https://app.rmbr.in/SPbmZjUxRzb` without depending on board metadata or administrator link settings.
- Completed QA 189 notice freshness alignment: selecting `전체`, `학사공지`, `행사공지`, or `기타공지` refetches the board registry and starts the matching server-filtered notice feed at page 1 while preserving the selected filter, so new notices appear without manual pull-to-refresh.
- Completed board-feed pagination alignment (2026-08-30): Notices, Community photo albums, Resource `전체`, individual resource boards, Participation guides/certifications, and Council activity history use 20-row incremental pages with guarded next-page loading. Notice/Resource `전체`/Council activity use one permission-filtered aggregate API query instead of per-board fan-out; Home performs one bounded pure-latest notice request with `size=2&pin_priority=false`. Notice categories use one mutually exclusive server classifier in which an explicit post category wins and only blank categories fall back to the board. Header Back retains the mounted filter/list state, while explicit Notices, Community, and Participation bottom-tab presses keep the existing reset to `전체`, `행사 사진첩`, and `동아리 > 안내`.
- Verified board-feed pagination on 2026-08-30 at final HEAD: backend compile and full pytest passed (`334 passed, 1 skipped`, one third-party deprecation warning); frontend `npm test` passed (`397 passed`), typecheck/export passed, and lint had `0` errors with `9` unrelated pre-existing warnings. The rebuilt isolated Docker QA stack was healthy, and mobile-sized Chrome flow checks observed exactly one page-2 request after scrolling for Notices, Community photo albums, Resource `전체`, lecture reviews, Participation guides, and activity certifications; filter requests restarted at page 1, detail header Back retained state, and tab reselection restored the existing defaults. Injected refresh and page-2 failures kept existing Notice rows, exposed the correct retry banner/footer, and recovered through the matching page-1/page-2 request. Native pull gestures still require iOS/Android device or emulator QA, and the QA database had zero Council activity rows, so its empty page-1 state was verified visually while its multi-page behavior remains covered by API/hook tests rather than this browser dataset.
- Completed activity-certification image presentation controls: certification feeds use the Figma feed-card image ratio `328x219`, while administrators can configure each activity-certification board's detail gallery with a default rule plus optional landscape/portrait overrides. Rules combine maximum width, natural or fixed height, optional maximum height, `contain`/`cover`, and full-view availability; square images use the default. The versioned contract is stored in existing board metadata with strict API validation and preserves unrelated metadata, so no Alembic migration or data backfill is required. Missing configuration follows the approved Figma baseline with full-width `contain` frames: default/portrait `400px`, landscape `240px`, and full-view enabled; photo albums alone retain their separate fixed `240px` hero frame. Club-activity feed previews omit the legacy `[동아리명] :` / `[동아리 명] :` template row. Notices, participation guides, and other activity text remain unchanged. The full-view portions of this original implementation are superseded by the 2026-09-12 WP5/WP9 user correction: participation no longer exposes the control/viewer, including with legacy enabled metadata.
- Completed notice-detail image frame alignment (2026-09-01): notice images use one of two responsive `contain` frames based on their source orientation—landscape, square, and unreadable images use `4:3` (`320x240` at the approved baseline), while portrait images use `4:5` (`320x400`). The full source remains visible and mismatched ratios use the frame background as letterboxing. Notice images no longer expose full-view or tap-to-open behavior; file and link attachments and every non-notice image flow retain their existing interaction.
- Completed QA 180 safe representative/detail-image alignment: the single `게시판 관리` entry gives 공지사항, 커뮤니티·자료, 참여활동, and 원우회 the same group → actual board → 콘텐츠/운영 설정 structure. At `참여활동 → 동아리 홍보/네트워킹 → 콘텐츠`, the administrator manages the first image as the list-only representative thumbnail and manages later ordered images in a separate detail-image section. Club/networking detail omits the representative image and renders only detail images below the body. The dedicated representative-image endpoint replaces only the first image while preserving every post field, metadata value, detail image, and unrelated attachment; legacy posts without stored `application_url` no longer fail unrelated CTA validation. The full editor persists the ordered attachment set before rechecking the representative-image requirement. No database schema or Alembic migration is required.
- Completed QA 109 participation-link alignment: every `club-promo` and `networking-programs` guide displays the administrator-managed participation URL only through the `가입 신청` or `참가 신청` CTA. Legacy body lines explicitly labeled `참여 링크`, `가입 링크`, or `신청 링크` are canonicalized into `metadata.application_url` for reads and omitted from visible content; create/edit stores the same labeled URL only as CTA metadata, while unrelated body URLs remain unchanged.
- Completed QA 194/195 home-notice and member-write navigation alignment: Home builds the complete deadline suffix in one place so expired notices render `마감` once while current/upcoming notices retain `마감 D-day`/`마감 D-N`; the schedule card keeps its separate existing `마감`/`D-day`/`D-N` display. Resource sharing and study recruitment now carry a validated originating tab into the shared composer, so X returns to Community or Participation instead of following stale Home/Council history. Standalone mutual-aid and suggestion writes retain their existing back/board fallback, activity certification retains its dedicated board-list return, and bottom-tab reset, submit/completion, edit, admin-write, and API behavior are unchanged. Frontend verification passed all 463 tests, a fresh non-incremental typecheck, and web export; lint passed with 0 errors and 9 unrelated pre-existing warnings.
- Completed QA 179 event-album admin creation alignment: `게시판 관리 → 커뮤니티 → 행사 사진첩 → 콘텐츠` always exposes the album registration action to administrators, including the seeded member-writable album policy. The public album feed keeps its existing hidden creation affordance, and the existing album composer and backend authorization remain unchanged.
- Completed QA 179 event-album multi-upload hardening: photo-album create/edit keeps successful images when one selected upload fails and accepts at most 20 images per post on web and native. Each selection is capped to the remaining slots, the add action is disabled at 20, and the backend rejects create/update payloads above 20 with `ALBUM_IMAGE_LIMIT_EXCEEDED`; legacy posts above the limit must be reduced before an edit can be saved. Every image keeps the 10 MiB per-file boundary. Administrator media uploads bypass the request-count throttle so a valid album batch does not exhaust an hourly admin quota; non-admin media uploads retain the existing 20-per-account and 60-per-IP hourly limits. No database schema change or data backfill is required.
- Completed QA 179 admin content paging and delete alignment: standard managed-board content, including the event album, uses the protected admin post endpoint in 10-row server pages with the same previous/current/next controls as other admin lists. Board, search, and status-filter changes restart at page 1; deleting the final row of a later page moves to the preceding page. Admin post deletion now uses an in-app confirmation card instead of a platform alert callback so the delete request works consistently on native and web, retains the modal on failure, and refreshes admin/member post caches after success.
- Completed QA 199 UTC/KST alignment: success responses serialize every datetime as an explicit UTC ISO 8601 value ending in `Z` without changing date-only values or stored instants. Event create/update normalizes offset-aware inputs to UTC storage, event range queries and D-day dispatch share `Asia/Seoul` calendar boundaries, and the existing `개강` instant remains September 1 at 00:00 KST.
- Completed QA 171 activity-certification account alignment: the protected admin post list exposes a non-empty bank-account value only inside `게시판 관리 → 참여활동 → 활동인증 게시판 → 콘텐츠`. Member-facing list/detail responses remain scrubbed, and the admin dashboard's aggregate recent-post cards do not render the account.
- Completed QA 153 activity alignment: lecture-review bookmarks show only `YY.MM.DD(weekday)` in My Activity, without `Anonymous`, cohort, or a separator; other bookmark author/date metadata is unchanged.
- Historical 2026-07-12 and early 2026-07-27 runs reached `0016` and `0019`. The current 2026-07-27 gate reaches `0021`; clean, legacy, downgrade/upgrade, failure-safety, API/media/worker/monitoring, backup/restore, and 104-test PostgreSQL checks pass.
- Completed clean non-production database migration and deterministic seed verification (`users=1`, `boards=32`, `banners=1`); production reference seeding and initial-admin bootstrap are separately regression-tested.
- Completed native SecureStore session persistence, public terms/privacy routes, runtime production secret/CORS/SMTP validation, and PostgreSQL-backed abuse rate limiting.
- Added a daily KST notification worker plus backup/restore rehearsal instructions in `OPERATIONS.md`.
- Backfilled missing notice deadlines for 131 active notice posts; inferred dates use related events or notice text, with a 14-day fallback.
- FAQ has category filtering and accordion-style reading.
- Roadmap, student council fee benefits, club/study, and alumni networking guide content is available from the home flow.

Functional Swing2App replacement estimate:

- UI/menu coverage is high, but release readiness is tracked separately from feature presence.
- Store readiness remains `NO-GO` until signed builds, device/store/live-host checks, approved external inputs, and the frontend dependency-risk decision are complete; do not infer production readiness from menu parity or local Compose success.

P0 launch-candidate hardening:

- Implemented in code: mutual-aid evidence is administrator-only across post detail and media access; non-admin direct media lookup returns object-hiding `404`.
- Implemented in code: public `/uploads` is removed; every media access URL is authorized, uploads stream in chunks, and size/MIME/extension limits are configurable.
- Implemented in code: required post/comment text is trimmed and validated, and FastAPI validation/HTTP errors use the normalized envelope.
- Implemented in code: unknown unversioned schemas are never stamped automatically; clean and exactly recognized legacy paths have regression coverage.
- Implemented in CI: pytest uses a separate PostgreSQL test database and the frontend job verifies lint, focused tests, typecheck, Expo Doctor, and web export.
- Decided for v1: guide content continues to use protected board/post administration; a dedicated guide CRUD domain is deferred to v1.1.
- Completed in code: authentication codes are keyed, email-only, one-time and attempt-limited; deployed SMTP requires verified STARTTLS/implicit TLS, bounded timeouts, and `SMTP_REQUIRED=true`. A digest-pinned optional Compose Cloudflare connector now follows `CLOUDFLARE_ENABLED` with token-file and exact-proxy validation. External gate: create the Named Tunnel/routes, install real token/provider values, and pass the connector/container/inbox/restart signup runbook.
- Completed in code: transactional authentication emails use a provider-aligned SMTP envelope sender and explicit branded From, monitored Reply-To, Date, Message-ID, and automated-message headers. Header-injection and transport behavior have regression coverage; SPF/DKIM/DMARC results and Sogang inbox placement remain external deployment checks.
- Completed: add production rate limiting for login, verification, password reset, reports, post/comment writes, and media upload.
- Completed in code: native token storage uses SecureStore. Physical-device refresh/logout verification remains Phase 5 QA.
- Run full route audit for guest/user/admin on iOS, Android, and web.
- Completed locally: isolated Docker/API smoke reached `0021_account_deletion_receipts` on 2026-07-27 and the 2026-08-02 PostgreSQL migration rehearsal reached `0022_legacy_import_records`. On 2026-08-04 an isolated PostgreSQL database passed clean upgrade and `0023`→`0024`→`0023`→`0024`; the full local legacy-media import, 594-file manifest verification, API fetch, and web image-render smoke also passed.
- Completed locally: the coordinated legacy transfer set (`database.dump`, public/private media archives, redacted reports, and SHA-256 manifest) restored into a fresh PostgreSQL database and fresh media directories; all 594 files and 635,375,068 bytes reproduced the pre-transfer manifest exactly.
- Completed locally: PostgreSQL `pg_dump`/restore reproduced 30 tables with identical all-table row counts and column/index/constraint fingerprints; protected-media tar/restore reproduced identical checksums.
- Completed locally: an unsigned Android release AAB built and passed bundletool, API 36, 16 KB page-alignment, merged-manifest, and extracted-artifact secret checks. It is not a production candidate because official release inputs and signing are absent and placeholder/development strings remain.
- External release gate (updated 2026-09-09): Android branding/native identity, 10 EAS public production values, and new upload key `aisw-campus-production` are prepared. User deferred remote push; strict release checks pass with explicit `pushNotificationsEnabled=false`, and Firebase/FCM activation moves to a later release. Signed AAB `outputs/android/AI-SW-CAMPUS-0.1.0-2.aab` passed bundle, signature, API 36, 16 KB alignment, and secret-scan checks. Final policy content, physical-device QA, Play submission, and iOS archive remain open. See [`ANDROID_BRANDING_2026-09-08.md`](https://github.com/JinSan-RM/sogang_AISW_graduate_school/blob/85f6e8bf94b9d319804fc0e00a2c3f00aac706e3/docs/qa/ANDROID_BRANDING_2026-09-08.md).
- Store blocker: replace `com.anonymous.sogangcommunity`, add the official iOS bundle identifier, and confirm store version/build numbers.
- Store blocker: provide the official support email/contact URL and final store privacy-policy URL.
- Phase 5 QA: verify push registration/delivery on physical Android/iOS devices and complete the iOS build on macOS/EAS.
- Prepare final store screenshots/icon/feature graphic and the Phase 5 QA issue list.

P1 strongly recommended:

- Completed P1 bug #196 FAQ accordion alignment: the member FAQ route starts with every answer collapsed, renders the approved question-only rows with a right-side chevron, and independently toggles each answer and its protected image attachments without changing FAQ API or admin CRUD behavior.
- Completed: Expo Push ticket/receipt logging, two-attempt transport retry, and invalid-token deactivation.
- Completed: immediate notice notifications and idempotent event D-day/D-1 dispatch.
- Completed: admin statistics dashboard and operational audit log.
- Completed: signup display names allow duplicate real names while school email remains the unique account identity.
- Completed QA 85 display alignment: the current terms/privacy draft remains one canonical source, while `/legal/privacy` presents its existing clauses with `제N조 (제목)` headings and the recorded consent date but without policy version/effective-date metadata. Signup submission, consent audit history, the admin version workflow, and the terms screen keep their existing metadata behavior. The legal text is not final and must be replaced after official approval.
- Completed: pagination and empty/error/loading states for notifications, search, and activity lists.
- Completed: Argon2id for new passwords with transparent PBKDF2 rehash on login.
- Completed QA 144: mutual-aid event dates before KST today are disabled and revalidated in the mobile form, and the API rejects direct create/date-change bypasses while allowing today, future dates, and unchanged historical dates during other edits.
- Completed mutual-aid status/edit alignment: completed requests cannot be deleted, rejected requests can be deleted, and processing-request edits reuse the full application form with existing private-evidence open/remove/add support.
- Completed P1 bug #46: missing required fields, attachments, invalid dates/links, upload failures, and server rejections use an in-app notice modal that renders consistently on native and web instead of relying on React Native Web's no-op `Alert.alert()`.

P2 or v1.1:

- Draft autosave.
- Recurring events.
- Advanced analytics.
- Full-text PostgreSQL search index tuning.

## Work Package 1: Phase 3 Runtime and CI Setup

Source: Notion `Project initial setup (repo, CI/CD)`.

Scope:

- Define branch policy: `main`, `develop`, `feature/*`, `fix/*`.
- Add or document lint/typecheck/test commands.
- Add backend and frontend `.env.example` files.
- Add CI for backend compile/import checks, migration syntax checks, and frontend typecheck.
- Document local, staging, and production environment separation.
- Document secret handling rules.

Definition of done:

- A new developer can clone, configure env files, and run the app from README instructions.
- CI fails on TypeScript errors, backend syntax errors, and migration syntax errors.
- Docker runtime smoke test is passed or blocked with the exact reason.

Verification note (2026-09-30): Removed ten confirmed unused imports across frontend and backend under WP1 lint hygiene. Frontend lint has 0 errors and 2 unrelated duplicate-import warnings; typecheck and all 798 tests pass. Backend changed-file F401 and compile checks pass; pytest reports 498 passed, 1 skipped. SQLAlchemy model-registration imports in `app/models/__init__.py` remain intentional.

## Work Package 2: Phase 3 DB Build and Initial Data

Source: Notion `DB build and initial data setup`.

Scope:

- Verify Alembic migrations against PostgreSQL.
- Verify seed data matches the target IA from `PLAN.md`.
- Add local development dummy data only where useful.
- Keep deterministic users/credentials non-production-only; production startup may add missing reference records but must not overwrite operator edits or deactivate custom boards.
- Provision the first production administrator only by promoting an existing active member through the one-time audited bootstrap command.
- Document backup policy and data reset policy.
- Keep DB schema aligned with SQLAlchemy models and Pydantic schemas.

Definition of done:

- `alembic upgrade head` succeeds on a clean database.
- Non-production deterministic seed and production non-authoritative reference seed both succeed with their distinct safety guarantees.
- Initial boards, local demo accounts, and the production-only first-admin bootstrap are documented.

## Work Package 3: Phase 3 Auth and Account Completion

Source: Notion `Auth/login feature development`.

Scope:

- Completed: mobile password reset request/verify/confirm screens.
- Completed: frontend token refresh failure handling and logout fallback.
- Completed in code: provider-independent STARTTLS/implicit-TLS transport, connection-only preflight, normalized signup delivery failure, one-time registration claim, remote-client timeout handling, and an optional Compose-managed Named Tunnel connector. Deployment-only: supply the Cloudflare token/dashboard routes and run the container SMTP/inbox and external-network restart signup tests described in `OPERATIONS.md`.
- Completed: Argon2id for new passwords with transparent PBKDF2 rehash on successful login.
- Completed: PostgreSQL-backed rate limiting for login, verification, password reset, reports, write-heavy endpoints, and media upload.

Definition of done:

- Guest, user, and admin auth paths can be smoke-tested.
- Password reset works from mobile UI through backend API.
- Logout invalidates refresh tokens.
- Auth errors are readable and do not leak sensitive details.

## Work Package 4: Phase 3 Profile and Account UI

Source: Notion `User profile feature development`.

Scope:

- Add profile view/edit screen.
- Add account screen for password change and irreversible account deletion.
- Add profile image upload using the media foundation.
- Keep signup name/nickname required and normalized, but allow duplicate real names.
- Decide whether banned-word filtering is required for launch.

Definition of done:

- User can edit backend-supported profile fields.
- Profile image upload stores media and shows the updated image.
- Password change and authenticated account deletion are available from settings; a signed-out user can use the public email request/verify deletion flow.

## Work Package 5: Phase 3 Core Community Feature A

2026-11-23 member post activity (WP5/WP8): persist successful member post
creation, edit saves, and deletion in a dedicated server table. Each row keeps
the action, actor ID, board ID, post ID, and timestamp. Account deletion clears
the actor link.

- 2026-09-17 WP5/WP9 P0 saved activity-account editing: author/admin edit responses include the stored bank account and the shared activity form prefills it. Unchanged/blank input preserves the account; replacements are visible when reopening edit. Ordinary member lists/details still redact it, peers cannot fetch edit context, and unrelated private metadata remains hidden. Related API tests 100/100, frontend regressions 48/48 and typecheck pass. Evidence: [`ACTIVITY_BANK_ACCOUNT_EDIT_2026-09-17.md`](https://github.com/JinSan-RM/sogang_AISW_graduate_school/blob/85f6e8bf94b9d319804fc0e00a2c3f00aac706e3/docs/qa/ACTIVITY_BANK_ACCOUNT_EDIT_2026-09-17.md).

- 2026-09-17 WP5/WP9 P0 write-return cleanup: reproduced retained new-post text and retained board search after Community > Resources > Write > Back. The retained hidden board route now unmounts an abandoned new-post form; its next visit starts empty, including attachments. Opening Write closes/clears the originating list search but retains its selected category. Existing-post edits and detail-return search preservation keep their policies. Actual-screen regressions cover both missing resets, and the related navigation suite passes 92/92. Evidence: [`POST_CREATE_RETURN_2026-09-17.md`](https://github.com/JinSan-RM/sogang_AISW_graduate_school/blob/85f6e8bf94b9d319804fc0e00a2c3f00aac706e3/docs/qa/POST_CREATE_RETURN_2026-09-17.md).

- 2026-09-17 WP5/WP9 P0 dynamic club selection: removed the seven-name allowlist from the shared activity-certification create/edit form. All published operating administrator-managed club guides are selectable, including `파인튜닝 (커피)`; existing source-ID validation, canonical name updates, historical links, and hidden/deleted exclusions remain. The actual selection-expression regression reproduced an empty list before the fix and now passes. API registration → member lookup → certification save → administrator rename passes; related API tests 14/14, frontend activity tests 27/27, typecheck and scoped lint pass (two existing duplicate-import warnings). Local mobile-web selection confirmed; capture: `outputs/qa/image-viewer-2026-09-17/club-source-picker-mobile.png`. Native device/package validation remains `Phase 5 QA`.

Source: Notion `Core feature A: boards/community`.

Scope:

- Completed Android navigation audit fixes (2026-09-12, WP5/WP9 P0): FAQ/notice search/calendar day/notification-event header and system Back now share their intended origin; board search and sort close before leaving the list; post/edit/event loading and error screens retain navigation controls. A stable tab fallback preserves screen-handler priority after detail returns and My Page closes. All seven reported defects passed on a freshly built Android 16 test APK, versionCode 6; full frontend tests 611/611, fresh typecheck, scoped lint and reviewed follow-up passed. Screenshots, build/source identity, regression scope and physical-device/iOS Phase 5 QA limits: [`NAVIGATION_FIXES_2026-09-12.md`](https://github.com/JinSan-RM/sogang_AISW_graduate_school/blob/85f6e8bf94b9d319804fc0e00a2c3f00aac706e3/docs/qa/NAVIGATION_FIXES_2026-09-12.md).
- Completed comment keyboard and council-header follow-up (2026-09-12, WP5/WP9 P0): comment/reply creation dismisses the keyboard and removes focus only after a successful server response; pending/error behavior is preserved. The executive-introduction detail header consistently reads `원우회 임원진 소개` even with legacy `현재 원우회` metadata. The actual-handler regressions reproduced the missing success cleanup before the fix; full frontend tests 588/588 and read-only code review passed. Android 16 / Expo Go now verifies successful exam-archive comment registration, automatic keyboard dismissal and focus removal, and the corrected council header with populated title metadata. Before/after screenshots are recorded; packaged/physical-device checks remain Phase 5 QA, with no new APK. Evidence and earlier four-item audit: [`FOUR_REMAINING_ISSUES_2026-09-12.md`](https://github.com/JinSan-RM/sogang_AISW_graduate_school/blob/85f6e8bf94b9d319804fc0e00a2c3f00aac706e3/docs/qa/FOUR_REMAINING_ISSUES_2026-09-12.md).
- Completed album-arrow and participation image follow-up (2026-09-12, WP5/WP9 P0): reuse the existing 28px gray-circle slider icons and remove the drawer's transparent edge layer so both photo buttons expose the full 44px hit width. The parent recognizes only intentional edge drags, preserving initial/release positions across the native responder lifecycle. Remove participation full-view controls/modal and its administrator toggle; legacy true metadata cannot enable it and album images remain non-expandable. Mobile-web hit/cursor scans match at three heights, 13/13 boundary clicks pass, and Android taps confirm the formerly covered left positions. Full frontend tests 585/585, typecheck, scoped lint, and reviewed lifecycle corrections passed. Packaged/physical-device checks remain `Phase 5 QA`; no new APK. Version discrepancy and evidence: [`GALLERY_TOUCH_AND_FULL_VIEW_2026-09-12.md`](https://github.com/JinSan-RM/sogang_AISW_graduate_school/blob/85f6e8bf94b9d319804fc0e00a2c3f00aac706e3/docs/qa/GALLERY_TOUCH_AND_FULL_VIEW_2026-09-12.md); initial eight-slider/five-attachment captures: [`ALBUM_ARROWS_ANDROID_2026-09-12.md`](https://github.com/JinSan-RM/sogang_AISW_graduate_school/blob/85f6e8bf94b9d319804fc0e00a2c3f00aac706e3/docs/qa/ALBUM_ARROWS_ANDROID_2026-09-12.md).
- Completed participation search alignment (2026-09-07, P0 board-scoped search): show search only for club/study/networking activity-certification lists, including empty lists; keep guide/recruitment and unavailable-board screens without search, clear search when changing participation boards, and preserve Community behavior. Verification: full frontend test suite and typecheck passed; lint returned 0 errors and 7 existing warnings outside the changed files. Phase 5 QA: verify activity search, empty results, closing search, and return to guide/recruitment on physical devices.
- Completed comment-count refresh (2026-09-10, WP5 P0): successful comment/reply creation and deletion refresh mounted board/aggregate, multi-board, home popular, personal activity, and admin post/stat caches before completion; Back preserves loaded pages and filters while displaying server counts, including parent/reply deletion. Verification: five regression tests (including the original stale `1` reproduction), full frontend 537/537 tests, typecheck, and changed-file lint passed. Evidence and Android follow-up: [`COMMENT_COUNT_REFRESH_2026-09-10.md`](https://github.com/JinSan-RM/sogang_AISW_graduate_school/blob/85f6e8bf94b9d319804fc0e00a2c3f00aac706e3/docs/qa/COMMENT_COUNT_REFRESH_2026-09-10.md).
- Completed report-sheet Back handling (2026-09-10, WP5 P0): header/Android Back dismiss post/comment reports and More menus before navigating from detail; delete confirmations also consume Back and retain pending-request guards. The shared callback observes overlay state changes, preventing dismissed reports from reappearing after return. Verification: six callback regressions (five reproduced failures before the fix), navigation suite 59/59, full frontend 543/543, typecheck, and changed-file lint passed. Android 16 / Expo Go verification with production data passed Report → first hardware Back (sheet closes) → second Back (list) → reopen (no sheet); ordered captures: [`REPORT_SHEET_BACK_ANDROID_2026-09-10.md`](https://github.com/JinSan-RM/sogang_AISW_graduate_school/blob/85f6e8bf94b9d319804fc0e00a2c3f00aac706e3/docs/qa/REPORT_SHEET_BACK_ANDROID_2026-09-10.md). Final APK generation and packaged/physical-device QA remain deferred until all fixes are complete.
- Completed (QA 204): isolate the shared create/edit form by route `boardId + postId + category`, reset every draft/attachment/local field state when the destination changes, preserve in-form board selection and existing `returnTo`/Back behavior, and cover resource-sharing ↔ study recruitment in both directions.
- Completed: activity-certification, mutual-aid, and moved resource-post edits launched from detail carry an exact origin marker and return to the existing refreshed detail after save, eliminating duplicate detail stacks while preserving contextual direct-entry fallback and all other edit completion routes.
- Completed: ordinary post creation preserves the validated originating list and source board in the result detail, so a create→edit→detail flow returns to Community or Participation in one Back instead of falling through to Home.
- Completed: Android hardware Back in cohort-leader and past-council boards uses the same child-first action as the header, closing an open in-screen profile before leaving the board.
- Completed participation search scope follow-up (2026-09-07, WP5 P0): activity-certification board searches match title and body only for members and admins, excluding current/historical author names and participant metadata; preserve Community search. API regression coverage includes all three participation boards and both roles. Verification: backend suite 387 passed, 1 skipped; backend import/OpenAPI and compile checks passed.
- Completed participation badge-search follow-up (2026-09-07, WP5 P0): extend certification search to the displayed club/networking tag, preserving current source-title priority and legacy fallbacks. Fix `사진` returning only the one title match instead of all four tagged club posts; apply tag matching before pagination. Study title/body search, author exclusion, and Community behavior remain unchanged. Verification: backend suite 394 passed, 1 skipped; import/OpenAPI, compile, and review passed. Staged SQL in a production PostgreSQL read-only transaction matched all four expected posts.
- Add post create/edit image/file picker and upload progress.
- Polish pagination or infinite scroll.
- Add report model/API hooks for later moderation.
- Add draft autosave if accepted as P1 for launch.
- Confirm anonymous post behavior in list/detail/admin contexts.
- Add board category/filter UX where each board type needs it.

Definition of done:

- User can browse boards, create/edit/delete posts, comment/reply, like, bookmark, search, and attach media from mobile.
- Permission failures are handled cleanly.
- Community flows pass mobile route testing.

## Work Package 6: Phase 4 Notifications and Notices

- 2026-12-09 WP8: Administrator web activity-certification previews display the
  saved account alongside activity details for authorized administrators.

- 2026-12-09 WP6/WP8: Board-management post titles open the member-view preview.
  The action menu provides editing. The web FAQ editor uses a
  single list without a category field, and report actions label the target type.

- 2026-12-08 WP6/WP8: Saved intake push recipients display their current
  names when administrators reopen the policy or search across member pages.

- 2026-12-07 WP6/WP8/WP9: migration `0044_drop_poll_parent_times` removes the
  unused parent poll deadline and closure columns. Question times, votes and
  the existing poll API contract are preserved.

- 2026-12-03 WP6/WP8: Member Management opens the intake push policy with a
  selected member available for either case type. Saving the policy assigns a
  push recipient without granting an administrator role. The worker checks the
  member's current post access and Council notification preference before
  sending. Migration `0038_selected_push_members` extends audience values.

- 2026-12-03 WP6/WP8/WP9 P1 native push operations: queued intake and
  applicant-result pushes reuse Expo. The web administrator can configure
  individual event policies and intake recipients, create a post-independent
  push for active accounts or a selected group, and inspect sanitized per-case
  recipient and device outcomes under Operating History. Case revisions prevent
  stale web and updated app saves from overwriting another administrator's
  decision. Apply `0037_managed_push` before starting the updated API and worker.
  Device receipt and live delivery remain Phase 5 QA.

- 2026-12-03 WP6/WP8: New mutual-aid and suggestion submissions notify active
  administrators through their council notification setting. The inbox and
  native push use the same generic receipt message and link to the submitted
  post through the existing access checks. Delivery uses enabled defaults
  when a recipient has no settings row. Backend API regressions verify
  recipients, payload privacy, and that edits do not resend intake alerts.

- 2026-12-03 WP6 native push preparation: Android's production and internal
  builds inject and validate their Firebase file. iOS builds can use APNs
  independently. `blocked`: choose an authorized Firebase project and
  register FCM v1 and APNs credentials in EAS before switching on native
  push and testing delivery on physical devices.

- 2026-10-07 WP6/WP8/WP9 P0 notice-editor follow-up: replace 신청·접수 마감 text
  entry with the shared date/time picker and preserve KST across save/re-edit.
  Insert attached images at the selected body cursor; edit text before/after
  them, remove them from the body, and synchronize attachment replacement/
  deletion. Keep legacy text, attachments, image viewer and polls. Versioned
  image offsets live in existing metadata, with protected attachment IDs only.
  Linked council notices render inline images once. Verification evidence:
  [`NOTICE_BODY_EDITOR_2026-10-07.md`](https://github.com/JinSan-RM/sogang_AISW_graduate_school/blob/85f6e8bf94b9d319804fc0e00a2c3f00aac706e3/docs/qa/NOTICE_BODY_EDITOR_2026-10-07.md).

- 2026-10-07 WP6/WP8/WP9 P0 attendance-poll correction, approved “수정 진행”:
  independent cards in a notice (up to 20), exactly two editable text labels,
  default YES / NO, single selection, and manual administrator close per card.
  No poll date deadline; notice application deadlines remain. Partial vote
  replacement preserves other cards, revoting preserves unique participants,
  and named results use Council person cards. First-vote/closed locks are per
  card; another card can be appended after votes or closure. Migration 0034
  backfills legacy manual closure and locks while retaining IDs/votes/media;
  obsolete generic poll records remain available as results. White/blue admin
  editor and member cards updated, including asynchronous close draft protection.
  Verification: [`ATTENDANCE_POLLS_2026-10-07.md`](https://github.com/JinSan-RM/sogang_AISW_graduate_school/blob/85f6e8bf94b9d319804fc0e00a2c3f00aac706e3/docs/qa/ATTENDANCE_POLLS_2026-10-07.md). PostgreSQL concurrency
  and physical Android/iOS checks remain `Phase 5 QA`; no production migration.

- 2026-10-08 WP6/WP8/WP9 P0 poll usability: complete the approved audit fixes:
  pre-vote lock/deadline guidance, read-only draft preview, explicit saved-question
  close confirmation, API-specific error and confirmed poll-only reload recovery,
  page-batched admin poll counts, member saved-answer receipts and multi-card
  progress, and truthful unsaved status. Preserve unsaved body/media on recovery,
  independent cards, permissions and current visual direction. Verification:
  [`POLL_USABILITY_2026-10-08.md`](https://github.com/JinSan-RM/sogang_AISW_graduate_school/blob/85f6e8bf94b9d319804fc0e00a2c3f00aac706e3/docs/qa/POLL_USABILITY_2026-10-08.md); native runtime remains `Phase 5 QA`.

- 2026-12-06 WP6/WP8/WP9 P0 attendance-poll administration: the administrator web
  participant view shows current paid and unpaid voters side by side, with
  outstanding roster confirmations below. An administrator confirms a reusable
  account-to-roster link. The current response filter also scopes the
  administrator-only three-sheet XLSX export. Local PostgreSQL migration and
  Chrome smoke checks covered the administrator and member views, filtered
  workbook, roster confirmation and removal, and link reuse on another card.

- 2026-12-06 WP6/WP8/WP9 attendance-poll bulk confirmation: suggest unlinked
  respondents whose name, cohort, and major uniquely match a roster member
  with a current payment record. An administrator reviews and confirms the
  suggestions together. Other respondents use individual roster verification.

- 2026-12-06 WP6/WP8/WP9 attendance-poll dues overview: the administrator
  participant view shows payment totals for every response option and opens
  attendance details by default. It derives unambiguous account-to-roster
  matches for the report and Excel, with manually confirmed links taking
  precedence. Conflicting identities remain available for individual review.

- 2026-12-06 WP6/WP8/WP9 attendance-poll dues identity: use the full academic
  number in the school email together with the respondent's name to match
  the permanent roster after checking saved links. When the account has no
  full number in its school email, reuse the unique name, cohort and major
  match for the report and Excel. Both use the current payment status.
  Conflicting and ambiguous identities are listed for individual review.
  Report and Excel requests from older admin tabs also apply automatic
  matching when the client omits the matching option.
  The participant list displays the payment status without a matching-method label.

- 2026-10-08 WP6/WP8/WP9 P0 poll visual alignment: user requested closer
  KakaoTalk styling. Compact flat option rows, 2px result bars, subdued
  horizontal buttons and plain participant rows with circular cohort badges;
  full-screen status below 600px, centered dialog on larger screens. White/blue
  branding and voting/admin behavior remain. Existing Council cards retain
  their default; total participants are included in the accessible status label.
  Verification and native limits: [`POLL_VISUAL_DESIGN_2026-10-08.md`](https://github.com/JinSan-RM/sogang_AISW_graduate_school/blob/85f6e8bf94b9d319804fc0e00a2c3f00aac706e3/docs/qa/POLL_VISUAL_DESIGN_2026-10-08.md).

- 2026-10-07 WP6/WP8/WP9 P0 Kakao parity follow-up: compared public reference
  screenshots and tested the local admin/member flows. Added count-to-people
  actions before voting, option/member/nonparticipant tabs, administrator copy
  with fresh IDs and no inherited votes, ended winner/tie markers and refresh.
  Fixed selection resets when other cards change and web radio Space/ARIA state.
  Eligible active nonparticipants follow notice/board visibility and expose only
  name/cohort. Retry retains choices; duplicate taps cannot duplicate requests.
  Full frontend 891 passed; backend 612 passed, 1 skipped; typecheck, scoped lint,
  compile and web export passed. Read-only review found no remaining important
  findings. No migration/deployment. Evidence, intentional differences and native
  runtime limitations: [`KAKAO_POLL_PARITY_2026-10-07.md`](https://github.com/JinSan-RM/sogang_AISW_graduate_school/blob/85f6e8bf94b9d319804fc0e00a2c3f00aac706e3/docs/qa/KAKAO_POLL_PARITY_2026-10-07.md).

- Historical baseline, superseded above: 2026-10-07 requested P2 notice polls (WP6/WP8/WP9): prepare the KakaoTalk-style
  notice-only poll flow with administrator-only configuration and member voting,
  re-voting, results and visible participant selections. Reuse the Council list
  card presentation for participants. Approved with “구현” and implemented:
  normalized poll/question/option/ballot/selection models, migration 0033,
  atomic administrator settings in post mutations, voting/revoting, public
  participant profiles, protected images and account-deletion integration.
  First-vote structure freeze, revision-protected editing/removal, notice-only
  board moves and conversion guards preserve votes. Web editor supports text,
  dates, photos, multiple questions/selections and KST deadline controls.
  Existing post clients that omit poll preserve its data. Verification/review
  evidence and exact runtime limitations: [`NOTICE_POLLS_2026-10-07.md`](https://github.com/JinSan-RM/sogang_AISW_graduate_school/blob/85f6e8bf94b9d319804fc0e00a2c3f00aac706e3/docs/qa/NOTICE_POLLS_2026-10-07.md).
  PostgreSQL races and physical Android/iOS checks remain `Phase 5 QA`; deployment
  and production migration are not included.

- 2026-09-17 WP6/WP9 user correction: notice-tab rows and Home notice summaries show `마감 D-N` / `마감 D-day` through the deadline date; expired/undated notices show their publication date without a deadline suffix or dangling separator. This supersedes the notice wording recorded under QA 194/195; schedule-card labels retain their existing behavior. Shared formatting tests (4), typecheck and scoped lint pass. Local mobile-web notice rows cover future/today/expired deadlines; Home confirms the same formatting. Capture: `outputs/qa/image-viewer-2026-09-17/notice-deadline-copy-mobile.png`.

Source: Notion `Core feature B: notifications/notices`.

Scope:

- Completed: admin notice CRUD.
- Completed: notification trigger rules for comments, likes, notices, and events.
- Completed: push token model and API.
- Completed: Expo provider adapter with disabled/local fallback, retry, and ticket/receipt logging. Android direct FCM registers native device tokens, uses short-lived Google OAuth, and records FCM acceptance separately.
- Completed: in-app notification list/read state/settings UX.
- Completed: notification categories and D-day/D-1 timing; physical-device delivery remains Phase 5 QA.
- Completed: event notifications open event detail with a detail-specific, exact Notifications return target; event-detail Back prioritizes that mounted list while Home, day, and admin history behavior remains unchanged and direct entry falls back to Home.

Definition of done:

- In-app notifications are created by real app events.
- Users can read and configure notification categories.
- Push integration has provider env variables, local fallback, and error logging.

## Work Package 7: Phase 4 Schedule and Events

- 2026-12-06 WP5/WP7/WP8: web administrators can preview and update club representative images from the list. The schedule list uses 10-row pagination with title search and period filters. The editor manages optional notice links and no longer accepts location or description. Migration 0040_remove_event_details extends the deployed 0039_android_fcm_push revision and drops the two unused columns.

Source: Notion `Core feature C: schedule/events`.

Scope:

- Completed: Home embedded calendar and date-specific day route.
- 2026-10-07 WP7/WP9 calendar refresh isolation (candidate fix): Home's `RefreshControl` now follows a user-started pull state instead of query `isRefetching`. A follow-up Node probe executes the production month-change callback, query options, and refresh prop expression with the installed real QueryObserver and controlled local responses: six consecutive month changes enable `refreshing` 6/6 times in HEAD and 0/6 in the working tree. This proves the JS state coupling; it does not reproduce visible indicator/layout/scroll movement on iOS. Manual pull still refetches all enabled Home queries, waits for every request to settle, clears on individual failure, and stays suppressed during initial loading. Four new executable screen-wiring regressions, all 810 frontend tests, typecheck, and scoped lint pass. `Phase 5 QA` / `blocked`: native reproduction and root-cause confirmation require an accessible iPhone development session or Mac iOS simulator; this Windows host has no iOS tools, connected Apple device, or relevant mirror/remote window, and the user has only an installed distribution app. Verify original/fixed scroll offsets, content height, and refresh state together before claiming the reported movement is resolved.
- Completed: event detail screen.
- Completed QA 201: duplicate standalone event-list and full-calendar UIs are removed; `/events` redirects to Home, event notifications open their specific detail, and the unlinked all-boards and guide-placeholder routes are removed without changing Home schedule, day/detail, or admin management.
- Completed: admin event create/update/delete UI.
- 2026-12-01 WP7/WP8: restored the standalone web administrator `일정` menu
  at `/admin/events` using the existing create/edit/delete form and list. The
  board-based calendar and legacy links remain available. The frontend suite,
  typecheck, changed-file lint, and web export passed. Local Chrome verified
  calendar date selection and event create/edit/delete against fixture responses.
- Completed: event categories `academic`, `event`, `exam`, `council`, `external`, and `other`.
- 2026-09-30 WP7 migration alignment: `events.notice_post_id` declares the index created by `0030_event_notice_link` in SQLAlchemy metadata, so Alembic's schema check does not propose dropping the production index.
- Decided: recurring events are deferred to v1.1.
- Completed: idempotent D-day/D-1 notifications are connected to the notification system.

Definition of done:

- Authenticated members can browse the Home calendar and day/detail views; existing `/events` links resolve to Home and guest API requests return normalized `401`.
- Admin users can manage events.
- D-day notification behavior is documented and testable.

## Work Package 8: Phase 4 Admin Surface

2026-12-09 WP8 council introductions. Administrators enter officer information
as plain text in the existing introduction field for the current council,
cohort leaders, and past councils. Saves preserve existing structured member
records and profile photo references for member list summaries and council
handoff. The organization photo gallery remains editable.
An optional list-summary field lets admins enter a line such as
`회장 김○○ 외 5명` for cohort and past-council lists. Current councils carry
their saved summary into the past list during handoff.
The admin editors and member details omit a separate greeting. Previously
stored greetings remain in the metadata and travel with the archived term.

2026-12-08 WP8 roster and dues. Both web upload guides provide an example
XLSX with the required three columns. The attendance dues export shows the
payment status without the individual board name.

2026-12-08 WP8 administrator post detail uses the member web frame. A post
opened from Board Management keeps the administrator shell and renders its
content at the shared 405px maximum. Gallery sizing follows the visible content
area so images and navigation fit the frame.

2026-12-08 WP8 FAQ order: administrators can reorder the FAQ list on the web
using drag and drop or the arrow keys. The ordering request includes the full
list and the order the administrator saw. A conflicting save reloads the list.
New FAQs append, and the member list includes active entries in the saved order.

2026-12-07 P0 QA #19 adds an administrator handoff action for the current
council introduction. It preserves the outgoing introduction, pictures and
members in the selected past-council term and clears the current entry in
the same transaction. Duplicate and stale changes cannot overwrite the
archive. The existing term stays active until an administrator confirms.


2026-12-07 QA #18 labels the admin sidebar exit with the AI·SW CAMPUS brand.
The action opens the member home.

2026-12-07 P0 banner ordering (WP8/WP9). Use drag and drop and accessible move
buttons in the administrator banner list. Save the complete home banner order
in one administrator request, refresh the member feed, and append new banners
after the current list. The existing banner table supports the change.

2026-12-07 QA #17 retires the one-time migration review console screen and
redirects old links to the admin landing page. The private migration ledger,
administrator read APIs, and command-line reconciliation tools remain available.


2026-12-07 P0 QA #15/#16 release candidate (WP8/WP9). Preserve the live
`a8ce3f8` production lineage. Migration `0042_major_option_merge` codifies
the existing nine-option roster and `0043_privacy_policy_body` stores policy
documents by version. The admin console verifies draft and active text before
and after publication. Signup uses the active text and exact fingerprint,
and account settings can show the accepted archived revision. Deploy app
1.0.8 before publishing the first uploaded policy so old signup clients can
transition to a build that displays and acknowledges the document.

- 2026-12-06 WP8: member management omits enrollment status from the account list, editor, and legacy cards.

2026-11-23 P0 board management: the web management rail follows the member
tabs and their submenus, sharing the member notice, resource, and participation
filters. Legacy, custom, and inactive boards remain accessible through the
separate 게시판 설정 selector and the existing restore flow.

2026-11-23 P0 member, roster, and dues management: added sortable column
headings to the three web tables. The administrator APIs sort the filtered
dataset before pagination, preserve existing defaults, and use stable
tie-breakers.

2026-11-23 P0 registration settings: aligned the desktop forms and major
list with the admin console. Policy activation, major creation, and major
name, order, and activation changes use their existing controller handlers.

2026-12-06 WP8 report moderation: label deletion by content type and state
the effect on the original post or comment and its replies in the confirmation.
The confirmation also explains that the report remains under completed cases.

2026-12-06 WP8 signup options: show positions starting at 1 in the desktop
list, move options one row at a time, and append new options. Consolidate the
duplicate combined Data Science and AI signup choice into the active option.

Source: Notion `Admin page development`.

2026-10-07 participation link deferral (WP8/WP9 P0): per the user's follow-up,
removed the participation-link field/required validation from club/networking
registration and editing. The existing API now accepts absent/empty links,
retaining validation for supplied URLs and its admin-only guard. Operation
status is saved independently of a URL, and edits retain existing URL metadata.
Title/content/images, registration destinations and certification rules remain.
Verification: typecheck/scoped ESLint, 854 frontend tests and 587 backend tests
(one existing skip/warning), plus the networking create form in the browser. Restarted
the local preview API; no post/media writes or schema change. Follow-up evidence:
[`ADMIN_PARTICIPATION_WEB_2026-10-07.md`](https://github.com/JinSan-RM/sogang_AISW_graduate_school/blob/85f6e8bf94b9d319804fc0e00a2c3f00aac706e3/docs/qa/ADMIN_PARTICIPATION_WEB_2026-10-07.md).

2026-10-07 participation management (WP8/WP9 P0): corrected aggregate club/
networking registration routing, which previously used the first sorted board
and could open certification creation. Added explicit guide registration and
certification navigation actions, preserving certification/custom-child
creation and hidden-board behavior. Networking create/edit now exposes and
saves the existing operation status alongside club controls. Existing member
source validation, historical certification editing and backend admin-only
guide permissions remain intact. Verification: frontend typecheck/scoped
ESLint, 854 frontend tests, 42 targeted backend tests and browser registration/
certification navigation. No preview post or media writes. Evidence:
[`ADMIN_PARTICIPATION_WEB_2026-10-07.md`](https://github.com/JinSan-RM/sogang_AISW_graduate_school/blob/85f6e8bf94b9d319804fc0e00a2c3f00aac706e3/docs/qa/ADMIN_PARTICIPATION_WEB_2026-10-07.md).

2026-10-07 dues theme (WP8/WP9 P0): per the user's follow-up, `/admin/dues` now
matches the white main/roster theme with a compact search/upload toolbar, neutral
replacement warning, underline management/one-time-registration tabs and a
paginated six-column payment table. Restyled payment scope/board editor and
upload confirmation, retaining original handlers, 100-row pagination, read-only
identity and native presentation. Verification: typecheck/scoped ESLint, existing
11 dues/roster/editor regressions and browser tabs/search/reset/import-confirm
cancel. No real upload or payment mutation. Evidence:
[`ADMIN_DUES_WEB_2026-10-07.md`](https://github.com/JinSan-RM/sogang_AISW_graduate_school/blob/85f6e8bf94b9d319804fc0e00a2c3f00aac706e3/docs/qa/ADMIN_DUES_WEB_2026-10-07.md).

2026-10-07 roster theme (WP8/WP9 P0): per the user's follow-up, web `/admin/roster`
now matches the main/member theme with one search/upload toolbar, neutral compact
XLSX guidance and the shared white three-column table. Added search reset and
retry within the empty/error table area; retained 100-row pagination, identity
upsert rules, original upload handlers/dialogs and native view. Typecheck, scoped
ESLint, existing 10 dues/roster frontend regressions and real browser Enter-search/
reset/empty rendering passed. No data changes or actual workbook upload. Evidence:
[`ADMIN_ROSTER_WEB_2026-10-07.md`](https://github.com/JinSan-RM/sogang_AISW_graduate_school/blob/85f6e8bf94b9d319804fc0e00a2c3f00aac706e3/docs/qa/ADMIN_ROSTER_WEB_2026-10-07.md).

2026-10-07 member-affiliation removal (WP8/WP9 P0): per the user's follow-up,
removed the web member editor's company/affiliation, job and position section
because current signup does not collect these fields. Stored values and backend
support are preserved; profile/status editing and password reset remain.

2026-10-07 member-password continuation (WP8/WP9 P0): per the user's follow-up,
added masked new-password/confirmation fields and a separate confirmed password
reset in the existing web member drawer. The protected dedicated API hashes with
Argon2, revokes target refresh/push/reset credentials atomically and records only
affected counts. Login/refresh/password writers share user serialization and
recheck stale credentials. Self-reset clears the local session and returns to
login; existing remote access JWTs retain their normal default 15-minute expiry.
No schema migration or actual preview credential mutation. Verification and
provisional behavior: [`ADMIN_MEMBERS_WEB_2026-10-07.md`](https://github.com/JinSan-RM/sogang_AISW_graduate_school/blob/85f6e8bf94b9d319804fc0e00a2c3f00aac706e3/docs/qa/ADMIN_MEMBERS_WEB_2026-10-07.md). Frontend 849/849,
backend 582 passed/1 existing skip, typecheck, scoped ESLint and compile passed;
empty-input browser verification and focused review completed. Real PostgreSQL
lock contention remains Phase 5 QA, not exercised by the SQLite preview.

2026-10-07 member management (WP8/WP9 P0): per the user's request, web accounts
now follow the main theme with searchable, server-paginated member rows and an
on-demand member profile editor. Removed web role conversion; retained enrollment,
activation and consent-record visibility. Extended the protected existing update
API for bounded corrections to existing profile columns, with active-major checks,
immutable email/identity and historical author snapshots, safe audit field names
and no-op suppression. No DB migration. Decisions/verification:
[`ADMIN_MEMBERS_WEB_2026-10-07.md`](https://github.com/JinSan-RM/sogang_AISW_graduate_school/blob/85f6e8bf94b9d319804fc0e00a2c3f00aac706e3/docs/qa/ADMIN_MEMBERS_WEB_2026-10-07.md).

Member-management verification: frontend 846/846, backend 568 passed/1 skipped,
typecheck and scoped ESLint passed. Browser verification covers search/filters,
profile save/reopen/restoration, discard and persistent drafts across same-admin
Back. Focused review findings were resolved; member saves own an independent
navigation-lock flag. Evidence is in the member-management QA note above.

2026-10-07 board interior theme (WP8/WP9 P0): board subcategory/status filters now use white tabs with a blue selected underline, matching the administrator main's typography, separators and status colors. Applied the same scoped presentation to board settings, notices, introduction/member editors, FAQ and mutual-aid/suggestion rows; compact actions and neutral policy rows replace large colored blocks. A board-only theme provider retains shared controls' existing appearance outside the web board workspace. Existing handlers, fields, permissions and native presentation remain. Frontend 842/842, typecheck and scoped ESLint passed; actual browser verification is recorded in [`ADMIN_BOARDS_WEB_2026-10-07.md`](https://github.com/JinSan-RM/sogang_AISW_graduate_school/blob/85f6e8bf94b9d319804fc0e00a2c3f00aac706e3/docs/qa/ADMIN_BOARDS_WEB_2026-10-07.md).

2026-10-07 board console refinement (WP8/WP9 P0): implemented the approved white desktop screen with the current member taxonomy (원우회, 참여활동, 커뮤니티, 공지사항), tag filters and a compact paginated post table; removed the board finder. Settings and notice editing open on demand. New boards select a section and optional parent, including nested children. Administrator removal hides the complete branch and preserves posts/comments; hidden boards remain selectable and individually restorable after their parent. Existing dedicated editors and legacy boards remain reachable. Protected APIs validate section/category placement, parent existence, active ancestors and cycles, and filter board sets/notice categories before pagination. No schema change. Frontend 842/842, backend 551 passed/1 skipped, typecheck and scoped lint passed; local browser creation/removal/restoration and 1024/1440px checks recorded in [`ADMIN_BOARDS_WEB_2026-10-07.md`](https://github.com/JinSan-RM/sogang_AISW_graduate_school/blob/85f6e8bf94b9d319804fc0e00a2c3f00aac706e3/docs/qa/ADMIN_BOARDS_WEB_2026-10-07.md).

2026-10-07 all-tabs continuation (WP8/WP9): separate canonical web pages now cover all current administrator tabs under a persistent protected layout. Extracted controls/handlers/page views preserve every specialized board editor, request processing, images, Excel rules, account/report/policy controls, logs/import review and dashboard commands. Web confirmations execute their callbacks. Added the protected KST daily dashboard with seven-day traffic and independent post/comment drilldown. Admin post routes reuse existing forms with admin navigation; old section/event links stay compatible. User-authorized provisional defaults/verification: `docs/qa/ADMIN_PAGES_DECISIONS_2026-10-07.md`. The editor/trend/drilldown scope described as pending in the initial main entry below is now implemented. No additional schema beyond `0032_admin_usage`, production migration, deployment or release work.

2026-10-07 banner refinement (WP8/WP9 P0): exposure bounds now use web calendar/minute-level time controls in KST, convert API UTC dates on edit and convert back on save, allow optional bounds, and block invalid/reversed intervals. The destination picker uses the existing protected published-post API with all-board filtering, search and 10-row pagination; direct links remain available. Banner list/editor now follow the main's white background, section dividers and typography. Image uploads/URLs, three device variants, preview, hide, sort, active toggle and draft persistence remain. No API route or DB schema change.

2026-10-07 dashboard simplification (WP8/WP9 P0): per the user's follow-up, `/admin/dashboard` ends after the daily post/comment lists. Removed its legacy lower section starting with operating shortcuts, including duplicate cumulative statistics, recent audit records and recent posts. Date controls, daily metrics, seven-day traffic, drilldown/pagination and the dedicated admin tabs remain. Existing backend operations and native administration are unchanged.

2026-10-07 main implementation (WP8/WP9 P0 administration / P1 basic statistics): after approving the white main mockup, the user requested “메인부터 작업 시작”. Implemented a full-width web shell and default main, seven daily statistics, global pending/today-handled counts, SQL-filtered/paginated mutual-aid and suggestion queues, protected in-shell request processing and recent operational records. Main omits the requested guidance, quick actions and utilization button. Added authenticated ordinary-member navigation events, excluding administrators/guests under the member-only policy; retries are idempotent, rerenders/ordinary focus do not count and sessions restart after 30 minutes. Uncollected/disabled metrics remain unavailable. Added administrator post/comment audit paths with safe target/change metadata; identical request saves retain handling timestamps and create no duplicate logs. Existing management sections and native behavior remain available. Migration `0032_admin_usage` is required. Other editor designs, seven-day dashboard trends and metric/date drilldown remain pending; metric links currently open the existing dashboard. Spec: `docs/superpowers/specs/2026-10-07-web-only-admin-console-design.md`; implementation/verification: [`ADMIN_MAIN_WEB_2026-10-07.md`](https://github.com/JinSan-RM/sogang_AISW_graduate_school/blob/85f6e8bf94b9d319804fc0e00a2c3f00aac706e3/docs/qa/ADMIN_MAIN_WEB_2026-10-07.md).

Scope:

- Decide admin surface location: separate web app, Expo admin routes, or backend-served admin.
- Implement admin login guard and backend role checks.
- Add user management: list, role/status update, deactivate.
- Add moderation: posts/comments/report review/delete.
- Add content management: notices, FAQs, events, guide cards.
- Add basic statistics: users, active users, posts, comments, notices.

Definition of done:

- Admin actions are protected by backend admin dependencies.
- Admin can manage launch-critical content without direct DB edits.
- Audit/logging needs are documented, even if deferred.

## Work Package 9: Phase 4 Full Frontend-Backend Integration

- 2026-12-01 WP5/WP9: added the `/share/post/<id>` link copied from the
  member post menu, the mobile app/store entry, and one-time continuation after
  sign-in. Mobile builds associate the production HTTPS share path. GCP web
  deployment and new store builds follow local verification. Play App Signing
  SHA-256 and iOS/Android KakaoTalk verification with distributed builds remain
  release requirements. Local Chrome verified mobile landing links and desktop
  sign-in continuation with fixture responses. A Pixel 7 probe verified Android
  manifest intent delivery. `Phase 5 QA`: the signed application flow requires
  the Play certificate and device builds. This emulator probe used a separate
  debug APK because the local offline Gradle distribution and dependency cache
  were unavailable.

- 2026-10-07 WP5/WP9 P0 app-wide network error presentation: API/public-session connection failures now show one white root overlay across all routes while preserving mounted forms. Retry probes health, refreshes active query reads and focused legacy loaders, and guards repeated taps/recovery races without replaying writes or uploads. Refresh-token connectivity failures preserve the session. Full frontend 818 tests, typecheck and scoped lint pass; native stacking and device offline/recovery verification remain `Phase 5 QA`.

- 2026-10-07 WP9 P0 Home network error consolidation: connection failures/timeouts from active Home queries now replace the section body with one white, centered network-error state. Header actions remain accessible, Retry refreshes all enabled Home queries, and HTTP response errors retain existing section behavior. Five focused render/network tests, frontend typecheck and scoped lint pass; device verification remains `Phase 5 QA`.

- 2026-12-09 WP9 P0 native calendar font scaling. Home and the shared month grid limit the system font multiplier to 1.25 for calendar labels and date numbers. Home filters and the selected-date/count heading share the cap. The date cells keep their existing dimensions. Event titles, times, and empty-state text follow the system font setting.
- 2026-10-07 WP9 P0 Home calendar bottom spacing: removed the final schedule row's extra 8px bottom margin while preserving gaps between rows. The bottom inset is now the card's scaled 14px padding, matching the supplied design. Frontend typecheck and Home-file lint pass.

- 2026-10-07 WP9 P0 local schedule navigation fixture: added development-only event 11 (`[테스트] 일정 상세 이동 확인`, October 7, 19:00–20:00 KST) linked to published event-notice post 57. Verified the day event response exposes its notice link and a regular member can read the linked detail. Existing Home notice navigation remains unchanged; fixture creation is audited and sends no notifications. Device tap verification remains `Phase 5 QA`.

- 2026-10-07 WP5/WP9 P0 mutual-aid chip alignment: processing/completed/rejected colors match the supplied design in both list and detail. The latest detail reference uses 12px/14px Medium text, 5px/10px padding and 999px radius; the list retains 11px/13px Regular text, 2px/8px padding and 8px radius. Typecheck passes after the detail refinement; 38 existing design/status tests passed for the color alignment. Scoped lint has 0 errors and 2 pre-existing duplicate-import warnings; visual device verification remains `Phase 5 QA`.

- 2026-10-07 WP5/WP9 P0 suggestion status color alignment: detail-only waiting/answered tones now match the list and supplied design (`#FAEEDA`/`#854F0B`, `#EAF3DE`/`#3B6D11`). Existing geometry/typography and other board tones are preserved. Typecheck passes; scoped lint has 0 errors and 2 pre-existing duplicate-import warnings.

- 2026-10-07 WP5/WP9 P0 attachment status design: removed the standalone uploading sentence and unused text style from both shared attachment editor variants. Upload state/button handling remains in place. Frontend typecheck and attachment-editor lint pass.

- 2026-10-06 WP5/WP9 P0 cohort introduction photo counter: the shared council photo slider now displays its current/total pill for a single image too (`1 / 1`), matches album counter typography/placement, and leaves the overlay touch-transparent. Typecheck, board-file lint and 40 existing council/gallery tests pass; visual device verification remains `Phase 5 QA`.

- 2026-10-06 WP5/WP9 P0 suggestion reply design: removed the speech-bubble image beside `원우회 답변` and its unused style. Updated the existing visual contract and route specification. Typecheck and 9 existing visual tests pass; scoped lint has 0 errors and 2 pre-existing duplicate-import warnings.

- 2026-10-06 WP5/WP9 P0 search clear-button alignment: shared photo-album, certification and community board search inputs now show the notice-style 18px gray `close-circle` button for non-empty drafts. Clear resets both draft and submitted keywords while retaining search mode; `minWidth: 0` keeps the button visible with long input. Typecheck, board-file lint and 19 existing search/navigation/lifecycle tests pass; device visual verification remains `Phase 5 QA`.

- 2026-10-06 WP5/WP9 P0 album photo counter: enabled the existing current/total gallery index on real album images, using the supplied 17px bottom/right placement, 40% black pill and white 12px/14px text. Single-image albums show `1 / 1`; empty placeholders omit the counter, and `pointerEvents="none"` preserves photo interactions. Typecheck and 24 existing photo-swipe/viewer tests pass; scoped lint has 0 errors and 2 pre-existing duplicate-import warnings. Visual device verification remains `Phase 5 QA`.

- 2026-10-06 WP5/WP9 P0 network-error design: added the supplied shared Wi-Fi/message/retry layout and connected member read/load error surfaces through a network-only fallback. Response errors, cancellation, validation and mutation flows keep their existing handling; each retry reuses its screen callback, and post detail/edit headers remain available. Existing frontend 808 tests plus 3 new network-classification/UI-retry tests, typecheck and changed-file lint pass (only 2 pre-existing post-detail duplicate-import warnings). Native/browser visual verification remains `Phase 5 QA`.

- 2026-10-06 WP5/WP9 P0 certification list date update: club, study and networking activity cards now show `created_at` instead of `metadata.activity_date`; selected activity dates remain stored and displayed in the form/detail. Updated the route date contract. Typecheck, board-list lint, and 55 existing activity/date verification tests pass; visual device verification remains `Phase 5 QA`.

- 2026-10-06 WP9 P0 calendar design unification: extracted Home card/navigation/day styles into `components/CalendarMonth.tsx`; activity-certification and mutual-aid create/edit date pickers plus both administrator event date/time pickers now share those styles. Only Home renders event dots/categories/event content. Other calendars retain date bounds, selected-date storage, and admin time controls, with KST today styling. Per user clarification, this is a visual-only unification; form calendars keep button navigation without adding swipe behavior. Full frontend 808 tests, typecheck and changed-file lint pass. Visual native/device verification remains `Phase 5 QA`.

- 2026-10-06 WP9 P0 calendar empty-state design: applied the supplied calendar specification with centered `등록된 일정이 없어요`, scaled 24px vertical padding and subtle 13px/16px regular text below the selected-date header; omit the empty count label. Frontend typecheck, home-file lint, and 23 existing calendar tests pass. Visual device verification remains `Phase 5 QA`.

- 2026-10-06 WP9 P0 home design update: removed decorative emoji images beside the greeting name, photo-album heading, and alumni-directory heading per user request; changed the Home calendar heading to `YYYY년 M월`. Updated the existing directory design expectation and route specification. Frontend typecheck, home-file lint, and 28 existing design verification tests pass; visual device verification remains `Phase 5 QA`.

- 2026-10-03 WP9 1.0.3 release: deployed the shared Pretendard fix to GCP and generated APK/AAB (Android code 12) and IPA (iOS build 14) from `a61b8f4`. Public HTTPS/browser font checks, all three archives/versions/six source-font hashes, and Android signatures/manifest/16 KB alignment passed. Physical Android and iOS runtime remain `Phase 5 QA`. Downloads, checksums, validation, and CI status: [`RELEASE_1_0_3_2026-10-03.md`](https://github.com/JinSan-RM/sogang_AISW_graduate_school/blob/85f6e8bf94b9d319804fc0e00a2c3f00aac706e3/docs/qa/RELEASE_1_0_3_2026-10-03.md).

- 2026-10-01 WP9 P0 typography compatibility: replaced the skipped native `.render` font patch with shared `AppText`/`AppTextInput`, migrated 59 app-owned consumers, and explicitly styled navigation labels. Static Pretendard faces use physical weight `normal` while nested text keeps logical weight inheritance; custom families and native input refs/events are preserved. Baseline 798 tests passed; the original native regression failed before the fix, and the final 806 tests, typecheck and lint pass (0 errors, 2 pre-existing duplicate-import warnings). Web/Android exports contain all six unchanged font assets. Chromium and Android 16 Expo Go login/register checks pass, including runtime registration of all six native aliases. Physical devices, packaged APK/AAB and iOS runtime remain `Phase 5 QA`. Evidence: [`TYPOGRAPHY_WEB_ANDROID_2026-10-01.md`](https://github.com/JinSan-RM/sogang_AISW_graduate_school/blob/85f6e8bf94b9d319804fc0e00a2c3f00aac706e3/docs/qa/TYPOGRAPHY_WEB_ANDROID_2026-10-01.md).

- 2026-09-26 WP9 iOS follow-up: App Store Connect marked the 1.0.1/build 10 upload as failed after EAS Submit reported completion. The exact Apple error remains unavailable; 1.0.1/build 9 had previously processed successfully. Per the requested next binary version, `expo.version` and the checked Android native version name were set to 1.0.2. The rebuilt iOS IPA 1.0.2/build 11 reached App Store Connect `VALID`/TestFlight ready state. The already generated 1.0.1/code 9 AAB and APK remain separate valid artifacts from their recorded source commit; see [`RELEASE_ARTIFACTS_2026-09-26.md`](https://github.com/JinSan-RM/sogang_AISW_graduate_school/blob/85f6e8bf94b9d319804fc0e00a2c3f00aac706e3/docs/qa/RELEASE_ARTIFACTS_2026-09-26.md).

- 2026-09-26 WP9 three-format release: the `production-apk` EAS profile inherits the production environment and remote Android signing credentials, but produces an internally installable APK without incrementing the remote version code. Production AAB and APK were built from the same commit as version 1.0.1/code 9; the iOS IPA is version 1.0.1/build 10 and was uploaded through EAS Submit. Archive, version, and signature checks are recorded in [`RELEASE_ARTIFACTS_2026-09-26.md`](https://github.com/JinSan-RM/sogang_AISW_graduate_school/blob/85f6e8bf94b9d319804fc0e00a2c3f00aac706e3/docs/qa/RELEASE_ARTIFACTS_2026-09-26.md). Play Console publication, App Store review/release, and screenshots remain separate steps.

- 2026-09-24 WP9 iOS App Store update: the prior IPA (build 8) reached App Store Connect with `expo.version` 0.1.0 while the live App Store version is 1.0 (build 4). Bump the shared app version and Android native version name to 1.0.1 before creating the next production iOS build; EAS remote auto-increment continues to own the iOS build number. Screenshots and App Store review/release remain separate App Store Connect steps.

- 2026-09-24 WP9 iOS submission tooling: EAS CLI 21.3.0 fails Apple Developer login with `iTunes service key is empty`; Expo resolved this in 24.4.1. The CLI range now requires that fix, and the production iOS submit profile uses the existing App Store Connect app ID so EAS can reuse its stored API key without an Apple ID session. Static release configuration checks pass; this does not change the built app binary.

- 2026-09-17 WP5/WP9 non-admin upload audit (`Phase 5 QA`): mapped four resource categories, three activity certification boards, private mutual-aid evidence and profile images; separated album/six legacy route implementations from current menu entry points. Resource and retained generic edit forms omit attachment controls; activity/album/profile controls exist, while mutual-aid existing evidence is intentionally protected. Source inventory and verification limits: [`USER_ATTACHMENT_UPLOAD_AUDIT_2026-09-17.md`](https://github.com/JinSan-RM/sogang_AISW_graduate_school/blob/85f6e8bf94b9d319804fc0e00a2c3f00aac706e3/docs/qa/USER_ATTACHMENT_UPLOAD_AUDIT_2026-09-17.md).

- 2026-09-17 WP5/WP9 resource attachment edit investigation (`Phase 5 QA`): current Android source reproduces missing attachment controls when editing an image-bearing resource post. The edit form loads/saves attachment IDs but renders management only for participation guides/albums. Confirmed frontend visibility condition; backend replacement support exists in source. Investigation only; evidence and repair scope: [`RESOURCE_EDIT_ATTACHMENTS_2026-09-17.md`](https://github.com/JinSan-RM/sogang_AISW_graduate_school/blob/85f6e8bf94b9d319804fc0e00a2c3f00aac706e3/docs/qa/RESOURCE_EDIT_ATTACHMENTS_2026-09-17.md).

- 2026-09-17 WP5/WP9 image interaction follow-up: community/participation images now open a shared full-screen modal with pinch zoom, bounded pan, double tap, photo paging, and modal-only Back/Esc. Per the user's visual follow-ups, the bottom zoom/percentage controls and gesture hint are removed, and the image gains the full footer space. External opening is reserved for documents; notice images remain inert and guide representatives remain excluded. Local web and Android Expo Go evidence and packaged/iOS QA scope: [`IMAGE_VIEWER_2026-09-17.md`](https://github.com/JinSan-RM/sogang_AISW_graduate_school/blob/85f6e8bf94b9d319804fc0e00a2c3f00aac706e3/docs/qa/IMAGE_VIEWER_2026-09-17.md).

- 2026-09-15 WP5/WP9 representative-image follow-up (`Phase 5 QA` / P2): club/networking editors still mark the first image as list-only, but current detail renders every image after commits `95007d9`/`a8ff2d1` and no longer calls the representative-exclusion helper. Actual-source JSX probe confirms both affected guide slugs; existing helper tests pass 7/7 because they do not exercise screen wiring. Corrected APK 10 case 8 to image-order pass / representative-exclusion failure. Investigation only, no app/data changes: `docs/qa/PARTICIPATION_REPRESENTATIVE_IMAGE_2026-09-15.md`.

- 2026-09-15 WP5/WP9 Android APK 10 verification requested by the user: built the current working tree, verified signature/manifest/16KB alignment/current bundle and installed SHA, and executed all 10 reported reproduction sequences on Pixel_7 / Android 16. Results: 9 passed, status-bar separation partially meets the request (opaque white instead of translucent). Gesture and three-button retained-Activity Back each pass 3 real launcher-resume cycles; comment keyboard dismissal, 30-line inside-body dragging/registration, calendar shape, gallery taps, SG_LLM order and recorded notice transitions pass. Added `Phase 5 QA` findings for clipped detail headers and low-contrast three-button system icons. Temporary post/comment deleted; no application source changes. Evidence/artifact and physical-device limits: [`APK_TEN_ISSUES_2026-09-15.md`](https://github.com/JinSan-RM/sogang_AISW_graduate_school/blob/85f6e8bf94b9d319804fc0e00a2c3f00aac706e3/docs/qa/APK_TEN_ISSUES_2026-09-15.md).

- 2026-09-11 WP5/WP9 P0 remaining mobile polish: post deletion restores the validated source list (including `dismissTo` for standalone boards) and refreshes retained My Activity/Home caches; Home/Notices loading indicators avoid overlap; the banner viewport clips adjacent pages; root/native status-bar icons use dark styling. Source/Expo Go/mobile-web verification and read-only review: [`MOBILE_POLISH_2026-09-11.md`](https://github.com/JinSan-RM/sogang_AISW_graduate_school/blob/85f6e8bf94b9d319804fc0e00a2c3f00aac706e3/docs/qa/MOBILE_POLISH_2026-09-11.md). The requested bundled release APK `AI-SW-CAMPUS-0.1.0-4-mobile-fixes-test.apk` was built, signature/CRC/alignment/source-verified, updated over the existing app and launched on Pixel 7 / Android 16. Excluding rows 4/11/12, APK results are 9 passed, 1 partial and 6 pending; long-body inside scrolling, resource-create Back and dark status icons passed. Full frontend tests: 582/582. Startup/transition/loading animation, deletion scenarios and broader physical Android/iOS coverage remain `Phase 5 QA`; exact evidence and limits: [`APK_REGRESSION_2026-09-11.md`](https://github.com/JinSan-RM/sogang_AISW_graduate_school/blob/85f6e8bf94b9d319804fc0e00a2c3f00aac706e3/docs/qa/APK_REGRESSION_2026-09-11.md).
- 2026-09-10 WP5/WP9 P0 resource-create Back fix: reproduced Community > Resources > Write > Android Back incorrectly returning Home in the installed APK and pre-fix source. The shared form now uses the same origin-aware callback for header and focused Android Back, dismisses open selectors first, and prioritizes registered completion over retained form state. Android 16 / Expo Go verifies one-press Resources return with the Exam Archive category retained, repeated header return, keyboard-first dismissal, and board-selector-first dismissal. All 574 frontend tests, typecheck, and scoped lint (0 errors, 2 existing warnings) passed; read-only review findings were resolved. Evidence: [`RESOURCE_CREATE_BACK_ANDROID_2026-09-10.md`](https://github.com/JinSan-RM/sogang_AISW_graduate_school/blob/85f6e8bf94b9d319804fc0e00a2c3f00aac706e3/docs/qa/RESOURCE_CREATE_BACK_ANDROID_2026-09-10.md). Final packaged/physical Android and iOS/web QA remain `Phase 5 QA`; no new APK was generated per the user's batch-build instruction.
- 2026-09-10 WP5/WP9 P0 long-post scrolling verification: the installed APK scrolls a roughly 30-line body but leaves Register behind the keyboard (button bottom 2038 > IME top 1517); current source exposes the full button after an inside-body drag (1412 <= 1517). The applicable runtime fix is already committed in `4c7bfb5`; this follow-up records acceptance criteria and evidence without adding another gesture implementation. Geometry checks fail on the old capture and pass on the current one; 71 existing frontend regressions and typecheck passed. Evidence: [`LONG_POST_SCROLL_ANDROID_2026-09-10.md`](https://github.com/JinSan-RM/sogang_AISW_graduate_school/blob/85f6e8bf94b9d319804fc0e00a2c3f00aac706e3/docs/qa/LONG_POST_SCROLL_ANDROID_2026-09-10.md). The exact inside-only gesture failure was not reproduced in this condition. Final packaged/physical Android and iOS/web verification remain `Phase 5 QA`; no new APK was generated.
- 2026-09-10 WP5/WP9 P0 Council IA update: per the user's explicit menu-removal request, removed `원우회 활동내역` from the shared web/native Council hub. The other seven entries, Council bottom tab, existing boards/posts, notice linkage, direct routes, administrator management, and Past Councils activities remain. Android 16 / Expo Go before/after screenshots and UI XML verify removal and remaining menu order (`outputs/qa/council-activity-menu-2026-09-10/dev-before.png`, `dev-after.png`); 40 existing council/design tests, typecheck, scoped lint, and read-only review passed. No new test was added for this reversible menu-only edit. Web shares this screen but was not deployed or browser-tested in this task. Final packaged/physical QA and APK generation remain deferred until the requested fix batch is complete.
- 2026-09-10 WP5/WP9 P0 My Activity Back fix: repeated My Posts/Bookmarks visits no longer replace Activity with duplicate Settings index screens. Header/system Back restores the original drawer in one press, and one drawer close reveals the origin. Detail return also preserves the selected posts/comments/bookmarks filter through a strictly validated return URL. Android 16 / Expo Go checks cover repeated header returns, bookmark detail return, and system Back ordering; 564/564 frontend tests, typecheck, scoped lint, and read-only review passed. Evidence: [`MY_ACTIVITY_BACK_ANDROID_2026-09-10.md`](https://github.com/JinSan-RM/sogang_AISW_graduate_school/blob/85f6e8bf94b9d319804fc0e00a2c3f00aac706e3/docs/qa/MY_ACTIVITY_BACK_ANDROID_2026-09-10.md). Final packaged/physical Android and iOS/web checks remain `Phase 5 QA`; APK generation is deferred until the fix batch is complete.
- 2026-09-10 WP5/WP9 P0 My Page transition fix: the APK exposed the original tab while entering/returning from Profile, Notifications, and Account. The drawer now covers entry through focused layout plus a paint opportunity; Back shows the full drawer before reactivating its remembered origin. Native Modal Back priority, explicit close animation, form actions, and origin state are preserved. Final source was exercised on Android 16 via Expo Go; all 557 frontend tests, typecheck, scoped lint (0 errors, one existing warning), and read-only review passed. Evidence: [`MY_PAGE_TRANSITIONS_ANDROID_2026-09-10.md`](https://github.com/JinSan-RM/sogang_AISW_graduate_school/blob/85f6e8bf94b9d319804fc0e00a2c3f00aac706e3/docs/qa/MY_PAGE_TRANSITIONS_ANDROID_2026-09-10.md). Final packaged/physical Android and iOS/web checks remain `Phase 5 QA`; no new APK was built per the user's batch-build instruction.
- 2026-09-10 WP9 P0 splash transition: Android APK cold-launch video confirms the same logo is drawn natively and then by React at a different size (wordmark 266 to 386 px). Native now retains one system splash through the existing session/font/1,500 ms gates and hides it after the ready navigator lays out; web preserves its original React splash. Five new lifecycle regressions failed before and pass after the source change; all 548 frontend tests, typecheck, and changed-file lint passed. Evidence: [`SPLASH_TRANSITION_ANDROID_2026-09-10.md`](https://github.com/JinSan-RM/sogang_AISW_graduate_school/blob/85f6e8bf94b9d319804fc0e00a2c3f00aac706e3/docs/qa/SPLASH_TRANSITION_ANDROID_2026-09-10.md). Per user request, a new APK and the after-fix native recording wait until the fix batch is finished; packaged/physical Android and iOS startup checks remain `Phase 5 QA`.
- 2026-09-10 WP9 album-thumbnail fix: applied a constant transparent border to real photo-album thumbnails and change only the active border color, avoiding Android image clipping when deselecting. Original and fixed APKs were compared on the authenticated production album `제59회 학위수여식` in Android 16; forward/backward wraparound and direct thumbnail selection preserve all images. Full 532 tests, typecheck, changed-file lint, review, APK resource equivalence/signature/alignment, install, and screenshot pixel checks passed. Direct-install APK: `outputs/android/AI-SW-CAMPUS-0.1.0-3-album-thumbnail-fix-test.apk`. Evidence: [`ALBUM_THUMBNAILS_ANDROID_2026-09-10.md`](https://github.com/JinSan-RM/sogang_AISW_graduate_school/blob/85f6e8bf94b9d319804fc0e00a2c3f00aac706e3/docs/qa/ALBUM_THUMBNAILS_ANDROID_2026-09-10.md). Reporting physical-device verification remains `Phase 5 QA`; original APK/AAB artifacts are preserved.
- 2026-09-10 WP9/WP5 P0 keyboard fix: the root native navigator and separate password Modal avoid keyboard overlap; Android removes avoidance on dismissal, tabs hide during typing, and login/report content can scroll. Actual Android 16 / Expo Go captures reproduce hidden comment/report fields before the fix and verify visible inputs/buttons, post editor, profile scrolling, Modal refocus/reopen, restored tab position and report Back order afterward. Full 543/543 frontend tests, typecheck, changed-file lint and scoped review passed. Evidence: [`KEYBOARD_AVOIDANCE_ANDROID_2026-09-10.md`](https://github.com/JinSan-RM/sogang_AISW_graduate_school/blob/85f6e8bf94b9d319804fc0e00a2c3f00aac706e3/docs/qa/KEYBOARD_AVOIDANCE_ANDROID_2026-09-10.md). New APK generation remains deferred until the requested fix batch is complete; packaged/physical Android and iOS checks remain `Phase 5 QA`.

- 2026-09-09 release scope: user deferred mobile push. `app.json` explicitly disables remote push; native module loading, permission prompts, listeners, and token registration are skipped while the in-app notification list/settings and polling remain. Node release checks and Gradle read the same flag; enabling push again requires a valid Firebase file. Regression tests cover disabled, enabled, invalid flags, and unchanged public API requirements. Firebase/FCM setup is `v1.1`. EAS build `5375e36a-f05a-4956-863f-3befa1601d29` finished from isolated commit `9e74489341ea80f9412ac152284fa7bbc6945944`; signed AAB version `0.1.0` / code `2` is saved in `outputs/android`. Full frontend tests: 523/523 passed; typecheck passed; lint: 0 errors, 7 existing warnings. Actual AAB passed bundletool, upload-signature, manifest/API 36, native 16 KB alignment, production-config, and Gitleaks checks. Play submission and device testing were not performed; detailed evidence is in [`ANDROID_BRANDING_2026-09-08.md`](https://github.com/JinSan-RM/sogang_AISW_graduate_school/blob/85f6e8bf94b9d319804fc0e00a2c3f00aac706e3/docs/qa/ANDROID_BRANDING_2026-09-08.md).

Source: Notion `Frontend-backend full integration`.

Scope:

- 2026-09-08 Android/AAB preparation: copied the supplied icon unchanged, retained the existing full-screen splash and 1.5-second gate, and synchronized SDK 54 native splash plus adaptive/themed icon resources. Aligned native identity with Expo, corrected the EAS owner, registered 10 public production variables, and added branding sync/local release-check commands. User confirmed new registration; EAS upload key `aisw-campus-production` is created and verified. Firebase activation/client configuration remain blocked by an API 403 pending console sign-in; signed builds and physical-device checks remain `Phase 5 QA`. Verification and build sequence: [`ANDROID_BRANDING_2026-09-08.md`](https://github.com/JinSan-RM/sogang_AISW_graduate_school/blob/85f6e8bf94b9d319804fc0e00a2c3f00aac706e3/docs/qa/ANDROID_BRANDING_2026-09-08.md).

- Completed: Integrated PR #17's schedule, notification, notice, and participation visuals onto the latest main without its irreversible event migration or three-value backend schema restriction. Existing six-value event data and title-only edits remain compatible; user-facing schedules normalize to three Korean labels, while search, participant name/student-number lookup, natural/expandable media, galleries, comments, attachments, admin CRUD, and navigation remain available. Verification evidence is recorded in [`PR17_FUNCTIONAL_SAFE_INTEGRATION.md`](https://github.com/JinSan-RM/sogang_AISW_graduate_school/blob/85f6e8bf94b9d319804fc0e00a2c3f00aac706e3/docs/qa/PR17_FUNCTIONAL_SAFE_INTEGRATION.md).
- Normalize API base URL handling for local, staging, and production.
- Run login -> feature use -> logout flows.
- Test all mobile routes from the target IA.
- Run backend checks, frontend typecheck, and runtime API smoke test.
- Verify iOS and Android builds or document blockers.
- 2026-09-09 WP9 Android Back policy: non-Home primary tabs explicitly return Home regardless of history; non-Home tab-area screens without history also return Home. Existing detail handlers retain normal history handling. The visible My Page drawer uses Android native Modal Back handling before underlying listeners; subscriptions clean up on focus loss/unmount. All 532 frontend tests, typecheck, and changed-file lint passed; the drawer-priority review finding was corrected and re-reviewed. Physical-device reopen/back verification remains `Phase 5 QA`; see [`ANDROID_BACK_NAVIGATION_2026-09-09.md`](https://github.com/JinSan-RM/sogang_AISW_graduate_school/blob/85f6e8bf94b9d319804fc0e00a2c3f00aac706e3/docs/qa/ANDROID_BACK_NAVIGATION_2026-09-09.md).
- 2026-09-13 WP5/WP9 P0 retained-Activity Back regression: reproduced APK 7 returning from Participation to the launcher after Home Back and real launcher-icon resume. Restored Expo SDK 54's predictive-back opt-out in both app config and the committed native manifest; added release-manifest enforcement. The prior synthetic-key/component-launch test did not cover retained-Activity resume and its QA claim is corrected. All 614 frontend tests, typecheck and changed-file lint passed; APK 8 was built, signed/manifest/source/alignment verified and installed. Native runtime results and physical-device limitations: [`BACK_RELAUNCH_2026-09-13.md`](https://github.com/JinSan-RM/sogang_AISW_graduate_school/blob/85f6e8bf94b9d319804fc0e00a2c3f00aac706e3/docs/qa/BACK_RELAUNCH_2026-09-13.md).
- 2026-09-13 WP5/WP9 P0 long-body dragging report reopened (`Phase 5 QA`): the user still observes keyboard-hidden dragging failure in the downloaded APK. Installed APK 8 passes native 30/60-line Enter sequences and expanded Korean/emoji cases; diagnostic measurements show no persistent internal body overflow in the tested emulator state. No speculative composer change or new APK was shipped. The affected APK identity, device/keyboard/display conditions and triggering text are needed for reproduction. Evidence and corrected completion scope: [`LONG_POST_SCROLL_RECHECK_2026-09-13.md`](https://github.com/JinSan-RM/sogang_AISW_graduate_school/blob/85f6e8bf94b9d319804fc0e00a2c3f00aac706e3/docs/qa/LONG_POST_SCROLL_RECHECK_2026-09-13.md).
- 2026-09-13 WP5/WP9 P0 clarified body/form scrolling: native multiline fields now stop growing at 240 points. Android uses a nested body viewport with boundary handoff to the form; iOS retains its capped native scrolling editor. APK 9 verifies real 30-line Enter typing, keyboard-hidden internal dragging, independent form movement, both boundary directions, middle-text editing, shrink/reset and 60 Korean paragraphs. Ten native behavior/geometry checks, all 619 frontend tests, typecheck, scoped lint (zero errors, two existing warnings), source/signature/alignment checks and read-only review pass. Physical Android and iOS runtime coverage remain `Phase 5 QA`. Artifact and evidence: [`POST_BODY_NESTED_SCROLL_2026-09-13.md`](https://github.com/JinSan-RM/sogang_AISW_graduate_school/blob/85f6e8bf94b9d319804fc0e00a2c3f00aac706e3/docs/qa/POST_BODY_NESTED_SCROLL_2026-09-13.md).
- 2026-09-09 WP9 mobile safe-area fix: bottom tabs now add the live bottom inset to both the 74-point height and 8-point bottom padding, including Settings, preserving tab content height and account-deletion hiding. Typecheck, 523 tests, changed-file lint, strict release config, and layout checks for changing insets (0/16/34/48/24/0) passed. Direct-install test APK: `outputs/android/AI-SW-CAMPUS-0.1.0-2-safe-area-test.apk`; the existing native AAB was reused with a fresh production Hermes bundle after checking resource equivalence. Physical Android three-button/gesture and iPhone visual verification remain `Phase 5 QA` (no connected device).
- Prepare Phase 5 QA issue list.
- Implemented for the GCP rehearsal branch: a single-VM raw-public-IP HTTPS
  overlay with pinned Nginx/Certbot images, exact proxy trust, short-lived IP
  certificate renewal, production runtime validation, a fail-closed one-time
  legacy import/restore gate, and PC web/Expo device handoff documentation.
  Live certificate issuance, VM container smoke, SMTP/alert delivery, and
  physical Android/iOS evidence remain deployment-time checks.

- 2026-10-04 WP1/WP9 domain deployment: committed canonical `www.aisw-campus.com` public profile, domain ingress overlay, secret-preserving/idempotent configuration helper and deploy commands. Apex redirects preserve paths/queries; the legacy IP HTTPS endpoint remains available for installed clients. Renewal retains each certificate's saved profile and the watcher retries temporary certificate/read/reload failures. Targeted deployment tests pass 15/15; actual pinned-Nginx Docker checks pass for TLS, HTTP/HTTPS redirects, both ACME hosts, API/web and legacy IP. Compose runtime CORS/URL/volume checks and automatic reload/retry behavior pass. Live GCP issuance/deployment remains an operator step; no live-domain success is claimed. Runbook: `docs/GCP_DOMAIN_PRODUCTION_DEPLOYMENT.md`.

Definition of done:

- Critical bug count is zero.
- Every P0 route is reachable and connected to backend data.
- Phase 5 QA can begin with a known test matrix and no undocumented blockers.

- 2026-09-17 WP5/WP9 P0 follow-up: club create/edit now exposes a separate operation state (`운영 중 / 운영 종료`) in existing metadata. Certification source filtering and API validation exclude operation-ended clubs; recruitment closure remains independent. Historical certification edits, state resumption and older-client metadata preservation are covered. Validation and local UI evidence: [`CLUB_OPERATION_STATUS_2026-09-17.md`](https://github.com/JinSan-RM/sogang_AISW_graduate_school/blob/85f6e8bf94b9d319804fc0e00a2c3f00aac706e3/docs/qa/CLUB_OPERATION_STATUS_2026-09-17.md).
- 2026-09-30 WP5/WP9 P0 follow-up: migrate stored `club_operation_status` values into `operation_status` once, remove the old key, and use only the new key in source-guide API filtering, validation, updates, and mobile selection. Migration and production verification are recorded in [`OPERATION_STATUS_ONLY_2026-09-30.md`](https://github.com/JinSan-RM/sogang_AISW_graduate_school/blob/85f6e8bf94b9d319804fc0e00a2c3f00aac706e3/docs/qa/OPERATION_STATUS_ONLY_2026-09-30.md).
