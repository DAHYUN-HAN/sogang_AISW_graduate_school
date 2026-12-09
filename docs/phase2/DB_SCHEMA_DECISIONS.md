# Phase 2 DB Schema Decisions

### 2026-12-09 legacy boards and registration major (WP3/WP5/WP8/WP9)

`0047_retire_legacy_boards` removes `council-activity`, `community-major`,
`community-paper`, `community-seminar`, `community-job`, `club-apply`,
`study-apply`, `alumni-directory`, `gsa-feedback`, and `gsa-roadmap-benefits`.
Removing the boards' posts cascades to their comments, attachment links,
likes, and bookmarks. Media assets, audit history, and retained boards keep
their records. The migration rejects member-visible targets or retained
operational records that reference the targets.

`0048_major_middle_dot` converts the registration option and member profiles
from `데이터사이언스ㆍ인공지능` to `데이터사이언스·인공지능`. It preserves separate
majors and the student roster.

Before application, verify the database dump by restoring it to a separate
database and verify the original attachment files against the restored records.
Rehearse both migrations on that database. Alembic downgrade moves the
revision pointer. Restore any removed rows and original major values from the
verified backup if recovery is required.

### 2026-12-09 unused schema removal (WP5/WP9)

`0045_push_snapshot_default` lets old and new backend processes write delivery records during
the transition. `0046_remove_unused_schema` drops the duplicate `push_deliveries.token_snapshot`
and removes `post_lecture_reviews` only when the table is empty. The lecture review board stores
its fields in `posts.metadata`. Push delivery uses `push_tokens` and the existing provider and
receipt fields. Client API contracts stay compatible with installed app versions.

Stop the previous API and notification worker before applying the final revision. Rehearse the
upgrade and downgrade on a restored PostgreSQL backup. Downgrade recreates an empty lecture
review table and initializes legacy snapshots to empty strings. Recover any previous snapshot
values from the backup if required.

2026-10-28 WP5/WP9 HEIC display copies need no schema migration. `media_assets`
keeps the original filename, MIME, byte size, stored filename and stable reference;
attachments keep their existing media IDs and order. A disposable, versioned
`<stored_filename>.display-v1.jpg` sidecar lives in the same protected storage
directory as its source. JPEGs are regenerable and do not get a second media row.
Backups continue preserving original bytes; copying the existing durable media
volumes also preserves generated sidecars.

2026-10-08 WP8/WP9 hierarchy concurrency: all administrator board create/update/archive transactions acquire `pg_advisory_xact_lock(hashtext('aisw-board-navigation-mutations'))` before reading or locking board rows. This serializes cycle validation and descendant archival, preventing active children beneath concurrently archived parents. The SQLite path has no PostgreSQL advisory lock; runtime concurrency is verified against isolated PostgreSQL. No schema migration is added for this lock.

2026-10-07 WP6/WP8/WP9 notice body images reuse `posts.metadata.notice_body`
version 1: ordered `{media_id, offset}` placements in the existing plain content.
Offsets use JavaScript UTF-16 code units. PostAttachment remains the canonical
media relationship and access/lifecycle authority. No text snapshots, file URLs,
new tables/columns or migration are added for this editor follow-up.

2026-10-11 WP6/WP8/WP9 P0 card deadlines, revision `0035_poll_question_deadline`:
`poll_questions.ends_at` is a nullable naive-UTC deadline per card; null keeps
admin-only closing. A card is closed when `closed_at` is set or `ends_at` has
passed, evaluated per request (no scheduler, no backfill write). Its displayed
close time is `closed_at` when an admin closed it, otherwise `ends_at`. Downgrade
copies passed deadlines into `closed_at` before dropping the column.

2026-12-07 WP6/WP8/WP9, revision `0044_drop_poll_parent_times`. Drop the unused
`post_polls.ends_at` and `post_polls.closed_at`. Question deadlines, manual
closure times, vote locks and results retain their current values. The poll
API still returns an all-cards closure summary and a null parent deadline.
Before dropping the columns in production, verify a backup with the original
values and retire backend processes that still map the old columns. The
downgrade recreates nullable columns. Recover historical values from the backup
if needed.

2026-10-07 WP6/WP8/WP9 P0 attendance polls, revision `0034_attendance_polls`:
each existing `poll_questions` row represents an independent card with nullable
UTC `closed_at` and `first_voted_at`. Backfill both from the old parent values;
retain every question/option/ballot/selection ID. Parent unique post FK and unique
`(poll_id,user_id)` ballot remain; single-card votes replace only selections for
requested question IDs. Counts aggregate distinct ballots per card. Old kind,
multi/media/ends fields remain for historical storage; old automatic ends no
longer control voting. No name/count snapshots or duplicated records are added.
SQLite migration round trip and local backup/row counts are verified; PostgreSQL
runtime concurrency and deployment remain Phase 5 QA/operator work.

