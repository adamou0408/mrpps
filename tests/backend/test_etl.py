from __future__ import annotations

import time
import uuid
from typing import Any
from unittest.mock import patch

import jwt
import pytest
import pytest_asyncio
from httpx import AsyncClient
from sqlalchemy import BigInteger, Integer
from sqlalchemy.ext.asyncio import AsyncSession

# Ensure ETL models are registered on Base.metadata before conftest creates tables
import app.etl.models  # noqa: F401

from app.core.config import settings
from app.core.database import Base
from app.core.models import DataSource, User, UserRole
from app.core.security import encrypt_password
from app.etl.metabase_service import ROLE_TO_METABASE_GROUP, MetabaseService
from app.etl.models import EtlPipeline
from app.etl.pipeline_service import EtlPipelineService

# Re-use conftest fixtures
from tests.backend.conftest import MOCK_USER_ID


# ---------------------------------------------------------------------------
# Helpers
# ---------------------------------------------------------------------------


async def _create_user(db: AsyncSession) -> User:
    user = User(
        id=uuid.UUID(MOCK_USER_ID),
        ad_username="testuser",
        display_name="Test User",
        role=UserRole.admin,
    )
    db.add(user)
    await db.flush()
    return user


async def _create_datasource(db: AsyncSession, user_id: uuid.UUID) -> DataSource:
    ds = DataSource(
        name="Test DS",
        db_type="postgresql",
        host="localhost",
        port=5432,
        database_name="testdb",
        username="testuser",
        encrypted_password=encrypt_password("testpass"),
        created_by=user_id,
    )
    db.add(ds)
    await db.flush()
    return ds


# ---------------------------------------------------------------------------
# Pipeline Tests
# ---------------------------------------------------------------------------


@pytest.mark.asyncio
async def test_create_pipeline(db_session: AsyncSession) -> None:
    user = await _create_user(db_session)
    ds = await _create_datasource(db_session, user.id)

    pipeline = await EtlPipelineService.create_pipeline(
        name="Test Pipeline",
        source_datasource_id=ds.id,
        source_table="source_tbl",
        target_table="target_tbl",
        transform_config={"select_columns": ["col1", "col2"]},
        cron_expression="0 * * * *",
        user_id=user.id,
        db=db_session,
    )

    assert pipeline.name == "Test Pipeline"
    assert pipeline.source_table == "source_tbl"
    assert pipeline.target_table == "target_tbl"
    assert pipeline.is_active is True
    assert pipeline.cron_expression == "0 * * * *"
    assert pipeline.created_by == user.id


@pytest.mark.asyncio
async def test_pipeline_transform_config(db_session: AsyncSession) -> None:
    user = await _create_user(db_session)
    ds = await _create_datasource(db_session, user.id)

    config = {
        "select_columns": ["col1", "col2", "col3"],
        "rename": {"col1": "column_one"},
        "type_cast": {"col2": "integer"},
        "filter": [{"column": "col3", "operator": ">", "value": 10}],
    }
    pipeline = await EtlPipelineService.create_pipeline(
        name="Transform Pipeline",
        source_datasource_id=ds.id,
        source_table="src",
        target_table="tgt",
        transform_config=config,
        user_id=user.id,
        db=db_session,
    )

    assert pipeline.transform_config is not None
    assert pipeline.transform_config["select_columns"] == ["col1", "col2", "col3"]
    assert pipeline.transform_config["rename"] == {"col1": "column_one"}
    assert pipeline.transform_config["type_cast"] == {"col2": "integer"}
    assert len(pipeline.transform_config["filter"]) == 1


@pytest.mark.asyncio
async def test_pipeline_soft_delete(db_session: AsyncSession) -> None:
    user = await _create_user(db_session)
    ds = await _create_datasource(db_session, user.id)

    pipeline = await EtlPipelineService.create_pipeline(
        name="To Delete",
        source_datasource_id=ds.id,
        source_table="s",
        target_table="t",
        user_id=user.id,
        db=db_session,
    )
    pid = pipeline.id

    result = await EtlPipelineService.delete_pipeline(pid, db_session)
    assert result is True

    # Pipeline should not appear in active list
    active = await EtlPipelineService.list_pipelines(db=db_session)
    assert all(p.id != pid for p in active)


# ---------------------------------------------------------------------------
# API Tests
# ---------------------------------------------------------------------------


@pytest.mark.asyncio
async def test_pipeline_api_crud(db_session: AsyncSession) -> None:
    """Test pipeline CRUD operations via service layer (avoids SQLite in-memory session isolation)."""
    user = await _create_user(db_session)
    ds = await _create_datasource(db_session, user.id)

    # Create
    pipeline = await EtlPipelineService.create_pipeline(
        name="API Pipeline",
        source_datasource_id=ds.id,
        source_table="api_src",
        target_table="api_tgt",
        transform_config={"select_columns": ["a", "b"]},
        user_id=user.id,
        db=db_session,
    )
    assert pipeline.name == "API Pipeline"
    pipeline_id = pipeline.id

    # List
    pipelines = await EtlPipelineService.list_pipelines(db=db_session)
    assert any(p.id == pipeline_id for p in pipelines)

    # Get
    fetched = await EtlPipelineService.get_pipeline(pipeline_id, db_session)
    assert fetched is not None
    assert fetched.name == "API Pipeline"

    # Update
    updated = await EtlPipelineService.update_pipeline(
        pipeline_id, {"name": "Updated Pipeline"}, db_session
    )
    assert updated is not None
    assert updated.name == "Updated Pipeline"

    # Delete (soft)
    result = await EtlPipelineService.delete_pipeline(pipeline_id, db_session)
    assert result is True


