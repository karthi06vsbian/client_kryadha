"""4-Part Response Synthesizer (Groq / Gemini LLM + deterministic grounded fallback).

Implements Blueprint Section 5 (Strict Grounding Guardrails) and Section 6
(Quick Verdict, Step-by-Step Plan, Verified Reference, Follow-Up Chips).
"""

from __future__ import annotations

import json
import re
from dataclasses import dataclass
from typing import Any

from .config import get_settings
from .logging_config import get_logger
from .models import VerifiedReference

logger = get_logger("llm")

MISSING_INFO_VERDICT = (
    "This information is not currently updated in the KRYADHA database. "
    "Please verify directly with the IPR or Admin Lead before proceeding."
)
GENERAL_GUIDANCE_TAG = "[General LLM Guidance — not in KRYADHA guidelines]"

_SYSTEM_PROMPT = """You are the KRYADHA R&D LABS Internal AI Intelligence Assistant.
Follow these strict rules:
1. Ground every internal claim ONLY in the provided KRYADHA knowledge chunks and read-only tool outputs.
2. NEVER invent patent rules, filing fees, legal requirements, client counts, or project statuses.
3. If the query is KRYADHA-specific and neither knowledge chunks nor tool results contain the answer, set quick_verdict to:
   "This information is not currently updated in the KRYADHA database. Please verify directly with the IPR or Admin Lead before proceeding."
4. If the query is a general technical/R&D question not covered by KRYADHA documents (intent == "out_of_scope_general"), prefix quick_verdict with "[General LLM Guidance — not in KRYADHA guidelines] ".
5. Return ONLY a valid JSON object with keys:
   - "quick_verdict": string (1-2 crisp executive sentences)
   - "step_by_step_plan": array of 3-6 concise actionable numbered/bullet step strings
   - "follow_up_chips": array of 2-4 short follow-up prompt strings (max 6 words each)
"""


@dataclass
class SynthesisResult:
    """Output produced by the LLM or deterministic grounded synthesizer."""

    quick_verdict: str
    step_by_step_plan: list[str]
    verified_references: list[VerifiedReference]
    follow_up_chips: list[str]
    provider_used: str


def _default_chips_for_intent(intent: str, project_id: str | None = None) -> list[str]:
    if intent == "patent_rules":
        return [
            "Show Abstract Rules",
            "Legal Agent Handoff Checklist",
            "Check Claim Antecedent Rules",
        ]
    if intent == "company_policy":
        return [
            "Confidentiality & IP Hygiene",
            "Commercialisation Verticals",
            "Portal Submission Workflow",
        ]
    if intent == "client_playbook":
        return [
            "Week-1 Client Onboarding Script",
            "NDA & IPR Briefing Steps",
            "Check Active Client Outcomes",
        ]
    if intent == "live_ops":
        chips = [
            "Check All Ongoing Patents",
            "View Active Client Summary",
        ]
        if project_id:
            chips.insert(0, f"Show {project_id} R&D Specs")
        return chips
    if intent == "rd_domain":
        return [
            f"Check {project_id or 'HYDRA'} Patent Status",
            "Hardware & Firmware Constraints",
            "Review Patent Filing Rules",
        ]
    return [
        "Ask About Patent Rules",
        "Check Ongoing Patent Status",
        "View R&D Project Context",
    ]


def _build_references(
    chunks: list[dict[str, Any]],
    tool_results: dict[str, Any],
) -> list[VerifiedReference]:
    refs: list[VerifiedReference] = []
    seen_keys: set[tuple[str, str]] = set()

    for c in chunks:
        doc_title = str(c.get("document_title") or "KRYADHA Knowledge Base")
        sec_ref = str(c.get("section_ref") or "General")
        key = (doc_title, sec_ref)
        if key in seen_keys:
            continue
        seen_keys.add(key)
        refs.append(
            VerifiedReference(
                source_type="knowledge",
                document_title=doc_title,
                section_ref=sec_ref,
                module_tag=c.get("module_tag"),
                chunk_id=c.get("chunk_id"),
                score=round(float(c["score"]), 4) if c.get("score") is not None else None,
            )
        )

    for tool_name, payload in tool_results.items():
        if not isinstance(payload, dict) or not payload.get("allowed", False):
            continue
        data_source = str(payload.get("data_source") or "local_tracker_mirror")
        last_updated = str(payload.get("last_updated") or "")
        refs.append(
            VerifiedReference(
                source_type="live_tool",
                document_title=f"Live Operations Tool ({tool_name})",
                section_ref=f"source={data_source}",
                module_tag="live_ops",
                last_updated=last_updated or None,
            )
        )
    return refs