Historical schema baseline (WP6/WP8/WP9), revision `0033_notice_polls`:
`post_polls` has unique post FK, independent UTC ends/closed/first-voted times and
settings revision; `poll_questions` stores ordered text/date questions and
multiple-choice flag; `poll_options` stores ordered labels and optional image FK;
`poll_ballots` has unique `(poll_id,user_id)`; `poll_selections` has unique
`(ballot_id,option_id)`. Child poll FKs cascade. Do not duplicate names, profiles
or counts; results aggregate current selections and profiles. Account deletion
removes ballots/selections and keeps `first_voted_at`; poll-linked images retain
their file while ownership is removed. Settings/votes/close serialize on post
locks, with board shared locks to coordinate conversion/archival. Alembic round
trip is checked on a disposable database; no production migration is performed.

Status: implemented baseline through `0029_roster_dues_separation`, checked 2026-09-23

## 1. Core Decisions

### User Identity

Decision:

- Keep `nickname` as the public display field because the current code already uses it.
- Treat `nickname` as the signup real-name display field and allow duplicate values; `email` remains the unique account identity.
- Add `cohort` for the required signup field.
- Do not add `student_id` as required in Phase 2. It may be optional later.
- Keep `email` unique and required.

Reason:

- Notion signup requires cohort, name/nickname, password, and phone optional.
- Requiring student ID would block users who do not know or want to expose it.

### Author Snapshot

Decision:

- Store `author_nickname_snapshot VARCHAR(50) NULL` and `author_cohort_snapshot VARCHAR(20) NULL` on both `posts` and `comments`.
- Populate snapshots from the authenticated user at write time and from the legacy author during import.
- Prefer the live user profile while the account exists; after unlink/deletion, use the snapshot for historical display.

Reason:

- Account deletion must not erase the name and cohort shown on historical posts/comments.
- This is an intentional, narrowly scoped denormalization. Email, phone, major, company, account number, and other profile fields are not copied.

### Board Model

Decision:

- Keep `boards` as the IA seed source.
- Add `board_type`, `read_permission`, `write_permission`, and `allow_anonymous`.

Reason:

- Notion maps many menus to the same screen/function combinations.
- Board type lets the frontend choose layout and metadata.

### Post Metadata

Decision:

- Keep `posts` as the shared content table.
- Add common fields for anonymous, search, and moderation.
- Add extension tables only for content that needs structured fields.

## 2. Existing Tables To Keep

### `users`

Current:

- `id`
- `username`
- `password_hash`
- `nickname`
- `major`
- `phone`
- `company`
- `job_title`
- `position`
- `email`
- `profile_image_url`
- `role`
- `is_active`
- `created_at`
- `updated_at`

Phase 2 changes:

- Add `cohort VARCHAR(20) NULL` first, then make required after data backfill if needed.
- Add `last_login_at DATETIME NULL`.
- Add `privacy_policy_version VARCHAR(50) NULL` and `privacy_consented_at DATETIME NULL`; new registrations must populate both.
- Consider removing `username` later if email is the only login ID. Keep for now to avoid migration churn.
- `users.dues_status` is legacy-only. It is not exposed in the admin member response, cannot be changed by the general admin user API, and has no relationship to activity participant eligibility.

Indexes:

- Unique `email`
- Unique `username`
- Index `role`
- Index `is_active`

### `student_roster`

The permanent student roster is intentionally independent from `users`; it records everyone who passed through the school and has no user foreign key or year/semester dimension.

- `id INTEGER PRIMARY KEY`
- `student_number VARCHAR(20) NOT NULL`, unique, normalized to `^A\d{5}$`
- `name VARCHAR(50) NOT NULL`, indexed for search
- `major VARCHAR(100) NOT NULL`, indexed for search
- `created_at DATETIME NOT NULL`
- `updated_at DATETIME NOT NULL`

The headerless roster XLSX is an identity upsert keyed by student number: existing rows overwrite name/major, new rows are inserted, omitted rows are retained, and no payment row is created or changed.

### `poll_roster_links`

An administrator can explicitly link a poll respondent's account to one student
roster row. `user_id` is the primary key and references `users.id`.
`roster_member_id` is unique and references `student_roster.id`. Both
references cascade on deletion. The stored link applies across poll cards and
survives roster and payment imports. Migration `0041_poll_roster_links` creates
an empty link table. Name searches suggest candidates for administrator
confirmation. Status resolves from the current `dues_payments`
row at read/export time, with separate results for an unlinked account and a
linked roster row with no payment.

