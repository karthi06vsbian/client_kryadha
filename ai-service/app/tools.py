"""Strictly read-only live database and local tracker mirror tools (Blueprint Sections 3-4).

Attempts a short-timeout (1s) read-only MySQL query if configured and a driver is
installed; otherwise falls back cleanly to `ai-service/data/live_ops_fallback.json`
and tags `data_source: "local_tracker_mirror"` with `last_updated` timestamps.
"""

from __future__ import annotations

import importlib
import json
from datetime import datetime, timezone
from functools import lru_cache
from typing import Any
from urllib.parse import unquote, urlparse

from .config import get_settings
from .logging_config import get_logger
from .rbac import normalize_role

logger = get_logger("tools")

_ALLOWED_READONLY_TABLES = frozenset(
    {"patents_tracker", "clients_registry", "memberships_log", "rd_projects"}
)


def _parse_mysql_url(database_url: str) -> dict[str, Any] | None:
    """Parse a mysql:// connection URL into host/port/user/password/database."""
    if not database_url or not database_url.lower().startswith("mysql"):
        return None
    parsed = urlparse(database_url)
    if not parsed.hostname:
        return None
    db_name = parsed.path.lstrip("/").split("?")[0]
    if not db_name:
        return None
    return {
        "host": parsed.hostname,
        "port": parsed.port or 3306,
        "user": unquote(parsed.username or ""),
        "password": unquote(parsed.password or ""),
        "database": db_name,
    }


def _try_mysql_select(table_name: str) -> list[dict[str, Any]] | None:
    """Attempt a strictly read-only SELECT * from a whitelisted table (1s timeout)."""
    if table_name not in _ALLOWED_READONLY_TABLES:
        raise ValueError(f"Table '{table_name}' is not in the read-only whitelist.")

    settings = get_settings()
    conn_cfg = _parse_mysql_url(settings.database_url)
    if not conn_cfg:
        return None

    timeout = int(max(1, round(settings.db_connect_timeout_sec)))

    # Try pymysql first, then mysql.connector
    for driver_name in ("pymysql", "mysql.connector"):
        try:
            driver = importlib.import_module(driver_name)
        except ImportError:
            continue

        conn = None
        try:
            if driver_name == "pymysql":
                conn = driver.connect(
                    host=conn_cfg["host"],
                    port=conn_cfg["port"],
                    user=conn_cfg["user"],
                    password=conn_cfg["password"],
                    database=conn_cfg["database"],
                    connect_timeout=timeout,
                    read_timeout=timeout,
                    write_timeout=timeout,
                    cursorclass=driver.cursors.DictCursor,
                )
                with conn.cursor() as cur:
                    cur.execute("SET SESSION TRANSACTION READ ONLY")
                    cur.execute(f"SELECT * FROM `{table_name}`")
                    return [dict(row) for row in cur.fetchall()]
            else:
                conn = driver.connect(
                    host=conn_cfg["host"],
                    port=conn_cfg["port"],
                    user=conn_cfg["user"],
                    password=conn_cfg["password"],
                    database=conn_cfg["database"],
                    connection_timeout=timeout,
                )
                cur = conn.cursor(dictionary=True)
                try:
                    cur.execute("SET SESSION TRANSACTION READ ONLY")
                    cur.execute(f"SELECT * FROM `{table_name}`")
                    return [dict(row) for row in cur.fetchall()]
                finally:
                    cur.close()
        except Exception as exc:
            logger.debug("MySQL read-only query failed for %s (%s): %s", table_name, driver_name, exc)
            return None
        finally:
            if conn is not None:
                try:
                    conn.close()
                except Exception:
                    pass
    return None


@lru_cache(maxsize=1)
def _load_fallback_mirror() -> dict[str, Any]:
    """Load `ai-service/data/live_ops_fallback.json` safely."""
    settings = get_settings()
    path = settings.fallback_data_path
    if not path.is_file():
        logger.warning("Fallback tracker mirror missing at %s", path)
        return {}
    try:
        raw = json.loads(path.read_text(encoding="utf-8"))
        return raw if isinstance(raw, dict) else {}
    except Exception as exc:
        logger.error("Failed reading fallback mirror %s: %s", path, exc)
        return {}


