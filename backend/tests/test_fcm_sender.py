import json
from datetime import datetime, timezone
from io import BytesIO
from urllib.error import HTTPError
from urllib.request import ProxyHandler, Request

import pytest

from app import fcm
from app.config import Settings


PROJECT = "project-abb18f92-e365-4990-b93"
ACCOUNT = f"aisw-expo-fcm@{PROJECT}.iam.gserviceaccount.com"
FCM_URL = f"https://fcm.googleapis.com/v1/projects/{PROJECT}/messages:send"
DEVICE_TOKEN = "test_device:ABC-123"
MESSAGE_NAME = f"projects/{PROJECT}/messages/0:123%abcd"
CURRENT_TIME = 1_800_000_000


class FakeResponse(BytesIO):
    def __init__(self, payload, *, metadata_flavor=None):
        super().__init__(json.dumps(payload).encode())
        self.status = 200
        self.headers = {"Metadata-Flavor": metadata_flavor}


class FakeOpener:
    def __init__(self):
        self.requests = []
        self.fcm_responses = []
        self.now = CURRENT_TIME
        self.monotonic = 0
        self.metadata_flavor = "Google"
        self.iam_response = None
        self.token_lifetime = 300

    def open(self, request, *, timeout):
        assert 0 < timeout <= 10
        self.requests.append(request)
        if request.full_url.startswith("http://169.254.169.254/"):
            return FakeResponse(
                {"access_token": "fixture-metadata-token", "token_type": "Bearer"},
                metadata_flavor=self.metadata_flavor,
            )
        if request.full_url.startswith("https://iamcredentials.googleapis.com/"):
            if self.iam_response is not None:
                raise self.iam_response
            return FakeResponse(
                {
                    "accessToken": "fixture-impersonated-token",
                    "expireTime": datetime.fromtimestamp(self.now + self.token_lifetime, timezone.utc).isoformat(),
                }
            )
        assert request.full_url == FCM_URL
        outcome = self.fcm_responses.pop(0) if self.fcm_responses else {"name": MESSAGE_NAME}
        if isinstance(outcome, Exception):
            raise outcome
        return FakeResponse(outcome)


@pytest.fixture
def http(monkeypatch):
    opener = FakeOpener()
    monkeypatch.setattr(fcm, "_opener", opener)
    monkeypatch.setattr(fcm, "_token_cache", None)
    monkeypatch.setattr(fcm.time, "time", lambda: opener.now)
    monkeypatch.setattr(fcm.time, "monotonic", lambda: opener.monotonic)
    monkeypatch.setattr(
        fcm, "settings", Settings(fcm_send_enabled=True, fcm_project_id=PROJECT, fcm_service_account_email=ACCOUNT)
    )
    return opener


def send(token=DEVICE_TOKEN):
    return fcm.send_fcm(token, "AI·SW CAMPUS", "새 건의사항이 접수되었어요", {"postId": 7, "notificationId": 9})


def failed_http(status, fcm_code=None):
    error = {"error": {"message": "fixtured private fields and tokens"}}
    if fcm_code is not None:
        error["error"]["details"] = [
            {"@type": "type.googleapis.com/google.firebase.fcm.v1.FcmError", "errorCode": fcm_code}
        ]
    return HTTPError(FCM_URL, status, "private reason", {}, BytesIO(json.dumps(error).encode()))


def test_sends_one_android_device_message_with_impersonation_and_string_data(http):
    assert send() == fcm.FcmOutcome("accepted", message_id=MESSAGE_NAME)
    metadata, iam, message = http.requests
    assert metadata.full_url == "http://169.254.169.254/computeMetadata/v1/instance/service-accounts/default/token"
    assert metadata.get_method() == "GET"
    assert metadata.headers["Metadata-flavor"] == "Google"
    assert iam.full_url == (
        "https://iamcredentials.googleapis.com/v1/projects/-/serviceAccounts/"
        f"aisw-expo-fcm%40{PROJECT}.iam.gserviceaccount.com:generateAccessToken"
    )
    assert iam.get_method() == "POST"
    assert iam.headers["Authorization"] == "Bearer fixture-metadata-token"
    assert json.loads(iam.data) == {"scope": ["https://www.googleapis.com/auth/firebase.messaging"], "lifetime": "3600s"}
    assert message.full_url == FCM_URL
    assert message.get_method() == "POST"
    assert message.headers["Authorization"] == "Bearer fixture-impersonated-token"
    sent = json.loads(message.data)["message"]
    assert sent == {
        "token": DEVICE_TOKEN,
        "notification": {"title": "AI·SW CAMPUS", "body": "새 건의사항이 접수되었어요"},
        "data": {"postId": "7", "notificationId": "9"},
        "android": {
            "restricted_package_name": "kr.ac.sogang.aisw.campus",
            "notification": {"channel_id": "default", "sound": "default"},
        },
    }