Bulk confirmation uses the same link table. The review requires a unique
match in both the account and roster data and a current payment record.
Only rows in the confirmed candidate set are eligible for new links.

The automatic poll report gives saved links precedence. For unlinked
accounts with a full academic number in the local part of their
`sogang.ac.kr` email, the report matches the normalized name and full
number to the roster. Accounts without such a number can match by unique
normalized name, numeric cohort and major. A confirmed link or a full
school-email number claimed by another account reserves that roster identity.
Ambiguous or conflicting matches require individual confirmation. Report and
Excel resolve these automatic matches and current payment status at read time.

### `dues_payments`

The current-term payment table is a sparse child of the permanent roster. No row means `UNPAID`.

- `id INTEGER PRIMARY KEY`
- `roster_member_id INTEGER NOT NULL REFERENCES student_roster(id) ON DELETE CASCADE`, unique
- `scope VARCHAR(10) NOT NULL`, restricted to `ALL` or `ONCE`
- `once_board_id INTEGER NULL REFERENCES boards(id) ON DELETE CASCADE`, indexed
- `created_at DATETIME NOT NULL`
- `updated_at DATETIME NOT NULL`

The check constraint requires `ALL` with no board or `ONCE` with exactly one board. Deleting an activity board removes its board-specific payment row, so that roster member becomes `UNPAID`. Migration `0029_roster_dues_separation` copies every legacy identity into `student_roster`, copies only legacy `ALL`/`ONCE` states into `dues_payments`, preserves existing IDs, synchronizes PostgreSQL sequences, and removes `dues_payers`.

Each payment XLSX upload first validates every name/student-number pair against the roster, then atomically deletes all existing current-term `ALL` and `ONCE` rows and inserts the uploaded rows as `ALL`. Administrators may individually set a roster member to `ALL`, one-board `ONCE`, or `UNPAID`; identity fields are read-only in this workflow. Every administrator roster/payment mutation holds the same PostgreSQL transaction advisory lock. Raw workbooks and row-level PII never belong in migrations, seed data, or operational audit details. Activity-certification metadata stores ordered roster IDs in `participant_dues_payer_ids` plus a server-generated `participants` name snapshot, so later roster or payment changes do not erase historical participant names. Payment state controls only the black/gray member presentation for the requested activity board; it is not an activity-post storage gate.

### `boards`

Current:

- `id`
- `name`
- `slug`
- `category`
- `description`
- `sort_order`
- `is_active`
- `created_at`

Phase 2 changes:

- Add `board_type VARCHAR(50) NOT NULL DEFAULT 'post'`
- Add `allow_anonymous BOOLEAN NOT NULL DEFAULT false`
- Add `read_permission VARCHAR(20) NOT NULL DEFAULT 'user'`
- Add `write_permission VARCHAR(20) NOT NULL DEFAULT 'user'`
- Add `metadata JSONB NULL`

Activity-certification image presentation is an optional board-level concern
stored under `boards.metadata.activity_image_layout`; it does not add a column
or table. The version-1 object contains required `default` and nullable
`landscape`/`portrait` rules. Each rule stores nullable `max_width`, `height`,
and `max_height`, plus `fit` (`contain` or `cover`) and `expandable`. The board
admin API validates the complete object and allows the key only for a final
`board_type = activity_certification`. Missing keys use the frontend default,
so this additive JSONB contract requires neither an Alembic schema migration
nor a seed/data backfill.

Allowed `board_type`:

- `notice`
- `calendar`
- `album`
- `resource`
- `activity_certification`
- `guide`
- `faq`
- `organization_intro`
- `activity_history`
- `external_link`
- `suggestion`
- `mutual_aid`

### `posts`

Current:

- `id`
- `board_id`
- `author_id`
- `author_nickname_snapshot`
- `author_cohort_snapshot`
- `title`
- `content`
- `is_pinned`
- `is_notice`
- `view_count`
- `like_count`
- `comment_count`
- `created_at`
- `updated_at`

Phase 2 changes:

- Add `is_anonymous BOOLEAN NOT NULL DEFAULT false`
- Add `status VARCHAR(20) NOT NULL DEFAULT 'published'`
- Add `category VARCHAR(50) NULL`
- Add `metadata JSONB NULL`
- Add `deleted_at DATETIME NULL`

Indexes:

- `(board_id, is_pinned, created_at)`
- `(board_id, category)`
- `(author_id, created_at)`
- Optional PostgreSQL full-text index on `title`, `content`.

### `comments`

Current supports nested replies via `parent_id`.

Phase 2 rule:

- Enforce max depth 2 in application code.
- Keep DB flexible enough for future deeper nesting.
- Store `author_nickname_snapshot` and `author_cohort_snapshot` at creation/import time for historical display after account unlinking.