def reset_fallback_cache() -> None:
    """Clear cached fallback mirror JSON (useful in tests)."""
    _load_fallback_mirror.cache_clear()


def _load_table(table_name: str, fallback_aliases: tuple[str, ...]) -> tuple[list[dict[str, Any]], str, str]:
    """Fetch rows from read-only MySQL or fallback JSON mirror.

    Returns (rows, data_source, last_updated).
    """
    mysql_rows = _try_mysql_select(table_name)
    if mysql_rows is not None:
        latest = _latest_timestamp(mysql_rows) or datetime.now(timezone.utc).isoformat()
        return mysql_rows, "mysql_live", latest

    mirror = _load_fallback_mirror()
    rows: list[dict[str, Any]] = []
    for key in (table_name, *fallback_aliases):
        val = mirror.get(key)
        if isinstance(val, list):
            rows = [dict(r) for r in val if isinstance(r, dict)]
            break

    mirror_ts = (
        mirror.get("last_updated")
        or mirror.get("synced_at")
        or (mirror.get("metadata") or {}).get("last_updated")
        or _latest_timestamp(rows)
        or datetime.now(timezone.utc).isoformat()
    )
    return rows, "local_tracker_mirror", str(mirror_ts)


def _latest_timestamp(rows: list[dict[str, Any]]) -> str | None:
    timestamps = [
        str(r.get("last_updated"))
        for r in rows
        if r.get("last_updated") is not None and str(r.get("last_updated")).strip()
    ]
    return max(timestamps) if timestamps else None


def _norm_projects(assigned_projects: list[str] | None) -> set[str]:
    return {p.strip().upper() for p in (assigned_projects or []) if p and p.strip()}


def _row_matches_project(row: dict[str, Any], target_upper: str) -> bool:
    for field_name in ("project_id", "project_name", "project", "patent_id", "title", "codename"):
        val = row.get(field_name)
        if val is None:
            continue
        val_u = str(val).strip().upper()
        if target_upper == val_u or target_upper in val_u:
            return True
    return False


def _filter_by_assigned(rows: list[dict[str, Any]], assigned_set: set[str]) -> list[dict[str, Any]]:
    if not assigned_set:
        return []
    return [r for r in rows if any(_row_matches_project(r, p) for p in assigned_set)]


def _normalize_client_row(row: dict[str, Any]) -> dict[str, Any]:
    """Ensure consistent client fields across mirror variants."""
    return {
        "client_id": row.get("client_id", ""),
        "client_name": row.get("client_name", ""),
        "project_type": row.get("project_type") or row.get("project_name") or row.get("domain") or "",
        "project_name": row.get("project_name") or row.get("project_id") or "",
        "result_summary": row.get("result_summary") or row.get("outcome") or "",
        "guidance_stage": row.get("guidance_stage") or row.get("stage") or "",
        "assigned_lead": row.get("assigned_lead") or row.get("lead") or "",
        "status": row.get("status", "active"),
        "last_updated": row.get("last_updated", ""),
    }


def list_known_project_names() -> list[str]:
    """Return known project names/IDs from mirror data for intent/entity extraction."""
    mirror = _load_fallback_mirror()
    names: set[str] = {"MIRAGE", "HYDRA", "INVICTUS", "MICROCOSMOS", "SACCADE"}
    for table_key in ("patents_tracker", "rd_projects", "patents", "projects"):
        items = mirror.get(table_key)
        if isinstance(items, list):
            for item in items:
                if not isinstance(item, dict):
                    continue
                for k in ("project_name", "project_id", "codename"):
                    v = item.get(k)
                    if isinstance(v, str) and v.strip():
                        names.add(v.strip().upper())
    return sorted(names)


