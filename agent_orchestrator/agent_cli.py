"""Shared CLI lookup for restart preflight and the background launcher.

Also executable directly by run.sh; keep this module standard-library only.
"""
from __future__ import annotations

import os
from pathlib import Path
import shutil
import subprocess
import sys


_COMMANDS = {
    "claude": ("claude",),
    "codex": ("codex",),
    "cursor": ("cursor-agent", "agent"),
    "agent": ("cursor-agent", "agent"),
    "grok": ("grok",),
    "pi": ("pi",),
}


def _is_grok_agent_binary(candidate: str) -> bool:
    """Return True when an `agent` binary actually belongs to Grok Build."""
    try:
        real = Path(os.path.realpath(candidate))
    except OSError:
        real = Path(candidate)
    if any(part.lower().startswith(("grok", ".grok")) for part in real.parts):
        return True
    try:
        proc = subprocess.run(
            [candidate, "--version"],
            stdin=subprocess.DEVNULL,
            stdout=subprocess.PIPE,
            stderr=subprocess.PIPE,
            text=True,
            timeout=2,
            check=False,
        )
        out = f"{proc.stdout}\n{proc.stderr}".lower()
        if "grok " in out or "grok build" in out:
            return True
    except (OSError, subprocess.SubprocessError):
        pass
    return False


def _iter_candidates(command: str, path: str | None) -> list[str]:
    dirs: list[str] = []
    raw_path = os.environ.get("PATH", os.defpath) if path is None else path
    if raw_path:
        dirs.extend(p for p in raw_path.split(os.pathsep) if p)
    local_bin = str((Path.home() / ".local" / "bin").absolute())
    if local_bin not in dirs:
        dirs.append(local_bin)

    seen: set[str] = set()
    results: list[str] = []
    for directory in dirs:
        candidate = os.path.abspath(os.path.join(directory, command))
        if candidate in seen:
            continue
        seen.add(candidate)
        if os.path.isfile(candidate) and os.access(candidate, os.X_OK):
            results.append(candidate)
    return results


def resolve_agent_cli(agent: str, *, path: str | None = None) -> str:
    commands = _COMMANDS.get(agent)
    if commands is None:
        raise ValueError(f"unsupported agent: {agent}")

    skipped_grok_agent = False
    for command in commands:
        if agent in ("cursor", "agent") and command == "agent":
            for candidate in _iter_candidates(command, path):
                if _is_grok_agent_binary(candidate):
                    skipped_grok_agent = True
                    continue
                # Preserve installer-managed symlinks instead of pinning a version.
                return candidate
            continue

        found = shutil.which(command, path=path)
        if found:
            # Preserve installer-managed symlinks instead of pinning a version.
            return os.path.abspath(found)
        local = Path.home() / ".local" / "bin" / command
        if local.is_file() and os.access(local, os.X_OK):
            return str(local.absolute())

    if skipped_grok_agent:
        raise FileNotFoundError(
            "Cursor Agent CLI (`cursor-agent` or Cursor `agent`) not found in PATH or ~/.local/bin "
            "(found Grok Build's `agent` instead); install Cursor Agent CLI or choose `grok`"
        )
    primary = commands[0]
    raise FileNotFoundError(
        f"{primary} executable not found in PATH or ~/.local/bin; "
        "install the CLI or configure the Dashboard service PATH"
    )


if __name__ == "__main__":
    try:
        print(resolve_agent_cli(sys.argv[1]))
    except (OSError, ValueError, IndexError) as exc:
        print(str(exc), file=sys.stderr)
        sys.exit(127)
