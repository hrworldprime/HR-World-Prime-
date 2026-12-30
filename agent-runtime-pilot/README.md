# HWP Agent Runtime Pilot (isolated)

This pilot is deliberately isolated from the production website, Supabase, CRM, candidate data, and the default branch.

## What it does
- Discovers Markdown agent definitions under `agency-agents/agents/`.
- Executes a bounded, deterministic `audit-definition` task against one selected agent file.
- Writes a JSON execution receipt with the agent identity, task, checks, timestamps, and pass/fail status.
- Includes a GitHub Actions workflow that runs a synthetic test on pushes to `agent-runtime-pilot` and on manual dispatch.

## Important limitation
This is an execution harness, **not an LLM**. It proves that a selected agent definition can be loaded, assigned a task, executed by code, and produce a verifiable result. It does not yet prove autonomous reasoning, external-tool use, or 284 concurrent AI workers. No paid API, model key, external data, or production credential is used.

## Run locally (Python 3.10+)
```bash
python agent-runtime-pilot/run_agent.py --list
python agent-runtime-pilot/run_agent.py --agent marketing-marketing-video-optimization-specialist --task-type audit-definition
python -m unittest discover -s agent-runtime-pilot/tests -v
```

Outputs are written to `agent-runtime-pilot/output/` (git-ignored by the workflow where possible). The workflow uploads its run receipt as a GitHub Actions artifact.

## Safety
- Synthetic task only; no candidate/client PII.
- No network access, secrets, Supabase writes, email, publishing, or deployment.
- Human approval remains required for external actions.
- GitHub Actions availability/minutes depend on repository/account settings; this workflow does not purchase anything.
