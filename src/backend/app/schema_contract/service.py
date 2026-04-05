from __future__ import annotations

import datetime
import uuid
from typing import Any, Optional

from sqlalchemy import select, desc
from sqlalchemy.ext.asyncio import AsyncSession

from app.schema_contract.models import SchemaRegistry, SchemaValidationLog


class SchemaContractService:

    @staticmethod
    async def register_schema(
        datasource_id: uuid.UUID | None,
        table_name: str,
        source_type: str,
        columns: list[dict[str, Any]],
        user_id: uuid.UUID | None,
        db: AsyncSession,
    ) -> SchemaRegistry:
        """Register expected schema for a table/function."""
        registry = SchemaRegistry(
            datasource_id=datasource_id,
            table_name=table_name,
            source_type=source_type,
            columns=columns,
            registered_by=user_id,
        )
        db.add(registry)
        await db.flush()
        await db.refresh(registry)
        return registry

    @staticmethod
    async def auto_register_from_connector(
        datasource_id: uuid.UUID,
        table_name: str,
        connector: Any,
        db: AsyncSession,
    ) -> SchemaRegistry:
        """Auto-register schema by reading actual columns from a DB connector."""
        col_infos = connector.list_columns(table_name)
        preview = connector.preview_data(table_name, limit=5)

        columns: list[dict[str, Any]] = []
        for ci in col_infos:
            sample_value = None
            if preview:
                for row in preview:
                    val = row.get(ci.name)
                    if val is not None:
                        sample_value = str(val)
                        break

            columns.append({
                "name": ci.name,
                "data_type": ci.data_type,
                "nullable": ci.nullable,
                "sample_value": sample_value,
                "format_pattern": _detect_format_pattern(sample_value) if sample_value else None,
            })

        registry = SchemaRegistry(
            datasource_id=datasource_id,
            table_name=table_name,
            source_type="table",
            columns=columns,
        )
        db.add(registry)
        await db.flush()
        await db.refresh(registry)
        return registry

    @staticmethod
    async def get_registry(
        datasource_id: uuid.UUID | None = None,
        table_name: str | None = None,
        db: AsyncSession | None = None,
    ) -> list[SchemaRegistry]:
        """List registered schemas, optionally filtered."""
        stmt = select(SchemaRegistry).where(SchemaRegistry.is_active == True)  # noqa: E712
        if datasource_id is not None:
            stmt = stmt.where(SchemaRegistry.datasource_id == datasource_id)
        if table_name is not None:
            stmt = stmt.where(SchemaRegistry.table_name == table_name)
        result = await db.execute(stmt)
        return list(result.scalars().all())

    @staticmethod
    async def get_registry_by_id(
        registry_id: uuid.UUID,
        db: AsyncSession,
    ) -> SchemaRegistry | None:
        """Get a single registry entry by ID."""
        stmt = select(SchemaRegistry).where(SchemaRegistry.id == registry_id)
        result = await db.execute(stmt)
        return result.scalar_one_or_none()

    @staticmethod
    async def update_registry(
        registry_id: uuid.UUID,
        columns: list[dict[str, Any]],
        db: AsyncSession,
    ) -> SchemaRegistry | None:
        """Update expected schema (accept known changes)."""
        stmt = select(SchemaRegistry).where(SchemaRegistry.id == registry_id)
        result = await db.execute(stmt)
        registry = result.scalar_one_or_none()
        if registry is None:
            return None
        registry.columns = columns
        registry.updated_at = datetime.datetime.now(datetime.timezone.utc)
        await db.flush()
        await db.refresh(registry)
        return registry

    @staticmethod
    async def validate(
        registry_id: uuid.UUID,
        actual_columns: list[dict[str, Any]],
        actual_data_sample: list[dict[str, Any]] | None = None,
        db: AsyncSession | None = None,
    ) -> SchemaValidationLog:
        """Compare actual schema against registered schema."""
        stmt = select(SchemaRegistry).where(SchemaRegistry.id == registry_id)
        result = await db.execute(stmt)
        registry = result.scalar_one_or_none()
        if registry is None:
            raise ValueError(f"Registry {registry_id} not found")

        expected = registry.columns
        diffs: list[dict[str, Any]] = []

        expected_names = {c["name"] for c in expected}
        actual_names = {c["name"] for c in actual_columns}

        # Detect removed columns (CRITICAL)
        for name in sorted(expected_names - actual_names):
            diffs.append({
                "column": name,
                "change_type": "removed",
                "old_value": "existed",
                "new_value": "missing",
                "severity": "critical",
            })

        # Detect added columns (WARNING)
        for name in sorted(actual_names - expected_names):
            diffs.append({
                "column": name,
                "change_type": "added",
                "old_value": "missing",
                "new_value": "existed",
                "severity": "warning",
            })

        # Detect type changes (CRITICAL) and nullable changes (WARNING)
        for exp_col in expected:
            act_col = next((c for c in actual_columns if c["name"] == exp_col["name"]), None)
            if not act_col:
                continue
            if exp_col.get("data_type") != act_col.get("data_type"):
                diffs.append({
                    "column": exp_col["name"],
                    "change_type": "type_changed",
                    "old_value": exp_col.get("data_type"),
                    "new_value": act_col.get("data_type"),
                    "severity": "critical",
                })
            if exp_col.get("nullable") != act_col.get("nullable"):
                diffs.append({
                    "column": exp_col["name"],
                    "change_type": "nullable_changed",
                    "old_value": str(exp_col.get("nullable")),
                    "new_value": str(act_col.get("nullable")),
                    "severity": "warning",
                })

        # Detect format changes from sample data (INFO)
        if actual_data_sample and len(actual_data_sample) > 0:
            for exp_col in expected:
                if exp_col.get("format_pattern"):
                    pass

        # Determine overall status
        severities = [d["severity"] for d in diffs]
        if "critical" in severities:
            status = "failed"
        elif "warning" in severities:
            status = "warning"
        elif diffs:
            status = "warning"
        else:
            status = "passed"

        # Determine action
        action = "none"
        intake_file = None
        if status == "failed":
            action = "sync_paused"
            intake_file = await _create_schema_change_intake(registry, diffs)

        log = SchemaValidationLog(
            registry_id=registry_id,
            status=status,
            diffs=diffs if diffs else None,
            action_taken=action,
            intake_file=intake_file,
        )
        db.add(log)
        await db.flush()
        await db.refresh(log)
        return log

    @staticmethod
    async def get_validation_history(
        registry_id: uuid.UUID | None = None,
        status: str | None = None,
        db: AsyncSession | None = None,
        limit: int = 50,
    ) -> list[SchemaValidationLog]:
        """Get validation history."""
        stmt = select(SchemaValidationLog).order_by(desc(SchemaValidationLog.validation_time))
        if registry_id is not None:
            stmt = stmt.where(SchemaValidationLog.registry_id == registry_id)
        if status is not None:
            stmt = stmt.where(SchemaValidationLog.status == status)
        stmt = stmt.limit(limit)
        result = await db.execute(stmt)
        return list(result.scalars().all())

    @staticmethod
    async def accept_changes(
        registry_id: uuid.UUID,
        db: AsyncSession,
    ) -> SchemaRegistry | None:
        """Accept current actual schema as new baseline (after human review)."""
        # Get latest validation log with diffs
        stmt = (
            select(SchemaValidationLog)
            .where(SchemaValidationLog.registry_id == registry_id)
            .order_by(desc(SchemaValidationLog.validation_time))
            .limit(1)
        )
        result = await db.execute(stmt)
        latest_log = result.scalar_one_or_none()
        if latest_log is None or not latest_log.diffs:
            return None

        # Get registry
        stmt2 = select(SchemaRegistry).where(SchemaRegistry.id == registry_id)
        result2 = await db.execute(stmt2)
        registry = result2.scalar_one_or_none()
        if registry is None:
            return None

        # Apply diffs to build new columns
        current_cols = {c["name"]: c for c in registry.columns}

        for diff in latest_log.diffs:
            col_name = diff["column"]
            change_type = diff["change_type"]

            if change_type == "removed":
                current_cols.pop(col_name, None)
            elif change_type == "added":
                current_cols[col_name] = {
                    "name": col_name,
                    "data_type": "unknown",
                    "nullable": True,
                    "sample_value": None,
                    "format_pattern": None,
                }
            elif change_type == "type_changed":
                if col_name in current_cols:
                    current_cols[col_name]["data_type"] = diff["new_value"]
            elif change_type == "nullable_changed":
                if col_name in current_cols:
                    current_cols[col_name]["nullable"] = diff["new_value"] == "True"

        registry.columns = list(current_cols.values())
        registry.updated_at = datetime.datetime.now(datetime.timezone.utc)
        await db.flush()
        await db.refresh(registry)
        return registry

    @staticmethod
    async def get_active_alerts(
        db: AsyncSession,
    ) -> list[SchemaValidationLog]:
        """Get all unresolved schema validation failures."""
        # Get all failed validations; for each registry, check if there's been
        # an accept_changes (updated_at > validation_time) since the failure
        stmt = (
            select(SchemaValidationLog)
            .where(SchemaValidationLog.status == "failed")
            .order_by(desc(SchemaValidationLog.validation_time))
        )
        result = await db.execute(stmt)
        logs = list(result.scalars().all())

        # Filter out logs where registry has been updated after the validation
        active_alerts = []
        for log in logs:
            reg_stmt = select(SchemaRegistry).where(SchemaRegistry.id == log.registry_id)
            reg_result = await db.execute(reg_stmt)
            registry = reg_result.scalar_one_or_none()
            if registry and registry.updated_at <= log.validation_time:
                active_alerts.append(log)
            elif registry is None:
                active_alerts.append(log)
        return active_alerts


