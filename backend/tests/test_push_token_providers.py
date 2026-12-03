import pytest
from sqlalchemy import select

from app.models.notification import PushToken

ROUTE = "/api/notifications/push-token"
FCM_TOKEN = "sample_device_token:APA91" + "x" * 270


def test_android_fcm_registration_and_legacy_ios_provider(api):
    android = api.client.post(
        ROUTE, json={"token": FCM_TOKEN, "platform": "android", "provider": "fcm"}, headers=api.headers["owner"]
    )
    ios = api.client.post(
        ROUTE, json={"token": "ExpoPushToken[legacy-ios]", "platform": "ios"}, headers=api.headers["owner"]
    )

    assert android.status_code == ios.status_code == 200
    with api.session() as db:
        devices = {device.platform: device for device in db.scalars(select(PushToken))}
        assert devices["android"].provider == "fcm"
        assert devices["android"].token == FCM_TOKEN
        assert devices["ios"].provider == "expo"


@pytest.mark.parametrize(
    ("platform", "token"),
    [
        ("ios", FCM_TOKEN),
        ("android", "ExpoPushToken[not-an-fcm-token]"),
        ("android", "native token with spaces"),
        ("android", "x" * 513),
    ],
)
def test_rejects_invalid_fcm_registrations(api, platform, token):
    result = api.client.post(
        ROUTE, json={"token": token, "platform": platform, "provider": "fcm"}, headers=api.headers["owner"]
    )
    assert result.status_code == 422


def test_fcm_token_can_move_on_sign_in_and_only_current_owner_can_revoke_it(api):
    token_data = {"token": FCM_TOKEN, "platform": "android"}
    registration = {**token_data, "provider": "fcm"}
    old = api.client.post(ROUTE, json=registration, headers=api.headers["owner"])
    current = api.client.post(ROUTE, json=registration, headers=api.headers["other"])
    assert old.status_code == current.status_code == 200
    assert old.json()["data"]["id"] == current.json()["data"]["id"]

    assert api.client.request("DELETE", ROUTE, json=token_data, headers=api.headers["owner"]).status_code == 200
    with api.session() as db:
        assert db.get(PushToken, current.json()["data"]["id"]).is_active

    assert api.client.request("DELETE", ROUTE, json=token_data, headers=api.headers["other"]).status_code == 200
    with api.session() as db:
        assert not db.get(PushToken, current.json()["data"]["id"]).is_active