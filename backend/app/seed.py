from sqlalchemy import select
from sqlalchemy.orm import Session

from app.models.banner import Banner
from app.models.board import Board
from app.models.faq import FAQ
from app.models.user import User
from app.security import hash_password


BOARD_SEED_DATA = [
    {
        "name": "전체 공지",
        "slug": "all-notices",
        "category": "notices",
        "board_type": "notice",
        "description": "원우회와 학교의 주요 공지를 한곳에서 확인합니다.",
        "sort_order": 0,
        "write_permission": "admin",
    },
    {
        "name": "학사 공지",
        "slug": "academic-notices",
        "category": "notices",
        "board_type": "notice",
        "description": "학사 안내와 학교 공지를 확인합니다.",
        "sort_order": 1,
        "write_permission": "admin",
    },
    {
        "name": "행사 공지",
        "slug": "event-notices",
        "category": "notices",
        "board_type": "notice",
        "description": "원우회와 학교 행사 소식을 확인합니다.",
        "sort_order": 2,
        "write_permission": "admin",
    },
    {
        "name": "학사 일정",
        "slug": "academic-calendar",
        "category": "notices",
        "board_type": "calendar",
        "description": "학사 일정과 일정 관련 안내를 확인합니다.",
        "sort_order": 3,
        "write_permission": "admin",
    },
    {
        "name": "웨비나/특강 공지",
        "slug": "webinar-notices",
        "category": "notices",
        "board_type": "notice",
        "description": "웨비나, 특강, 외부 세션 정보를 확인합니다.",
        "sort_order": 4,
        "write_permission": "admin",
    },
    {
        "name": "사진첩",
        "slug": "event-album",
        "category": "community",
        "board_type": "album",
        "description": "원우 모임과 행사 사진 기록을 둘러봅니다.",
        "sort_order": 10,
        "write_permission": "user",
    },
    {
        "name": "강의후기",
        "slug": "lecture-reviews",
        "category": "resources",
        "board_type": "resource",
        "description": "강의후기와 수강 경험을 공유합니다.",
        "sort_order": 20,
        "write_permission": "user",
        "allow_anonymous": True,
    },
    {
        "name": "시험족보",
        "slug": "exam-archive",
        "category": "resources",
        "board_type": "resource",
        "description": "시험 자료와 학습 자료를 공유합니다.",
        "sort_order": 21,
        "write_permission": "user",
        "allow_anonymous": True,
    },
    {
        "name": "종합시험",
        "slug": "comprehensive-exam",
        "category": "resources",
        "board_type": "resource",
        "description": "종합시험 정보와 준비 자료를 확인합니다.",
        "sort_order": 22,
        "write_permission": "user",
        "allow_anonymous": True,
    },
    {
        "name": "졸업논문",
        "slug": "graduation-thesis",
        "category": "resources",
        "board_type": "resource",
        "description": "졸업논문 정보와 준비 자료를 공유합니다.",
        "sort_order": 23,
        "write_permission": "user",
        "allow_anonymous": True,
    },
    {
        "name": "동아리 활동 인증",
        "slug": "club-activity",
        "category": "participation",
        "board_type": "activity_certification",
        "description": "동아리 활동 인증 게시글을 작성하고 확인합니다.",
        "sort_order": 30,
        "write_permission": "user",
    },
    {
        "name": "스터디 활동 인증",
        "slug": "study-activity",
        "category": "participation",
        "board_type": "activity_certification",
        "description": "스터디 활동 인증 게시글을 작성하고 확인합니다.",
        "sort_order": 31,
        "write_permission": "user",
    },
    {
        "name": "네트워킹 활동 인증",
        "slug": "networking-activity",
        "category": "participation",
        "board_type": "activity_certification",
        "description": "멘토링과 네트워킹 활동 기록을 확인합니다.",
        "sort_order": 32,
        "write_permission": "user",
    },
    {
        "name": "회계 장부",
        "slug": "accounting",
        "category": "council",
        "board_type": "external_link",
        "description": "원우회 회계와 예산 집행 자료를 확인합니다.",
        "sort_order": 41,
        "write_permission": "admin",
        "metadata": {
            "external_url": "https://docs.google.com/spreadsheets/d/1EZYg9k0dxLNHPqn9wUpPzfp_jYP3lMi4DrqEyfULgt4/edit?gid=885326518#gid=885326518"
        },
    },
    {
        "name": "건의사항",
        "slug": "suggestions",
        "category": "council",
        "board_type": "suggestion",
        "description": "건의사항을 남기고 공식 답변을 확인합니다.",
        "sort_order": 42,
        "write_permission": "user",
        "allow_anonymous": True,
    },
    {
        "name": "상조회",
        "slug": "mutual-aid",
        "category": "council",
        "board_type": "mutual_aid",
        "description": "경조사 신청을 접수하고 처리 상태를 확인합니다.",
        "sort_order": 43,
        "write_permission": "user",
    },
]

