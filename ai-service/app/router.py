"""Hybrid Intent Router & Orchestrator connecting RBAC, KnowledgeStore, Tools, and Synthesizer."""

from __future__ import annotations

import re
import time
from typing import Any

from .draft_check import analyze_draft_excerpt
from .knowledge import KnowledgeStore
from .llm import synthesize_response
from .logging_config import get_logger, record_audit_event
from .models import QueryRequest, QueryResponse
from .rbac import can_access_chunk_role, evaluate_query_access, is_client_query, is_membership_query
from .tools import (
    get_client_summary,
    get_membership_analysis,
    get_ongoing_patents,
    get_rd_project_context,
    list_known_project_names,
)

logger = get_logger("router")

_LIVE_OPS_RE = re.compile(
    r"\b(?:ongoing|current\s+(?:status|stage|filing)|how\s+many|live\s+(?:status|tracker|count)|"
    r"active\s+clients?|completed\s+clients?|client\s+(?:count|summary|outcomes?)|"
    r"prosecution\s+stage|membership\s+analytics|memberships?|renewal\s+status)\b",
    re.IGNORECASE,
)

_PATENT_RULES_RE = re.compile(
    r"\b(?:patent|abstract|claims?|antecedent|drawings?|reference\s+numerals?|prior\s+art|"
    r"embodiments?|description\s+drafting|legal\s+patent\s+agent|ipr|filing\s+(?:process|workflow|checklist)|"
    r"patent\s+book|disclosure|p[1-6])\b",
    re.IGNORECASE,
)

_CLIENT_PLAYBOOK_RE = re.compile(
    r"\b(?:client\s+(?:guidance|playbook|script|briefing|onboarding)|"
    r"(?:guide|onboard(?:ing)?|brief(?:ing)?)\b.{0,35}\bclient|"
    r"first\s+week\b.{0,25}\bclient|nda/ipr\s+briefing)\b",
    re.IGNORECASE,
)

_COMPANY_POLICY_RE = re.compile(
    r"\b(?:company\s+(?:policy|policies|rules?|regulations?|verticals?)|code\s+of\s+conduct|"
    r"confidentiality|commercialisation|commercialization|submit\s+work|download\s+word|"
    r"kryadha\s+r&d\s+labs|portal\s+workflow|employee\s+compliance)\b",
    re.IGNORECASE,
)

_RD_DOMAIN_RE = re.compile(
    r"\b(?:r&d\s+(?:domain|project|spec|architecture|bot|team|notes?)|"
    r"domain\s+breakdown|technical\s+constraints?|tech\s+stack|hardware\s+project|"
    r"iot\s+hardware|embedded\s+hardware|edge\s+ai\s+project|photonics|"
    r"mirage|hydra|invictus|microcosmos|saccade|eroad)\b",
    re.IGNORECASE,
)


def extract_project_name(query: str, explicit_project_id: str | None = None) -> str | None:
    """Resolve target project codename from explicit field or query text."""
    if explicit_project_id and explicit_project_id.strip():
        return explicit_project_id.strip().upper()
    upper_q = query.upper()
    for proj in list_known_project_names():
        if re.search(rf"\b{re.escape(proj)}\b", upper_q):
            return proj
    return None


def classify_intent(query: str) -> tuple[str, str | None]:
    """Classify query into blueprint intent and optional live_ops sub-intent.

    Intents: `patent_rules`, `company_policy`, `client_playbook`,
             `live_ops`, `rd_domain`, `out_of_scope_general`.
    """
    if is_membership_query(query):
        return "live_ops", "memberships"

    if _CLIENT_PLAYBOOK_RE.search(query):
        return "client_playbook", None

    if _LIVE_OPS_RE.search(query):
        if is_client_query(query):
            return "live_ops", "clients"
        return "live_ops", "patents"

    if _PATENT_RULES_RE.search(query):
        return "patent_rules", None

    if _COMPANY_POLICY_RE.search(query):
        return "company_policy", None

    if _RD_DOMAIN_RE.search(query):
        return "rd_domain", None

    return "out_of_scope_general", None


def _filter_chunks_by_role(
    store: KnowledgeStore,
    chunks: list[dict[str, Any]],
    user_role: str,
    assigned_projects: list[str] | None,
) -> list[dict[str, Any]]:
    """Enforce chunk-level access_role and project isolation for INTERN/WORKER."""
    role_map: dict[str, str] = {}
    if hasattr(store, "chunks"):
        for ch in getattr(store, "chunks", []):
            cid = getattr(ch, "chunk_id", None)
            ar = getattr(ch, "access_role", None)
            if cid and ar:
                role_map[cid] = str(ar)

    assigned_set = {p.strip().upper() for p in (assigned_projects or []) if p and p.strip()}
    filtered: list[dict[str, Any]] = []
    for c in chunks:
        cid = c.get("chunk_id")
        chunk_role = c.get("access_role") or role_map.get(str(cid), "WORKER")
        if not can_access_chunk_role(user_role, chunk_role):
            continue
        c_proj = c.get("project_id")
        if user_role in {"INTERN", "WORKER"} and c_proj:
            if str(c_proj).strip().upper() not in assigned_set:
                continue
        filtered.append(c)
    return filtered