### `likes` and `bookmarks`

Keep current unique constraints:

- `uq_likes_user_post`
- `uq_bookmarks_user_post`

## 3. New Tables

### `refresh_tokens`

Purpose: logout and token rotation.

Columns:

- `id`
- `user_id FK users.id`
- `token_hash VARCHAR(255) UNIQUE NOT NULL`
- `expires_at DATETIME NOT NULL`
- `revoked_at DATETIME NULL`
- `created_at DATETIME NOT NULL`

Indexes:

- `user_id`
- `expires_at`

### `email_verification_tokens`

Columns:

- `id`
- `email VARCHAR(100) NOT NULL`
- `code_hash VARCHAR(255) NOT NULL`
- `purpose VARCHAR(30) NOT NULL`
- `expires_at DATETIME NOT NULL`
- `consumed_at DATETIME NULL`
- `attempt_count INT NOT NULL DEFAULT 0`
- `created_at DATETIME NOT NULL`

Allowed purpose:

- `register`
- `change_email`

### `password_reset_tokens`

Columns:

- `id`
- `user_id FK users.id`
- `token_hash VARCHAR(255) UNIQUE NOT NULL`
- `expires_at DATETIME NOT NULL`
- `consumed_at DATETIME NULL`
- `verified_at DATETIME NULL`
- `attempt_count INT NOT NULL DEFAULT 0`
- `created_at DATETIME NOT NULL`

### `media_assets`

Purpose: uploaded file registry.

Columns:

- `id`
- `owner_id FK users.id`
- `original_filename VARCHAR(255) NOT NULL`
- `stored_filename VARCHAR(255) NOT NULL`
- `content_type VARCHAR(100) NOT NULL`
- `file_size BIGINT NOT NULL`
- `url VARCHAR(500) NULL`
- `status VARCHAR(20) NOT NULL DEFAULT 'pending'`
- `created_at DATETIME NOT NULL`

Allowed status:

- `pending`
- `ready`
- `failed`

Security rules:

- `url` is a storage reference, not a public static URL.
- File delivery uses short-lived signed API URLs after object-level authorization.
- `is_private = true` is retained for mutual-aid evidence and other owner/admin-only assets.

### `post_attachments`

Columns:

- `id`
- `post_id FK posts.id ON DELETE CASCADE`
- `media_id FK media_assets.id`
- `sort_order INT NOT NULL DEFAULT 0`
- `created_at DATETIME NOT NULL`

Unique:

- `(post_id, media_id)`

### `faq_attachments`

Purpose: retain legacy FAQ illustrations without embedding CDN URLs in answer text.

Columns:

- `id`
- `faq_id FK faqs.id ON DELETE CASCADE`
- `media_id FK media_assets.id ON DELETE CASCADE`
- `sort_order INT NOT NULL DEFAULT 0`
- `created_at DATETIME NOT NULL`

Unique:

- `(faq_id, media_id)`

FAQ images use the same protected signed-media access flow as post attachments.

### `events`

Columns:

- `id`
- `title VARCHAR(200) NOT NULL`
- `category VARCHAR(30) NOT NULL`
- `color VARCHAR(20) NULL`
- `start_at DATETIME NOT NULL`
- `end_at DATETIME NULL`
- `created_by FK users.id`
- `notice_post_id FK posts.id NULL` (indexed, `ON DELETE SET NULL`)
- `created_at DATETIME NOT NULL`
- `updated_at DATETIME NOT NULL`

Allowed category:

- `academic`
- `event`
- `exam`
- `council`
- `external`
- `other`

### `faqs`

Columns:

- `id`
- `question VARCHAR(500) NOT NULL`
- `answer TEXT NOT NULL`
- `category VARCHAR(50) NULL`
- `sort_order INT NOT NULL DEFAULT 0`
- `is_active BOOLEAN NOT NULL DEFAULT true`
- `created_at DATETIME NOT NULL`
- `updated_at DATETIME NOT NULL`

### `post_lecture_reviews`

Columns:

- `id`
- `post_id FK posts.id UNIQUE`
- `subject_name VARCHAR(100) NOT NULL`
- `professor VARCHAR(50) NULL`
- `semester VARCHAR(20) NULL`
- `difficulty SMALLINT NULL`
- `satisfaction SMALLINT NULL`

### `post_suggestions`

Columns:

- `id`
- `post_id FK posts.id UNIQUE`
- `suggestion_category VARCHAR(50) NULL`
- `status VARCHAR(20) NOT NULL DEFAULT 'received'`
- `admin_reply TEXT NULL`
- `replied_by FK users.id NULL`
- `replied_at DATETIME NULL`

Allowed status:

- `received`
- `reviewing`
- `answered`
- `closed`

### `post_mutual_aid`

