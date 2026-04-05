from __future__ import annotations

import uuid
from datetime import datetime
from typing import Any, Optional

from sqlalchemy import (
    Boolean,
    DateTime,
    ForeignKey,
    JSON,
    String,
    func,
)
from sqlalchemy.dialects.postgresql import UUID
from sqlalchemy.orm import Mapped, mapped_column

from app.core.database import Base


class SchemaRegistry(Base):
    __tablename__ = "schema_registry"

    id: Mapped[uuid.UUID] = mapped_column(
        UUID(as_uuid=True), primary_key=True, default=uuid.uuid4
    )
    datasource_id: Mapped[Optional[uuid.UUID]] = mapped_column(
        UUID(as_uuid=True), ForeignKey("data_sources.id"), nullable=True
    )
    table_name: Mapped[str] = mapped_column(String(255), nullable=False)
    source_type: Mapped[str] = mapped_column(String(50), nullable=False)  # "table", "function", "view"
    columns: Mapped[Any] = mapped_column(JSON, nullable=False)
    # [{name, data_type, nullable, sample_value, format_pattern}]
    registered_at: Mapped[datetime] = mapped_column(
        DateTime(timezone=True), server_default=func.now(), nullable=False
    )
    updated_at: Mapped[datetime] = mapped_column(
        DateTime(timezone=True), server_default=func.now(), onupdate=func.now(), nullable=False
    )
    registered_by: Mapped[Optional[uuid.UUID]] = mapped_column(
        UUID(as_uuid=True), ForeignKey("users.id"), nullable=True
    )
    is_active: Mapped[bool] = mapped_column(Boolean, default=True, nullable=False)


class SchemaValidationLog(Base):
    __tablename__ = "schema_validation_logs"

    id: Mapped[uuid.UUID] = mapped_column(
        UUID(as_uuid=True), primary_key=True, default=uuid.uuid4
    )
    registry_id: Mapped[uuid.UUID] = mapped_column(
        UUID(as_uuid=True), ForeignKey("schema_registry.id"), nullable=False
    )
    validation_time: Mapped[datetime] = mapped_column(
        DateTime(timezone=True), server_default=func.now(), nullable=False
    )
    status: Mapped[str] = mapped_column(String(50), nullable=False)  # "passed", "warning", "failed"
    diffs: Mapped[Optional[Any]] = mapped_column(JSON, nullable=True)
    # [{column, change_type, old_value, new_value, severity}]
    # change_type: "added", "removed", "type_changed", "nullable_changed", "format_changed", "null_appeared"
    # severity: "critical", "warning", "info"
    action_taken: Mapped[Optional[str]] = mapped_column(String(100), nullable=True)
    # "none", "sync_paused", "intake_created"
    intake_file: Mapped[Optional[str]] = mapped_column(String(500), nullable=True)
