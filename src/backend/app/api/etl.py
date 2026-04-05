from __future__ import annotations

import uuid
from typing import Any

import httpx
from fastapi import APIRouter, Depends, HTTPException, status
from pydantic import BaseModel
from sqlalchemy.ext.asyncio import AsyncSession

from app.auth.rbac import check_permission, require_permission
from app.core.database import get_db
from app.core.security import get_current_user
from app.etl.metabase_service import MetabaseService
from app.etl.pipeline_service import EtlPipelineService

router = APIRouter()


# ---------------------------------------------------------------------------
# Schemas
# ---------------------------------------------------------------------------


class PipelineCreate(BaseModel):
    name: str
    source_datasource_id: str
    source_table: str
    target_table: str
    transform_config: dict[str, Any] | None = None
    cron_expression: str | None = None


class PipelineUpdate(BaseModel):
    name: str | None = None
    description: str | None = None
    source_table: str | None = None
    target_table: str | None = None
    transform_config: dict[str, Any] | None = None
    cron_expression: str | None = None
    is_active: bool | None = None


# ---------------------------------------------------------------------------
# Helper to serialize models
# ---------------------------------------------------------------------------


def _serialize_pipeline(p: Any) -> dict[str, Any]:
    return {
        "id": str(p.id),
        "name": p.name,
        "description": p.description,
        "source_datasource_id": str(p.source_datasource_id),
        "source_table": p.source_table,
        "target_table": p.target_table,
        "transform_config": p.transform_config,
        "cron_expression": p.cron_expression,
        "is_active": p.is_active,
        "last_run_at": p.last_run_at.isoformat() if p.last_run_at else None,
        "last_run_status": p.last_run_status,
        "last_run_duration_ms": p.last_run_duration_ms,
        "last_run_rows": p.last_run_rows,
        "created_by": str(p.created_by),
        "created_at": p.created_at.isoformat() if p.created_at else None,
        "updated_at": p.updated_at.isoformat() if p.updated_at else None,
    }


# ---------------------------------------------------------------------------
# Pipeline Endpoints
# ---------------------------------------------------------------------------


@router.get("/pipelines")
async def list_pipelines(
    db: AsyncSession = Depends(get_db),
    current_user: dict[str, Any] = Depends(get_current_user),
) -> list[dict[str, Any]]:
    pipelines = await EtlPipelineService.list_pipelines(db=db)
    return [_serialize_pipeline(p) for p in pipelines]


@router.post("/pipelines", status_code=status.HTTP_201_CREATED)
async def create_pipeline(
    body: PipelineCreate,
    db: AsyncSession = Depends(get_db),
    current_user: dict[str, Any] = Depends(get_current_user),
) -> dict[str, Any]:
    role = current_user.get("role", "")
    if role not in ("big_data", "mis"):
        raise HTTPException(
            status_code=status.HTTP_403_FORBIDDEN,
            detail="Only big_data or mis roles can create pipelines",
        )
    pipeline = await EtlPipelineService.create_pipeline(
        name=body.name,
        source_datasource_id=uuid.UUID(body.source_datasource_id),
        source_table=body.source_table,
        target_table=body.target_table,
        transform_config=body.transform_config,
        cron_expression=body.cron_expression,
        user_id=uuid.UUID(current_user["user_id"]),
        db=db,
    )
    return _serialize_pipeline(pipeline)


@router.get("/pipelines/{pipeline_id}")
async def get_pipeline(
    pipeline_id: str,
    db: AsyncSession = Depends(get_db),
    current_user: dict[str, Any] = Depends(get_current_user),
) -> dict[str, Any]:
    pipeline = await EtlPipelineService.get_pipeline(uuid.UUID(pipeline_id), db)
    if pipeline is None:
        raise HTTPException(status_code=404, detail="Pipeline not found")
    return _serialize_pipeline(pipeline)


@router.put("/pipelines/{pipeline_id}")
async def update_pipeline(
    pipeline_id: str,
    body: PipelineUpdate,
    db: AsyncSession = Depends(get_db),
    current_user: dict[str, Any] = Depends(get_current_user),
) -> dict[str, Any]:
    updates = body.model_dump(exclude_none=True)
    pipeline = await EtlPipelineService.update_pipeline(uuid.UUID(pipeline_id), updates, db)
    if pipeline is None:
        raise HTTPException(status_code=404, detail="Pipeline not found")
    return _serialize_pipeline(pipeline)


