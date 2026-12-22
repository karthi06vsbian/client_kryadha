"""Structured application logging and JSONL audit trail for KRYADHA AI Service."""

from __future__ import annotations

import json
import logging
from collections import deque
from datetime import datetime, timezone
from logging.handlers import RotatingFileHandler
from pathlib import Path
from threading import Lock
from typing import Any

import structlog

from .config import get_settings

_LOG_LOCK = Lock()
_AUDIT_RING: deque[dict[str, Any]] = deque(maxlen=500)
_CONFIGURED = False


class _JsonLineFormatter(logging.Formatter):
    """Formats standard Python log records as compact JSON lines."""

    def format(self, record: logging.LogRecord) -> str:
        payload: dict[str, Any] = {
            "timestamp": datetime.fromtimestamp(record.created, tz=timezone.utc).isoformat(),
            "level": record.levelname,
            "logger": record.name,
            "message": record.getMessage(),
        }
        if record.exc_info:
            payload["exc_info"] = self.formatException(record.exc_info)
        extra_fields = getattr(record, "structured", None)
        if isinstance(extra_fields, dict):
            payload.update(extra_fields)
        return json.dumps(payload, ensure_ascii=False, default=str)


def configure_logging(force: bool = False) -> logging.Logger:
    """Configure rotating file JSON logging + console output + structlog."""
    global _CONFIGURED
    settings = get_settings()
    settings.logs_dir.mkdir(parents=True, exist_ok=True)

    root_logger = logging.getLogger("kryadha_ai")
    if _CONFIGURED and not force:
        return root_logger

    with _LOG_LOCK:
        if _CONFIGURED and not force:
            return root_logger

        level = getattr(logging, settings.log_level, logging.INFO)
        root_logger.setLevel(level)
        root_logger.propagate = False

        # Close and clear existing handlers on force reconfig
        for existing in list(root_logger.handlers):
            root_logger.removeHandler(existing)
            try:
                existing.close()
            except OSError:
                pass

        file_handler = RotatingFileHandler(
            settings.app_log_path,
            maxBytes=2 * 1024 * 1024,
            backupCount=5,
            encoding="utf-8",
        )
        file_handler.setLevel(level)
        file_handler.setFormatter(_JsonLineFormatter())

        console_handler = logging.StreamHandler()
        console_handler.setLevel(level)
        console_handler.setFormatter(
            logging.Formatter("%(asctime)s [%(levelname)s] %(name)s: %(message)s")
        )

        root_logger.addHandler(file_handler)
        root_logger.addHandler(console_handler)

        structlog.configure(
            processors=[
                structlog.stdlib.filter_by_level,
                structlog.stdlib.add_logger_name,
                structlog.stdlib.add_log_level,
                structlog.processors.TimeStamper(fmt="iso", utc=True),
                structlog.processors.StackInfoRenderer(),
                structlog.processors.format_exc_info,
                structlog.processors.JSONRenderer(),
            ],
            wrapper_class=structlog.stdlib.BoundLogger,
            logger_factory=structlog.stdlib.LoggerFactory(),
            cache_logger_on_first_use=True,
        )

        _CONFIGURED = True
        return root_logger


def get_logger(name: str = "kryadha_ai") -> logging.Logger:
    """Return a child logger under `kryadha_ai`, ensuring logging is configured."""
    configure_logging()
    if name.startswith("kryadha_ai"):
        return logging.getLogger(name)
    return logging.getLogger(f"kryadha_ai.{name}")


def record_audit_event(
    *,
    user_id: str,
    role: str,
    intent: str,
    allowed: bool,
    tools_called: list[str],
    chunk_refs: list[str],
    latency_ms: float,
    provider: str,
    project_id: str | None = None,
    blocked_reason: str | None = None,
    query_preview: str | None = None,
) -> dict[str, Any]:
    """Persist a structured audit entry to `audit.jsonl`, in-memory ring, and app log."""
    settings = get_settings()
    settings.logs_dir.mkdir(parents=True, exist_ok=True)

    entry: dict[str, Any] = {
        "timestamp": datetime.now(timezone.utc).isoformat(),
        "user_id": user_id,
        "role": role,
        "intent": intent,
        "allowed": allowed,
        "tools_called": list(tools_called),
        "chunk_refs": list(chunk_refs),
        "latency_ms": round(float(latency_ms), 2),
        "provider": provider,
        "project_id": project_id,
        "blocked_reason": blocked_reason,
        "query_preview": (query_preview or "")[:140],
    }

    line = json.dumps(entry, ensure_ascii=False)
    with _LOG_LOCK:
        _AUDIT_RING.append(entry)
        with settings.audit_log_path.open("a", encoding="utf-8") as fh:
            fh.write(line + "\n")
            fh.flush()

    logger = get_logger("audit")
    logger.info(
        "ai_query_audit user=%s role=%s intent=%s allowed=%s provider=%s latency_ms=%.2f",
        user_id,
        role,
        intent,
        allowed,
        provider,
        entry["latency_ms"],
        extra={"structured": entry},
    )
    return entry


def _tail_jsonl(path: Path, limit: int) -> list[dict[str, Any]]:
    if not path.is_file():
        return []
    lines = path.read_text(encoding="utf-8", errors="replace").splitlines()
    out: list[dict[str, Any]] = []
    for raw in lines[-limit:]:
        raw = raw.strip()
        if not raw:
            continue
        try:
            out.append(json.loads(raw))
        except json.JSONDecodeError:
            out.append({"raw": raw})
    return out


def read_recent_logs(limit: int = 50) -> dict[str, Any]:
    """Return recent audit entries and application log lines."""
    settings = get_settings()
    safe_limit = max(1, min(limit, 500))

    audit_entries = _tail_jsonl(settings.audit_log_path, safe_limit)
    if not audit_entries and _AUDIT_RING:
        audit_entries = list(_AUDIT_RING)[-safe_limit:]

    app_entries = _tail_jsonl(settings.app_log_path, safe_limit)
    return {
        "audit": audit_entries,
        "app_logs": app_entries,
        "audit_log_path": str(settings.audit_log_path),
        "app_log_path": str(settings.app_log_path),
    }
