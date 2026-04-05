from __future__ import annotations

import uuid
from typing import Any

import httpx
from fastapi import APIRouter, Depends, HTTPException, status
from pydantic import BaseModel
from sqlalchemy.ext.asyncio import AsyncSession

from app.core.database import get_db
from app.core.security import get_current_user
from app.etl.airbyte_service import AirbyteService
from app.etl.metabase_service import MetabaseService
from app.etl.parser_service import PythonParserService

router = APIRouter()


# ---------------------------------------------------------------------------
# Schemas
# ---------------------------------------------------------------------------


class ParserCreate(BaseModel):
    name: str
    description: str | None = None
    script_content: str
    cron_expression: str | None = None
    timeout_seconds: int = 300


class ParserUpdate(BaseModel):
    name: str | None = None
    description: str | None = None
    script_content: str | None = None
    cron_expression: str | None = None
    timeout_seconds: int | None = None
    is_active: bool | None = None


class ScriptValidate(BaseModel):
    script_content: str


# ---------------------------------------------------------------------------
# Helper to serialize models
# ---------------------------------------------------------------------------


def _serialize_parser(p: Any) -> dict[str, Any]:
    return {
        "id": str(p.id),
        "name": p.name,
        "description": p.description,
        "script_content": p.script_content,
        "cron_expression": p.cron_expression,
        "is_active": p.is_active,
        "timeout_seconds": p.timeout_seconds,
        "last_run_at": p.last_run_at.isoformat() if p.last_run_at else None,
        "last_run_status": p.last_run_status,
        "last_run_duration_ms": p.last_run_duration_ms,
        "last_run_log": p.last_run_log,
        "created_by": str(p.created_by),
        "created_at": p.created_at.isoformat() if p.created_at else None,
        "updated_at": p.updated_at.isoformat() if p.updated_at else None,
    }


# ---------------------------------------------------------------------------
# Airbyte Endpoints
# ---------------------------------------------------------------------------


@router.get("/airbyte/health")
async def airbyte_health(
    current_user: dict[str, Any] = Depends(get_current_user),
) -> dict[str, Any]:
    return await AirbyteService.get_health()


@router.get("/airbyte/connections")
async def airbyte_connections(
    current_user: dict[str, Any] = Depends(get_current_user),
) -> Any:
    return await AirbyteService.list_connections()


@router.get("/airbyte/connections/{connection_id}")
async def airbyte_connection(
    connection_id: str,
    current_user: dict[str, Any] = Depends(get_current_user),
) -> dict[str, Any]:
    return await AirbyteService.get_connection(connection_id)


@router.post("/airbyte/connections/{connection_id}/sync")
async def airbyte_sync(
    connection_id: str,
    current_user: dict[str, Any] = Depends(get_current_user),
) -> dict[str, Any]:
    return await AirbyteService.trigger_sync(connection_id)


@router.get("/airbyte/connections/{connection_id}/status")
async def airbyte_sync_status(
    connection_id: str,
    current_user: dict[str, Any] = Depends(get_current_user),
) -> dict[str, Any]:
    return await AirbyteService.get_sync_status(connection_id)


@router.get("/airbyte/sources")
async def airbyte_sources(
    current_user: dict[str, Any] = Depends(get_current_user),
) -> Any:
    return await AirbyteService.list_sources()


@router.get("/airbyte/destinations")
async def airbyte_destinations(
    current_user: dict[str, Any] = Depends(get_current_user),
) -> Any:
    return await AirbyteService.list_destinations()


# ---------------------------------------------------------------------------
# Python Parser Endpoints
# ---------------------------------------------------------------------------


@router.get("/parsers")
async def list_parsers(
    db: AsyncSession = Depends(get_db),
    current_user: dict[str, Any] = Depends(get_current_user),
) -> list[dict[str, Any]]:
    parsers = await PythonParserService.list_parsers(db=db)
    return [_serialize_parser(p) for p in parsers]


@router.post("/parsers", status_code=status.HTTP_201_CREATED)
async def create_parser(
    body: ParserCreate,
    db: AsyncSession = Depends(get_db),
    current_user: dict[str, Any] = Depends(get_current_user),
) -> dict[str, Any]:
    role = current_user.get("role", "")
    if role not in ("big_data", "mis"):
        raise HTTPException(
            status_code=status.HTTP_403_FORBIDDEN,
            detail="Only big_data or mis roles can create parsers",
        )
    parser = await PythonParserService.create_parser(
        name=body.name,
        description=body.description,
        script_content=body.script_content,
        cron_expression=body.cron_expression,
        timeout_seconds=body.timeout_seconds,
        user_id=uuid.UUID(current_user["user_id"]),
        db=db,
    )
    return _serialize_parser(parser)


@router.get("/parsers/{parser_id}")
async def get_parser(
    parser_id: str,
    db: AsyncSession = Depends(get_db),
    current_user: dict[str, Any] = Depends(get_current_user),
) -> dict[str, Any]:
    parser = await PythonParserService.get_parser(uuid.UUID(parser_id), db)
    if parser is None:
        raise HTTPException(status_code=404, detail="Parser not found")
    return _serialize_parser(parser)


@router.put("/parsers/{parser_id}")
async def update_parser(
    parser_id: str,
    body: ParserUpdate,
    db: AsyncSession = Depends(get_db),
    current_user: dict[str, Any] = Depends(get_current_user),
) -> dict[str, Any]:
    updates = body.model_dump(exclude_none=True)
    parser = await PythonParserService.update_parser(uuid.UUID(parser_id), updates, db)
    if parser is None:
        raise HTTPException(status_code=404, detail="Parser not found")
    return _serialize_parser(parser)


@router.delete("/parsers/{parser_id}")
async def delete_parser(
    parser_id: str,
    db: AsyncSession = Depends(get_db),
    current_user: dict[str, Any] = Depends(get_current_user),
) -> dict[str, str]:
    success = await PythonParserService.delete_parser(uuid.UUID(parser_id), db)
    if not success:
        raise HTTPException(status_code=404, detail="Parser not found")
    return {"status": "deactivated"}


@router.post("/parsers/{parser_id}/run")
async def run_parser(
    parser_id: str,
    db: AsyncSession = Depends(get_db),
    current_user: dict[str, Any] = Depends(get_current_user),
) -> dict[str, Any]:
    result = await PythonParserService.execute_parser(uuid.UUID(parser_id), db)
    return result


@router.get("/parsers/{parser_id}/history")
async def parser_history(
    parser_id: str,
    db: AsyncSession = Depends(get_db),
    current_user: dict[str, Any] = Depends(get_current_user),
) -> list[dict[str, Any]]:
    return await PythonParserService.get_run_history(uuid.UUID(parser_id), db)


@router.post("/parsers/validate")
async def validate_parser(
    body: ScriptValidate,
    current_user: dict[str, Any] = Depends(get_current_user),
) -> dict[str, Any]:
    return await PythonParserService.validate_script(body.script_content)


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
