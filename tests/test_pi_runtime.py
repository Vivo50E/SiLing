"""Pi restart preflight never prints credentials."""
import json
import os
from pathlib import Path
import tempfile
import unittest
from unittest.mock import Mock, patch

from agent_orchestrator import pi_runtime


class PiRuntimeTests(unittest.TestCase):
    def test_env_api_key_skips_auth_probe(self):
        with patch.dict(os.environ, {"ANTHROPIC_API_KEY": "fixture"}, clear=False), \
                patch.object(pi_runtime.subprocess, "run") as run:
            pi_runtime.check_auth("/fake/pi", "/tmp")
        run.assert_not_called()

    def test_auth_json_with_providers_is_accepted(self):
        with tempfile.TemporaryDirectory() as tmp:
            home = Path(tmp)
            auth = home / ".pi" / "agent" / "auth.json"
            auth.parent.mkdir(parents=True)
            auth.write_text(json.dumps({"anthropic": {"type": "api_key"}}))
            env = {key: "" for key in pi_runtime._API_KEY_ENV}
            with patch.object(pi_runtime.Path, "home", return_value=home), \
                    patch.dict(os.environ, env, clear=False), \
                    patch.object(pi_runtime.subprocess, "run") as run:
                pi_runtime.check_auth("/fake/pi", "/tmp")
            run.assert_not_called()

    def test_missing_credentials_raise_before_stop(self):
        with tempfile.TemporaryDirectory() as tmp:
            home = Path(tmp)
            (home / ".pi" / "agent").mkdir(parents=True)
            (home / ".pi" / "agent" / "auth.json").write_text("{}")
            env = {key: "" for key in pi_runtime._API_KEY_ENV}
            with patch.object(pi_runtime.Path, "home", return_value=home), \
                    patch.dict(os.environ, env, clear=False), \
                    patch.object(
                        pi_runtime.subprocess, "run",
                        return_value=Mock(returncode=1, stdout="", stderr="not_ready"),
                    ):
                with self.assertRaisesRegex(RuntimeError, "Pi login could not be verified"):
                    pi_runtime.check_auth("/fake/pi", "/tmp")


if __name__ == "__main__":
    unittest.main()