Columns:

- `id`
- `post_id FK posts.id UNIQUE`
- `event_type VARCHAR(30) NOT NULL`
- `event_date DATE NOT NULL`
- `relation VARCHAR(50) NOT NULL`
- `status VARCHAR(20) NOT NULL DEFAULT 'processing'`
- `rejection_reason TEXT NULL`
- `reviewed_by FK users.id NULL`
- `reviewed_at DATETIME NULL`

Allowed status:

- `processing`
- `completed`
- `rejected`

### `notification_settings`

Columns:

- `id`
- `user_id FK users.id UNIQUE`
- `notify_comment BOOLEAN NOT NULL DEFAULT true`
- `notify_like BOOLEAN NOT NULL DEFAULT true`
- `notify_notice BOOLEAN NOT NULL DEFAULT true`
- `notify_event BOOLEAN NOT NULL DEFAULT true`
- `notify_council BOOLEAN NOT NULL DEFAULT true`
- `created_at DATETIME NOT NULL`
- `updated_at DATETIME NOT NULL`

### `notifications`

Columns:

- `id`
- `user_id FK users.id`
- `notification_type VARCHAR(30) NOT NULL`
- `message VARCHAR(500) NOT NULL`
- `post_id FK posts.id NULL`
- `event_id FK events.id NULL`
- `dedupe_key VARCHAR(255) UNIQUE NULL`
- `is_read BOOLEAN NOT NULL DEFAULT false`
- `created_at DATETIME NOT NULL`

Allowed type:

- `comment`
- `like`
- `notice`
- `event`
- `admin_reply`
- `council`

### `push_deliveries`

Purpose: durable Expo ticket and receipt history and direct Android FCM send outcomes.

Columns include notification/token references, token snapshot, status, attempt count, Expo ticket ID, error, and receipt timestamps.

### Managed app push

Migration `0037_managed_push` adds `managed_push_policies`, `managed_push_policy_targets`, `managed_push_dispatches`, and `managed_push_recipients`. A case dispatch is unique by event, post, and case revision. A manual dispatch is unique by requesting administrator and client request UUID. Dispatches retain the applied policy revision and target counts. Recipient references cascade on account deletion. Managed device attempts link to the recipient, use normalized error codes, and leave the legacy token snapshot empty.

The same migration adds a revision column to `post_mutual_aid` and `post_suggestions` for optimistic review and reply saves under transaction locks.

Migration `0038_selected_push_members` allows the `selected_members`
policy audience. Recipient rows continue to reference user accounts. User
roles are managed independently of push targeting.

Migration `0039_android_fcm_push` distinguishes `expo` and `fcm` in device tokens
and delivery records. Native FCM tokens belong to Android and remain unique across
installations. Existing rows default to Expo. Direct FCM acceptance uses `accepted`
and does not create an Expo ticket or a receipt timestamp. Direct FCM device rows
leave the token snapshot empty.

### `user_post_activity_logs`

Migration `0036_user_post_activity` adds a server-only table for member post
writes. Rows contain `id`, nullable `actor_id`, `action` (`post.create`,
`post.update`, or `post.delete`), `board_id`, `post_id`, and UTC `created_at`.
They commit with the post transaction. Board and post IDs are historical
references. The user FK uses `ON DELETE SET NULL`; indexes support actor/time
and post/time lookup. Rows carry no post text or user profile snapshot.

### `operational_audit_logs`

Purpose: immutable record of protected administrator changes.

Columns include actor, action, target type/id, JSON details, and creation timestamp.

### `legacy_import_records`

Purpose: private provenance and exception ledger for the one-time Swing2App data reconciliation.

Columns include the source file/sheet/row identifier, entity and parent identifiers, a source-row
hash, import action/status, optional target table/id, bounded reason text, redacted JSON details,
and timestamps. Raw source rows are not copied into this table.

The combination `(source_file, source_sheet, entity_type, source_id)` is unique. Status/entity and
target table/id indexes support the admin-only review endpoints. The source XLSX/CSV files remain
local migration inputs and are excluded from Git because they may contain personal data.

### `search_histories`

Columns:

- `id`
- `user_id FK users.id`
- `keyword VARCHAR(100) NOT NULL`
- `created_at DATETIME NOT NULL`

Indexes:

- `(user_id, created_at)`

### `user_blocks`

Purpose: per-user author blocking for moderation and personal safety.

Columns:

- `id`
- `blocker_id FK users.id ON DELETE CASCADE`
- `blocked_user_id FK users.id ON DELETE CASCADE`
- `reason TEXT NULL`
- `created_at DATETIME NOT NULL`

Unique:

- `(blocker_id, blocked_user_id)`

Indexes:

- `(blocker_id, created_at)`
- `blocked_user_id`