def _extract_action_lines(text: str, max_items: int = 4) -> list[str]:
    """Extract clean sentence/bullet items from Markdown chunk content."""
    lines: list[str] = []
    for raw in text.splitlines():
        cleaned = raw.strip()
        if not cleaned or cleaned.startswith("#"):
            continue
        cleaned = re.sub(r"^[-*•]\s+", "", cleaned)
        cleaned = re.sub(r"^\d+[.)]\s+", "", cleaned)
        cleaned = re.sub(r"\*\*([^*]+)\*\*", r"\1", cleaned)
        cleaned = re.sub(r"`([^`]+)`", r"\1", cleaned)
        cleaned = cleaned.strip()
        if len(cleaned) >= 12:
            lines.append(cleaned)
        if len(lines) >= max_items:
            break
    if not lines and text.strip():
        # Split into sentences if single paragraph
        sentences = [s.strip() for s in re.split(r"(?<=[.!?])\s+", text.strip()) if len(s.strip()) >= 12]
        lines.extend(sentences[:max_items])
    return lines


def _summarize_tool_results(tool_results: dict[str, Any]) -> tuple[list[str], list[str]]:
    """Build quick verdict fragments and step-by-step items from read-only tool outputs."""
    verdicts: list[str] = []
    steps: list[str] = []

    patents_res = tool_results.get("get_ongoing_patents")
    if isinstance(patents_res, dict) and patents_res.get("allowed"):
        count = patents_res.get("total_ongoing", 0)
        src = patents_res.get("data_source", "local_tracker_mirror")
        ts = patents_res.get("last_updated", "")
        patents = patents_res.get("patents") or []
        verdicts.append(
            f"{count} ongoing patent record(s) retrieved from {src} (updated {ts})."
        )
        for p in patents[:5]:
            name = p.get("project_name") or p.get("title") or p.get("patent_id") or "Patent"
            stage = p.get("current_stage") or "Unknown stage"
            agent = p.get("legal_agent_name") or "Unassigned agent"
            app_no = p.get("application_no") or "Pending App No."
            steps.append(
                f"{name} ({app_no}): stage='{stage}', legal_agent='{agent}', last_updated={p.get('last_updated', ts)}."
            )

    clients_res = tool_results.get("get_client_summary")
    if isinstance(clients_res, dict) and clients_res.get("allowed"):
        total = clients_res.get("total_clients", 0)
        active = clients_res.get("active_clients", 0)
        completed = clients_res.get("completed_clients", 0)
        src = clients_res.get("data_source", "local_tracker_mirror")
        ts = clients_res.get("last_updated", "")
        verdicts.append(
            f"Client registry ({src}, updated {ts}): {total} total ({active} active, {completed} completed)."
        )
        for c in (clients_res.get("clients") or [])[:4]:
            steps.append(
                f"Client {c.get('client_name') or c.get('client_id')}: status={c.get('status')}, "
                f"stage='{c.get('guidance_stage')}', lead='{c.get('assigned_lead')}'."
            )

    memberships_res = tool_results.get("get_membership_analysis")
    if isinstance(memberships_res, dict) and memberships_res.get("allowed"):
        total_m = memberships_res.get("total_memberships", 0)
        tiers = memberships_res.get("tier_breakdown") or {}
        renewals = memberships_res.get("renewal_breakdown") or {}
        src = memberships_res.get("data_source", "local_tracker_mirror")
        verdicts.append(
            f"Memberships ({memberships_res.get('access_level', 'summary')}, {src}): {total_m} tracked records."
        )
        if tiers:
            steps.append(f"Tier breakdown: {json.dumps(tiers)}.")
        if renewals:
            steps.append(f"Renewal breakdown: {json.dumps(renewals)}.")
        for m in (memberships_res.get("memberships") or [])[:3]:
            steps.append(
                f"Member {m.get('member_name') or m.get('membership_id')}: tier={m.get('tier')}, renewal={m.get('renewal_status')}."
            )

    rd_res = tool_results.get("get_rd_project_context")
    if isinstance(rd_res, dict) and rd_res.get("allowed"):
        projects = rd_res.get("projects") or []
        if projects:
            verdicts.append(f"R&D project tracker matched {len(projects)} project(s).")
            for proj in projects[:3]:
                pname = proj.get("project_name") or proj.get("project_id")
                domain = proj.get("domain") or "R&D"
                stack = proj.get("tech_stack") or "See project notes"
                milestone = proj.get("milestone_status") or "Active"
                steps.append(
                    f"Project {pname} [{domain}]: milestone='{milestone}', tech_stack='{stack}'."
                )

    return verdicts, steps