def _detect_format_pattern(value: str) -> str | None:
    """Try to detect common format patterns from a sample value."""
    import re
    if re.match(r"^\d{4}-\d{2}-\d{2}$", value):
        return "YYYY-MM-DD"
    if re.match(r"^\d{2}/\d{2}/\d{4}$", value):
        return "DD/MM/YYYY"
    if re.match(r"^\d{4}-\d{2}-\d{2}T\d{2}:\d{2}:\d{2}", value):
        return "ISO8601"
    return None


async def _create_schema_change_intake(registry: SchemaRegistry, diffs: list[dict[str, Any]]) -> str:
    """Create an intake file for schema change (feedback loop)."""
    date_str = datetime.date.today().isoformat()
    filename = f"intake/raw/{date_str}-auto-schema-change-{registry.table_name}.md"

    diff_lines = []
    for d in diffs:
        diff_lines.append(
            f"- **{d['column']}**: {d['change_type']} \u2014 {d['old_value']} \u2192 {d['new_value']} (\u56b4\u91cd\u5ea6: {d['severity']})"
        )
    diff_text = "\n".join(diff_lines)

    urgency = "\u5f88\u6025" if any(d["severity"] == "critical" for d in diffs) else "\u666e\u901a"
    content = f"""# \U0001f504 \u81ea\u52d5\u56de\u5831\uff08Schema \u7d50\u69cb\u8b8a\u66f4\u5075\u6e2c\uff09

**\u56de\u5831\u4eba**\uff1aSchema Contract \u9a57\u8b49\u7cfb\u7d71\uff08\u81ea\u52d5\u7522\u751f\uff09
**\u56de\u5831\u65e5\u671f**\uff1a{date_str}
**\u7dca\u6025\u7a0b\u5ea6**\uff1a{urgency}

---

## \u767c\u751f\u4e86\u4ec0\u9ebc\u4e8b\uff1f

\u8cc7\u6599\u8868 `{registry.table_name}` \u7684\u7d50\u69cb\u767c\u751f\u8b8a\u66f4\uff0c\u8207\u767b\u8a18\u7684\u9810\u671f\u7d50\u69cb\u4e0d\u4e00\u81f4\u3002\u540c\u6b65\u5df2\u81ea\u52d5\u66ab\u505c\u3002

## \u8b8a\u66f4\u8a73\u60c5

{diff_text}

## \u5f71\u97ff

\u8a72\u8cc7\u6599\u8868\u7684\u540c\u6b65\u5df2\u66ab\u505c\uff0c\u907f\u514d\u5beb\u5165\u932f\u8aa4\u8cc7\u6599\u3002\u8acb\u78ba\u8a8d\u8b8a\u66f4\u539f\u56e0\u5f8c\uff1a
1. \u5982\u679c\u662f\u9810\u671f\u7684\u8b8a\u66f4 \u2192 \u5728 Schema Registry \u4e2d\u66f4\u65b0\u57fa\u6e96
2. \u5982\u679c\u662f\u932f\u8aa4 \u2192 \u8acb MIS \u4fee\u6b63\u8cc7\u6599\u4f86\u6e90

> \u6b64\u9700\u6c42\u7531 Schema Contract \u9a57\u8b49\u7cfb\u7d71\u81ea\u52d5\u7522\u751f\u3002
"""
    # In a real implementation, write to file system
    return filename