def test_caches_only_the_short_lived_impersonated_token_and_refreshes_before_expiry(http):
    assert send().status == "accepted"
    http.now += 200
    http.monotonic += 200
    assert send().status == "accepted"
    assert len(http.requests) == 4
    http.now += 60
    http.monotonic += 60
    assert send().status == "accepted"
    assert len(http.requests) == 7


def test_transport_does_not_use_environment_proxies_or_follow_redirects(monkeypatch):
    assert not any(isinstance(handler, ProxyHandler) for handler in fcm._opener.handlers)
    def unexpected_request(*args, **kwargs):
        pytest.fail("The credential-bearing request must not be forwarded.")

    monkeypatch.setattr(fcm._opener, "open", unexpected_request)
    request = Request("http://169.254.169.254/computeMetadata/v1/project/project-id")
    with BytesIO() as response, pytest.raises(HTTPError) as failure:
        fcm._opener.error("http", request, response, 302, "Found", {"location": "https://example.invalid/"})
    assert failure.value.code == 302


def test_disabled_does_not_contact_any_service(http, monkeypatch):
    disabled = Settings(fcm_send_enabled=False)
    disabled.validate_fcm_config()
    monkeypatch.setattr(fcm, "settings", disabled)
    assert send() == fcm.FcmOutcome("failed", "provider_disabled")
    assert http.requests == []


@pytest.mark.parametrize(
    "project,account",
    [
        ("other-project", ACCOUNT),
        (PROJECT, f"other@{PROJECT}.iam.gserviceaccount.com"),
        (PROJECT + "/messages", ACCOUNT),
        ("", ""),
    ],
)
def test_wrong_project_or_identity_fails_before_egress(http, monkeypatch, project, account):
    invalid = Settings(fcm_send_enabled=True, fcm_project_id=project, fcm_service_account_email=account)
    with pytest.raises(RuntimeError, match="FCM_"):
        invalid.validate_fcm_config()
    monkeypatch.setattr(fcm, "settings", invalid)
    assert send() == fcm.FcmOutcome("failed", "provider_setup_required")
    assert http.requests == []


def test_expo_token_cannot_be_sent_to_fcm(http):
    assert send("ExponentPushToken[fixture]") == fcm.FcmOutcome("failed", "provider_rejected")
    assert http.requests == []


def test_unverified_metadata_stops_before_impersonation(http):
    http.metadata_flavor = None
    assert send() == fcm.FcmOutcome("failed", "provider_setup_required")
    assert len(http.requests) == 1


def test_iam_rejection_stops_before_send(http):
    http.iam_response = failed_http(403)
    assert send() == fcm.FcmOutcome("failed", "provider_setup_required")
    assert len(http.requests) == 2


def test_expired_impersonated_token_stops_before_send(http):
    http.token_lifetime = -1
    assert send() == fcm.FcmOutcome("failed", "provider_setup_required")
    assert len(http.requests) == 2


@pytest.mark.parametrize(
    "status,code,result",
    [
        (404, "UNREGISTERED", "device_not_registered"),
        (403, "SENDER_ID_MISMATCH", "fcm_sender_mismatch"),
        (404, None, "provider_setup_required"),
        (403, None, "provider_setup_required"),
        (401, None, "provider_setup_required"),
        (400, "INVALID_ARGUMENT", "provider_rejected"),
        (429, "QUOTA_EXCEEDED", "provider_rate_limit"),
    ],
)
def test_returns_known_rejection_without_disclosing_provider_details(http, status, code, result):
    http.fcm_responses = [failed_http(status, code)]
    assert send() == fcm.FcmOutcome("failed", result)
    assert len(http.requests) == 3


@pytest.mark.parametrize("response", [TimeoutError(), (503, None), (408, None), {"name": "private arbitrary text"}])
def test_ambiguity_is_unknown_without_any_replay(http, response):
    http.fcm_responses = [failed_http(*response) if isinstance(response, tuple) else response]
    assert send() == fcm.FcmOutcome("unknown", "outcome_unknown")
    assert len(http.requests) == 3
