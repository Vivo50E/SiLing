"""Non-interactive Grok Build restart preflight.

Login is checked without printing tokens or opening a browser.
"""
import os
import subprocess


def check_auth(cli: str, cwd: str) -> None:
    """Confirm a saved login or API key before a running agent is stopped.

    `whoami` only reports whether this process can see an identity. A later
    server request can still expire or revoke it.
    """
    if os.environ.get("XAI_API_KEY"):
        return
    try:
        result = subprocess.run(
            [cli, "whoami"],
            cwd=cwd,
            stdin=subprocess.DEVNULL,
            capture_output=True,
            text=True,
            timeout=15,
        )
        text = (result.stdout or "").strip()
        failed = any(word in text.lower() for word in ("not logged", "unauthenticated", "login required"))
        if result.returncode == 0 and text and not failed:
            return
    except (OSError, subprocess.TimeoutExpired):
        pass
    raise RuntimeError(
        "Grok Build login could not be verified; agent was not stopped. "
        "Run `grok login` in this desktop session or set XAI_API_KEY, then retry."
    )
