from __future__ import annotations

from datetime import datetime

from pydantic import Field

from app.schemas.common import CamelModel


class PlayerCredentials(CamelModel):
    name: str = Field(min_length=1, max_length=20)
    pin: str = Field(pattern=r"^\d{4}$", description="Pontosan 4 számjegy")


class PlayerOut(CamelModel):
    name: str
    created_at: datetime


class VerifiedPlayerOut(CamelModel):
    name: str
    token: str
