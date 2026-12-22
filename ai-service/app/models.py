"""Pydantic request and response schemas for KRYADHA AI Intelligence Service."""

from __future__ import annotations

from typing import Any, Literal

from pydantic import BaseModel, Field, field_validator

VALID_ROLES = (
    "PUBLIC",
    "INTERN",
    "WORKER",
    "TEAM_LEADER",
    "CHIEF",
    "FOUNDER",
    "ADMIN",
)

RoleType = Literal[
    "PUBLIC",
    "INTERN",
    "WORKER",
    "TEAM_LEADER",
    "CHIEF",
    "FOUNDER",
    "ADMIN",
]

IntentType = Literal[
    "patent_rules",
    "company_policy",
    "client_playbook",
    "live_ops",
    "rd_domain",
    "out_of_scope_general",
]

ModuleTagType = Literal[
    "patent_rules",
    "company_policy",
    "client_playbook",
    "rd_domain",
    "blueprint",
]


class QueryRequest(BaseModel):
    """Input payload for POST /ai/query."""

    query: str = Field(..., min_length=1, max_length=2000, description="Employee or visitor question.")
    user_id: str = Field(default="anonymous", min_length=1, max_length=128)
    role: str = Field(default="WORKER", description="Caller RBAC role.")
    project_id: str | None = Field(default=None, max_length=64)
    assigned_projects: list[str] = Field(default_factory=list)
    draft_excerpt: str | None = Field(
        default=None,
        max_length=12000,
        description="Optional live editor HTML or text snapshot for on-demand draft review.",
    )
    task_title: str | None = Field(default=None, max_length=200)
    task_requirements: str | None = Field(default=None, max_length=2000)
    use_llm: bool = Field(default=True, description="Whether to invoke Groq/Gemini when API keys exist.")
    top_k: int = Field(default=5, ge=1, le=20)

    @field_validator("query")
    @classmethod
    def _strip_query(cls, v: str) -> str:
        cleaned = v.strip()
        if not cleaned:
            raise ValueError("query must not be empty")
        return cleaned

    @field_validator("role")
    @classmethod
    def _normalize_role(cls, v: str) -> str:
        return v.strip().upper() or "PUBLIC"


class VerifiedReference(BaseModel):
    """Grounded citation pointing to a Patent Book section, SOP, or live tracker."""

    source_type: Literal["knowledge", "live_tool", "policy"] = "knowledge"
    document_title: str
    section_ref: str
    module_tag: str | None = None
    chunk_id: str | None = None
    last_updated: str | None = None
    score: float | None = None


class QueryResponse(BaseModel):
    """Standardized 4-part KRYADHA response envelope."""

    intent: str
    quick_verdict: str
    step_by_step_plan: list[str] = Field(default_factory=list)
    verified_references: list[VerifiedReference] = Field(default_factory=list)
    follow_up_chips: list[str] = Field(default_factory=list)
    tool_results: dict[str, Any] = Field(default_factory=dict)
    provider_used: str = "deterministic"
    latency_ms: float = 0.0
    blocked: bool = False
    block_reason: str | None = None
    data_source: str | None = None
    draft_check: dict[str, Any] | None = None


class IngestRequest(BaseModel):
    """Payload for POST /ai/knowledge/ingest (FOUNDER / ADMIN only)."""

    title: str = Field(..., min_length=2, max_length=200)
    module_tag: ModuleTagType
    markdown_text: str = Field(..., min_length=10, max_length=200_000)
    access_role: RoleType = "WORKER"
    project_id: str | None = Field(default=None, max_length=64)
    role: str | None = Field(default=None, description="Optional caller role fallback if header omitted.")


class IngestResponse(BaseModel):
    """Result of indexing a new knowledge Markdown document."""

    status: str
    title: str
    module_tag: str
    chunks_indexed: int
    total_chunks: int


class HealthResponse(BaseModel):
    """Service liveness and knowledge readiness summary."""

    status: str
    service: str
    knowledge_chunks: int
    modules: dict[str, int]
    llm_configured: bool
    llm_provider: str
    log_path: str
    audit_log_path: str


class KnowledgeStatsResponse(BaseModel):
    """Aggregated index statistics from KnowledgeStore."""

    total_chunks: int
    modules: dict[str, int]
    sources: list[str]


class LogsResponse(BaseModel):
    """Recent structured audit and application logs (FOUNDER / ADMIN only)."""

    audit: list[dict[str, Any]]
    app_logs: list[dict[str, Any]]
    audit_log_path: str
    app_log_path: str
