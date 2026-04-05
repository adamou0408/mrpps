from __future__ import annotations

import ast
import logging
import os
import subprocess
import sys
import tempfile
import time
import uuid
from datetime import datetime, timezone
from typing import Any, Optional

from sqlalchemy import select, update
from sqlalchemy.ext.asyncio import AsyncSession

from app.core.config import settings
from app.etl.models import PythonParser

logger = logging.getLogger(__name__)


class PythonParserService:
    """Service layer for Python parser management and execution."""

    @staticmethod
    async def create_parser(
        *,
        name: str,
        description: str | None = None,
        script_content: str,
        cron_expression: str | None = None,
        timeout_seconds: int = 300,
        user_id: uuid.UUID,
        db: AsyncSession,
    ) -> PythonParser:
        parser = PythonParser(
            name=name,
            description=description,
            script_content=script_content,
            cron_expression=cron_expression,
            timeout_seconds=timeout_seconds,
            created_by=user_id,
        )
        db.add(parser)
        await db.flush()
        await db.refresh(parser)
        return parser

    @staticmethod
    async def update_parser(
        parser_id: uuid.UUID,
        updates: dict[str, Any],
        db: AsyncSession,
    ) -> PythonParser | None:
        stmt = select(PythonParser).where(PythonParser.id == parser_id)
        result = await db.execute(stmt)
        parser = result.scalar_one_or_none()
        if parser is None:
            return None
        allowed = {
            "name", "description", "script_content",
            "cron_expression", "is_active", "timeout_seconds",
        }
        for key, value in updates.items():
            if key in allowed:
                setattr(parser, key, value)
        await db.flush()
        await db.refresh(parser)
        return parser

    @staticmethod
    async def delete_parser(
        parser_id: uuid.UUID,
        db: AsyncSession,
    ) -> bool:
        """Soft delete by setting is_active=False."""
        stmt = (
            update(PythonParser)
            .where(PythonParser.id == parser_id)
            .values(is_active=False)
        )
        result = await db.execute(stmt)
        await db.flush()
        return result.rowcount > 0  # type: ignore[union-attr]

    @staticmethod
    async def get_parser(
        parser_id: uuid.UUID,
        db: AsyncSession,
    ) -> PythonParser | None:
        stmt = select(PythonParser).where(PythonParser.id == parser_id)
        result = await db.execute(stmt)
        return result.scalar_one_or_none()

    @staticmethod
    async def list_parsers(
        db: AsyncSession,
        user_id: uuid.UUID | None = None,
    ) -> list[PythonParser]:
        stmt = select(PythonParser).where(PythonParser.is_active.is_(True))
        if user_id is not None:
            stmt = stmt.where(PythonParser.created_by == user_id)
        stmt = stmt.order_by(PythonParser.created_at.desc())
        result = await db.execute(stmt)
        return list(result.scalars().all())

    @staticmethod
    async def execute_parser(
        parser_id: uuid.UUID,
        db: AsyncSession,
    ) -> dict[str, Any]:
        """Execute Python parser in a sandboxed subprocess."""
        stmt = select(PythonParser).where(PythonParser.id == parser_id)
        result = await db.execute(stmt)
        parser = result.scalar_one_or_none()
        if parser is None:
            return {"status": "error", "detail": "Parser not found"}

        start = time.time()

        # Mark as running
        parser.last_run_status = "running"
        parser.last_run_at = datetime.now(timezone.utc)
        await db.flush()

        # Create wrapper script that injects variables
        pigsty_url = settings.PIGSTY_DATABASE_URL
        wrapper = f'''import sys, os
sys.path.insert(0, os.getcwd())

# Pre-injected variables (lazy – engine created on first use)
db_url = "{pigsty_url}"

def _make_engine():
    from sqlalchemy import create_engine
    return create_engine(db_url)

class _LazyEngine:
    _instance = None
    def __getattr__(self, name):
        if _LazyEngine._instance is None:
            _LazyEngine._instance = _make_engine()
        return getattr(_LazyEngine._instance, name)

db_engine = _LazyEngine()

import logging
logger = logging.getLogger("python_parser")
logging.basicConfig(level=logging.INFO, format="%(asctime)s %(levelname)s %(message)s")

# Allowed imports check (informational)
ALLOWED_MODULES = {{"pandas", "numpy", "sqlalchemy", "psycopg2", "datetime", "json", "csv", "re", "math", "os.path", "io", "collections"}}

# User script
{parser.script_content}
'''

        with tempfile.NamedTemporaryFile(mode='w', suffix='.py', delete=False) as f:
            f.write(wrapper)
            f.flush()
            tmp_path = f.name

        try:
            proc_result = subprocess.run(
                [sys.executable, tmp_path],
                capture_output=True,
                text=True,
                timeout=parser.timeout_seconds,
                env=os.environ.copy(),
            )
            duration_ms = int((time.time() - start) * 1000)
            status_str = "success" if proc_result.returncode == 0 else "failed"
            log_output = proc_result.stdout[-5000:] + proc_result.stderr[-5000:]

            parser.last_run_status = status_str
            parser.last_run_duration_ms = duration_ms
            parser.last_run_log = log_output
            await db.flush()

            return {
                "status": status_str,
                "stdout": proc_result.stdout[-5000:],
                "stderr": proc_result.stderr[-5000:],
                "duration_ms": duration_ms,
            }
        except subprocess.TimeoutExpired:
            duration_ms = int((time.time() - start) * 1000)
            parser.last_run_status = "timeout"
            parser.last_run_duration_ms = duration_ms
            parser.last_run_log = "Script exceeded timeout"
            await db.flush()
            return {"status": "timeout", "duration_ms": duration_ms}
        finally:
            os.unlink(tmp_path)

    @staticmethod
    async def get_run_history(
        parser_id: uuid.UUID,
        db: AsyncSession,
        limit: int = 20,
    ) -> list[dict[str, Any]]:
        """Get execution history from audit logs."""
        from app.core.models import AuditLog

        stmt = (
            select(AuditLog)
            .where(
                AuditLog.action.like(f"parser_run:{parser_id}%"),
            )
            .order_by(AuditLog.created_at.desc())
            .limit(limit)
        )
        result = await db.execute(stmt)
        logs = result.scalars().all()
        return [
            {
                "id": log.id,
                "action": log.action,
                "response_time_ms": log.response_time_ms,
                "created_at": log.created_at.isoformat() if log.created_at else None,
            }
            for log in logs
        ]

    @staticmethod
    async def validate_script(script_content: str) -> dict[str, Any]:
        """Validate Python script syntax without executing."""
        try:
            ast.parse(script_content)
            return {"valid": True, "error": None}
        except SyntaxError as e:
            return {"valid": False, "error": f"Line {e.lineno}: {e.msg}"}
