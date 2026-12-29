"""Workspace Pydantic v2 schemas for multi-tenant configuration."""

from datetime import datetime
from typing import Optional
from pydantic import BaseModel, ConfigDict, Field


class WorkspaceBase(BaseModel):
    """Base workspace attributes."""

    model_config = ConfigDict(str_strip_whitespace=True)

    slug: str = Field(..., min_length=2, max_length=64, description="Unique slug for the workspace")
    name: str = Field(..., min_length=2, max_length=128, description="Display name of the organization")
    industry: str = Field(..., min_length=2, max_length=128, description="Industry or domain domain")
    persona_name: str = Field(..., min_length=2, max_length=128, description="AI Bot persona name")
    tone_of_voice: str = Field(..., min_length=2, max_length=255, description="Tone of voice guideline")
    business_rules: str = Field(default="", description="Strict operational rules and policies")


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


class WorkspaceResponse(WorkspaceBase):
    """Serialized workspace output."""

    model_config = ConfigDict(from_attributes=True, str_strip_whitespace=True)

    id: int
    created_at: datetime