LEGACY_COMMUNITY_BOARD_SEED_DATA = [
    {
        "name": "동아리 홍보",
        "slug": "club-promo",
        "category": "club",
        "board_type": "post",
        "description": "동아리 소개와 홍보 글을 둘러봅니다.",
        "sort_order": 51,
        "write_permission": "admin",
    },
    {
        "name": "스터디 모집",
        "slug": "study-recruit",
        "category": "study",
        "board_type": "post",
        "description": "스터디 그룹 모집 글을 확인합니다.",
        "sort_order": 60,
        "write_permission": "user",
    },
    {
        "name": "네트워킹 안내",
        "slug": "networking-programs",
        "category": "alumni",
        "board_type": "post",
        "description": "선후배 네트워킹과 멘토링 프로그램 안내를 확인합니다.",
        "sort_order": 72,
        "write_permission": "admin",
    },
    {
        "name": "임원진 소개",
        "slug": "gsa-executives",
        "category": "gsa",
        "board_type": "organization_intro",
        "description": "원우회 임원진 소개와 명단을 확인합니다.",
        "sort_order": 78,
        "write_permission": "admin",
        "metadata": {
            "council_introductions": [
                {
                    "title": "제30대 원우회",
                    "greeting": "안녕하세요, 제30대 AI·SW대학원 원우회입니다.",
                    "intro": "원우들의 학교생활과 교류가 더 즐거워질 수 있도록 가까이에서 듣고 함께 움직이겠습니다.",
                    "banner_image_url": "",
                    "members": [
                        {"name": "김진산", "cohort": "72기", "role": "회장", "image_url": "", "intro": "원우들의 목소리를 빠르게 연결하겠습니다."},
                        {"name": "김유림", "cohort": "72기", "role": "부회장", "image_url": "", "intro": "즐겁게 참여할 수 있는 원우회를 만들겠습니다."},
                        {"name": "민지선", "cohort": "72기", "role": "기획국 국장", "image_url": "", "intro": "다양한 교류 프로그램을 준비하겠습니다."},
                    ],
                },
            ],
            "executives": [
                {"name": "김진산", "cohort": "72기", "role": "회장", "image_url": "", "intro": "원우들의 목소리를 빠르게 연결하겠습니다."},
                {"name": "김유림", "cohort": "72기", "role": "부회장", "image_url": "", "intro": "즐겁게 참여할 수 있는 원우회를 만들겠습니다."},
                {"name": "민지선", "cohort": "72기", "role": "기획국 국장", "image_url": "", "intro": "다양한 교류 프로그램을 준비하겠습니다."},
            ],
        },
    },
    {
        "name": "기장단 소개",
        "slug": "gsa-cohort-leaders",
        "category": "gsa",
        "board_type": "organization_intro",
        "description": "기수별 기장단 소개와 인사말을 확인합니다.",
        "sort_order": 79,
        "write_permission": "admin",
        "metadata": {
            "cohort_leaders": [
                {"cohort": "75", "captain_name": "정도현", "vice_captain_name": "김서연", "greeting": "안녕하세요, 75기 기장 정도현입니다!", "intro": "75기 동기들이 즐겁게 학교 생활을 할 수 있도록 다양한 모임과 행사를 기획하고 있어요.", "members": [{"name": "정도현", "cohort": "75기", "role": "기장", "image_url": "", "intro": ""}, {"name": "김서연", "cohort": "75기", "role": "부기장", "image_url": "", "intro": ""}, {"name": "윤하늘", "cohort": "75기", "role": "총무", "image_url": "", "intro": ""}]},
                {"cohort": "74", "captain_name": "이지훈", "vice_captain_name": "박민지", "greeting": "안녕하세요, 74기 기장 이지훈입니다!", "intro": "74기 원우들의 소통과 교류를 위해 힘쓰고 있습니다.", "members": [{"name": "이지훈", "cohort": "74기", "role": "기장", "image_url": "", "intro": ""}, {"name": "박민지", "cohort": "74기", "role": "부기장", "image_url": "", "intro": ""}]},
                {"cohort": "73", "captain_name": "최유나", "vice_captain_name": "정우성", "greeting": "안녕하세요, 73기 기장 최유나입니다!", "intro": "73기 동기 여러분의 학업과 네트워킹을 지원합니다.", "members": [{"name": "최유나", "cohort": "73기", "role": "기장", "image_url": "", "intro": ""}, {"name": "정우성", "cohort": "73기", "role": "부기장", "image_url": "", "intro": ""}]},
                {"cohort": "72", "captain_name": "박준영", "vice_captain_name": "김하늘", "greeting": "안녕하세요, 72기 기장 박준영입니다!", "intro": "72기 원우회 활동에 많은 관심 부탁드립니다.", "members": [{"name": "박준영", "cohort": "72기", "role": "기장", "image_url": "", "intro": ""}, {"name": "김하늘", "cohort": "72기", "role": "부기장", "image_url": "", "intro": ""}]},
            ],
        },
    },
    {
        "name": "역대 원우회",
        "slug": "gsa-past-councils",
        "category": "gsa",
        "board_type": "organization_intro",
        "description": "역대 원우회 임원진과 활동내역을 확인합니다.",
        "sort_order": 80,
        "write_permission": "admin",
        "metadata": {
            "past_councils": [
                {"cohort": "29", "president_name": "박승권", "president_cohort": "70기", "vice_president_name": "이수민", "vice_president_cohort": "70기", "greeting": "안녕하세요, 제29대 원우회입니다.", "intro": "29대 원우회는 원우 복지와 학술 교류 강화에 힘썼습니다.", "members": [{"name": "박승권", "cohort": "70기", "role": "회장", "image_url": "", "intro": ""}, {"name": "이수민", "cohort": "70기", "role": "부회장", "image_url": "", "intro": ""}, {"name": "최은서", "cohort": "69기", "role": "기획국장", "image_url": "", "intro": ""}], "activities": [{"date": "25.05.05(금)", "title": "74기 원우회 이임식"}, {"date": "24.10.18(금)", "title": "가을 체육대회 개최"}, {"date": "24.03.04(월)", "title": "2024학년도 신입생 환영회"}]},
                {"cohort": "28", "president_name": "김도윤", "president_cohort": "69기", "vice_president_name": "한지우", "vice_president_cohort": "69기", "greeting": "안녕하세요, 제28대 원우회입니다.", "intro": "28대 원우회 활동 소개입니다.", "members": [{"name": "김도윤", "cohort": "69기", "role": "회장", "image_url": "", "intro": ""}, {"name": "한지우", "cohort": "69기", "role": "부회장", "image_url": "", "intro": ""}], "activities": [{"date": "24.02.16(금)", "title": "취업 멘토링 프로그램 운영"}, {"date": "23.09.22(금)", "title": "가을 체육대회 개최"}]},
                {"cohort": "27", "president_name": "이하은", "president_cohort": "68기", "greeting": "안녕하세요, 제27대 원우회입니다.", "intro": "27대 원우회 활동 소개입니다.", "members": [{"name": "이하은", "cohort": "68기", "role": "회장", "image_url": "", "intro": ""}], "activities": [{"date": "23.03.10(금)", "title": "동아리 지원금 확대 시행"}]},
                {"cohort": "26", "president_name": "정민재", "president_cohort": "67기", "greeting": "안녕하세요, 제26대 원우회입니다.", "intro": "26대 원우회 활동 소개입니다.", "members": [{"name": "정민재", "cohort": "67기", "role": "회장", "image_url": "", "intro": ""}], "activities": []},
            ],
        },
    },
    {
        "name": "자주 묻는 질문",
        "slug": "gsa-faq",
        "category": "gsa",
        "board_type": "faq",
        "description": "원우회 관련 자주 묻는 질문을 확인합니다.",
        "sort_order": 84,
        "write_permission": "admin",
    },
]

