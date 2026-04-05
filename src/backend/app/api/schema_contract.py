from __future__ import annotations

import uuid
from typing import Any, Optional

from fastapi import APIRouter, Depends, HTTPException, status
from pydantic import BaseModel
from sqlalchemy.ext.asyncio import AsyncSession

from app.core.database import get_db
from app.core.security import get_current_user
from app.schema_contract.service import SchemaContractService

router = APIRouter()


# ---------------------------------------------------------------------------
# Pydantic Schemas
# ---------------------------------------------------------------------------


class ColumnSchema(BaseModel):
    name: str
    data_type: str
    nullable: bool = True
    sample_value: str | None = None
    format_pattern: str | None = None


class RegisterSchemaRequest(BaseModel):
    datasource_id: str | None = None
    table_name: str
    source_type: str = "table"
    columns: list[ColumnSchema]


class AutoRegisterRequest(BaseModel):
    datasource_id: str
    table_name: str


class UpdateSchemaRequest(BaseModel):
    columns: list[ColumnSchema]


class ValidateRequest(BaseModel):
    actual_columns: list[ColumnSchema]
    actual_data_sample: list[dict[str, Any]] | None = None


# ---------------------------------------------------------------------------
# Helpers
# ---------------------------------------------------------------------------


def _serialize_registry(r: Any) -> dict[str, Any]:
    return {
        "id": str(r.id),
        "datasource_id": str(r.datasource_id) if r.datasource_id else None,
        "table_name": r.table_name,
        "source_type": r.source_type,
        "columns": r.columns,
        "registered_at": r.registered_at.isoformat() if r.registered_at else None,
        "updated_at": r.updated_at.isoformat() if r.updated_at else None,
        "registered_by": str(r.registered_by) if r.registered_by else None,
        "is_active": r.is_active,
    }


def _serialize_validation_log(log: Any) -> dict[str, Any]:
    return {
        "id": str(log.id),
        "registry_id": str(log.registry_id),
        "validation_time": log.validation_time.isoformat() if log.validation_time else None,
        "status": log.status,
        "diffs": log.diffs,
        "action_taken": log.action_taken,
        "intake_file": log.intake_file,
    }


# ---------------------------------------------------------------------------
# Registry Endpoints
# ---------------------------------------------------------------------------


@router.get("/registry")
async def list_registry(
    datasource_id: str | None = None,
    table_name: str | None = None,
    db: AsyncSession = Depends(get_db),
    current_user: dict[str, Any] = Depends(get_current_user),
) -> list[dict[str, Any]]:
    ds_id = uuid.UUID(datasource_id) if datasource_id else None
    entries = await SchemaContractService.get_registry(
        datasource_id=ds_id, table_name=table_name, db=db
    )
    return [_serialize_registry(e) for e in entries]


@router.post("/registry", status_code=status.HTTP_201_CREATED)
async def register_schema(
    body: RegisterSchemaRequest,
    db: AsyncSession = Depends(get_db),
    current_user: dict[str, Any] = Depends(get_current_user),
) -> dict[str, Any]:
    role = current_user.get("role", "")
    if role not in ("big_data", "db_management", "mis", "admin"):
        raise HTTPException(
            status_code=status.HTTP_403_FORBIDDEN,
            detail="Insufficient permissions to register schema",
        )
    ds_id = uuid.UUID(body.datasource_id) if body.datasource_id else None
    user_id = uuid.UUID(current_user["user_id"]) if current_user.get("user_id") else None
    registry = await SchemaContractService.register_schema(
        datasource_id=ds_id,
        table_name=body.table_name,
        source_type=body.source_type,
        columns=[c.model_dump() for c in body.columns],
        user_id=user_id,
        db=db,
    )
    return _serialize_registry(registry)


@router.post("/registry/auto-register", status_code=status.HTTP_201_CREATED)
async def auto_register_schema(
    body: AutoRegisterRequest,
    db: AsyncSession = Depends(get_db),
    current_user: dict[str, Any] = Depends(get_current_user),
) -> dict[str, Any]:
    role = current_user.get("role", "")
    if role not in ("big_data", "db_management", "mis", "admin"):
        raise HTTPException(
            status_code=status.HTTP_403_FORBIDDEN,
            detail="Insufficient permissions to auto-register schema",
        )
    # In a real implementation, we would look up the connector from datasource_id
    raise HTTPException(
        status_code=status.HTTP_501_NOT_IMPLEMENTED,
        detail="Auto-register requires a live connector; use POST /registry for manual registration",
    )


@router.get("/registry/{registry_id}")
async def get_registry(
    registry_id: str,
    db: AsyncSession = Depends(get_db),
    current_user: dict[str, Any] = Depends(get_current_user),
) -> dict[str, Any]:
    entry = await SchemaContractService.get_registry_by_id(uuid.UUID(registry_id), db)
    if entry is None:
        raise HTTPException(status_code=404, detail="Registry entry not found")
    return _serialize_registry(entry)


