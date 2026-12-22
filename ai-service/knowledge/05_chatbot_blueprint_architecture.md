---
title: KRYADHA Internal AI Chatbot Blueprint & Governance
module_tag: blueprint
access_role: INTERN
version_no: "1.0"
---

# KRYADHA Internal AI Chatbot Blueprint & Governance

Reference architecture, database design, strict grounding guardrails, 4-part response format, and RBAC matrix from KRYADHA R&D LABS' Internal AI Chatbot Blueprint (Version 1.0).

## Executive Vision & Four Foundational Principles

The KRYADHA Internal AI Assistant serves as a single-access intelligence system built for internal employees across IPR, operations, client intelligence, and R&D engineering:

1. **PRINCIPLE 01 — Single Unified Access**: Consolidate the Patent Handbook, filing playbooks, live trackers, and R&D repositories into one website chatbox interface.
2. **PRINCIPLE 02 — Deep Database-Driven Grounding**: Ground every answer strictly in KRYADHA's live relational trackers and indexed internal knowledge base rather than generic AI guesses.
3. **PRINCIPLE 03 — Short, Handy & Actionable**: Distill dense legal and technical rules into concise, numbered checklists employees can execute immediately.
4. **PRINCIPLE 04 — Continuous Maintenance Discipline**: Maintain accuracy through structured weekly, monthly, and quarterly update cycles.

## Hybrid RAG + Read-Only SQL Architecture

Static rulebooks and live operational metrics require distinct retrieval pipelines orchestrated by an Intent Router:

- **Static Knowledge (Knowledge Store / Vector Index)**: Patent Book, abstract & description rules, legal patent agent SOPs, company policies, and client playbooks retrieved via semantic/hybrid search with `module_tag` filtering.
- **Live Records (Read-Only Relational SQL / Mirror)**: `patents_tracker`, `clients_registry`, and `memberships_log` queried via strictly read-only tool calls (`get_ongoing_patents`, `get_client_summary`, `get_membership_analysis`) returning `last_updated` timestamps.
- **Domain R&D Knowledge Base**: Project-scoped `rd_projects` and domain chunks filtered by `project_id` and technical domain metadata.
- **Strict Read-Only Execution**: The AI assistant never mutates database records; all edits happen exclusively through the authenticated Admin Portal.

## Deep Database Schema & Operational Tables

1. **`patents_tracker`**: Tracks ongoing patent filings (`patent_id`, `title`, `application_no`, `domain`, `filing_method`, `legal_agent_name`, `current_stage`, `status_notes`, `updated_by`, `last_updated`).
2. **`clients_registry`**: Maintains client counts, outcomes, and guidance stages (`client_id`, `client_name`, `project_type`, `result_summary`, `guidance_stage`, `assigned_lead`, `status`, `last_updated`).
3. **`memberships_log`**: Tracks membership tiers, renewals, and usage analytics (`membership_id`, `member_name`, `tier`, `benefits`, `start_date`, `renewal_status`, `analysis_metrics`, `last_updated`).
4. **`rd_projects`**: Stores project-level and domain-aligned R&D specifications (`project_id`, `project_name`, `domain`, `tech_stack`, `problem_statement`, `doc_links`, `milestone_status`).
5. **`knowledge_vectors`**: Indexes section-wise chunks (`chunk_id`, `module_tag`, `document_title`, `section_ref`, `content_text`, `access_role`, `version_no`).

## Strict Grounding Guardrails & 4-Part Response Blueprint

### Standardized Four-Part Output Format
Every assistant response follows four scannable parts:
- **PART 1 — Quick Verdict**: Direct 1–2 line executive answer right at the top.
- **PART 2 — Step-by-Step Plan**: Crisp numbered checklist breaking legal or technical procedures into actionable steps.
- **PART 3 — Verified Reference**: Exact Patent Book section number, policy clause, or live database `last_updated` timestamp.
- **PART 4 — Follow-Up Chips**: Context-aware next actions (such as `"Show Abstract Template"` or `"Check Agent Docs"`).

### Mandatory Fallback Guardrail
Never fabricate patent rules, filing fees, legal requirements, or live client/patent counts missing from the database. When retrieval and tools return no verified match for a KRYADHA-specific operational query, return:
> `"This information is not currently updated in the KRYADHA database. Please verify directly with the IPR or Admin Lead before proceeding."`

## RBAC Security Matrix & Prompt-Injection Defense

| Role | Patent Book & Rules | Company Policies | Live Patent & Client Status | Memberships & Analytics | R&D Domain Bot |
| --- | --- | --- | --- | --- | --- |
| **PUBLIC** | Blocked (Public FAQ Only) | Blocked | Blocked | Blocked | Blocked |
| **INTERN / WORKER** | Full Read Access | Full Read Access | Assigned Projects Only | No Access | Assigned Domain Only |
| **TEAM_LEADER / CHIEF** | Full Read Access | Full Read Access | Ongoing Status & Client Guidance | Summary View Only | Full R&D Access |
| **FOUNDER / ADMIN** | Full + Knowledge Ingest | Full + Edit | Full Live Access | Full Analytics & Edit | Full Access |

All requests undergo role verification, prompt-injection detection (blocking attempts to override system instructions, reveal system prompts, or dump raw tables), and audit logging (`timestamp`, `user_id`, `role`, `intent`, `allowed`, `tools_called`, `chunk_refs`, `latency_ms`).
