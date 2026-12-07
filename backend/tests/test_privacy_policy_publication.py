import hashlib
from datetime import datetime, timedelta, timezone

import pytest
from app.models.audit import OperationalAuditLog
from app.models.auth import EmailVerificationToken
from app.models.registration import MajorOption, PrivacyPolicyVersion
from app.models.user import User
from app.security import hash_token, utc_now
from sqlalchemy import select

ADMIN_POLICY = "/api/registration/admin/privacy-policy"
CONSENTED_POLICY = "/api/registration/privacy-policy/consented"


@pytest.fixture
def legacy_policy(api):
    with api.session() as db:
        db.add(PrivacyPolicyVersion(version="2026-07-12", effective_at=datetime(2026, 7, 12), is_active=True))
        db.commit()
    return "2026-07-12"


def publish(api, expected_version, body):
    return api.client.post(
        ADMIN_POLICY,
        json={"body": body, "expected_version": expected_version},
        headers=api.headers["admin"],
    )


def test_publish_immediately_exposes_the_uploaded_text_and_audits_the_generated_version(api, legacy_policy):
    initial = api.client.get(ADMIN_POLICY, headers=api.headers["admin"])
    assert initial.json()["data"]["body"] is None
    assert initial.headers["cache-control"] == "no-store"
    before = datetime.now(timezone.utc)

    upload = publish(api, legacy_policy, "  개인정보 처리방침\r\n\r\n첫 조항입니다.  ")
    assert upload.status_code == 200
    published = upload.json()["data"]
    assert published["version"] != legacy_policy
    assert before <= datetime.fromisoformat(published["effective_at"]) <= datetime.now(timezone.utc)
    assert published["body"] == "개인정보 처리방침\n\n첫 조항입니다."
    assert published["body_sha256"] == hashlib.sha256("개인정보 처리방침\n\n첫 조항입니다.".encode()).hexdigest()
    assert published["is_active"] is True

    active = api.client.get("/api/registration/options")
    assert active.json()["data"]["privacy_policy"] == published
    assert active.headers["cache-control"] == "no-store"
    admin = api.client.get(ADMIN_POLICY, headers=api.headers["admin"])
    assert admin.json()["data"] == published
    with api.session() as db:
        logs = db.scalars(
            select(OperationalAuditLog).where(OperationalAuditLog.action == "registration.privacy_policy.activate")
        ).all()
        assert len(logs) == 1
        assert logs[0].actor_id == 3
        assert logs[0].details["before"] == legacy_policy
        assert logs[0].details["after"] == published["version"]
        assert "body" not in logs[0].details


def test_publish_rejects_stale_preview_without_replacing_current_policy_and_accepts_identical_retry(api, legacy_policy):
    original = publish(api, legacy_policy, "First policy").json()["data"]
    retry = publish(api, legacy_policy, "First policy")
    assert retry.status_code == 200
    assert retry.json()["data"] == original

    stale = publish(api, legacy_policy, "Concurrent draft")
    assert stale.status_code == 409
    assert stale.json()["code"] == "PRIVACY_POLICY_VERSION_MISMATCH"
    with api.session() as db:
        policies = db.scalars(select(PrivacyPolicyVersion).order_by(PrivacyPolicyVersion.id)).all()
        assert [(item.version, item.is_active) for item in policies] == [(legacy_policy, False), (original["version"], True)]


def test_member_can_view_the_version_they_accepted_after_new_publication(api, legacy_policy):
    first = publish(api, legacy_policy, "Accepted policy").json()["data"]
    with api.session() as db:
        db.get(User, 1).privacy_policy_version = first["version"]
        db.commit()
    second = publish(api, first["version"], "Newest policy")
    assert second.status_code == 200

    accepted = api.client.get(CONSENTED_POLICY, headers=api.headers["owner"])
    assert accepted.status_code == 200
    assert accepted.headers["cache-control"] == "no-store"
    assert accepted.json()["data"] == {
        **first,
        "is_active": False,
        "updated_at": second.json()["data"]["effective_at"],
    }
    assert api.client.get(CONSENTED_POLICY, headers=api.headers["other"]).json()["data"] is None
    assert api.client.get(CONSENTED_POLICY).status_code == 401


def test_old_admin_can_set_legacy_metadata_but_cannot_replace_a_published_document(api, legacy_policy):
    metadata = {"version": "legacy update", "effective_at": "2026-07-13T00:00:00"}
    legacy_update = api.client.put(ADMIN_POLICY, json=metadata, headers=api.headers["admin"])
    assert legacy_update.status_code == 200
    published = publish(api, metadata["version"], "New policy").json()["data"]

    for version in (legacy_policy, published["version"]):
        blocked = api.client.put(ADMIN_POLICY, json={**metadata, "version": version}, headers=api.headers["admin"])
        assert blocked.status_code == 409
        assert blocked.json()["code"] == "PRIVACY_POLICY_UPLOAD_REQUIRED"
    active = api.client.get(ADMIN_POLICY, headers=api.headers["admin"])
    assert active.json()["data"] == published


def test_publish_requires_admin(api, legacy_policy):
    payload = {"body": "New policy", "expected_version": legacy_policy}
    assert api.client.post(ADMIN_POLICY, json=payload).status_code == 401
    assert api.client.post(ADMIN_POLICY, json=payload, headers=api.headers["owner"]).status_code == 403


@pytest.mark.parametrize("body", [" \n\t ", "Invalid\0policy", "x" * 100001], ids=["blank", "null-byte", "oversized"])
def test_publish_rejects_blank_null_byte_or_oversized_policy_text(api, legacy_policy, body):
    response = publish(api, legacy_policy, body)
    assert response.status_code == 422
    assert response.json()["code"] == "VALIDATION_ERROR"


def test_signup_requires_a_matching_uploaded_body_digest_without_consuming_the_verification_token(api, legacy_policy):
    email = "uploaded-consent@sogang.ac.kr"
    verification_token = "test-policy-verification-token"
    with api.session() as db:
        db.add_all([
            MajorOption(name="Test Major", sort_order=1, is_active=True),
            EmailVerificationToken(
                email=email,
                code_hash=hash_token(verification_token),
                purpose="register",
                expires_at=utc_now() + timedelta(minutes=15),
                consumed_at=utc_now(),
            ),
        ])
        db.commit()

    published = publish(api, legacy_policy, "An updated processing policy.").json()["data"]
    credentials = {
        "verification_token": verification_token,
        "password": "StrongTestPassword1!",
        "nickname": "Policy Test",
        "cohort": "72",
        "major": "Test Major",
        "phone": "01011112222",
        "privacy_policy_version": published["version"],
        "privacy_consent": True,
    }
    for request_payload, code in (
        ({**credentials, "privacy_policy_version": legacy_policy}, "PRIVACY_POLICY_VERSION_MISMATCH"),
        (credentials, "PRIVACY_POLICY_CLIENT_UPDATE_REQUIRED"),
        ({**credentials, "privacy_policy_body_sha256": "wrong"}, "PRIVACY_POLICY_CLIENT_UPDATE_REQUIRED"),
    ):
        blocked = api.client.post("/api/auth/register", json=request_payload)
        assert blocked.status_code == 409
        assert blocked.json()["code"] == code

    signed_up = api.client.post(
        "/api/auth/register",
        json={**credentials, "privacy_policy_body_sha256": published["body_sha256"]},
    )
    assert signed_up.status_code == 200
    with api.session() as db:
        user = db.scalar(select(User).where(User.email == email))
        assert user.privacy_policy_version == published["version"]
        assert user.privacy_consented_at is not None
