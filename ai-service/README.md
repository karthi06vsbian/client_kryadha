# KRYADHA R&D LABS — Internal AI Intelligence Service

Standalone FastAPI hybrid RAG + read-only operational tracker service for KRYADHA R&D LABS.

## Architecture Overview

- **Logical Section-Wise Knowledge Store (`app/knowledge.py`)**: Chunks curated Markdown files (`knowledge/*.md`) and optional blueprint PDFs by logical `##` / `###` sections (never blind fixed-word splitting), indexed with offline hybrid BM25 (`rank-bm25`) + TF-IDF cosine (`scikit-learn`).
- **RBAC & Prompt-Injection Defense (`app/rbac.py`)**: Enforces Section 7 access control across `PUBLIC`, `INTERN`, `WORKER`, `TEAM_LEADER`, `CHIEF`, `FOUNDER`, and `ADMIN`, plus prompt-injection and database-dump guards.
- **Read-Only Live Tracker Tools (`app/tools.py`)**: Exposes `get_ongoing_patents`, `get_client_summary`, `get_membership_analysis`, and `get_rd_project_context` with a 1s read-only MySQL lookup and automatic fallback to `data/live_ops_fallback.json` (`local_tracker_mirror`).
- **0-Token Live Draft Pre-Check (`app/draft_check.py`)**: Strips HTML from `draft_excerpt` sent by the Tiptap/Monaco editor, checks word count, `[P1]` required patent sections, `TBD`/`TODO` placeholders, 3-digit reference numerals, and secret patterns before optional LLM synthesis.
- **4-Part Grounded Synthesizer (`app/llm.py`, `app/router.py`)**: Returns `quick_verdict`, `step_by_step_plan`, `verified_references`, and `follow_up_chips` using Groq/Gemini when configured, or deterministic grounded synthesis offline.
- **Express & Portal Bridge (`../backend/src/ai.ts`)**: `POST /api/ai/chat` forwards authenticated staff queries and live `draftExcerpt` snapshots to `AI_SERVICE_URL` (`http://127.0.0.1:8100`), falling back to direct Groq when offline.
- **Structured Logging (`app/logging_config.py`)**: Writes rotating JSON application logs to `logs/ai_service.log` and per-query audit records to `logs/audit.jsonl`.

## Setup

1. Install Python dependencies (Python 3.12+):
   ```powershell
   pip install -r requirements.txt
   ```
2. Optional: copy `.env.example` to `.env` inside `ai-service/` and set `GROQ_API_KEY`, `GEMINI_API_KEY`, or `DATABASE_URL` (the service also falls back to `../backend/.env`, and runs fully offline without API keys or MySQL).

## Run Commands

Run from `ai-service/`:

```powershell
# Start the FastAPI server
uvicorn app.main:app --port 8100

# Interactive CLI REPL (in-process TestClient by default, zero extra setup)
python cli_test.py

# Automated 6-query smoke matrix + structured log verification
python cli_test.py --smoke

# Run full unit & integration test suite
python -m unittest discover -s tests -v
```

### Useful CLI Options

```powershell
# Single-shot query with explicit role and project scope
python cli_test.py --query "What is the ongoing HYDRA patent status?" --role TEAM_LEADER --project HYDRA

# Force offline deterministic synthesis
python cli_test.py --smoke --no-llm

# Target a running uvicorn server instead of in-process TestClient
python cli_test.py --smoke --live-url http://127.0.0.1:8100
```

### Interactive REPL Commands

- `/role <ROLE>` — switch role (`PUBLIC`, `INTERN`, `WORKER`, `TEAM_LEADER`, `CHIEF`, `FOUNDER`, `ADMIN`)
- `/project <NAME>` — set active project (`HYDRA`, `MIRAGE`, `SACCADE`, `INVICTUS`, `MICROCOSMOS`, `EROAD`, or `clear`)
- `/assigned <P1,P2>` — set `assigned_projects` scope
- `/llm <on|off>` — toggle LLM synthesis
- `/stats` — inspect indexed knowledge chunks & modules
- `/logs [limit]` — view recent audit logs (requires `FOUNDER` or `ADMIN`)
- `/health` — check service health
- `/quit` — exit REPL

## HTTP Endpoints

- `GET /health` — liveness, loaded chunk count, LLM provider status, and log paths
- `POST /ai/query` — classify intent, enforce RBAC, run retrieval/tools/live `draft_excerpt` pre-check, and return 4-part `QueryResponse` (including `draft_check`)
- `GET /ai/knowledge/stats` — chunk counts by module and indexed sources
- `POST /ai/knowledge/ingest` — index new Markdown knowledge (`FOUNDER` / `ADMIN` only)
- `GET /ai/logs` — recent `audit.jsonl` and `ai_service.log` entries (`FOUNDER` / `ADMIN` only)
