import json
import re
import time
from dataclasses import dataclass, field
from datetime import datetime
from http.client import HTTPException
from threading import Lock
from typing import Literal
from urllib.error import HTTPError
from urllib.parse import quote
from urllib.request import HTTPRedirectHandler, ProxyHandler, Request, build_opener

from app.config import settings


_METADATA_URL = "http://169.254.169.254/computeMetadata/v1/instance/service-accounts/default/token"
_IAM_URL = "https://iamcredentials.googleapis.com/v1/projects/-/serviceAccounts"
_FCM_URL = "https://fcm.googleapis.com/v1/projects"
_FCM_SCOPE = "https://www.googleapis.com/auth/firebase.messaging"
_FCM_ERROR_TYPE = "type.googleapis.com/google.firebase.fcm.v1.FcmError"
_PACKAGE = "kr.ac.sogang.aisw.campus"
_CHANNEL = "default"
_TIMEOUT_SECONDS = 5
_TOKEN_LIFETIME_SECONDS = 3600
_TOKEN_REFRESH_MARGIN_SECONDS = 60
_MAX_RESPONSE_BYTES = 64 * 1024
_DEVICE_TOKEN_RE = re.compile(r"[A-Za-z0-9_.:-]{1,4096}")
_BEARER_RE = re.compile(r"[A-Za-z0-9._~+/-]{1,8192}={0,2}")
_MESSAGE_NAME_RE = re.compile(
    r"projects/([a-z][a-z0-9-]{4,28}[a-z0-9]|[0-9]{1,30})/messages/[A-Za-z0-9_.:%-]{1,256}"
)


@dataclass(frozen=True)
class FcmOutcome:
    status: Literal["accepted", "failed", "unknown"]
    error_code: str | None = None
    message_id: str | None = None


class _NoRedirect(HTTPRedirectHandler):
    def redirect_request(self, req, fp, code, msg, headers, newurl):
        return None


@dataclass(frozen=True)
class _CachedToken:
    service_account: str
    value: str = field(repr=False)
    refresh_at: float


_opener = build_opener(ProxyHandler({}), _NoRedirect())
_token_lock = Lock()
_token_cache: _CachedToken | None = None


def _request_json(request: Request) -> tuple[int, dict, str | None]:
    try:
        response = _opener.open(request, timeout=_TIMEOUT_SECONDS)
    except HTTPError as exc:
        response = exc
    with response:
        body = response.read(_MAX_RESPONSE_BYTES + 1)
        status = response.status
        metadata_flavor = response.headers.get("Metadata-Flavor")
    payload = None
    if len(body) <= _MAX_RESPONSE_BYTES:
        try:
            payload = json.loads(body)
        except (ValueError, RecursionError):
            pass
    return status, payload if isinstance(payload, dict) else {}, metadata_flavor


def _post_json(url: str, bearer: str, data: dict) -> tuple[int, dict, str | None]:
    request = Request(
        url,
        data=json.dumps(data, separators=(",", ":")).encode("ascii"),
        headers={"Authorization": f"Bearer {bearer}", "Content-Type": "application/json"},
        method="POST",
    )
    return _request_json(request)


def _access_token(value: object) -> str | None:
    return value if isinstance(value, str) and _BEARER_RE.fullmatch(value) else None


def _refresh_token(service_account: str) -> _CachedToken | None:
    status, payload, flavor = _request_json(Request(_METADATA_URL, headers={"Metadata-Flavor": "Google"}))
    metadata_token = _access_token(payload.get("access_token"))
    if status != 200 or flavor != "Google" or payload.get("token_type") != "Bearer" or metadata_token is None:
        return None

    status, payload, _ = _post_json(
        f"{_IAM_URL}/{quote(service_account, safe='')}:generateAccessToken",
        metadata_token,
        {"scope": [_FCM_SCOPE], "lifetime": f"{_TOKEN_LIFETIME_SECONDS}s"},
    )
    scoped_token = _access_token(payload.get("accessToken"))
    expiry = payload.get("expireTime")
    if status != 200 or scoped_token is None or not isinstance(expiry, str):
        return None
    expires_at = datetime.fromisoformat(expiry.replace("Z", "+00:00"))
    if expires_at.tzinfo is None:
        return None
    lifetime = min(expires_at.timestamp() - time.time(), _TOKEN_LIFETIME_SECONDS)
    if lifetime <= _TOKEN_REFRESH_MARGIN_SECONDS:
        return None
    return _CachedToken(service_account, scoped_token, time.monotonic() + lifetime - _TOKEN_REFRESH_MARGIN_SECONDS)


