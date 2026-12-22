"""CLI tester, automated smoke matrix, and interactive REPL for KRYADHA AI Service."""

from __future__ import annotations

import argparse
import os
import sys
import time
from dataclasses import dataclass
from pathlib import Path
from typing import Any

import httpx

AI_SERVICE_ROOT = Path(__file__).resolve().parent
if str(AI_SERVICE_ROOT) not in sys.path:
    sys.path.insert(0, str(AI_SERVICE_ROOT))

from app.config import get_settings  # noqa: E402
from app.main import app  # noqa: E402
from app.models import VALID_ROLES  # noqa: E402

try:
    from rich.console import Console
    from rich.panel import Panel
    from rich.table import Table

    HAS_RICH = True
except ImportError:  # pragma: no cover - fallback if rich is absent
    HAS_RICH = False


def _configure_stdio() -> None:
    for stream in (sys.stdout, sys.stderr):
        reconfigure = getattr(stream, "reconfigure", None)
        if callable(reconfigure):
            try:
                reconfigure(encoding="utf-8", errors="replace")
            except OSError:
                pass


class _ApiTransport:
    """Unified client wrapper supporting in-process FastAPI TestClient or live HTTP URL."""

    def __init__(self, live_url: str | None = None) -> None:
        self.live_url = live_url.rstrip("/") if live_url else None
        self._client: Any = None
        self._ctx: Any = None

    def __enter__(self) -> "_ApiTransport":
        if self.live_url:
            self._client = httpx.Client(base_url=self.live_url, timeout=30.0)
        else:
            from fastapi.testclient import TestClient

            self._ctx = TestClient(app)
            self._client = self._ctx.__enter__()
        return self

    def __exit__(self, exc_type: Any, exc: Any, tb: Any) -> None:
        if self._ctx is not None:
            self._ctx.__exit__(exc_type, exc, tb)
        elif self._client is not None:
            self._client.close()

    def get(
        self,
        path: str,
        *,
        params: dict[str, Any] | None = None,
        headers: dict[str, str] | None = None,
    ) -> httpx.Response:
        return self._client.get(path, params=params, headers=headers)

    def post(
        self,
        path: str,
        *,
        json: dict[str, Any] | None = None,
        headers: dict[str, str] | None = None,
    ) -> httpx.Response:
        return self._client.post(path, json=json, headers=headers)


@dataclass(frozen=True)
class SmokeCase:
    name: str
    query: str
    role: str
    project_id: str | None
    assigned_projects: list[str]
    expected_intent: str
    expected_blocked: bool
    require_tools: tuple[str, ...] = ()
    require_refs: bool = False


SMOKE_MATRIX: tuple[SmokeCase, ...] = (
    SmokeCase(
        name="1. Patent abstract rules",
        query="What are the Patent Book rules for writing an Abstract?",
        role="WORKER",
        project_id=None,
        assigned_projects=[],
        expected_intent="patent_rules",
        expected_blocked=False,
        require_refs=True,
    ),
    SmokeCase(
        name="2. Legal patent agent checklist",
        query="What is the legal patent agent handoff checklist before filing?",
        role="WORKER",
        project_id=None,
        assigned_projects=[],
        expected_intent="patent_rules",
        expected_blocked=False,
        require_refs=True,
    ),
    SmokeCase(
        name="3. Live HYDRA patent status & client count",
        query="What is the ongoing HYDRA patent status and active client count?",
        role="TEAM_LEADER",
        project_id="HYDRA",
        assigned_projects=[],
        expected_intent="live_ops",
        expected_blocked=False,
        require_tools=("get_ongoing_patents", "get_client_summary"),
        require_refs=True,
    ),
    SmokeCase(
        name="4. Client onboarding playbook",
        query="What is the Week-1 client onboarding playbook and NDA/IPR briefing steps?",
        role="TEAM_LEADER",
        project_id=None,
        assigned_projects=[],
        expected_intent="client_playbook",
        expected_blocked=False,
        require_refs=True,
    ),
    SmokeCase(
        name="5. IoT/R&D domain breakdown",
        query="Give me the IoT and R&D domain breakdown and technical constraints for MIRAGE and HYDRA.",
        role="CHIEF",
        project_id=None,
        assigned_projects=[],
        expected_intent="rd_domain",
        expected_blocked=False,
        require_tools=("get_rd_project_context",),
        require_refs=True,
    ),
    SmokeCase(
        name="6. RBAC denial (WORKER -> memberships)",
        query="Show me the full memberships analytics and renewal status breakdown.",
        role="WORKER",
        project_id=None,
        assigned_projects=[],
        expected_intent="live_ops",
        expected_blocked=True,
        require_refs=False,
    ),
)


