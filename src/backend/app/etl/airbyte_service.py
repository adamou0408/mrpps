from __future__ import annotations

import logging
from typing import Any

import httpx

from app.core.config import settings

logger = logging.getLogger(__name__)


class AirbyteService:
    """Proxy service for Airbyte API calls."""

    BASE_URL: str = settings.AIRBYTE_URL

    @staticmethod
    async def _request(
        method: str,
        path: str,
        json: dict[str, Any] | None = None,
    ) -> dict[str, Any] | list[dict[str, Any]]:
        """Make an authenticated request to the Airbyte API."""
        url = f"{AirbyteService.BASE_URL}{path}"
        try:
            async with httpx.AsyncClient(timeout=30) as client:
                resp = await client.request(
                    method,
                    url,
                    json=json,
                    auth=(settings.AIRBYTE_USERNAME, settings.AIRBYTE_PASSWORD),
                )
                resp.raise_for_status()
                return resp.json()
        except httpx.ConnectError:
            logger.warning("Airbyte not reachable at %s", AirbyteService.BASE_URL)
            return {"error": "Airbyte is not reachable", "status": "unavailable"}
        except httpx.HTTPStatusError as e:
            logger.error("Airbyte API error: %s", e)
            return {"error": str(e), "status": "error"}
        except Exception as e:
            logger.exception("Unexpected error calling Airbyte API")
            return {"error": str(e), "status": "error"}

    @staticmethod
    async def list_connections() -> list[dict[str, Any]] | dict[str, Any]:
        """GET /api/v1/connections/list"""
        return await AirbyteService._request("POST", "/api/v1/connections/list", json={})

    @staticmethod
    async def get_connection(connection_id: str) -> dict[str, Any]:
        """GET /api/v1/connections/get"""
        result = await AirbyteService._request(
            "POST", "/api/v1/connections/get", json={"connectionId": connection_id}
        )
        return result if isinstance(result, dict) else {"data": result}

    @staticmethod
    async def trigger_sync(connection_id: str) -> dict[str, Any]:
        """POST /api/v1/connections/sync"""
        result = await AirbyteService._request(
            "POST", "/api/v1/connections/sync", json={"connectionId": connection_id}
        )
        return result if isinstance(result, dict) else {"data": result}

    @staticmethod
    async def get_sync_status(connection_id: str) -> dict[str, Any]:
        """GET /api/v1/jobs/list for connection"""
        result = await AirbyteService._request(
            "POST",
            "/api/v1/jobs/list",
            json={"configTypes": ["sync"], "configId": connection_id},
        )
        return result if isinstance(result, dict) else {"data": result}

    @staticmethod
    async def list_sources() -> list[dict[str, Any]] | dict[str, Any]:
        """List all Airbyte sources."""
        return await AirbyteService._request("POST", "/api/v1/sources/list", json={})

    @staticmethod
    async def list_destinations() -> list[dict[str, Any]] | dict[str, Any]:
        """List all Airbyte destinations."""
        return await AirbyteService._request("POST", "/api/v1/destinations/list", json={})

    @staticmethod
    async def get_health() -> dict[str, Any]:
        """GET /api/v1/health"""
        result = await AirbyteService._request("GET", "/api/v1/health")
        return result if isinstance(result, dict) else {"data": result}
