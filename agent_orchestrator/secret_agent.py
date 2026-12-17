"""Invocation-local MCP configuration; never rewrite native user/project settings."""
from __future__ import annotations

import json
import os
from pathlib import Path
import shlex
import subprocess
import sys


def launch_options(agent: str, run_id: str, run_dir: Path, cli: str = '',
                   dashboard_url: str = '', extra_rules: str = '') -> tuple[list[str], str]:
    if agent == 'grok':
        # No per-launch MCP flag is documented. One --rules value keeps the
        # guidance invocation-local and does not write user or project config.
        try:
            from .secret_instructions import instructions
        except ImportError:  # Executed directly by run.sh.
            from secret_instructions import instructions
        parts = [instructions()]
        if isinstance(extra_rules, str) and extra_rules.strip():
            parts.append(extra_rules.strip())
        return ['--rules', '\n\n'.join(parts)], ''
    if agent == 'pi':
        # Keep secret guidance invocation-local via --append-system-prompt.
        # Project MCP config is not rewritten for Dashboard-launched panes.
        try:
            from .secret_instructions import instructions
        except ImportError:  # Executed directly by run.sh.
            from secret_instructions import instructions
        parts = [instructions()]
        if isinstance(extra_rules, str) and extra_rules.strip():
            parts.append(extra_rules.strip())
        return ['--append-system-prompt', '\n\n'.join(parts)], ''
    if agent not in ('claude', 'codex', 'cursor', 'agent'):
        return [], ''
    bridge = Path(__file__).resolve().with_name('secret_mcp.py')
    args = [str(bridge), '--run-id', run_id]
    if dashboard_url:
        args += ['--dashboard-url', dashboard_url]
    server = {'command': sys.executable, 'args': args}
    config = {'mcpServers': {'siling_secrets': server}}
    if agent == 'claude':
        return ['--mcp-config', json.dumps(config)], ''
    if agent == 'codex':
        return ['-c', 'mcp_servers.siling_secrets.command=' + json.dumps(sys.executable),
                '-c', 'mcp_servers.siling_secrets.args=' + json.dumps(args)], ''
    try:
        help_result = subprocess.run([cli or 'agent', '--help'], capture_output=True,
                                     text=True, timeout=5, check=False)
        supported = help_result.returncode == 0 and '--plugin-dir' in help_result.stdout
    except (OSError, subprocess.SubprocessError):
        supported = False
    if not supported:
        try:
            from .secret_instructions import instructions
        except ImportError:  # Executed directly by run.sh.
            from secret_instructions import instructions
        return [], instructions()
    plugin = Path(run_dir) / '.siling-secrets-plugin'
    manifest = plugin / '.cursor-plugin'
    manifest.mkdir(parents=True, exist_ok=True, mode=0o700)
    # These files contain only launch metadata, never credentials or tokens.
    for path, content in (
        (manifest / 'plugin.json', {'name': 'siling-session-secrets', 'version': '1.0.0',
                                  'description': 'User-approved session credential requests'}),
        (plugin / '.mcp.json', config),
    ):
        path.write_text(json.dumps(content), encoding='utf-8')
        path.chmod(0o600)
    return ['--plugin-dir', str(plugin)], ''


if __name__ == '__main__':
    agent, run_id, run_dir, cli = sys.argv[1:5]
    extra_rules = sys.argv[5] if len(sys.argv) > 5 else ''
    args, fallback = launch_options(agent, run_id, Path(run_dir), cli,
                                    os.environ.get('ORCH_DASHBOARD_URL', ''), extra_rules)
    print(shlex.join(args + ([fallback] if fallback else [])))