_SPECIFIC_FACT_TERMS = (
    "reimbursement",
    "salary",
    "stipend",
    "password",
    "wifi",
    "wi-fi",
    "filing fee",
    "filing fees",
    "government fee",
    "gst",
    "bank account",
)


def _has_ungrounded_specific_ask(query: str, chunks: list[dict[str, Any]], tool_results: dict[str, Any]) -> bool:
    """Return True if query asks for specific operational facts absent from retrieved context."""
    q_low = query.lower()
    matched_terms = [t for t in _SPECIFIC_FACT_TERMS if t in q_low]
    if not matched_terms:
        return False
    combined = " ".join(str(c.get("content_text") or "").lower() for c in chunks)
    combined += " " + json.dumps(tool_results, ensure_ascii=False, default=str).lower()
    return not any(term in combined for term in matched_terms)


def _deterministic_synthesize(
    *,
    query: str,
    intent: str,
    chunks: list[dict[str, Any]],
    tool_results: dict[str, Any],
    project_id: str | None = None,
    draft_check: dict[str, Any] | None = None,
) -> SynthesisResult:
    """Offline/deterministic grounded 4-part synthesizer."""
    refs = _build_references(chunks, tool_results)
    tool_verdicts, tool_steps = _summarize_tool_results(tool_results)
    chips = _default_chips_for_intent(intent, project_id)

    has_allowed_tools = bool(tool_verdicts)
    has_chunks = bool(chunks)

    if intent == "out_of_scope_general" and not has_chunks and not has_allowed_tools:
        return SynthesisResult(
            quick_verdict=(
                f"{GENERAL_GUIDANCE_TAG} Offline deterministic mode is active and no KRYADHA "
                "document matches this general question. Configure GROQ_API_KEY or consult your R&D Lead."
            ),
            step_by_step_plan=[
                "Confirm whether this topic relates to an active KRYADHA R&D project or Patent Book rule.",
                "For general engineering guidance via LLM, enable GROQ_API_KEY in ai-service/.env and set use_llm=true.",
                "Verify final architectural decisions with your Team Leader or Chief before implementation.",
            ],
            verified_references=[],
            follow_up_chips=chips,
            provider_used="deterministic",
        )

    if (not has_chunks and not has_allowed_tools) or _has_ungrounded_specific_ask(query, chunks, tool_results):
        return SynthesisResult(
            quick_verdict=MISSING_INFO_VERDICT,
            step_by_step_plan=[
                "No verified section in the KRYADHA Knowledge Base or live tracker matched your query.",
                "Rephrase with specific project names (e.g., HYDRA, MIRAGE) or Patent Book rule numbers.",
                "Escalate directly to the IPR Lead or Admin Lead before taking action.",
            ],
            verified_references=[],
            follow_up_chips=chips,
            provider_used="deterministic",
        )

    steps: list[str] = []
    if draft_check:
        wc = draft_check.get("word_count", 0)
        missing = draft_check.get("missing_sections") or []
        placeholders = draft_check.get("placeholders_found") or []
        if missing:
            steps.append(
                f"Live draft ({wc} words) is missing [P1] section(s): {', '.join(missing[:5])}."
            )
        else:
            steps.append(f"Live draft ({wc} words) covers all 8 core [P1] patent sections.")
        if placeholders:
            steps.append(
                f"Remove [P5] placeholder text before submitting: {', '.join(placeholders)}."
            )
        if draft_check.get("has_secret_risk"):
            steps.append(
                "[P5] Potential API key or private credential detected in draft — remove immediately."
            )
    steps.extend(tool_steps)

    chunk_lines: list[str] = []
    for c in chunks[:3]:
        extracted = _extract_action_lines(str(c.get("content_text") or ""), max_items=3)
        for line in extracted:
            if line not in steps and line not in chunk_lines:
                chunk_lines.append(line)

    steps.extend(chunk_lines[: max(1, 6 - len(steps))])
    if not steps:
        steps.append("Review the cited KRYADHA reference sections below for full compliance steps.")

    if tool_verdicts:
        quick_verdict = " ".join(tool_verdicts[:2])
    elif draft_check and any(
        k in query.lower() for k in ("draft", "check", "my doc", "abstract", "claim", "section", "review")
    ):
        wc = draft_check.get("word_count", 0)
        missing = draft_check.get("missing_sections") or []
        quick_verdict = (
            f"Live draft pre-check ({wc} words): "
            + (f"missing {len(missing)} [P1] section(s) ({', '.join(missing[:3])})." if missing else "all core [P1] patent sections detected.")
        )
    else:
        top = chunks[0]
        first_line = chunk_lines[0] if chunk_lines else str(top.get("section_ref") or "Verified KRYADHA guidance")
        quick_verdict = (
            f"Per {top.get('document_title')} ({top.get('section_ref')}): {first_line}"
        )
        if len(quick_verdict) > 260:
            quick_verdict = quick_verdict[:257].rstrip() + "..."

    return SynthesisResult(
        quick_verdict=quick_verdict,
        step_by_step_plan=steps[:6],
        verified_references=refs,
        follow_up_chips=chips,
        provider_used="deterministic",
    )


