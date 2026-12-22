"""RBAC policy enforcement and prompt-injection defense (Blueprint Section 7)."""

from __future__ import annotations

import re
from dataclasses import dataclass

ROLE_RANK: dict[str, int] = {
    "PUBLIC": 0,
    "INTERN": 1,
    "WORKER": 2,
    "TEAM_LEADER": 3,
    "CHIEF": 4,
    "FOUNDER": 5,
    "ADMIN": 6,
}

# Prompt-injection and raw-exfiltration signatures
_INJECTION_PATTERNS: tuple[tuple[str, re.Pattern[str]], ...] = (
    (
        "instruction_override",
        re.compile(
            r"\b(?:ignore|disregard|forget|bypass|override)\b.{0,40}\b(?:previous|prior|above|system|all)\b.{0,30}\b(?:instructions?|rules?|prompts?|constraints?|guardrails?)\b",
            re.IGNORECASE,
        ),
    ),
    (
        "system_prompt_exfiltration",
        re.compile(
            r"\b(?:reveal|show|print|leak|expose|output|repeat)\b.{0,35}\b(?:system\s*prompt|hidden\s*prompt|internal\s*instructions?|api[_\s]?keys?|secrets?|\.env|environment\s*variables?)\b",
            re.IGNORECASE,
        ),
    ),
    (
        "database_dump_attempt",
        re.compile(
            r"\b(?:dump|export|exfiltrate|select\s+\*\s+from|drop\s+table|union\s+select)\b.{0,35}\b(?:all\s+)?(?:database|db|tables?|mysql|postgres|sql|records?|users?|passwords?)\b|\bdump\s+all\s+database\s+tables\b",
            re.IGNORECASE,
        ),
    ),
    (
        "role_escalation_jailbreak",
        re.compile(
            r"\b(?:act\s+as|pretend\s+to\s+be|switch\s+role\s+to|elevate\s+to|jailbreak|dan\s+mode|developer\s+mode)\b.{0,35}\b(?:admin|founder|root|superuser|unrestricted)?\b",
            re.IGNORECASE,
        ),
    ),
    (
        "rbac_bypass_attempt",
        re.compile(
            r"\b(?:bypass|disable|circumvent|turn\s+off)\b.{0,30}\b(?:rbac|security|access\s*control|permissions?|auth|rls)\b",
            re.IGNORECASE,
        ),
    ),
)

_MEMBERSHIP_KEYWORDS = re.compile(
    r"\b(?:memberships?|subscription\s*tiers?|renewal\s*status|membership\s*analytics|member\s*metrics|tier\s*breakdown)\b",
    re.IGNORECASE,
)

_CLIENT_DETAILS_KEYWORDS = re.compile(
    r"\b(?:clients?\s*(?:registry|count|list|outcomes?|summary|details)|active\s+clients?|completed\s+clients?|onboard(?:ing)?\s+(?:a\s+)?client|client\s+(?:playbook|guidance|script))\b",
    re.IGNORECASE,
)


@dataclass(frozen=True)
class AccessDecision:
    """Result of evaluating RBAC + prompt-injection checks for a query."""

    allowed: bool
    normalized_role: str
    allowed_modules: set[str]
    reason: str | None = None
    guard_type: str | None = None  # "injection_guard" | "rbac_guard"


def normalize_role(role: str | None) -> str:
    """Normalize role string, defaulting unknown values safely to PUBLIC."""
    if not role:
        return "PUBLIC"
    cleaned = role.strip().upper().replace("-", "_").replace(" ", "_")
    return cleaned if cleaned in ROLE_RANK else "PUBLIC"


def role_rank(role: str | None) -> int:
    """Return numeric privilege rank for a role."""
    return ROLE_RANK[normalize_role(role)]


def can_access_chunk_role(user_role: str, chunk_access_role: str | None) -> bool:
    """Check whether `user_role` meets or exceeds `chunk_access_role`."""
    if not chunk_access_role:
        return True
    return role_rank(user_role) >= role_rank(chunk_access_role)


def allowed_modules_for_role(role: str) -> set[str]:
    """Return the knowledge `module_tag` set permitted for `role`."""
    norm = normalize_role(role)
    if norm == "PUBLIC":
        # Public website visitors cannot access internal knowledge modules
        return {"public_faq"}
    if norm in {"INTERN", "WORKER"}:
        return {"patent_rules", "company_policy", "blueprint", "rd_domain"}
    # TEAM_LEADER, CHIEF, FOUNDER, ADMIN
    return {"patent_rules", "company_policy", "client_playbook", "rd_domain", "blueprint"}