def get_ongoing_patents(
    project_name: str | None = None,
    role: str = "WORKER",
    assigned_projects: list[str] | None = None,
) -> dict[str, Any]:
    """Read-only lookup of ongoing patent filings, legal agents, and prosecution stages."""
    norm_role = normalize_role(role)
    rows, data_source, mirror_ts = _load_table("patents_tracker", ("patents",))

    if norm_role == "PUBLIC":
        return {
            "tool": "get_ongoing_patents",
            "allowed": False,
            "error": "Access denied: PUBLIC visitors cannot view ongoing patent filings.",
            "data_source": data_source,
            "last_updated": mirror_ts,
            "total_ongoing": 0,
            "patents": [],
        }

    assigned_set = _norm_projects(assigned_projects)
    if norm_role in {"INTERN", "WORKER"}:
        if not assigned_set:
            return {
                "tool": "get_ongoing_patents",
                "allowed": False,
                "error": f"Access denied for {norm_role}: no assigned_projects provided.",
                "data_source": data_source,
                "last_updated": mirror_ts,
                "total_ongoing": 0,
                "patents": [],
            }
        rows = _filter_by_assigned(rows, assigned_set)
    elif norm_role in {"TEAM_LEADER", "CHIEF"} and assigned_set:
        rows = _filter_by_assigned(rows, assigned_set)

    if project_name and project_name.strip():
        target = project_name.strip().upper()
        if norm_role in {"INTERN", "WORKER"} and target not in assigned_set:
            return {
                "tool": "get_ongoing_patents",
                "allowed": False,
                "error": f"Access denied for {norm_role}: project '{target}' is not assigned.",
                "data_source": data_source,
                "last_updated": mirror_ts,
                "total_ongoing": 0,
                "patents": [],
            }
        filtered = [r for r in rows if _row_matches_project(r, target)]
        rows = filtered

    latest = _latest_timestamp(rows) or mirror_ts
    return {
        "tool": "get_ongoing_patents",
        "allowed": True,
        "data_source": data_source,
        "last_updated": latest,
        "project_filter": project_name.strip().upper() if project_name else None,
        "total_ongoing": len(rows),
        "patents": rows,
    }


def get_client_summary(
    role: str = "WORKER",
    assigned_projects: list[str] | None = None,
) -> dict[str, Any]:
    """Read-only lookup of active/completed client counts and documented outcomes."""
    norm_role = normalize_role(role)
    rows, data_source, mirror_ts = _load_table("clients_registry", ("clients",))

    if norm_role in {"PUBLIC", "INTERN", "WORKER"}:
        # Intern/Worker only sees clients if explicitly mapped to assigned_projects; otherwise blocked
        assigned_set = _norm_projects(assigned_projects)
        if norm_role == "PUBLIC" or not assigned_set:
            return {
                "tool": "get_client_summary",
                "allowed": False,
                "error": f"Access denied for {norm_role}: unassigned client registry is restricted.",
                "data_source": data_source,
                "last_updated": mirror_ts,
                "total_clients": 0,
                "active_clients": 0,
                "completed_clients": 0,
                "clients": [],
            }
        rows = _filter_by_assigned(rows, assigned_set)
    elif norm_role in {"TEAM_LEADER", "CHIEF"} and assigned_projects:
        assigned_set = _norm_projects(assigned_projects)
        if assigned_set:
            rows = _filter_by_assigned(rows, assigned_set)

    normalized = [_normalize_client_row(r) for r in rows]
    active_count = sum(1 for c in normalized if str(c["status"]).lower() in {"active", "ongoing", "in_progress"})
    completed_count = sum(1 for c in normalized if str(c["status"]).lower() in {"completed", "delivered", "closed"})
    latest = _latest_timestamp(normalized) or mirror_ts

    return {
        "tool": "get_client_summary",
        "allowed": True,
        "data_source": data_source,
        "last_updated": latest,
        "total_clients": len(normalized),
        "active_clients": active_count,
        "completed_clients": completed_count,
        "clients": normalized,
    }


