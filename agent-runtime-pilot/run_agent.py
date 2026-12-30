#!/usr/bin/env python3
"""Zero-dependency, offline HWP agent-definition execution pilot.

This harness executes a deterministic audit task against an existing agent
definition. It is not an LLM and does not claim autonomous reasoning.
"""
from __future__ import annotations

import argparse
import json
import re
import sys
from datetime import datetime, timezone
from pathlib import Path

ROOT = Path(__file__).resolve().parents[1]
AGENTS_DIR = ROOT / "agency-agents" / "agents"
OUTPUT_DIR = Path(__file__).resolve().parent / "output"


def discover_agents():
    if not AGENTS_DIR.is_dir():
        return []
    return sorted(p for p in AGENTS_DIR.glob("*.md") if p.is_file())


def resolve_agent(agent_id: str):
    matches = [p for p in discover_agents() if p.stem == agent_id]
    if len(matches) != 1:
        raise ValueError(f"Expected exactly one agent '{agent_id}', found {len(matches)}")
    return matches[0]


def audit_definition(path: Path):
    content = path.read_text(encoding="utf-8")
    checks = {
        "has_markdown_title": bool(re.search(r"^# .+", content, re.M)),
        "has_division": bool(re.search(r"^- Division:\s*\S+", content, re.M | re.I)),
        "has_work_area": bool(re.search(r"^- (Kaam ka area|Work area):\s*\S+", content, re.M | re.I)),
        "has_hwp_rules_section": bool(re.search(r"^## HWP Rules\s*$", content, re.M | re.I)),
        "mentions_zero_cost_guardrail": "zero-cost" in content.lower() or "₹0" in content,
        "mentions_approval_guardrail": "approval" in content.lower(),
    }
    title = next((line[2:].strip() for line in content.splitlines() if line.startswith("# ")), path.stem)
    division = re.search(r"^- Division:\s*(.+)$", content, re.M | re.I)
    work = re.search(r"^- (?:Kaam ka area|Work area):\s*(.+)$", content, re.M | re.I)
    return {
        "agent_id": path.stem,
        "agent_title": title,
        "division": division.group(1).strip() if division else None,
        "work_area": work.group(1).strip() if work else None,
        "checks": checks,
        "passed": all(checks.values()),
        "finding": (
            "Definition contains the required identity, scope, HWP safety, and approval markers."
            if all(checks.values())
            else "Definition is incomplete; see failed checks before enabling this agent."
        ),
    }


def main():
    parser = argparse.ArgumentParser(description="Execute an offline HWP agent pilot task.")
    parser.add_argument("--list", action="store_true", help="List discovered agent definition IDs.")
    parser.add_argument("--agent", help="Exact Markdown filename stem from agency-agents/agents.")
    parser.add_argument("--task-type", choices=["audit-definition"], default="audit-definition")
    parser.add_argument("--task-id", default="pilot-synthetic-001")
    args = parser.parse_args()

    agents = discover_agents()
    if args.list:
        print(json.dumps({"discovered_count": len(agents), "agents": [p.stem for p in agents]}, indent=2))
        return 0
    if not args.agent:
        parser.error("--agent is required unless --list is used")

    path = resolve_agent(args.agent)
    result = audit_definition(path)
    receipt = {
        "schema_version": 1,
        "runtime": "hwp-agent-runtime-pilot",
        "execution_mode": "deterministic_offline",
        "is_llm": False,
        "task_id": args.task_id,
        "task_type": args.task_type,
        "started_at": datetime.now(timezone.utc).isoformat(),
        "agent": result,
        "status": "passed" if result["passed"] else "failed",
        "safety": {
            "synthetic_data_only": True,
            "network_used": False,
            "production_data_accessed": False,
            "external_side_effects": False,
        },
    }
    OUTPUT_DIR.mkdir(parents=True, exist_ok=True)
    out = OUTPUT_DIR / f"{args.task_id}.json"
    out.write_text(json.dumps(receipt, indent=2, ensure_ascii=False) + "\n", encoding="utf-8")
    print(json.dumps(receipt, indent=2, ensure_ascii=False))
    print(f"RECEIPT_PATH={out}")
    return 0 if result["passed"] else 2


if __name__ == "__main__":
    try:
        raise SystemExit(main())
    except Exception as exc:
        print(f"EXECUTION_ERROR: {exc}", file=sys.stderr)
        raise SystemExit(1)
