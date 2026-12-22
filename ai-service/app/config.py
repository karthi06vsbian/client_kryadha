"""Configuration loader for KRYADHA AI Intelligence Service.

Reads settings from environment variables, falling back to `ai-service/.env`
and then `backend/.env` for shared secrets such as GROQ_API_KEY, GROQ_MODEL,
and DATABASE_URL.
"""

from __future__ import annotations

import os
from dataclasses import dataclass, field
from functools import lru_cache
from pathlib import Path

from dotenv import dotenv_values

APP_DIR = Path(__file__).resolve().parent
AI_SERVICE_ROOT = APP_DIR.parent
REPO_ROOT = AI_SERVICE_ROOT.parent


def _load_env_map() -> dict[str, str]:
    """Merge backend/.env -> ai-service/.env -> process env (non-empty overrides)."""
    merged: dict[str, str] = {}
    for env_path in (REPO_ROOT / "backend" / ".env", AI_SERVICE_ROOT / ".env"):
        if env_path.is_file():
            raw = dotenv_values(env_path)
            for k, v in raw.items():
                if v is not None and str(v).strip() != "":
                    merged[k] = str(v).strip()
    for k, v in os.environ.items():
        if v is not None and str(v).strip() != "":
            merged[k] = str(v).strip()
    return merged


def _discover_blueprint_pdfs() -> list[Path]:
    """Locate blueprint PDFs if present locally without hard-failing."""
    candidates = [
        REPO_ROOT / "KRYADHA_RD_LABS_Internal_AI_Chatbot_Blueprint_EN.pdf",
        REPO_ROOT / "backend" / "src" / "resources" / "KRYADHA_RD_LABS_Internal_AI_Chatbot_Blueprint_EN.pdf",
        AI_SERVICE_ROOT / "knowledge" / "KRYADHA_RD_LABS_Internal_AI_Chatbot_Blueprint_EN.pdf",
    ]
    return [p for p in candidates if p.is_file()]


@dataclass(frozen=True)
class Settings:
    """Resolved runtime configuration for the AI service."""

    ai_service_root: Path = AI_SERVICE_ROOT
    repo_root: Path = REPO_ROOT
    knowledge_dir: Path = AI_SERVICE_ROOT / "knowledge"
    data_dir: Path = AI_SERVICE_ROOT / "data"
    fallback_data_path: Path = AI_SERVICE_ROOT / "data" / "live_ops_fallback.json"
    logs_dir: Path = AI_SERVICE_ROOT / "logs"
    app_log_path: Path = AI_SERVICE_ROOT / "logs" / "ai_service.log"
    audit_log_path: Path = AI_SERVICE_ROOT / "logs" / "audit.jsonl"

    ai_provider: str = "groq"
    groq_api_key: str = ""
    groq_model: str = "llama-3.3-70b-versatile"
    gemini_api_key: str = ""
    gemini_model: str = "gemini-2.5-flash"
    database_url: str = ""
    db_connect_timeout_sec: float = 1.0

    log_level: str = "INFO"
    cors_origins: list[str] = field(
        default_factory=lambda: [
            "http://localhost:3100",
            "http://localhost:3101",
            "http://127.0.0.1:3100",
            "http://127.0.0.1:3101",
        ]
    )
    extra_pdf_paths: list[Path] = field(default_factory=_discover_blueprint_pdfs)


@lru_cache(maxsize=1)
def get_settings() -> Settings:
    """Load and cache service settings from `.env` files and process env."""
    env = _load_env_map()

    cors_raw = env.get("CORS_ORIGINS") or env.get("FRONTEND_URL") or ""
    cors_origins = [
        "http://localhost:3100",
        "http://localhost:3101",
        "http://127.0.0.1:3100",
        "http://127.0.0.1:3101",
    ]
    if cors_raw:
        for item in cors_raw.split(","):
            origin = item.strip().rstrip("/")
            if origin and origin not in cors_origins:
                cors_origins.append(origin)

    timeout_raw = env.get("DB_CONNECT_TIMEOUT_SEC") or env.get("MYSQL_READONLY_TIMEOUT") or "1.0"
    try:
        db_timeout = max(0.2, min(5.0, float(timeout_raw)))
    except ValueError:
        db_timeout = 1.0

    return Settings(
        ai_provider=env.get("AI_PROVIDER", "groq").lower(),
        groq_api_key=env.get("GROQ_API_KEY") or env.get("AI_API_KEY") or "",
        groq_model=env.get("GROQ_MODEL") or env.get("AI_MODEL") or "llama-3.3-70b-versatile",
        gemini_api_key=env.get("GEMINI_API_KEY") or env.get("GOOGLE_API_KEY") or "",
        gemini_model=env.get("GEMINI_MODEL") or "gemini-2.5-flash",
        database_url=env.get("DATABASE_URL", ""),
        db_connect_timeout_sec=db_timeout,
        log_level=env.get("LOG_LEVEL", "INFO").upper(),
        cors_origins=cors_origins,
    )


def reset_settings_cache() -> None:
    """Clear cached settings (useful in tests when env vars change)."""
    get_settings.cache_clear()