def get_membership_analysis(role: str = "WORKER") -> dict[str, Any]:
    """Read-only membership tier analytics (blocked for PUBLIC/INTERN/WORKER)."""
    norm_role = normalize_role(role)
    rows, data_source, mirror_ts = _load_table("memberships_log", ("memberships",))

    if norm_role in {"PUBLIC", "INTERN", "WORKER"}:
        return {
            "tool": "get_membership_analysis",
            "allowed": False,
            "error": (
                f"Access denied for {norm_role}: memberships analytics requires "
                "TEAM_LEADER/CHIEF (summary) or FOUNDER/ADMIN (full)."
            ),
            "data_source": data_source,
            "last_updated": mirror_ts,
            "total_memberships": 0,
        }

    tier_counts: dict[str, int] = {}
    renewal_counts: dict[str, int] = {}
    for r in rows:
        tier = str(r.get("tier") or "Standard")
        tier_counts[tier] = tier_counts.get(tier, 0) + 1
        renewal = str(r.get("renewal_status") or "unknown").lower()
        renewal_counts[renewal] = renewal_counts.get(renewal, 0) + 1

    latest = _latest_timestamp(rows) or mirror_ts

    if norm_role in {"TEAM_LEADER", "CHIEF"}:
        # Summary view only per Section 7 RBAC matrix
        return {
            "tool": "get_membership_analysis",
            "allowed": True,
            "access_level": "summary",
            "data_source": data_source,
            "last_updated": latest,
            "total_memberships": len(rows),
            "tier_breakdown": tier_counts,
            "renewal_breakdown": renewal_counts,
            "memberships": [],
        }

    # FOUNDER / ADMIN: full analytics
    return {
        "tool": "get_membership_analysis",
        "allowed": True,
        "access_level": "full",
        "data_source": data_source,
        "last_updated": latest,
        "total_memberships": len(rows),
        "tier_breakdown": tier_counts,
        "renewal_breakdown": renewal_counts,
        "memberships": rows,
    }


def get_rd_project_context(
    project_name: str | None = None,
    role: str = "WORKER",
    assigned_projects: list[str] | None = None,
) -> dict[str, Any]:
    """Read-only lookup of project-scoped R&D architecture specs and constraints."""
    norm_role = normalize_role(role)
    rows, data_source, mirror_ts = _load_table("rd_projects", ("projects",))

    if norm_role == "PUBLIC":
        return {
            "tool": "get_rd_project_context",
            "allowed": False,
            "error": "Access denied: PUBLIC visitors cannot access internal R&D project specs.",
            "data_source": data_source,
            "last_updated": mirror_ts,
            "projects": [],
        }

    assigned_set = _norm_projects(assigned_projects)
    if norm_role in {"INTERN", "WORKER"}:
        if not assigned_set:
            return {
                "tool": "get_rd_project_context",
                "allowed": False,
                "error": f"Access denied for {norm_role}: no assigned_projects provided for project context.",
                "data_source": data_source,
                "last_updated": mirror_ts,
                "projects": [],
            }
        rows = _filter_by_assigned(rows, assigned_set)

    if project_name and project_name.strip():
        target = project_name.strip().upper()
        if norm_role in {"INTERN", "WORKER"} and target not in assigned_set:
            return {
                "tool": "get_rd_project_context",
                "allowed": False,
                "error": f"Access denied for {norm_role}: project '{target}' is not in assigned_projects.",
                "data_source": data_source,
                "last_updated": mirror_ts,
                "projects": [],
            }
        rows = [r for r in rows if _row_matches_project(r, target)]

    latest = _latest_timestamp(rows) or mirror_ts
    return {
        "tool": "get_rd_project_context",
        "allowed": True,
        "data_source": data_source,
        "last_updated": latest,
        "project_filter": project_name.strip().upper() if project_name else None,
        "total_projects": len(rows),
        "projects": rows,
    }