@router.delete("/pipelines/{pipeline_id}")
async def delete_pipeline(
    pipeline_id: str,
    db: AsyncSession = Depends(get_db),
    current_user: dict[str, Any] = Depends(get_current_user),
) -> dict[str, str]:
    success = await EtlPipelineService.delete_pipeline(uuid.UUID(pipeline_id), db)
    if not success:
        raise HTTPException(status_code=404, detail="Pipeline not found")
    return {"status": "deactivated"}


@router.post("/pipelines/{pipeline_id}/run")
async def run_pipeline(
    pipeline_id: str,
    db: AsyncSession = Depends(get_db),
    current_user: dict[str, Any] = Depends(get_current_user),
) -> dict[str, Any]:
    result = await EtlPipelineService.run_pipeline(uuid.UUID(pipeline_id), db)
    return result


@router.get("/pipelines/{pipeline_id}/history")
async def pipeline_history(
    pipeline_id: str,
    db: AsyncSession = Depends(get_db),
    current_user: dict[str, Any] = Depends(get_current_user),
) -> list[dict[str, Any]]:
    return await EtlPipelineService.get_run_history(uuid.UUID(pipeline_id), db)


# ---------------------------------------------------------------------------
# Metabase Endpoints
# ---------------------------------------------------------------------------


@router.get("/metabase/sso")
async def metabase_sso(
    return_to: str = "/",
    current_user: dict[str, Any] = Depends(get_current_user),
) -> dict[str, str]:
    """Redirect user to Metabase with SSO login."""
    url = await MetabaseService.generate_sso_url(current_user["user_id"], return_to)
    return {"sso_url": url}


@router.post("/metabase/sync-user")
async def sync_metabase_user(
    current_user: dict[str, Any] = Depends(get_current_user),
    db: AsyncSession = Depends(get_db),
) -> dict[str, Any]:
    """Sync current user to Metabase (create/update + group assignment)."""
    result = await MetabaseService.sync_user(
        ad_username=current_user.get("sub", ""),
        display_name=current_user.get("display_name", current_user.get("sub", "")),
        role=current_user.get("role", ""),
    )
    return result


@router.post("/metabase/sync-permissions")
async def sync_metabase_permissions(
    current_user: dict[str, Any] = Depends(get_current_user),
    db: AsyncSession = Depends(get_db),
) -> dict[str, Any]:
    """Sync all RBAC permissions to Metabase groups (admin only)."""
    role = current_user.get("role", "")
    if role not in ("big_data", "mis"):
        raise HTTPException(
            status_code=status.HTTP_403_FORBIDDEN,
            detail="Only big_data or mis roles can sync permissions",
        )
    result = await MetabaseService.sync_permissions(db)
    return result


@router.get("/metabase/embed/{resource_type}/{resource_id}")
async def get_embed_url(
    resource_type: str,
    resource_id: int,
    current_user: dict[str, Any] = Depends(get_current_user),
) -> dict[str, str]:
    """Get signed embed URL for a Metabase question or dashboard."""
    try:
        url = await MetabaseService.get_embed_url(resource_type, resource_id)
    except ValueError as e:
        raise HTTPException(status_code=400, detail=str(e))
    return {"embed_url": url}


@router.get("/metabase/dashboards")
async def list_metabase_dashboards(
    current_user: dict[str, Any] = Depends(get_current_user),
) -> dict[str, Any]:
    """List Metabase dashboards visible to user."""
    try:
        token = await MetabaseService.get_admin_token()
        dashboards = await MetabaseService.list_dashboards(token)
        return {"dashboards": dashboards}
    except httpx.HTTPError as e:
        raise HTTPException(status_code=502, detail=f"Metabase error: {e}")


@router.get("/metabase/questions")
async def list_metabase_questions(
    current_user: dict[str, Any] = Depends(get_current_user),
) -> dict[str, Any]:
    """List Metabase saved questions visible to user."""
    try:
        token = await MetabaseService.get_admin_token()
        questions = await MetabaseService.list_questions(token)
        return {"questions": questions}
    except httpx.HTTPError as e:
        raise HTTPException(status_code=502, detail=f"Metabase error: {e}")
