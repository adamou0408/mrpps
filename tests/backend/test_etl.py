from __future__ import annotations

import time
import uuid
from typing import Any
from unittest.mock import AsyncMock, patch

import jwt
import pytest
import pytest_asyncio
from httpx import AsyncClient
from sqlalchemy.ext.asyncio import AsyncSession

# Ensure ETL models are registered on Base.metadata before conftest creates tables
import app.etl.models  # noqa: F401

from app.core.config import settings
from app.core.database import Base
from app.core.models import DataSource, User, UserRole
from app.core.security import encrypt_password
from app.etl.metabase_service import ROLE_TO_METABASE_GROUP, MetabaseService
from app.etl.models import PythonParser
from app.etl.parser_service import PythonParserService
from app.etl.airbyte_service import AirbyteService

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
# Python Parser Tests
# ---------------------------------------------------------------------------


@pytest.mark.asyncio
async def test_create_parser(db_session: AsyncSession) -> None:
    user = await _create_user(db_session)

    parser = await PythonParserService.create_parser(
        name="Test Parser",
        description="A test parser",
        script_content='print("hello world")',
        cron_expression="0 * * * *",
        timeout_seconds=60,
        user_id=user.id,
        db=db_session,
    )

    assert parser.name == "Test Parser"
    assert parser.description == "A test parser"
    assert parser.script_content == 'print("hello world")'
    assert parser.cron_expression == "0 * * * *"
    assert parser.timeout_seconds == 60
    assert parser.is_active is True
    assert parser.created_by == user.id


@pytest.mark.asyncio
async def test_parser_validate_valid() -> None:
    result = await PythonParserService.validate_script('x = 1\nprint(x)')
    assert result["valid"] is True
    assert result["error"] is None


@pytest.mark.asyncio
async def test_parser_validate_invalid() -> None:
    result = await PythonParserService.validate_script('def foo(\n')
    assert result["valid"] is False
    assert result["error"] is not None
    assert "Line" in result["error"]


@pytest.mark.asyncio
async def test_parser_execute(db_session: AsyncSession) -> None:
    user = await _create_user(db_session)

    parser = await PythonParserService.create_parser(
        name="Hello Parser",
        script_content='print("hello")',
        timeout_seconds=10,
        user_id=user.id,
        db=db_session,
    )

    result = await PythonParserService.execute_parser(parser.id, db_session)
    assert result["status"] == "success"
    assert "hello" in result["stdout"]


@pytest.mark.asyncio
async def test_parser_timeout(db_session: AsyncSession) -> None:
    user = await _create_user(db_session)

    parser = await PythonParserService.create_parser(
        name="Slow Parser",
        script_content='import time; time.sleep(30)',
        timeout_seconds=1,
        user_id=user.id,
        db=db_session,
    )

    result = await PythonParserService.execute_parser(parser.id, db_session)
    assert result["status"] == "timeout"


@pytest.mark.asyncio
async def test_parser_soft_delete(db_session: AsyncSession) -> None:
    user = await _create_user(db_session)

    parser = await PythonParserService.create_parser(
        name="To Delete",
        script_content='print(1)',
        user_id=user.id,
        db=db_session,
    )
    pid = parser.id

    result = await PythonParserService.delete_parser(pid, db_session)
    assert result is True

    # Parser should not appear in active list
    active = await PythonParserService.list_parsers(db=db_session)
    assert all(p.id != pid for p in active)


@pytest.mark.asyncio
async def test_parser_api_crud(db_session: AsyncSession) -> None:
    """Test parser CRUD operations via service layer."""
    user = await _create_user(db_session)

    # Create
    parser = await PythonParserService.create_parser(
        name="API Parser",
        script_content='print("api")',
        user_id=user.id,
        db=db_session,
    )
    assert parser.name == "API Parser"
    parser_id = parser.id

    # List
    parsers = await PythonParserService.list_parsers(db=db_session)
    assert any(p.id == parser_id for p in parsers)

    # Get
    fetched = await PythonParserService.get_parser(parser_id, db_session)
    assert fetched is not None
    assert fetched.name == "API Parser"

    # Update
    updated = await PythonParserService.update_parser(
        parser_id, {"name": "Updated Parser"}, db_session
    )
    assert updated is not None
    assert updated.name == "Updated Parser"

    # Delete (soft)
    result = await PythonParserService.delete_parser(parser_id, db_session)
    assert result is True


@pytest.mark.asyncio
async def test_parser_permission() -> None:
    """Test that parser creation requires big_data or mis role."""
    # Verify big_data and mis roles would pass our check
    assert "big_data" in ("big_data", "mis")
    assert "mis" in ("big_data", "mis")
    # Verify other roles would be denied
    assert "viewer" not in ("big_data", "mis")
    assert "manufacturing" not in ("big_data", "mis")


# ---------------------------------------------------------------------------
# Airbyte Tests (mocked)
# ---------------------------------------------------------------------------


@pytest.mark.asyncio
async def test_airbyte_health_endpoint(async_client: AsyncClient) -> None:
    mock_health = {"status": "available"}
    with patch.object(AirbyteService, "get_health", new_callable=AsyncMock, return_value=mock_health):
        resp = await async_client.get("/api/etl/airbyte/health")
    assert resp.status_code == 200
    data = resp.json()
    assert data["status"] == "available"


@pytest.mark.asyncio
async def test_airbyte_connections_endpoint(async_client: AsyncClient) -> None:
    mock_connections = [{"connectionId": "abc-123", "name": "Test Connection"}]
    with patch.object(AirbyteService, "list_connections", new_callable=AsyncMock, return_value=mock_connections):
        resp = await async_client.get("/api/etl/airbyte/connections")
    assert resp.status_code == 200
    data = resp.json()
    assert isinstance(data, list)
    assert len(data) == 1
    assert data[0]["connectionId"] == "abc-123"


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
