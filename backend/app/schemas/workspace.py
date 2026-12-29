"""Workspace Pydantic v2 schemas for multi-tenant configuration."""

import re
from datetime import datetime
from typing import Optional
from pydantic import BaseModel, ConfigDict, Field, field_validator


_SLUG_PATTERN = re.compile(r"^[a-z0-9]+(?:-[a-z0-9]+)*$")


class WorkspaceBase(BaseModel):
    """Base workspace attributes."""

    model_config = ConfigDict(str_strip_whitespace=True)

    slug: str = Field(..., min_length=2, max_length=64, description="Unique slug for the workspace")
    name: str = Field(..., min_length=2, max_length=128, description="Display name of the organization")
    industry: str = Field(..., min_length=2, max_length=128, description="Industry or domain domain")
    persona_name: str = Field(..., min_length=2, max_length=128, description="AI Bot persona name")
    tone_of_voice: str = Field(..., min_length=2, max_length=255, description="Tone of voice guideline")
    business_rules: str = Field(default="", description="Strict operational rules and policies")

    @field_validator("slug")
    @classmethod
    def validate_slug(cls, v: str) -> str:
        cleaned = (v or "").strip().lower()
        if len(cleaned) < 2 or not _SLUG_PATTERN.match(cleaned):
            raise ValueError(
                "Mã slug không hợp lệ. Chỉ dùng chữ thường, số và dấu gạch ngang (không chỉ chứa dấu cách hoặc gạch ngang)."
            )
        return cleaned

    @field_validator("name", "industry", "persona_name", "tone_of_voice")
    @classmethod
    def validate_non_blank(cls, v: str) -> str:
        cleaned = (v or "").strip()
        if len(cleaned) < 2:
            raise ValueError("Trường này không được để trống hoặc chỉ chứa dấu cách.")
        return cleaned


class WorkspaceCreate(WorkspaceBase):
    """Payload to create a new workspace."""
    pass


class WorkspaceUpdate(BaseModel):
    """Payload to update an existing workspace."""

    model_config = ConfigDict(str_strip_whitespace=True)

    name: Optional[str] = Field(default=None, min_length=2, max_length=128)
    industry: Optional[str] = Field(default=None, min_length=2, max_length=128)
    persona_name: Optional[str] = Field(default=None, min_length=2, max_length=128)
    tone_of_voice: Optional[str] = Field(default=None, min_length=2, max_length=255)
    business_rules: Optional[str] = None

    @field_validator("name", "industry", "persona_name", "tone_of_voice")
    @classmethod
    def validate_optional_non_blank(cls, v: Optional[str]) -> Optional[str]:
        if v is None:
            return None
        cleaned = v.strip()
        if len(cleaned) < 2:
            raise ValueError("Trường này không được để trống hoặc chỉ chứa dấu cách.")
        return cleaned


class WorkspaceResponse(WorkspaceBase):
    """Serialized workspace output."""

    model_config = ConfigDict(from_attributes=True, str_strip_whitespace=True)

    id: int
    created_at: datetime