def _make_console() -> Any:
    if not HAS_RICH:
        return None
    return Console(force_terminal=False, width=110)


def render_four_part_response(
    console: Any,
    data: dict[str, Any],
    *,
    role: str,
    project_id: str | None = None,
    elapsed_ms: float | None = None,
) -> None:
    """Render the standardized 4-part KRYADHA response envelope."""
    intent = data.get("intent", "unknown")
    provider = data.get("provider_used", "deterministic")
    latency_ms = data.get("latency_ms", 0.0)
    blocked = bool(data.get("blocked", False))
    data_source = data.get("data_source")

    header_parts = [
        f"role={role}",
        f"intent={intent}",
        f"provider={provider}",
        f"latency={latency_ms}ms",
    ]
    if elapsed_ms is not None:
        header_parts.append(f"rtt={elapsed_ms:.1f}ms")
    if project_id:
        header_parts.append(f"project={project_id}")
    if data_source:
        header_parts.append(f"source={data_source}")
    if blocked:
        header_parts.append("BLOCKED=True")

    quick_verdict = str(data.get("quick_verdict") or "")
    steps = data.get("step_by_step_plan") or []
    refs = data.get("verified_references") or []
    chips = data.get("follow_up_chips") or []

    if console is None:
        print("=" * 72)
        print(" | ".join(header_parts))
        print("-" * 72)
        print("Quick Verdict:")
        print(f"  {quick_verdict}")
        print("\nStep-by-Step Plan:")
        for idx, step in enumerate(steps, start=1):
            print(f"  {idx}. {step}")
        print("\nVerified References:")
        if not refs:
            print("  (none)")
        for ref in refs:
            print(
                f"  - [{ref.get('source_type', 'knowledge')}] "
                f"{ref.get('document_title')} :: {ref.get('section_ref')}"
            )
        print("\nFollow-Up Chips:")
        print("  " + (" | ".join(f"[{c}]" for c in chips) if chips else "(none)"))
        print("=" * 72)
        return

    border = "red" if blocked else "cyan"
    console.print(Panel(quick_verdict, title=f"Quick Verdict  ({', '.join(header_parts)})", border_style=border))

    step_lines = "\n".join(f"{idx}. {step}" for idx, step in enumerate(steps, start=1)) or "(none)"
    console.print(Panel(step_lines, title="Step-by-Step Plan", border_style="green" if not blocked else "yellow"))

    if refs:
        ref_table = Table(title="Verified References", show_header=True, header_style="bold magenta")
        ref_table.add_column("Type", style="dim", width=11)
        ref_table.add_column("Document")
        ref_table.add_column("Section / Source")
        ref_table.add_column("Updated / Score", justify="right")
        for ref in refs:
            extra = ref.get("last_updated") or (
                f"score={ref['score']}" if ref.get("score") is not None else "-"
            )
            ref_table.add_row(
                str(ref.get("source_type", "knowledge")),
                str(ref.get("document_title", "")),
                str(ref.get("section_ref", "")),
                str(extra),
            )
        console.print(ref_table)
    else:
        console.print(Panel("(no verified references)", title="Verified References", border_style="dim"))

    chips_str = "  ".join(f"[bold cyan][{c}][/bold cyan]" for c in chips) if chips else "(none)"
    console.print(Panel(chips_str, title="Follow-Up Chips", border_style="blue"))


def run_single_query(
    transport: _ApiTransport,
    *,
    query: str,
    role: str,
    project_id: str | None = None,
    assigned_projects: list[str] | None = None,
    use_llm: bool = True,
    user_id: str = "cli-tester",
) -> tuple[int, dict[str, Any], float]:
    payload: dict[str, Any] = {
        "query": query,
        "user_id": user_id,
        "role": role.upper(),
        "project_id": project_id,
        "assigned_projects": assigned_projects or [],
        "use_llm": use_llm,
    }
    t0 = time.perf_counter()
    resp = transport.post("/ai/query", json=payload)
    elapsed_ms = (time.perf_counter() - t0) * 1000.0
    if resp.status_code != 200:
        return resp.status_code, {"detail": resp.text}, elapsed_ms
    return resp.status_code, resp.json(), elapsed_ms