def _get_token(service_account: str) -> str | None:
    global _token_cache
    with _token_lock:
        if (
            _token_cache is None
            or _token_cache.service_account != service_account
            or _token_cache.refresh_at <= time.monotonic()
        ):
            _token_cache = None
            _token_cache = _refresh_token(service_account)
        return _token_cache.value if _token_cache is not None else None


def _encode_data(data: dict) -> dict[str, str]:
    encoded = {}
    for key, value in data.items():
        if not isinstance(key, str) or not isinstance(value, (str, int, bool, type(None))):
            raise ValueError("FCM data must use string keys and scalar values.")
        if value is not None:
            encoded[key] = json.dumps(value) if isinstance(value, bool) else str(value)
    return encoded


def _fcm_error_codes(payload: dict) -> set[str]:
    error = payload.get("error")
    details = error.get("details") if isinstance(error, dict) else None
    if not isinstance(details, list):
        return set()
    return {
        detail["errorCode"]
        for detail in details
        if isinstance(detail, dict)
        and detail.get("@type") == _FCM_ERROR_TYPE
        and isinstance(detail.get("errorCode"), str)
    }


def _send_outcome(status: int, payload: dict, project: str) -> FcmOutcome:
    if status == 200:
        name = payload.get("name")
        match = _MESSAGE_NAME_RE.fullmatch(name) if isinstance(name, str) else None
        if match is not None and (match[1] == project or match[1].isdigit()):
            return FcmOutcome("accepted", message_id=name)
    if status in (403, 404):
        codes = _fcm_error_codes(payload)
        if status == 404 and "UNREGISTERED" in codes:
            return FcmOutcome("failed", "device_not_registered")
        if status == 403 and "SENDER_ID_MISMATCH" in codes:
            return FcmOutcome("failed", "fcm_sender_mismatch")
    if status in (401, 403, 404):
        return FcmOutcome("failed", "provider_setup_required")
    if status == 429:
        return FcmOutcome("failed", "provider_rate_limit")
    if 400 <= status < 500 and status != 408:
        return FcmOutcome("failed", "provider_rejected")
    return FcmOutcome("unknown", "outcome_unknown")


def send_fcm(token: str, title: str, body: str, data: dict) -> FcmOutcome:
    """Submit one Android notification once and return a credential-free outcome."""
    if not settings.fcm_send_enabled:
        return FcmOutcome("failed", "provider_disabled")
    try:
        settings.validate_fcm_config()
    except RuntimeError:
        return FcmOutcome("failed", "provider_setup_required")
    if not _DEVICE_TOKEN_RE.fullmatch(token):
        return FcmOutcome("failed", "provider_rejected")
    try:
        encoded_data = _encode_data(data)
    except ValueError:
        return FcmOutcome("failed", "provider_rejected")

    project = settings.fcm_project_id
    try:
        bearer = _get_token(settings.fcm_service_account_email)
    except (OSError, HTTPException, ValueError, OverflowError):
        bearer = None
    if bearer is None:
        return FcmOutcome("failed", "provider_setup_required")

    message = {
        "token": token,
        "notification": {"title": title, "body": body},
        "data": encoded_data,
        "android": {
            "restricted_package_name": _PACKAGE,
            "notification": {"channel_id": _CHANNEL, "sound": "default"},
        },
    }
    try:
        status, payload, _ = _post_json(f"{_FCM_URL}/{project}/messages:send", bearer, {"message": message})
    except (OSError, HTTPException):
        return FcmOutcome("unknown", "outcome_unknown")
    return _send_outcome(status, payload, project)