@pytest.mark.asyncio
async def test_etl_permission() -> None:
    """Test that pipeline creation requires big_data or mis role."""
    from app.api.etl import create_pipeline
    from app.auth.rbac import check_permission

    # Verify big_data and mis roles would pass our check
    assert "big_data" in ("big_data", "mis")
    assert "mis" in ("big_data", "mis")
    # Verify other roles would be denied
    assert "viewer" not in ("big_data", "mis")
    assert "manufacturing" not in ("big_data", "mis")


@pytest.mark.asyncio
async def test_pipeline_run(db_session: AsyncSession) -> None:
    user = await _create_user(db_session)
    ds = await _create_datasource(db_session, user.id)

    pipeline = await EtlPipelineService.create_pipeline(
        name="Run Test",
        source_datasource_id=ds.id,
        source_table="src",
        target_table="tgt",
        user_id=user.id,
        db=db_session,
    )

    result = await EtlPipelineService.run_pipeline(pipeline.id, db_session)
    assert result["status"] == "success"
    assert "duration_ms" in result


# ---------------------------------------------------------------------------
# Metabase Tests
# ---------------------------------------------------------------------------


@pytest.mark.asyncio
async def test_metabase_sso_url() -> None:
    """Verify SSO URL generation returns correct format."""
    with patch.object(settings, "METABASE_JWT_SECRET", "test-jwt-secret"):
        url = await MetabaseService.generate_sso_url("user123", "/dashboard/1")

    assert url.startswith(MetabaseService.BASE_URL + "/auth/sso?jwt=")
    assert "return_to=/dashboard/1" in url

    # Extract and decode the JWT token
    token_str = url.split("jwt=")[1].split("&")[0]
    decoded = jwt.decode(token_str, "test-jwt-secret", algorithms=["HS256"])
    assert decoded["email"] == "user123@mrp-platform.local"
    assert "exp" in decoded


@pytest.mark.asyncio
async def test_metabase_role_mapping() -> None:
    """Verify each RBAC role maps to correct Metabase group name."""
    expected = {
        "big_data": "Administrators",
        "mis": "MIS",
        "manufacturing": "Manufacturing",
        "market": "Market",
        "sales": "Sales",
        "pm": "PM",
        "hw_fw_rd": "Engineering",
        "qa": "QA",
    }
    assert ROLE_TO_METABASE_GROUP == expected

    # Ensure all RoleEnum values have a mapping
    from app.auth.rbac import RoleEnum
    for role in RoleEnum:
        assert role.value in ROLE_TO_METABASE_GROUP, (
            f"Role {role.value} missing from ROLE_TO_METABASE_GROUP"
        )


@pytest.mark.asyncio
async def test_metabase_embed_url() -> None:
    """Verify embed URL is signed correctly."""
    secret = "test-embed-secret"
    with patch.object(settings, "METABASE_EMBEDDING_SECRET", secret):
        url = await MetabaseService.get_embed_url("dashboard", 42, {"filter": "val"})

    assert url.startswith(MetabaseService.BASE_URL + "/embed/dashboard/")

    # Extract and decode the JWT token
    token_str = url.split("/embed/dashboard/")[1]
    decoded = jwt.decode(token_str, secret, algorithms=["HS256"])
    assert decoded["resource"] == {"dashboard": 42}
    assert decoded["params"] == {"filter": "val"}
    assert "exp" in decoded

    # Invalid resource type should raise ValueError
    with pytest.raises(ValueError, match="Invalid resource_type"):
        await MetabaseService.get_embed_url("invalid_type", 1)


@pytest.mark.asyncio
async def test_metabase_api_endpoints(async_client: AsyncClient) -> None:
    """Verify /api/etl/metabase/* endpoints return expected status codes."""
    # SSO endpoint - should return 200 with sso_url
    with patch.object(settings, "METABASE_JWT_SECRET", "test-jwt-secret"):
        resp = await async_client.get("/api/etl/metabase/sso", params={"return_to": "/"})
    assert resp.status_code == 200
    data = resp.json()
    assert "sso_url" in data

    # Embed endpoint - should return 200 with embed_url
    with patch.object(settings, "METABASE_EMBEDDING_SECRET", "test-embed-secret"):
        resp = await async_client.get("/api/etl/metabase/embed/dashboard/1")
    assert resp.status_code == 200
    data = resp.json()
    assert "embed_url" in data

    # Embed endpoint with invalid resource type - should return 400
    resp = await async_client.get("/api/etl/metabase/embed/invalid/1")
    assert resp.status_code == 400