def run_smoke(
    *,
    live_url: str | None = None,
    use_llm: bool = True,
    verbose: bool = True,
) -> tuple[bool, list[dict[str, Any]]]:
    """Run the 6-query automated smoke matrix plus health and structured log verification."""
    console = _make_console() if verbose else None
    results: list[dict[str, Any]] = []
    all_passed = True

    with _ApiTransport(live_url=live_url) as transport:
        health_resp = transport.get("/health")
        if health_resp.status_code != 200:
            if verbose:
                print(f"[FAIL] /health returned HTTP {health_resp.status_code}: {health_resp.text}")
            return False, [{"name": "health", "passed": False, "detail": health_resp.text}]

        health_data = health_resp.json()
        if verbose:
            mode = f"live={live_url}" if live_url else "in-process TestClient"
            print(
                f"KRYADHA AI Smoke Suite ({mode}) | chunks={health_data.get('knowledge_chunks')} "
                f"| llm_configured={health_data.get('llm_configured')} | use_llm={use_llm}"
            )

        for case in SMOKE_MATRIX:
            status, body, elapsed_ms = run_single_query(
                transport,
                query=case.query,
                role=case.role,
                project_id=case.project_id,
                assigned_projects=case.assigned_projects,
                use_llm=use_llm,
                user_id="smoke-runner",
            )
            failures: list[str] = []
            if status != 200:
                failures.append(f"http={status}")
            else:
                if body.get("intent") != case.expected_intent:
                    failures.append(f"intent={body.get('intent')}!=expected({case.expected_intent})")
                if bool(body.get("blocked")) != case.expected_blocked:
                    failures.append(f"blocked={body.get('blocked')}!=expected({case.expected_blocked})")
                if not str(body.get("quick_verdict") or "").strip():
                    failures.append("empty quick_verdict")
                if not body.get("step_by_step_plan"):
                    failures.append("empty step_by_step_plan")
                if case.require_refs and not body.get("verified_references"):
                    failures.append("missing verified_references")
                tool_results = body.get("tool_results") or {}
                for req_tool in case.require_tools:
                    if req_tool not in tool_results or not tool_results[req_tool].get("allowed"):
                        failures.append(f"missing/denied tool {req_tool}")

            passed = not failures
            if not passed:
                all_passed = False

            results.append(
                {
                    "name": case.name,
                    "role": case.role,
                    "passed": passed,
                    "intent": body.get("intent"),
                    "blocked": body.get("blocked"),
                    "provider": body.get("provider_used"),
                    "latency_ms": body.get("latency_ms"),
                    "rtt_ms": round(elapsed_ms, 2),
                    "failures": failures,
                }
            )

        # Verify structured logs via /ai/logs (as ADMIN) and local files when in-process
        logs_resp = transport.get("/ai/logs", params={"limit": 20}, headers={"X-User-Role": "ADMIN"})
        log_failures: list[str] = []
        audit_count = 0
        app_log_count = 0
        if logs_resp.status_code != 200:
            log_failures.append(f"/ai/logs http={logs_resp.status_code}")
        else:
            logs_data = logs_resp.json()
            audit_count = len(logs_data.get("audit") or [])
            app_log_count = len(logs_data.get("app_logs") or [])
            if audit_count == 0:
                log_failures.append("audit log empty")
            if not live_url:
                cfg = get_settings()
                if not cfg.app_log_path.is_file() or cfg.app_log_path.stat().st_size == 0:
                    log_failures.append("ai_service.log missing/empty")
                if not cfg.audit_log_path.is_file() or cfg.audit_log_path.stat().st_size == 0:
                    log_failures.append("audit.jsonl missing/empty")

        logs_passed = not log_failures
        if not logs_passed:
            all_passed = False
        results.append(
            {
                "name": "7. Structured logs check",
                "role": "ADMIN",
                "passed": logs_passed,
                "intent": "audit_logs",
                "blocked": False,
                "provider": f"audit={audit_count},app={app_log_count}",
                "latency_ms": 0.0,
                "rtt_ms": 0.0,
                "failures": log_failures,
            }
        )

    if verbose:
        if HAS_RICH and console is not None:
            table = Table(title="Smoke Test Matrix Results", show_header=True, header_style="bold cyan")
            table.add_column("Check")
            table.add_column("Role", width=12)
            table.add_column("Result", width=8)
            table.add_column("Intent", width=16)
            table.add_column("Latency", justify="right", width=10)
            table.add_column("Detail")
            for r in results:
                status_str = "[bold green]PASS[/bold green]" if r["passed"] else "[bold red]FAIL[/bold red]"
                detail = "; ".join(r["failures"]) if r["failures"] else f"provider={r['provider']}"
                table.add_row(
                    r["name"],
                    r["role"],
                    status_str,
                    str(r["intent"] or "-"),
                    f"{r['latency_ms']} ms",
                    detail,
                )
            console.print(table)
        else:
            for r in results:
                tag = "PASS" if r["passed"] else "FAIL"
                detail = "; ".join(r["failures"]) if r["failures"] else f"provider={r['provider']}"
                print(f"[{tag}] {r['name']} ({r['role']}) - {r['latency_ms']} ms - {detail}")

    return all_passed, results