def handle_query(request: QueryRequest, store: KnowledgeStore) -> QueryResponse:
    """Execute end-to-end RBAC, retrieval, read-only tools, synthesis, and audit logging."""
    t0 = time.perf_counter()
    intent, sub_intent = classify_intent(request.query)
    if request.draft_excerpt and intent == "out_of_scope_general":
        intent = "patent_rules"
    target_project = extract_project_name(request.query, request.project_id)

    decision = evaluate_query_access(
        query=request.query,
        role=request.role,
        intent=intent,
        requested_project=target_project,
        assigned_projects=request.assigned_projects,
        sub_intent=sub_intent,
    )

    if not decision.allowed:
        latency_ms = (time.perf_counter() - t0) * 1000.0
        guard = decision.guard_type or "rbac_guard"
        record_audit_event(
            user_id=request.user_id,
            role=decision.normalized_role,
            intent=intent,
            allowed=False,
            tools_called=[],
            chunk_refs=[],
            latency_ms=latency_ms,
            provider=guard,
            project_id=target_project,
            blocked_reason=decision.reason,
            query_preview=request.query,
        )
        return QueryResponse(
            intent=intent,
            quick_verdict=decision.reason or "Request blocked by KRYADHA security policy.",
            step_by_step_plan=[
                "Verify your signed-in employee role and assigned project scope.",
                "Contact the Admin or Founder Lead if you require elevated access.",
            ],
            verified_references=[],
            follow_up_chips=["Ask About Patent Rules", "Check Service Health"],
            tool_results={},
            provider_used=guard,
            latency_ms=round(latency_ms, 2),
            blocked=True,
            block_reason=decision.reason,
        )

    # 1. Knowledge retrieval (scoped to allowed modules)
    module_filter = intent if intent in decision.allowed_modules else None
    raw_chunks = store.search(
        query=request.query,
        module_tag=module_filter,
        allowed_modules=decision.allowed_modules,
        project_id=target_project,
        top_k=request.top_k,
    )
    # Fallback broader search across all allowed modules if strict module_tag returned nothing
    if not raw_chunks and module_filter is not None:
        raw_chunks = store.search(
            query=request.query,
            module_tag=None,
            allowed_modules=decision.allowed_modules,
            project_id=target_project,
            top_k=request.top_k,
        )

    chunks = _filter_chunks_by_role(
        store,
        raw_chunks,
        decision.normalized_role,
        request.assigned_projects,
    )

    # For general out-of-scope queries, suppress weak partial keyword overlaps so
    # general technical questions clearly receive the General LLM Guidance tag.
    if intent == "out_of_scope_general" and chunks:
        q_low = request.query.lower()
        is_org_mention = any(k in q_low for k in ("kryadha", "kalakkad", "muthu", "portal", "trident"))
        if not is_org_mention and float(chunks[0].get("score") or 0.0) < 0.72:
            chunks = []

    # 2. Read-only live tracker tool calls
    tools_called: list[str] = []
    tool_results: dict[str, Any] = {}

    if intent == "live_ops":
        if sub_intent == "memberships":
            tools_called.append("get_membership_analysis")
            tool_results["get_membership_analysis"] = get_membership_analysis(
                role=decision.normalized_role
            )
        else:
            if sub_intent in {"patents", None} or target_project or "patent" in request.query.lower():
                tools_called.append("get_ongoing_patents")
                tool_results["get_ongoing_patents"] = get_ongoing_patents(
                    project_name=target_project,
                    role=decision.normalized_role,
                    assigned_projects=request.assigned_projects,
                )
            if sub_intent == "clients" or "client" in request.query.lower():
                tools_called.append("get_client_summary")
                tool_results["get_client_summary"] = get_client_summary(
                    role=decision.normalized_role,
                    assigned_projects=request.assigned_projects,
                )
    elif intent == "rd_domain":
        if target_project or decision.normalized_role not in {"INTERN", "WORKER"} or request.assigned_projects:
            tools_called.append("get_rd_project_context")
            tool_results["get_rd_project_context"] = get_rd_project_context(
                project_name=target_project,
                role=decision.normalized_role,
                assigned_projects=request.assigned_projects,
            )

    draft_check = analyze_draft_excerpt(request.draft_excerpt)

    # 3. Synthesize 4-part response
    synth = synthesize_response(
        query=request.query,
        intent=intent,
        role=decision.normalized_role,
        chunks=chunks,
        tool_results=tool_results,
        use_llm=request.use_llm,
        project_id=target_project,
        draft_check=draft_check,
        task_title=request.task_title,
        task_requirements=request.task_requirements,
    )

    latency_ms = (time.perf_counter() - t0) * 1000.0
    chunk_refs = [f"{c.get('document_title')}:{c.get('section_ref')}" for c in chunks]

    data_source = None
    for res in tool_results.values():
        if isinstance(res, dict) and res.get("data_source"):
            data_source = str(res["data_source"])
            break

    record_audit_event(
        user_id=request.user_id,
        role=decision.normalized_role,
        intent=intent,
        allowed=True,
        tools_called=tools_called,
        chunk_refs=chunk_refs,
        latency_ms=latency_ms,
        provider=synth.provider_used,
        project_id=target_project,
        query_preview=request.query,
    )

    return QueryResponse(
        intent=intent,
        quick_verdict=synth.quick_verdict,
        step_by_step_plan=synth.step_by_step_plan,
        verified_references=synth.verified_references,
        follow_up_chips=synth.follow_up_chips,
        tool_results=tool_results,
        provider_used=synth.provider_used,
        latency_ms=round(latency_ms, 2),
        blocked=False,
        data_source=data_source,
        draft_check={
            k: v for k, v in draft_check.items() if k != "excerpt_preview"
        }
        if draft_check
        else None,
    )
