"""Non-interactive Pi Coding Agent restart preflight.

Login is checked without printing tokens or opening a browser.
"""
from __future__ import annotations

import json
import os
from pathlib import Path
import subprocess


_API_KEY_ENV = (
    "ANTHROPIC_API_KEY",
    "OPENAI_API_KEY",
    "GOOGLE_API_KEY",
    "GEMINI_API_KEY",
    "XAI_API_KEY",
    "OPENROUTER_API_KEY",
    "GROQ_API_KEY",
    "MISTRAL_API_KEY",
    "DEEPSEEK_API_KEY",
    "TOGETHER_API_KEY",
    "FIREWORKS_API_KEY",
    "PI_API_KEY",
)


def check_auth(cli: str, cwd: str) -> None:
    """Confirm saved credentials or an API key before a running agent is stopped.

    Presence of credentials does not guarantee a later provider request cannot
    expire or revoke them.
    """
    if any(os.environ.get(name) for name in _API_KEY_ENV):
        return
    auth_path = Path.home() / ".pi" / "agent" / "auth.json"
    try:
        data = json.loads(auth_path.read_text(encoding="utf-8"))
        if isinstance(data, dict) and data:
            return
    except (OSError, ValueError, TypeError):
        pass
    # Some installs keep OAuth under nested keys; also accept a successful
    # provider-agnostic help probe that only runs when auth.json is missing.
    try:
        result = subprocess.run(
            [cli, "auth", "check", "--provider", "anthropic", "--json"],
            cwd=cwd,
            stdin=subprocess.DEVNULL,
            capture_output=True,
            text=True,
            timeout=15,
        )
        if result.returncode == 0:
            return
        text = (result.stdout or "") + (result.stderr or "")
        if '"status":"ready"' in text.replace(" ", "") or '"ready"' in text:
            return
    except (OSError, subprocess.TimeoutExpired):
        pass
    raise RuntimeError(
        "Pi login could not be verified; agent was not stopped. "
        "Run `pi auth login <provider>` or set a provider API key, then retry."
    )