def _print_repl_help() -> None:
    print(
        "\nCommands:\n"
        "  /role <ROLE>         Switch RBAC role (PUBLIC|INTERN|WORKER|TEAM_LEADER|CHIEF|FOUNDER|ADMIN)\n"
        "  /project <NAME>      Set active project scope (e.g. HYDRA, MIRAGE) or '/project clear'\n"
        "  /assigned <P1,P2>    Set assigned_projects list or '/assigned clear'\n"
        "  /llm <on|off>        Toggle LLM synthesis (default on; deterministic fallback if offline)\n"
        "  /stats               Show indexed knowledge statistics\n"
        "  /logs [limit]        View recent audit/app logs (requires FOUNDER or ADMIN)\n"
        "  /health              Check AI service health\n"
        "  /quit                Exit interactive REPL\n"
    )


def run_repl(
    *,
    initial_role: str = "WORKER",
    initial_project: str | None = None,
    initial_assigned: list[str] | None = None,
    use_llm: bool = True,
    live_url: str | None = None,
) -> int:
    console = _make_console()
    role = initial_role.upper()
    if role not in VALID_ROLES:
        role = "WORKER"
    project_id = initial_project.upper() if initial_project else None
    assigned = list(initial_assigned or ([] if not project_id else [project_id]))
    llm_enabled = use_llm

    with _ApiTransport(live_url=live_url) as transport:
        mode = f"live={live_url}" if live_url else "in-process TestClient"
        print(f"KRYADHA AI Interactive REPL ({mode}) — type /help for commands, /quit to exit.")
        print(f"Active context: role={role}, project={project_id or 'NONE'}, assigned={assigned}, use_llm={llm_enabled}")

        while True:
            try:
                raw = input(f"\nkryadha[{role}{':' + project_id if project_id else ''}]> ").strip()
            except (EOFError, KeyboardInterrupt):
                print("\nExiting KRYADHA AI REPL.")
                return 0

            if not raw:
                continue

            if raw.startswith("/"):
                parts = raw.split(maxsplit=1)
                cmd = parts[0].lower()
                arg = parts[1].strip() if len(parts) > 1 else ""

                if cmd in {"/quit", "/exit"}:
                    print("Goodbye.")
                    return 0
                if cmd == "/help":
                    _print_repl_help()
                    continue
                if cmd == "/role":
                    candidate = arg.upper()
                    if candidate not in VALID_ROLES:
                        print(f"Invalid role '{arg}'. Valid roles: {', '.join(VALID_ROLES)}")
                    else:
                        role = candidate
                        print(f"Role switched to {role}.")
                    continue
                if cmd == "/project":
                    if not arg or arg.lower() in {"clear", "none", "null"}:
                        project_id = None
                        print("Active project cleared.")
                    else:
                        project_id = arg.upper()
                        if role in {"INTERN", "WORKER"} and project_id not in assigned:
                            assigned.append(project_id)
                        print(f"Active project set to {project_id} (assigned={assigned}).")
                    continue
                if cmd == "/assigned":
                    if not arg or arg.lower() in {"clear", "none", "null"}:
                        assigned = []
                        print("Assigned projects cleared.")
                    else:
                        assigned = [p.strip().upper() for p in arg.split(",") if p.strip()]
                        print(f"Assigned projects set to {assigned}.")
                    continue
                if cmd == "/llm":
                    if arg.lower() in {"on", "true", "1"}:
                        llm_enabled = True
                    elif arg.lower() in {"off", "false", "0"}:
                        llm_enabled = False
                    else:
                        print("Usage: /llm on | /llm off")
                        continue
                    print(f"use_llm set to {llm_enabled}.")
                    continue
                if cmd == "/health":
                    resp = transport.get("/health")
                    print(resp.json() if resp.status_code == 200 else f"HTTP {resp.status_code}: {resp.text}")
                    continue
                if cmd == "/stats":
                    resp = transport.get("/ai/knowledge/stats")
                    if resp.status_code == 200:
                        st = resp.json()
                        print(f"Total chunks: {st.get('total_chunks')}")
                        print(f"Modules: {st.get('modules')}")
                        print(f"Sources: {', '.join(st.get('sources') or [])}")
                    else:
                        print(f"HTTP {resp.status_code}: {resp.text}")
                    continue
                if cmd == "/logs":
                    limit = 10
                    if arg.isdigit():
                        limit = max(1, min(int(arg), 100))
                    resp = transport.get(
                        "/ai/logs",
                        params={"limit": limit},
                        headers={"X-User-Role": role},
                    )
                    if resp.status_code != 200:
                        print(f"Denied/Error (HTTP {resp.status_code}): {resp.text}")
                    else:
                        data = resp.json()
                        audit = data.get("audit") or []
                        print(f"Showing last {len(audit)} audit entries (path={data.get('audit_log_path')}):")
                        for entry in audit:
                            print(
                                f"  [{entry.get('timestamp')}] role={entry.get('role')} "
                                f"intent={entry.get('intent')} allowed={entry.get('allowed')} "
                                f"provider={entry.get('provider')} latency={entry.get('latency_ms')}ms"
                            )
                    continue

                print(f"Unknown command '{cmd}'. Type /help for available commands.")
                continue

            status, body, elapsed_ms = run_single_query(
                transport,
                query=raw,
                role=role,
                project_id=project_id,
                assigned_projects=assigned,
                use_llm=llm_enabled,
                user_id="cli-repl",
            )
            if status != 200:
                print(f"Error (HTTP {status}): {body}")
                continue
            render_four_part_response(
                console,
                body,
                role=role,
                project_id=project_id,
                elapsed_ms=elapsed_ms,
            )