### `major_options`

Purpose: administrator-managed signup major choices.

Columns:

- `id`
- `name VARCHAR(100) UNIQUE NOT NULL`
- `sort_order INT NOT NULL`
- `is_active BOOLEAN NOT NULL`
- `created_at`, `updated_at`

Existing user major text is preserved when an option is renamed or deactivated.

Migration `0023_registration_major_options` activates the current eight-option baseline while preserving administrator management after deployment:

- 데이터사이언스ㆍ인공지능
- 데이터사이언스
- 인공지능
- 소프트웨어공학
- 소프트웨어공학 및 컴퓨터시스템
- 정보보호
- 블록체인
- 보안 및 블록체인

Migration `0042_major_option_merge` consolidates middle-dot aliases of the combined data science and AI major and assigns consecutive ranks. Account and roster major text is historical.

### `privacy_policy_versions`

Purpose: preserve the active signup consent version and its activation history.

Columns:

- `id`
- `version VARCHAR(50) UNIQUE NOT NULL`
- `effective_at DATETIME NOT NULL`
- `body TEXT NULL` (added in `0043_privacy_policy_body` for documents published through the admin console)
- `is_active BOOLEAN NOT NULL`
- `created_by FK users.id NULL`
- `created_at`, `updated_at`

Only one version may be active. Publishing creates a new version and keeps earlier documents available by version. New users store the accepted version string and timestamp. Legacy policies keep a null body.

## 4. Seed IA

Use these board seeds in Phase 2.

| Category | Slug | Name | Type | Write |
| --- | --- | --- | --- | --- |
| `notices` | `academic-notices` | Academic Notices | `notice` | admin |
| `notices` | `event-notices` | Event Notices | `notice` | admin |
| `community` | `event-album` | Event Album | `album` | user |
| `resources` | `lecture-reviews` | Lecture Reviews | `resource` | user |
| `resources` | `exam-archive` | Exam Archive | `resource` | user |
| `resources` | `comprehensive-exam` | Comprehensive Exam | `resource` | user |
| `resources` | `graduation-thesis` | Graduation Thesis | `resource` | user |
| `participation` | `club-activity` | Club Activity Certification | `activity_certification` | user |
| `participation` | `study-activity` | Study Activity Certification | `activity_certification` | user |
| `participation` | `networking-activity` | Networking Activity Certification | `activity_certification` | user |
| `club` | `club-promo` | Club Promotion | `post` | admin |
| `study` | `study-recruit` | Study Recruitment | `post` | user |
| `alumni` | `networking-programs` | Networking Programs | `post` | admin |
| `council` | `council-activity` | Student Council Activity History | `activity_history` | admin |
| `council` | `accounting` | Accounting Link | `external_link` | admin |
| `council` | `suggestions` | Suggestions | `suggestion` | user |
| `council` | `mutual-aid` | Mutual Aid | `mutual_aid` | user |

FAQ, calendar, guide cards, and organization intro can use dedicated tables/routes rather than `boards`.

Seed execution is environment-specific:

- `seed_initial_data` is deterministic non-production fixture setup. It may create the documented local demo administrator and authoritatively synchronize fixture boards.
- Production startup calls `seed_reference_data` in non-authoritative mode. It creates no user, fills only missing reference boards/FAQs and an inactive image-less banner placeholder, does not overwrite operator-edited records, and does not deactivate custom boards. The placeholder is never member-visible until an administrator uploads at least one image and activates it.
- The first production administrator is not seeded. An existing active member is promoted once with `python scripts/bootstrap_initial_admin.py --email <existing-active-member>` under `APP_ENVIRONMENT=production`. The operation refuses when any active administrator exists, uses a PostgreSQL advisory transaction lock, and records `admin.bootstrap.initial` with no details.

`0018_club_posts_admin` aligns existing databases with the participation policy: `club-promo` and `networking-programs` are admin-writable, while `study-recruit` and every activity certification board are user-writable. Participation URLs remain in `posts.metadata.application_url`, while representative images use the existing `media_assets` and `post_attachments` tables.

