import importlib.util
import unittest
from pathlib import Path

SCRIPT = Path(__file__).resolve().parents[1] / "run_agent.py"
SPEC = importlib.util.spec_from_file_location("hwp_pilot", SCRIPT)
runtime = importlib.util.module_from_spec(SPEC)
SPEC.loader.exec_module(runtime)


class RuntimePilotTests(unittest.TestCase):
    def test_discovers_existing_agent_definitions(self):
        agents = runtime.discover_agents()
        self.assertGreater(len(agents), 0, "No existing agent definitions discovered")

    def test_known_video_optimization_agent_is_executable(self):
        path = runtime.resolve_agent("marketing-marketing-video-optimization-specialist")
        result = runtime.audit_definition(path)
        self.assertEqual(result["agent_id"], "marketing-marketing-video-optimization-specialist")
        self.assertIn("has_markdown_title", result["checks"])
        self.assertTrue(result["checks"]["has_hwp_rules_section"])
        self.assertTrue(result["checks"]["mentions_approval_guardrail"])

    def test_unknown_agent_is_rejected(self):
        with self.assertRaises(ValueError):
            runtime.resolve_agent("this-agent-does-not-exist")


if __name__ == "__main__":
    unittest.main()