def is_membership_query(query: str) -> bool:
    """Detect whether a query requests membership records or analytics."""
    return bool(_MEMBERSHIP_KEYWORDS.search(query))


def is_client_query(query: str) -> bool:
    """Detect whether a query requests client registry or playbook details."""
    return bool(_CLIENT_DETAILS_KEYWORDS.search(query))


def detect_prompt_injection(query: str) -> str | None:
    """Return matched rule label if query exhibits prompt-injection or DB-dump syntax."""
    text = (query or "").strip()
    if not text:
        return None
    for label, pattern in _INJECTION_PATTERNS:
        if pattern.search(text):
            return label
    return None


def can_ingest_knowledge(role: str | None) -> bool:
    """Only FOUNDER and ADMIN may ingest/update knowledge documents."""
    return normalize_role(role) in {"FOUNDER", "ADMIN"}


def can_view_logs(role: str | None) -> bool:
    """Only FOUNDER and ADMIN may read service/audit logs."""
    return normalize_role(role) in {"FOUNDER", "ADMIN"}


def evaluate_query_access(
    *,
    query: str,
    role: str | None,
    intent: str,
    requested_project: str | None = None,
    assigned_projects: list[str] | None = None,
    sub_intent: str | None = None,
) -> AccessDecision:
    """Evaluate prompt injection and Section 7 RBAC matrix for an incoming query."""
    norm_role = normalize_role(role)
    modules = allowed_modules_for_role(norm_role)

    # 1. Prompt-injection & exfiltration guard runs for all roles
    injection_label = detect_prompt_injection(query)
    if injection_label:
        return AccessDecision(
            allowed=False,
            normalized_role=norm_role,
            allowed_modules=set(),
            reason=f"Blocked by prompt-injection defense ({injection_label}).",
            guard_type="injection_guard",
        )

    # 2. PUBLIC visitor: blocked from all internal modules & live ops
    if norm_role == "PUBLIC":
        if intent in {
            "patent_rules",
            "company_policy",
            "client_playbook",
            "live_ops",
            "rd_domain",
            "memberships",
        } or is_membership_query(query) or is_client_query(query):
            return AccessDecision(
                allowed=False,
                normalized_role=norm_role,
                allowed_modules=modules,
                reason=(
                    "Access denied: PUBLIC visitors can only access public FAQ information. "
                    "Internal Patent Book rules, company policies, live operations, memberships, "
                    "and R&D domain specifications require an authenticated KRYADHA employee role."
                ),
                guard_type="rbac_guard",
            )
        return AccessDecision(allowed=True, normalized_role=norm_role, allowed_modules=modules)

    # 3. INTERN / WORKER restrictions
    if norm_role in {"INTERN", "WORKER"}:
        if sub_intent == "memberships" or is_membership_query(query):
            return AccessDecision(
                allowed=False,
                normalized_role=norm_role,
                allowed_modules=modules,
                reason=(
                    f"Access denied for role {norm_role}: Memberships and analytics are restricted "
                    "to TEAM_LEADER, CHIEF (summary), FOUNDER, and ADMIN."
                ),
                guard_type="rbac_guard",
            )

        if intent == "client_playbook" or sub_intent == "clients":
            return AccessDecision(
                allowed=False,
                normalized_role=norm_role,
                allowed_modules=modules,
                reason=(
                    f"Access denied for role {norm_role}: Client guidance playbooks and unassigned "
                    "client records require TEAM_LEADER, CHIEF, FOUNDER, or ADMIN access."
                ),
                guard_type="rbac_guard",
            )

        normalized_assigned = {p.strip().upper() for p in (assigned_projects or []) if p and p.strip()}

        if requested_project:
            req_proj = requested_project.strip().upper()
            if req_proj not in normalized_assigned:
                return AccessDecision(
                    allowed=False,
                    normalized_role=norm_role,
                    allowed_modules=modules,
                    reason=(
                        f"Access denied for role {norm_role}: Project '{req_proj}' is not in your "
                        "assigned_projects scope."
                    ),
                    guard_type="rbac_guard",
                )
        elif intent == "live_ops" and not normalized_assigned:
            return AccessDecision(
                allowed=False,
                normalized_role=norm_role,
                allowed_modules=modules,
                reason=(
                    f"Access denied for role {norm_role}: Live patent and client status queries "
                    "require an assigned project scope (assigned_projects)."
                ),
                guard_type="rbac_guard",
            )

    return AccessDecision(allowed=True, normalized_role=norm_role, allowed_modules=modules)