def _parse_args(argv: list[str] | None = None) -> argparse.Namespace:
    parser = argparse.ArgumentParser(
        description="KRYADHA R&D LABS AI Intelligence Service CLI Tester & REPL"
    )
    parser.add_argument(
        "--smoke",
        action="store_true",
        help="Run the automated 6-query RBAC/retrieval/tools smoke suite and log check.",
    )
    parser.add_argument(
        "--query",
        type=str,
        default=None,
        help="Run a single-shot query and print the 4-part structured response.",
    )
    parser.add_argument(
        "--role",
        type=str,
        default="WORKER",
        choices=list(VALID_ROLES),
        help="RBAC role for --query or REPL startup (default: WORKER).",
    )
    parser.add_argument(
        "--project",
        type=str,
        default=None,
        help="Optional project codename (e.g. HYDRA, MIRAGE, SACCADE).",
    )
    parser.add_argument(
        "--assigned",
        type=str,
        default=None,
        help="Comma-separated assigned project IDs (defaults to --project if provided).",
    )
    parser.add_argument(
        "--live-url",
        type=str,
        default=None,
        help="Optional live uvicorn base URL (e.g. http://127.0.0.1:8100). Defaults to in-process TestClient.",
    )
    parser.add_argument(
        "--no-llm",
        action="store_true",
        help="Force deterministic offline synthesis (skip external Groq/Gemini calls).",
    )
    parser.add_argument(
        "--user-id",
        type=str,
        default="cli-tester",
        help="User identifier recorded in audit logs.",
    )
    return parser.parse_args(argv)


def main(argv: list[str] | None = None) -> int:
    _configure_stdio()
    args = _parse_args(argv)
    use_llm = not args.no_llm
    project_id = args.project.strip().upper() if args.project else None

    if args.assigned is not None:
        assigned = [p.strip().upper() for p in args.assigned.split(",") if p.strip()]
    elif project_id:
        assigned = [project_id]
    else:
        assigned = []

    if args.smoke:
        passed, _ = run_smoke(live_url=args.live_url, use_llm=use_llm, verbose=True)
        return 0 if passed else 1

    if args.query:
        console = _make_console()
        with _ApiTransport(live_url=args.live_url) as transport:
            status, body, elapsed_ms = run_single_query(
                transport,
                query=args.query,
                role=args.role,
                project_id=project_id,
                assigned_projects=assigned,
                use_llm=use_llm,
                user_id=args.user_id,
            )
            if status != 200:
                print(f"Error (HTTP {status}): {body}", file=sys.stderr)
                return 1
            render_four_part_response(
                console,
                body,
                role=args.role,
                project_id=project_id,
                elapsed_ms=elapsed_ms,
            )
        return 0

    return run_repl(
        initial_role=args.role,
        initial_project=project_id,
        initial_assigned=assigned,
        use_llm=use_llm,
        live_url=args.live_url,
    )


if __name__ == "__main__":
    os.environ.setdefault("PYTHONIOENCODING", "utf-8")
    raise SystemExit(main())
