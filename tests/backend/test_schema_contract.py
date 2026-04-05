from __future__ import annotations

import uuid
from typing import Any

import pytest
import pytest_asyncio
from httpx import AsyncClient
from sqlalchemy.ext.asyncio import AsyncSession

from app.schema_contract.models import SchemaRegistry, SchemaValidationLog
from app.schema_contract.service import SchemaContractService


# ---------------------------------------------------------------------------
# Helpers
# ---------------------------------------------------------------------------

SAMPLE_COLUMNS = [
    {"name": "id", "data_type": "integer", "nullable": False, "sample_value": "1", "format_pattern": None},
    {"name": "name", "data_type": "varchar", "nullable": False, "sample_value": "test", "format_pattern": None},
    {"name": "created_at", "data_type": "timestamp", "nullable": True, "sample_value": "2024-01-01", "format_pattern": "YYYY-MM-DD"},
]


async def _create_registry(db: AsyncSession) -> SchemaRegistry:
    return await SchemaContractService.register_schema(
        datasource_id=None,
        table_name="test_table",
        source_type="table",
        columns=SAMPLE_COLUMNS,
        user_id=None,
        db=db,
    )


# ---------------------------------------------------------------------------
# Service-level tests
# ---------------------------------------------------------------------------


@pytest.mark.asyncio
async def test_register_schema(db_session: AsyncSession) -> None:
    registry = await _create_registry(db_session)
    assert registry.id is not None
    assert registry.table_name == "test_table"
    assert registry.source_type == "table"
    assert len(registry.columns) == 3
    assert registry.is_active is True


@pytest.mark.asyncio
async def test_validate_passed(db_session: AsyncSession) -> None:
    registry = await _create_registry(db_session)
    log = await SchemaContractService.validate(
        registry_id=registry.id,
        actual_columns=SAMPLE_COLUMNS,
        db=db_session,
    )
    assert log.status == "passed"
    assert log.diffs is None
    assert log.action_taken == "none"


@pytest.mark.asyncio
async def test_validate_column_removed(db_session: AsyncSession) -> None:
    registry = await _create_registry(db_session)
    # Remove "name" column
    actual = [c for c in SAMPLE_COLUMNS if c["name"] != "name"]
    log = await SchemaContractService.validate(
        registry_id=registry.id,
        actual_columns=actual,
        db=db_session,
    )
    assert log.status == "failed"
    removed_diffs = [d for d in log.diffs if d["change_type"] == "removed"]
    assert len(removed_diffs) == 1
    assert removed_diffs[0]["column"] == "name"
    assert removed_diffs[0]["severity"] == "critical"


@pytest.mark.asyncio
async def test_validate_column_added(db_session: AsyncSession) -> None:
    registry = await _create_registry(db_session)
    actual = SAMPLE_COLUMNS + [
        {"name": "new_col", "data_type": "varchar", "nullable": True}
    ]
    log = await SchemaContractService.validate(
        registry_id=registry.id,
        actual_columns=actual,
        db=db_session,
    )
    assert log.status == "warning"
    added_diffs = [d for d in log.diffs if d["change_type"] == "added"]
    assert len(added_diffs) == 1
    assert added_diffs[0]["column"] == "new_col"
    assert added_diffs[0]["severity"] == "warning"


@pytest.mark.asyncio
async def test_validate_type_changed(db_session: AsyncSession) -> None:
    registry = await _create_registry(db_session)
    actual = [
        {**c, "data_type": "bigint"} if c["name"] == "id" else c
        for c in SAMPLE_COLUMNS
    ]
    log = await SchemaContractService.validate(
        registry_id=registry.id,
        actual_columns=actual,
        db=db_session,
    )
    assert log.status == "failed"
    type_diffs = [d for d in log.diffs if d["change_type"] == "type_changed"]
    assert len(type_diffs) == 1
    assert type_diffs[0]["column"] == "id"
    assert type_diffs[0]["old_value"] == "integer"
    assert type_diffs[0]["new_value"] == "bigint"
    assert type_diffs[0]["severity"] == "critical"


@pytest.mark.asyncio
async def test_validate_nullable_changed(db_session: AsyncSession) -> None:
    registry = await _create_registry(db_session)
    actual = [
        {**c, "nullable": True} if c["name"] == "name" else c
        for c in SAMPLE_COLUMNS
    ]
    log = await SchemaContractService.validate(
        registry_id=registry.id,
        actual_columns=actual,
        db=db_session,
    )
    assert log.status == "warning"
    nullable_diffs = [d for d in log.diffs if d["change_type"] == "nullable_changed"]
    assert len(nullable_diffs) == 1
    assert nullable_diffs[0]["column"] == "name"
    assert nullable_diffs[0]["severity"] == "warning"


@pytest.mark.asyncio
async def test_accept_changes(db_session: AsyncSession) -> None:
    registry = await _create_registry(db_session)
    # Create a failure by removing a column
    actual = [c for c in SAMPLE_COLUMNS if c["name"] != "name"]
    log = await SchemaContractService.validate(
        registry_id=registry.id,
        actual_columns=actual,
        db=db_session,
    )
    assert log.status == "failed"

    # Accept changes
    updated = await SchemaContractService.accept_changes(registry.id, db_session)
    assert updated is not None
    col_names = [c["name"] for c in updated.columns]
    assert "name" not in col_names
    assert "id" in col_names
    assert "created_at" in col_names