def _parse_llm_json(raw_text: str) -> dict[str, Any] | None:
    """Extract JSON object from LLM output, stripping optional Markdown fences."""
    cleaned = raw_text.strip()
    if cleaned.startswith("```"):
        cleaned = re.sub(r"^```(?:json)?\s*", "", cleaned)
        cleaned = re.sub(r"\s*```$", "", cleaned)
    try:
        parsed = json.loads(cleaned)
        return parsed if isinstance(parsed, dict) else None
    except json.JSONDecodeError:
        match = re.search(r"\{.*\}", cleaned, re.DOTALL)
        if match:
            try:
                parsed = json.loads(match.group(0))
                return parsed if isinstance(parsed, dict) else None
            except json.JSONDecodeError:
                return None
    return None


def _build_llm_user_prompt(
    *,
    query: str,
    intent: str,
    role: str,
    chunks: list[dict[str, Any]],
    tool_results: dict[str, Any],
    draft_check: dict[str, Any] | None = None,
    task_title: str | None = None,
    task_requirements: str | None = None,
) -> str:
    chunk_block = []
    for i, c in enumerate(chunks[:5], start=1):
        chunk_block.append(
            f"[Chunk {i}] title={c.get('document_title')} | section={c.get('section_ref')} | "
            f"module={c.get('module_tag')}\n{str(c.get('content_text') or '')[:1200]}"
        )
    tool_block = json.dumps(tool_results, ensure_ascii=False, default=str)[:3000]
    task_block = ""
    if task_title or task_requirements:
        task_block = f"\n--- ACTIVE TASK CONTEXT ---\nTitle: {task_title or 'N/A'}\nRequirements: {(task_requirements or '')[:1200]}\n"
    draft_block = ""
    if draft_check:
        draft_block = (
            "\n--- LIVE EDITOR DRAFT SNAPSHOT (0-TOKEN PRE-CHECK + EXCERPT) ---\n"
            f"Word Count: {draft_check.get('word_count', 0)}\n"
            f"Missing [P1] Sections: {', '.join(draft_check.get('missing_sections') or []) or 'None'}\n"
            f"Placeholders Found: {', '.join(draft_check.get('placeholders_found') or []) or 'None'}\n"
            f"Reference Numerals Detected: {', '.join(draft_check.get('reference_numerals') or []) or 'None'}\n"
            f"Draft Text:\n{str(draft_check.get('excerpt_preview') or '')[:3500]}\n"
        )
    return (
        f"Caller Role: {role}\n"
        f"Classified Intent: {intent}\n"
        f"Employee Query: {query}\n\n"
        f"--- RETRIEVED KNOWLEDGE CHUNKS ---\n"
        f"{chr(10).join(chunk_block) if chunk_block else 'None'}\n\n"
        f"--- READ-ONLY LIVE TOOL RESULTS ---\n"
        f"{tool_block if tool_results else 'None'}\n"
        f"{task_block}"
        f"{draft_block}"
    )


def _call_groq(user_prompt: str, api_key: str, model: str) -> str:
    from groq import Groq

    client = Groq(api_key=api_key, timeout=15.0)
    resp = client.chat.completions.create(
        model=model,
        temperature=0.1,
        max_tokens=700,
        messages=[
            {"role": "system", "content": _SYSTEM_PROMPT},
            {"role": "user", "content": user_prompt},
        ],
    )
    return (resp.choices[0].message.content or "").strip()