The same migration normalizes `council`/`gsa` write permissions: only `suggestion` and `mutual_aid` remain user-writable. Current council introductions use `boards.metadata.council_introductions`; notice-to-activity linkage uses `posts.metadata.show_in_council_activity`, avoiding duplicated activity-history posts and attachments.
All three organization-introduction collections (`council_introductions`, `cohort_leaders`, and `past_councils`) support an ordered `photo_urls` array, greeting, introduction, and variable-length `members` array. The first `photo_urls` item is the representative image and is mirrored to `banner_image_url`. Readers prefer `photo_urls`, fall back to legacy `attachment_urls`, and then fall back to `banner_image_url`; `attachment_urls` remains a read-compatible legacy field. `council_introductions` retains an array envelope for compatibility but admin writes keep only the single active current-council entry. Each member stores name, cohort, role, and an optional profile image; legacy per-member introduction values remain readable but fixed profile cards do not render them. Cohort leaders additionally store the cohort, while past councils store the council number and activity lines. Admin writes dual-write the former `executives`, captain/vice-captain, and president/vice-president fields for older-client compatibility; readers prefer `members` and fall back to those legacy fields. The board admin API is the only write path. These additive JSONB metadata fields reuse the existing `boards.metadata` column and require no schema migration.
The administrator council archive appends the saved current entry to `past_councils` and clears `council_introductions` plus `executives` in one transaction. Both boards receive a new archive revision for stale-edit detection. Existing media references and unrelated board metadata are retained.

Past councils remain in the separate `gsa-past-councils` organization-intro board, and FAQ continues to use the dedicated `faqs` table. These additive JSONB fields do not require a relational schema migration.

`0020_account_hard_delete` changes the account-deletion foreign-key contract, and the current deletion policy uses that nullable contract without deleting authored content:

- `posts.author_id`, `comments.author_id`, and `media_assets.owner_id` are nullable with `ON DELETE SET NULL` so all authored content and connected media can survive without an account link.
- `likes.user_id` and `bookmarks.user_id` use `ON DELETE CASCADE`.
- operational ownership columns on banners, events, suggestion replies, and mutual-aid reviews use `ON DELETE SET NULL`.
- email-verification purpose accepts `account_delete`.
- the service fills missing author snapshots, clears every authored post/comment `author_id`, clears `owner_id` on every connected owned media asset, and preserves post/comment/extension/attachment rows and original filenames. Only unattached owned uploads are physically removed as part of account deletion.

The `0020` downgrade refuses to make author/owner columns non-null after irreversible anonymization has occurred. Operators must restore a pre-deletion backup rather than fabricate ownership.

`0021_account_deletion_receipts` adds `account_deletion_receipts`:

| Column | Type | Rule |
| --- | --- | --- |
| `receipt_id` | `VARCHAR(36)` | primary key, random UUID |
| `channel` | `VARCHAR(20)` | `authenticated` or `public_email` |
| `result` | `VARCHAR(20)` | only `completed` |

`0025_author_content_snapshots` adds the four nullable snapshot columns to `posts` and `comments` and backfills rows that still have a live `author_id`. A missing snapshot on an already orphaned historical row is never guessed; operations must use verified backup or legacy metadata evidence.
| `completed_at` | `DATETIME` | indexed |

The receipt deliberately has no user ID, email, IP address, free-form reason, or deletion counts. Production may expire receipts only after the privacy owner explicitly sets `ACCOUNT_DELETION_RECEIPT_RETENTION_DAYS`; the schema and application do not assert a fixed legal retention period.

## 5. Migration Order

1. Add nullable columns to existing tables.
2. Add token/auth tables.
3. Add media tables.
4. Add event/FAQ/notification/search tables.
5. Backfill board IA seed.
6. Switch app dependencies from fixed user to JWT user.
7. Add constraints only after backfill is validated.

## 6. Existing Database Bootstrap Safety

- The Alembic graph must have one head, currently `0029_roster_dues_separation`.
- A database without `alembic_version` is never stamped directly to `head` merely because a few tables or columns exist.
- The bootstrap helper may stamp only a revision whose complete, versioned schema signature is recognized. Known legacy signatures and their target revisions are covered by tests.
- An unknown or mixed signature fails without changing data and prints recovery guidance: back up the database, inspect the schema, and perform an explicit operator-approved stamp/migration.
- A clean database follows `alembic upgrade head` without any bootstrap stamp.

Checked on 2026-07-27: clean upgrade, `0019`→head, `0021`→`0019`→`0021`, exact unversioned `0001` recovery, and unknown-schema fail-closed behavior all passed against isolated PostgreSQL.

Checked on 2026-08-02: a clean isolated PostgreSQL database upgraded to `0022`, and the
`0021`→`0022`→`0021`→`0022` round trip passed. The current backend suite passes 185 tests.

Checked on 2026-08-04: the local backend suite passes 203 tests and Alembic reports the single
`0024_faq_attachments` head. The `0024` migration has SQLite create/drop regression coverage and
an isolated PostgreSQL database passed clean upgrade plus `0023`→`0024`→`0023`→`0024` rehearsal.

Checked on 2026-09-23: the local backend suite passes 447 tests with 1 skip and Alembic reports the
single `0029_roster_dues_separation` head. Migration coverage verifies identity/scope preservation and
board-delete behavior on SQLite. A live PostgreSQL `0029` rehearsal is pending because Docker Desktop
was unavailable; the exact environmental limitation is recorded in the roster/payment QA report.