@pytest.mark.asyncio
async def test_get_active_alerts(db_session: AsyncSession) -> None:
    registry = await _create_registry(db_session)
    # Create a failure
    actual = [c for c in SAMPLE_COLUMNS if c["name"] != "name"]
    await SchemaContractService.validate(
        registry_id=registry.id,
        actual_columns=actual,
        db=db_session,
    )
    alerts = await SchemaContractService.get_active_alerts(db_session)
    assert len(alerts) >= 1
    assert alerts[0].status == "failed"


@pytest.mark.asyncio
async def test_auto_intake_created(db_session: AsyncSession) -> None:
    registry = await _create_registry(db_session)
    actual = [c for c in SAMPLE_COLUMNS if c["name"] != "name"]
    log = await SchemaContractService.validate(
        registry_id=registry.id,
        actual_columns=actual,
        db=db_session,
    )
    assert log.status == "failed"
    assert log.action_taken == "sync_paused"
    assert log.intake_file is not None
    assert "auto-schema-change" in log.intake_file
    assert "test_table" in log.intake_file


@pytest.mark.asyncio
async def test_validation_history(db_session: AsyncSession) -> None:
    registry = await _create_registry(db_session)
    # Run multiple validations
    await SchemaContractService.validate(
        registry_id=registry.id,
        actual_columns=SAMPLE_COLUMNS,
        db=db_session,
    )
    actual_with_extra = SAMPLE_COLUMNS + [
        {"name": "extra", "data_type": "text", "nullable": True}
    ]
    await SchemaContractService.validate(
        registry_id=registry.id,
        actual_columns=actual_with_extra,
        db=db_session,
    )
    history = await SchemaContractService.get_validation_history(
        registry_id=registry.id, db=db_session
    )
    assert len(history) == 2


# ---------------------------------------------------------------------------
# API-level tests
# ---------------------------------------------------------------------------


@pytest.mark.asyncio
async def test_api_registry_crud(async_client: AsyncClient) -> None:
    # Create
    resp = await async_client.post(
        "/api/schema-contract/registry",
        json={
            "table_name": "api_table",
            "source_type": "table",
            "columns": [
                {"name": "col1", "data_type": "int", "nullable": False},
                {"name": "col2", "data_type": "varchar", "nullable": True},
            ],
        },
    )
    assert resp.status_code == 201
    data = resp.json()
    assert data["table_name"] == "api_table"
    registry_id = data["id"]

    # Get by ID
    resp = await async_client.get(f"/api/schema-contract/registry/{registry_id}")
    assert resp.status_code == 200
    assert resp.json()["id"] == registry_id

    # List
    resp = await async_client.get("/api/schema-contract/registry")
    assert resp.status_code == 200
    assert len(resp.json()) >= 1

    # Update
    resp = await async_client.put(
        f"/api/schema-contract/registry/{registry_id}",
        json={
            "columns": [
                {"name": "col1", "data_type": "bigint", "nullable": False},
                {"name": "col2", "data_type": "varchar", "nullable": True},
                {"name": "col3", "data_type": "text", "nullable": True},
            ],
        },
    )
    assert resp.status_code == 200
    assert len(resp.json()["columns"]) == 3

    # Delete (deactivate)
    resp = await async_client.delete(f"/api/schema-contract/registry/{registry_id}")
    assert resp.status_code == 200
    assert resp.json()["status"] == "deactivated"


@pytest.mark.asyncio
async def test_api_validate_endpoint(async_client: AsyncClient) -> None:
    # Create registry
    resp = await async_client.post(
        "/api/schema-contract/registry",
        json={
            "table_name": "validate_table",
            "source_type": "table",
            "columns": [
                {"name": "id", "data_type": "integer", "nullable": False},
                {"name": "value", "data_type": "varchar", "nullable": True},
            ],
        },
    )
    assert resp.status_code == 201
    registry_id = resp.json()["id"]

    # Validate - passed
    resp = await async_client.post(
        f"/api/schema-contract/validate/{registry_id}",
        json={
            "actual_columns": [
                {"name": "id", "data_type": "integer", "nullable": False},
                {"name": "value", "data_type": "varchar", "nullable": True},
            ],
        },
    )
    assert resp.status_code == 200
    assert resp.json()["status"] == "passed"

    # Validate - failed (column removed)
    resp = await async_client.post(
        f"/api/schema-contract/validate/{registry_id}",
        json={
            "actual_columns": [
                {"name": "id", "data_type": "integer", "nullable": False},
            ],
        },
    )
    assert resp.status_code == 200
    result = resp.json()
    assert result["status"] == "failed"
    assert any(d["change_type"] == "removed" for d in result["diffs"])

    # Check validation history
    resp = await async_client.get(
        f"/api/schema-contract/validation-history?registry_id={registry_id}"
    )
    assert resp.status_code == 200
    assert len(resp.json()) == 2

    # Check alerts
    resp = await async_client.get("/api/schema-contract/alerts")
    assert resp.status_code == 200
    assert len(resp.json()) >= 1
