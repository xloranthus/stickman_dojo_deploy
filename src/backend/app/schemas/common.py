"""Közös alap a sémákhoz: Pythonban snake_case, JSON-ban camelCase (mint a frontend types.ts-ben)."""
from __future__ import annotations

from pydantic import BaseModel, ConfigDict
from pydantic.alias_generators import to_camel


class CamelModel(BaseModel):
    model_config = ConfigDict(alias_generator=to_camel, populate_by_name=True)