- 2026-09-17 WP5/WP9: club operational lifecycle uses the existing `posts.metadata` JSONB field on `club-promo` guides: `club_operation_status` is `active` or `ended`, independent of recruitment category/status. Missing legacy values mean active; no table, column, migration, or bulk backfill is required. The API validates explicit writes and preserves the value when older clients omit the key. Existing `activity_source_post_id` links retain historical certification access after operation ends.
- 2026-09-29: `events.notice_post_id` (nullable integer, FK to `posts.id` with `ON DELETE SET NULL`, indexed) links an event to the notice that explains it. Migration `0030_event_notice_link` added the column only, with existing events starting empty. Administrators initially configured it directly in the database. Hard-deleting a linked post clears the column. Event and notification reads suppress links that members can no longer open.
- 2026-12-01 WP7/WP8: administrators can set, replace, or clear `events.notice_post_id` through the event write API. Legacy updates that omit the field preserve the saved value. The existing foreign key and index support the editor without a schema migration or backfill.
- 2026-12-06 WP7/WP8: migration `0040_remove_event_details` drops `events.location` and `events.description`. Scheduled dates and notice links are preserved. Verify a backup containing the existing values before live rollout. Stop old backend processes that still query the columns before the drop, and start the updated processes after the migration. Downgrade recreates both columns as nullable. Recover their previous values from the backup if needed.
- 2026-09-28: the operational lifecycle now covers `study-recruit` and `networking-programs` as well, and the key is renamed to `metadata.operation_status`. Still JSONB only — no table, column, or Alembic migration. `club_operation_status` remains readable so unmigrated rows keep working, and any update through the API rewrites the row to the new key, so a bulk backfill is optional rather than required. Study and networking statuses are written directly in the database by an administrator; because the app never sends the key for those boards, the update path explicitly carries the stored value over, otherwise an ordinary edit by the post author would erase it.
- 2026-09-30 WP5/WP9 override: migration `0031_operation_status_only` moves any stored `club_operation_status` into `operation_status` and removes the old key. When both keys exist, the new key wins; only the exact `ended` value remains ended. Missing status still means active. The API and mobile app now read only `operation_status`, and source-guide writes reject the old key. Omitted status on update still preserves a stored new-key value.

### 2026-10-07 member traffic (WP8/WP9 P1)

Migration `0032_admin_usage` follows `0031_operation_status_only` and adds `usage_page_views`:

- `event_id VARCHAR(36)` primary key for retry deduplication.
- `visitor_key VARCHAR(64)` non-null HMAC of the authenticated member ID using the server auth secret; no raw member ID or user FK.
- `device_id VARCHAR(36)`, `session_id VARCHAR(36)`, `screen VARCHAR(30)`, and UTC `created_at DATETIME`, all non-null.
- Indexes on `created_at` and `(visitor_key, device_id, created_at)` support daily aggregation and session continuation.

This is first-party ordinary-member app/web navigation, with no provider, raw URL, query string, IP, user agent or content column. Administrators and guests do not create rows. Count sessions/visitors distinctly for a KST day and count accepted event rows for page views; a session continues only within 30 minutes on the same visitor/device. PostgreSQL member row locks serialize event/session assignment. Account deletion removes that member's current-key usage rows in the existing deletion transaction and leaves other members' rows. Rotating the auth secret changes future visitor pseudonyms and unlinks previous-key events from the current derivation. No history is backfilled and no retention duration is invented in this change.

Apply `alembic upgrade head` before running the changed API, including when collection is disabled, because admin overview reads the table. Downgrade drops these usage events and its two indexes. Isolated SQLite upgrade/downgrade/re-upgrade is verified; PostgreSQL/Docker execution is blocked locally as recorded in [`ADMIN_MAIN_WEB_2026-10-07.md`](https://github.com/JinSan-RM/sogang_AISW_graduate_school/blob/85f6e8bf94b9d319804fc0e00a2c3f00aac706e3/docs/qa/ADMIN_MAIN_WEB_2026-10-07.md).

### 2026-10-07 administrator board tree (WP8/WP9 P0)

Use the existing board JSON metadata for optional `admin_navigation.section`
and `admin_navigation.parent_board_id`. Existing canonical boards resolve
their section from their slug/type when metadata is absent; no backfill,
column, table or migration is needed. The API validates parent existence,
section/category consistency, active ancestors and cycles on create/update.
Recoverable removal sets `is_active=false` for the branch in one transaction
and writes the existing audit log; posts/comments/media are retained.
Restoration is individual, parent before child. This placement describes the
administrator tree; it does not rewrite the member app's fixed navigation.