ACTIVE_BOARD_SEED_DATA = BOARD_SEED_DATA + LEGACY_COMMUNITY_BOARD_SEED_DATA

FAQ_SEED_DATA = [
    {
        "question": "원우회 가입은 어떻게 하나요?",
        "answer": "회원가입 시 자동으로 원우회 회원이 됩니다. 별도 가입 절차는 없어요.",
        "category": "원우회",
        "sort_order": 0,
    },
    {
        "question": "원우회비는 언제 납부하나요?",
        "answer": "매 학기 초 등록금 납부 기간에 함께 안내드려요.",
        "category": "원우회",
        "sort_order": 1,
    },
    {
        "question": "건의사항은 익명으로 작성되나요?",
        "answer": "네, 모든 건의사항은 익명으로 작성되고 처리됩니다.",
        "category": "원우회",
        "sort_order": 2,
    },
]


def seed_reference_data(
    db: Session,
    *,
    creator_id: int | None = None,
    authoritative: bool = False,
) -> None:
    """Insert missing reference content without creating credentials.

    Production startup uses the non-authoritative mode so a restart cannot
    overwrite operator-managed content or deactivate custom boards. Development
    and test fixtures opt into authoritative synchronization separately.
    """
    target_slugs = {item["slug"] for item in ACTIVE_BOARD_SEED_DATA}
    if authoritative:
        existing_boards = db.scalars(select(Board)).all()
        for board in existing_boards:
            if board.slug not in target_slugs:
                board.is_active = False

    for item in ACTIVE_BOARD_SEED_DATA:
        board = db.scalar(select(Board).where(Board.slug == item["slug"]))
        values = {
            "name": item["name"],
            "category": item["category"],
            "board_type": item["board_type"],
            "description": item["description"],
            "sort_order": item["sort_order"],
            "allow_anonymous": item.get("allow_anonymous", False),
            "read_permission": item.get("read_permission", "user"),
            "write_permission": item["write_permission"],
            "is_active": True,
        }
        if board is None:
            db.add(Board(slug=item["slug"], metadata_json=item.get("metadata"), **values))
        elif authoritative:
            for key, value in values.items():
                setattr(board, key, value)
            if "metadata" in item:
                board.metadata_json = item["metadata"]

    if authoritative:
        for faq in db.scalars(select(FAQ).where(FAQ.question == "Smoke original?")).all():
            faq.is_active = False

    for item in FAQ_SEED_DATA:
        faq = db.scalar(select(FAQ).where(FAQ.question == item["question"]))
        if faq is None:
            db.add(FAQ(**item, is_active=True))
        elif authoritative:
            faq.answer = item["answer"]
            faq.category = item["category"]
            faq.sort_order = item["sort_order"]
            faq.is_active = True

    existing_banner = db.scalar(select(Banner.id).where(Banner.placement == "home").limit(1))
    if existing_banner is None:
        db.add(
            Banner(
                placement="home",
                theme="none",
                sort_order=0,
                is_active=False,
                created_by=creator_id,
            )
        )

    db.commit()


def seed_initial_data(db: Session) -> None:
    """Create deterministic local demo credentials and synchronize fixtures.

    This function is intentionally limited to non-production startup paths.
    Production uses ``seed_reference_data`` and provisions administrators
    through the explicit bootstrap procedure.
    """

    user = db.get(User, 1)
    if user is None:
        user = User(
            username="testuser",
            password_hash=hash_password("password123"),
            nickname="72gi_KimJinsan",
            cohort="72",
            major="AI-SW",
            phone="010-0000-0000",
            company="WithWe",
            job_title="Dev Lead",
            email="test@sogang.ac.kr",
            role="admin",
        )
        db.add(user)
        db.flush()
    elif user.password_hash == "temp_hash":
        user.password_hash = hash_password("password123")
        user.cohort = user.cohort or "72"

    seed_reference_data(db, creator_id=user.id, authoritative=True)
