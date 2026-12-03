import re
from typing import Literal

from pydantic import BaseModel, Field, model_validator


class NotificationSettingUpdate(BaseModel):
    notify_comment: bool = True
    notify_like: bool = True
    notify_notice: bool = True
    notify_event: bool = True
    notify_council: bool = True


class PushDeviceToken(BaseModel):
    token: str = Field(min_length=1, max_length=512)
    platform: str = Field(min_length=1, max_length=30)


class PushTokenRegister(PushDeviceToken):
    provider: Literal["expo", "fcm"] = "expo"

    @model_validator(mode="after")
    def check_provider_token(self):
        if self.provider == "fcm":
            if self.platform != "android" or not re.fullmatch(r"[A-Za-z0-9:_-]{20,512}", self.token):
                raise ValueError("FCM requires a native Android registration token.")
        elif len(self.token) > 255:
            raise ValueError("Expo registration token exceeds the supported length.")
        return self
