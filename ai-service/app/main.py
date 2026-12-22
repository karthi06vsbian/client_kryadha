"""FastAPI entrypoint for KRYADHA R&D LABS Internal AI Intelligence Service."""

from __future__ import annotations

from contextlib import asynccontextmanager
from typing import Any

from fastapi import FastAPI, Header, HTTPException, Query
from fastapi.middleware.cors import CORSMiddleware

from .config import get_settings
from .knowledge import KnowledgeStore
from .logging_config import configure_logging, get_logger, read_recent_logs
from .models import (
    HealthResponse,
    IngestRequest,
    IngestResponse,
    KnowledgeStatsResponse,
    LogsResponse,
    QueryRequest,
    QueryResponse,
)
from .rbac import can_ingest_knowledge, can_view_logs, normalize_role
from .router import handle_query

logger = get_logger("main")

_STORE: KnowledgeStore | None = None


def get_knowledge_store() -> KnowledgeStore:
    """Return the lazily initialized singleton KnowledgeStore."""
    global _STORE
    if _STORE is None:
        settings = get_settings()
        configure_logging()
        store = KnowledgeStore()
        settings.knowledge_dir.mkdir(parents=True, exist_ok=True)
        count = store.load_from_dir(
            settings.knowledge_dir,
            extra_pdf_paths=settings.extra_pdf_paths or None,
        )
        logger.info("KnowledgeStore loaded %d chunks from %s", count, settings.knowledge_dir)
        _STORE = store
    return _STORE


def reset_knowledge_store() -> None:
    """Reset cached KnowledgeStore (useful for tests after re-indexing)."""
    global _STORE
    _STORE = None


@asynccontextmanager
async def lifespan(_app: FastAPI):
    """Initialize structured logging and warm up the KnowledgeStore on startup."""
    configure_logging()
    get_knowledge_store()
    yield


def create_app() -> FastAPI:
    """Build and configure the FastAPI application."""
    settings = get_settings()
    configure_logging()

    application = FastAPI(
        title="KRYADHA R&D LABS Internal AI Intelligence Service",
        version="1.0.0",
        description=(
            "Hybrid RAG + Read-Only Live Tracker orchestrator for Patent Book rules, "
            "company policies, client playbooks, and domain-specific R&D assistance."
        ),
        lifespan=lifespan,
    )

    application.add_middleware(
        CORSMiddleware,
        allow_origins=settings.cors_origins,
        allow_credentials=True,
        allow_methods=["GET", "POST", "OPTIONS"],
        allow_headers=["*"],
    )

    @application.get("/health", response_model=HealthResponse)
    def health() -> HealthResponse:
        cfg = get_settings()
        store = get_knowledge_store()
        st = store.stats()
        llm_configured = bool(cfg.groq_api_key or cfg.gemini_api_key)
        active_provider = (
            "groq"
            if cfg.groq_api_key
            else ("gemini" if cfg.gemini_api_key else "deterministic")
        )
        return HealthResponse(
            status="ok",
            service="kryadha-ai-service",
            knowledge_chunks=int(st.get("total_chunks", 0)),
            modules=dict(st.get("modules", {})),
            llm_configured=llm_configured,
            llm_provider=active_provider,
            log_path=str(cfg.app_log_path),
            audit_log_path=str(cfg.audit_log_path),
        )

    @application.post("/ai/query", response_model=QueryResponse)
    def query_ai(payload: QueryRequest) -> QueryResponse:
        store = get_knowledge_store()
        return handle_query(payload, store)

    @application.get("/ai/knowledge/stats", response_model=KnowledgeStatsResponse)
    def knowledge_stats() -> KnowledgeStatsResponse:
        store = get_knowledge_store()
        st = store.stats()
        return KnowledgeStatsResponse(
            total_chunks=int(st.get("total_chunks", 0)),
            modules=dict(st.get("modules", {})),
            sources=list(st.get("sources", [])),
        )

    @application.post("/ai/knowledge/ingest", response_model=IngestResponse)
    def ingest_knowledge(
        payload: IngestRequest,
        x_user_role: str | None = Header(default=None, alias="X-User-Role"),
    ) -> IngestResponse:
        caller_role = normalize_role(x_user_role or payload.role)
        if not can_ingest_knowledge(caller_role):
            raise HTTPException(
                status_code=403,
                detail="Forbidden: /ai/knowledge/ingest requires FOUNDER or ADMIN role.",
            )
        store = get_knowledge_store()
        chunks_indexed = store.ingest_markdown(
            title=payload.title,
            module_tag=payload.module_tag,
            markdown_text=payload.markdown_text,
            access_role=payload.access_role,
            project_id=payload.project_id,
        )
        st = store.stats()
        logger.info(
            "Knowledge ingested by role=%s title=%s module=%s chunks=%d",
            caller_role,
            payload.title,
            payload.module_tag,
            chunks_indexed,
        )
        return IngestResponse(
            status="indexed",
            title=payload.title,
            module_tag=payload.module_tag,
            chunks_indexed=chunks_indexed,
            total_chunks=int(st.get("total_chunks", 0)),
        )

    @application.get("/ai/logs", response_model=LogsResponse)
    def get_logs(
        limit: int = Query(default=50, ge=1, le=500),
        role: str | None = Query(default=None),
        x_user_role: str | None = Header(default=None, alias="X-User-Role"),
    ) -> LogsResponse:
        caller_role = normalize_role(x_user_role or role)
        if not can_view_logs(caller_role):
            raise HTTPException(
                status_code=403,
                detail="Forbidden: /ai/logs requires FOUNDER or ADMIN role.",
            )
        data: dict[str, Any] = read_recent_logs(limit=limit)
        return LogsResponse(**data)

    return application


app = create_app()
