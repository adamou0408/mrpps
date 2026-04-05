from __future__ import annotations

import logging
import time
from typing import Any

import httpx
import jwt

from app.core.config import settings

logger = logging.getLogger(__name__)

# Mapping from our RBAC roles to Metabase group names
ROLE_TO_METABASE_GROUP: dict[str, str] = {
    "big_data": "Administrators",
    "mis": "MIS",
    "manufacturing": "Manufacturing",
    "market": "Market",
    "sales": "Sales",
    "pm": "PM",
    "hw_fw_rd": "Engineering",
    "qa": "QA",
}


class MetabaseService:
    """Service layer for Metabase integration via its REST API."""

    BASE_URL: str = settings.METABASE_URL

    @staticmethod
    async def get_admin_token() -> str:
        """Get Metabase admin session token for API calls."""
        async with httpx.AsyncClient(timeout=30) as client:
            resp = await client.post(
                f"{MetabaseService.BASE_URL}/api/session",
                json={
                    "username": settings.METABASE_ADMIN_EMAIL,
                    "password": settings.METABASE_ADMIN_PASSWORD,
                },
            )
            resp.raise_for_status()
            return resp.json()["id"]

    @staticmethod
    async def sync_user(ad_username: str, display_name: str, role: str) -> dict[str, Any]:
        """Create or update user in Metabase, assign to correct group."""
        token = await MetabaseService.get_admin_token()
        headers = {"X-Metabase-Session": token}
        email = f"{ad_username}@mrp-platform.local"

        async with httpx.AsyncClient(timeout=30) as client:
            # Check if user already exists
            resp = await client.get(
                f"{MetabaseService.BASE_URL}/api/user",
                headers=headers,
                params={"query": email},
            )
            resp.raise_for_status()
            users = resp.json().get("data", resp.json()) if isinstance(resp.json(), dict) else resp.json()
            existing = None
            if isinstance(users, list):
                for u in users:
                    if u.get("email") == email:
                        existing = u
                        break
            elif isinstance(users, dict) and users.get("data"):
                for u in users["data"]:
                    if u.get("email") == email:
                        existing = u
                        break

            if existing is None:
                # Create user
                parts = display_name.split(" ", 1)
                first_name = parts[0]
                last_name = parts[1] if len(parts) > 1 else ""
                resp = await client.post(
                    f"{MetabaseService.BASE_URL}/api/user",
                    headers=headers,
                    json={
                        "email": email,
                        "first_name": first_name,
                        "last_name": last_name,
                        "password": "MetabaseAutoUser1!",
                    },
                )
                resp.raise_for_status()
                existing = resp.json()

            user_id = existing["id"]

            # Assign to group based on role mapping
            group_name = ROLE_TO_METABASE_GROUP.get(role, "All Users")
            resp = await client.get(
                f"{MetabaseService.BASE_URL}/api/permissions/group",
                headers=headers,
            )
            resp.raise_for_status()
            groups = resp.json()
            target_group_id = None
            for g in groups:
                if g.get("name") == group_name:
                    target_group_id = g["id"]
                    break

            if target_group_id is not None:
                resp = await client.post(
                    f"{MetabaseService.BASE_URL}/api/permissions/membership",
                    headers=headers,
                    json={"group_id": target_group_id, "user_id": user_id},
                )
                # 409 is OK if membership already exists
                if resp.status_code not in (200, 201, 409):
                    resp.raise_for_status()

        return {
            "metabase_user_id": user_id,
            "email": email,
            "group": group_name,
            "status": "synced",
        }

    @staticmethod
    async def generate_sso_url(user_id: str, return_to: str = "/") -> str:
        """Generate JWT token for Metabase SSO login."""
        payload = {
            "email": f"{user_id}@mrp-platform.local",
            "first_name": "User",
            "last_name": user_id,
            "exp": int(time.time()) + 600,  # 10 minutes
        }
        token = jwt.encode(payload, settings.METABASE_JWT_SECRET, algorithm="HS256")
        return f"{MetabaseService.BASE_URL}/auth/sso?jwt={token}&return_to={return_to}"

    @staticmethod
    async def sync_permissions(db: Any) -> dict[str, Any]:
        """Sync RBAC roles to Metabase groups and permissions."""
        token = await MetabaseService.get_admin_token()
        headers = {"X-Metabase-Session": token}

        async with httpx.AsyncClient(timeout=30) as client:
            # Get existing groups
            resp = await client.get(
                f"{MetabaseService.BASE_URL}/api/permissions/group",
                headers=headers,
            )
            resp.raise_for_status()
            existing_groups = {g["name"]: g["id"] for g in resp.json()}

            created_groups: list[str] = []
            for role, group_name in ROLE_TO_METABASE_GROUP.items():
                if group_name not in existing_groups and group_name != "Administrators":
                    resp = await client.post(
                        f"{MetabaseService.BASE_URL}/api/permissions/group",
                        headers=headers,
                        json={"name": group_name},
                    )
                    if resp.status_code in (200, 201):
                        created_groups.append(group_name)
                        existing_groups[group_name] = resp.json().get("id")

        return {
            "status": "synced",
            "groups": list(ROLE_TO_METABASE_GROUP.values()),
            "created_groups": created_groups,
        }

    @staticmethod
    async def get_embed_url(
        resource_type: str, resource_id: int, params: dict[str, Any] | None = None
    ) -> str:
        """Generate signed embed URL for a question or dashboard."""
        if resource_type not in ("question", "dashboard"):
            raise ValueError(f"Invalid resource_type: {resource_type}")

        payload: dict[str, Any] = {
            "resource": {resource_type: resource_id},
            "params": params or {},
            "exp": int(time.time()) + 600,
        }
        token = jwt.encode(
            payload, settings.METABASE_EMBEDDING_SECRET, algorithm="HS256"
        )
        return f"{MetabaseService.BASE_URL}/embed/{resource_type}/{token}"

    @staticmethod
    async def list_dashboards(token: str) -> list[dict[str, Any]]:
        """List all dashboards visible to the user."""
        headers = {"X-Metabase-Session": token}
        async with httpx.AsyncClient(timeout=30) as client:
            resp = await client.get(
                f"{MetabaseService.BASE_URL}/api/dashboard",
                headers=headers,
            )
            resp.raise_for_status()
            return resp.json()

    @staticmethod
    async def list_questions(token: str) -> list[dict[str, Any]]:
        """List all saved questions (reports)."""
        headers = {"X-Metabase-Session": token}
        async with httpx.AsyncClient(timeout=30) as client:
            resp = await client.get(
                f"{MetabaseService.BASE_URL}/api/card",
                headers=headers,
            )
            resp.raise_for_status()
            return resp.json()

    @staticmethod
    async def get_database_id() -> int:
        """Get the Metabase database ID for our platform DB."""
        token = await MetabaseService.get_admin_token()
        headers = {"X-Metabase-Session": token}
        async with httpx.AsyncClient(timeout=30) as client:
            resp = await client.get(
                f"{MetabaseService.BASE_URL}/api/database",
                headers=headers,
            )
            resp.raise_for_status()
            databases = resp.json().get("data", resp.json())
            if isinstance(databases, list):
                for db in databases:
                    if "mrp" in db.get("name", "").lower():
                        return db["id"]
            # Fallback to first non-sample database
            if isinstance(databases, list) and databases:
                return databases[0]["id"]
        return 1