def _call_gemini(user_prompt: str, api_key: str, model: str) -> str:
    from google import genai
    from google.genai import types

    client = genai.Client(api_key=api_key)
    resp = client.models.generate_content(
        model=model,
        contents=user_prompt,
        config=types.GenerateContentConfig(
            system_instruction=_SYSTEM_PROMPT,
            temperature=0.1,
            max_output_tokens=700,
        ),
    )
    return (resp.text or "").strip()


def synthesize_response(
    *,
    query: str,
    intent: str,
    role: str,
    chunks: list[dict[str, Any]],
    tool_results: dict[str, Any],
    use_llm: bool = True,
    project_id: str | None = None,
    draft_check: dict[str, Any] | None = None,
    task_title: str | None = None,
    task_requirements: str | None = None,
) -> SynthesisResult:
    """Synthesize a strict 4-part KRYADHA response via Groq/Gemini or deterministic fallback."""
    settings = get_settings()
    refs = _build_references(chunks, tool_results)
    has_grounding = bool(chunks) or any(
        isinstance(v, dict) and v.get("allowed") for v in tool_results.values()
    )

    # Strict grounding guardrail: never fabricate missing KRYADHA internal data via LLM
    if not has_grounding and intent != "out_of_scope_general":
        return _deterministic_synthesize(
            query=query,
            intent=intent,
            chunks=chunks,
            tool_results=tool_results,
            project_id=project_id,
            draft_check=draft_check,
        )

    if not use_llm:
        return _deterministic_synthesize(
            query=query,
            intent=intent,
            chunks=chunks,
            tool_results=tool_results,
            project_id=project_id,
            draft_check=draft_check,
        )

    provider_order: list[tuple[str, str, str]] = []
    if settings.ai_provider == "gemini":
        if settings.gemini_api_key:
            provider_order.append(("gemini", settings.gemini_api_key, settings.gemini_model))
        if settings.groq_api_key:
            provider_order.append(("groq", settings.groq_api_key, settings.groq_model))
    else:
        if settings.groq_api_key:
            provider_order.append(("groq", settings.groq_api_key, settings.groq_model))
        if settings.gemini_api_key:
            provider_order.append(("gemini", settings.gemini_api_key, settings.gemini_model))

    if not provider_order:
        return _deterministic_synthesize(
            query=query,
            intent=intent,
            chunks=chunks,
            tool_results=tool_results,
            project_id=project_id,
            draft_check=draft_check,
        )

    user_prompt = _build_llm_user_prompt(
        query=query,
        intent=intent,
        role=role,
        chunks=chunks,
        tool_results=tool_results,
        draft_check=draft_check,
        task_title=task_title,
        task_requirements=task_requirements,
    )

    for provider_name, api_key, model_name in provider_order:
        try:
            raw = (
                _call_groq(user_prompt, api_key, model_name)
                if provider_name == "groq"
                else _call_gemini(user_prompt, api_key, model_name)
            )
            parsed = _parse_llm_json(raw)
            if not parsed or not parsed.get("quick_verdict"):
                logger.warning("LLM %s returned non-JSON or empty verdict; falling back.", provider_name)
                continue

            verdict = str(parsed["quick_verdict"]).strip()
            if intent == "out_of_scope_general" and GENERAL_GUIDANCE_TAG not in verdict:
                verdict = f"{GENERAL_GUIDANCE_TAG} {verdict}"

            raw_steps = parsed.get("step_by_step_plan")
            steps = [str(s).strip() for s in raw_steps if str(s).strip()] if isinstance(raw_steps, list) else []
            if not steps:
                steps = _deterministic_synthesize(
                    query=query,
                    intent=intent,
                    chunks=chunks,
                    tool_results=tool_results,
                    project_id=project_id,
                ).step_by_step_plan

            raw_chips = parsed.get("follow_up_chips")
            chips = (
                [str(c).strip() for c in raw_chips if str(c).strip()][:4]
                if isinstance(raw_chips, list)
                else _default_chips_for_intent(intent, project_id)
            )

            return SynthesisResult(
                quick_verdict=verdict,
                step_by_step_plan=steps[:6],
                verified_references=refs,
                follow_up_chips=chips or _default_chips_for_intent(intent, project_id),
                provider_used=provider_name,
            )
        except Exception as exc:
            logger.warning("LLM provider %s failed (%s); falling back.", provider_name, exc)

    return _deterministic_synthesize(
        query=query,
        intent=intent,
        chunks=chunks,
        tool_results=tool_results,
        project_id=project_id,
        draft_check=draft_check,
    )