@router.put("/registry/{registry_id}")
async def update_registry(
    registry_id: str,
    body: UpdateSchemaRequest,
    db: AsyncSession = Depends(get_db),
    current_user: dict[str, Any] = Depends(get_current_user),
) -> dict[str, Any]:
    role = current_user.get("role", "")
    if role not in ("big_data", "db_management", "mis", "admin"):
        raise HTTPException(
            status_code=status.HTTP_403_FORBIDDEN,
            detail="Insufficient permissions to update schema",
        )
    entry = await SchemaContractService.update_registry(
        uuid.UUID(registry_id), [c.model_dump() for c in body.columns], db
    )
    if entry is None:
        raise HTTPException(status_code=404, detail="Registry entry not found")
    return _serialize_registry(entry)


@router.delete("/registry/{registry_id}")
async def deactivate_registry(
    registry_id: str,
    db: AsyncSession = Depends(get_db),
    current_user: dict[str, Any] = Depends(get_current_user),
) -> dict[str, str]:
    role = current_user.get("role", "")
    if role not in ("big_data", "db_management", "mis", "admin"):
        raise HTTPException(
            status_code=status.HTTP_403_FORBIDDEN,
            detail="Insufficient permissions to deactivate schema",
        )
    entry = await SchemaContractService.get_registry_by_id(uuid.UUID(registry_id), db)
    if entry is None:
        raise HTTPException(status_code=404, detail="Registry entry not found")
    entry.is_active = False
    await db.flush()
    return {"status": "deactivated"}


# ---------------------------------------------------------------------------
# Validation Endpoints
# ---------------------------------------------------------------------------


@router.post("/validate/{registry_id}")
async def validate_schema(
    registry_id: str,
    body: ValidateRequest,
    db: AsyncSession = Depends(get_db),
    current_user: dict[str, Any] = Depends(get_current_user),
) -> dict[str, Any]:
    try:
        log = await SchemaContractService.validate(
            registry_id=uuid.UUID(registry_id),
            actual_columns=[c.model_dump() for c in body.actual_columns],
            actual_data_sample=body.actual_data_sample,
            db=db,
        )
    except ValueError as e:
        raise HTTPException(status_code=404, detail=str(e))
    return _serialize_validation_log(log)


@router.get("/validation-history")
async def list_validation_history(
    registry_id: str | None = None,
    status: str | None = None,
    limit: int = 50,
    db: AsyncSession = Depends(get_db),
    current_user: dict[str, Any] = Depends(get_current_user),
) -> list[dict[str, Any]]:
    reg_id = uuid.UUID(registry_id) if registry_id else None
    logs = await SchemaContractService.get_validation_history(
        registry_id=reg_id, status=status, db=db, limit=limit
    )
    return [_serialize_validation_log(log) for log in logs]


@router.get("/validation-history/{log_id}")
async def get_validation_log(
    log_id: str,
    db: AsyncSession = Depends(get_db),
    current_user: dict[str, Any] = Depends(get_current_user),
) -> dict[str, Any]:
    from sqlalchemy import select
    from app.schema_contract.models import SchemaValidationLog

    stmt = select(SchemaValidationLog).where(SchemaValidationLog.id == uuid.UUID(log_id))
    result = await db.execute(stmt)
    log = result.scalar_one_or_none()
    if log is None:
        raise HTTPException(status_code=404, detail="Validation log not found")
    return _serialize_validation_log(log)


# ---------------------------------------------------------------------------
# Action Endpoints
# ---------------------------------------------------------------------------


@router.post("/registry/{registry_id}/accept-changes")
async def accept_changes(
    registry_id: str,
    db: AsyncSession = Depends(get_db),
    current_user: dict[str, Any] = Depends(get_current_user),
) -> dict[str, Any]:
    role = current_user.get("role", "")
    if role not in ("big_data", "db_management", "mis", "admin"):
        raise HTTPException(
            status_code=status.HTTP_403_FORBIDDEN,
            detail="Insufficient permissions to accept changes",
        )
    registry = await SchemaContractService.accept_changes(uuid.UUID(registry_id), db)
    if registry is None:
        raise HTTPException(status_code=404, detail="No pending changes to accept")
    return _serialize_registry(registry)


@router.get("/alerts")
async def get_active_alerts(
    db: AsyncSession = Depends(get_db),
    current_user: dict[str, Any] = Depends(get_current_user),
) -> list[dict[str, Any]]:
    alerts = await SchemaContractService.get_active_alerts(db)
    return [_serialize_validation_log(a) for a in alerts]
