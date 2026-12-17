"""CLI lookup and real launch coverage without installed/model-backed agents."""
import os
from pathlib import Path
import shlex
import shutil
import subprocess
import sys
import tempfile
import time
import unittest
from unittest.mock import patch

from agent_orchestrator import agent_cli


PROJECT = Path(__file__).resolve().parents[1]


class AgentCliTests(unittest.TestCase):
    def setUp(self):
        self.temp = tempfile.TemporaryDirectory(prefix="siling-cli-", dir="/tmp")
        self.addCleanup(self.temp.cleanup)
        self.root = Path(self.temp.name)
        self.home = self.root / "user space"
        self.local = self.home / ".local" / "bin"
        self.local.mkdir(parents=True)
        self.patch = patch.object(agent_cli.Path, "home", return_value=self.home)
        self.patch.start()
        self.addCleanup(self.patch.stop)

    def executable(self, path):
        path.parent.mkdir(parents=True, exist_ok=True)
        path.write_text('#!/bin/sh\nprintf "CLI_FIXTURE"\nprintf " <%s>" "$@"\nprintf "\\n"\ncommand -v python3\n')
        path.chmod(0o700)
        return path

    def test_user_local_fallback_when_service_path_is_minimal(self):
        cli = self.executable(self.local / "claude")
        self.assertEqual(agent_cli.resolve_agent_cli("claude", path="/usr/bin:/bin"), str(cli))

    def test_existing_path_wins_over_fallback(self):
        self.executable(self.local / "claude")
        cli = self.executable(self.root / "custom bin" / "claude")
        self.assertEqual(agent_cli.resolve_agent_cli("claude", path=str(cli.parent)), str(cli))

    def test_supported_aliases(self):
        for kind, name in (("claude", "claude"), ("codex", "codex"), ("cursor", "agent"), ("agent", "agent"), ("grok", "grok"), ("pi", "pi")):
            with self.subTest(kind=kind):
                cli = self.executable(self.local / name)
                self.assertEqual(
                    agent_cli.resolve_agent_cli(kind, path="/usr/bin:/bin"),
                    str(cli),
                )

    def test_missing_or_non_executable_cli_is_rejected(self):
        for kind in ("claude", "codex", "cursor", "grok", "pi"):
            with self.subTest(kind=kind), self.assertRaises(FileNotFoundError):
                agent_cli.resolve_agent_cli(kind, path="/usr/bin:/bin")
        (self.local / "claude").write_text("not executable")
        with self.assertRaises(FileNotFoundError):
            agent_cli.resolve_agent_cli("claude", path="/usr/bin:/bin")

    def test_symlink_path_is_preserved_for_cli_updates(self):
        target = self.executable(self.root / "version-one")
        cli = self.local / "claude"
        cli.symlink_to(target)
        self.assertEqual(agent_cli.resolve_agent_cli("claude", path="/usr/bin:/bin"), str(cli))
        target.unlink()
        with self.assertRaises(FileNotFoundError):
            agent_cli.resolve_agent_cli("claude", path="/usr/bin:/bin")

    def test_cursor_prefers_cursor_agent_and_skips_grok_agent(self):
        grok_dir = self.root / ".grok" / "bin"
        grok_agent = self.executable(grok_dir / "agent")
        grok_agent.write_text('#!/bin/sh\necho "grok 1.0.112 (abc)"\n')
        grok_agent.chmod(0o700)
        # Only Grok's `agent` is present -> must not be mistaken for Cursor.
        with self.assertRaisesRegex(FileNotFoundError, "Grok Build"):
            agent_cli.resolve_agent_cli("cursor", path=str(grok_dir))

        # Real Cursor `agent` later in PATH is found even when Grok's `agent` is first.
        cursor_dir = self.root / "cursor-bin"
        cursor_agent = self.executable(cursor_dir / "agent")
        self.assertEqual(
            agent_cli.resolve_agent_cli("cursor", path=f"{grok_dir}:{cursor_dir}"),
            str(cursor_agent),
        )

        # Legacy `cursor-agent` binary is also supported and preferred over ambiguous `agent`.
        legacy = self.executable(self.local / "cursor-agent")
        self.assertEqual(
            agent_cli.resolve_agent_cli("cursor", path=f"{grok_dir}:{cursor_dir}"),
            str(legacy),
        )

    @unittest.skipUnless(shutil.which("tmux"), "tmux required")
    def test_run_script_launches_absolute_cli_with_resume_args_in_isolated_tmux(self):
        real_tmux = shutil.which("tmux")
        socket = self.root / "tmux.sock"
        scripts = self.root / "repo" / "scripts"
        scripts.mkdir(parents=True)
        package = scripts.parent / "agent_orchestrator"
        package.mkdir()
        shutil.copy(PROJECT / "scripts" / "run.sh", scripts / "run.sh")
        shutil.copy(PROJECT / "scripts" / "cursor-sync-output.cjs", scripts / "cursor-sync-output.cjs")
        shutil.copy(PROJECT / "scripts" / "cursor-model-state.cjs", scripts / "cursor-model-state.cjs")
        shutil.copy(PROJECT / "agent_orchestrator" / "agent_cli.py", package / "agent_cli.py")
        shutil.copy(PROJECT / "agent_orchestrator" / "secret_instructions.py", package / "secret_instructions.py")
        for module in ("secret_agent.py", "secret_mcp.py"):
            shutil.copy(PROJECT / "agent_orchestrator" / module, package / module)
        (scripts / "watcher.sh").write_text("#!/bin/sh\nexit 0\n")
        tools = self.root / "tools"
        tools.mkdir()
        wrapper = tools / "tmux"
        wrapper.write_text(f"#!/bin/sh\nexec /usr/bin/env PATH=/usr/bin:/bin {shlex.quote(real_tmux)} -S {shlex.quote(str(socket))} \"$@\"\n")
        wrapper.chmod(0o700)
        (tools / "python3").symlink_to(sys.executable)
        cli_dir = self.root / "cli bin"
        for name in ("claude", "codex", "agent", "grok", "pi"):
            self.executable(cli_dir / name)
        if shutil.which("node"):
            cli = cli_dir / "agent"
            code = "console.log('CURSOR_PRELOAD_CLEAN='+(!process.env.SILING_CURSOR_SYNC_ONCE && !process.env.NODE_OPTIONS))"
            cli.write_text(cli.read_text().replace('#!/bin/sh\n', '#!/bin/sh\n' + shlex.join([shutil.which('node'), '-e', code]) + '\n'))
        env = dict(os.environ, HOME=str(self.home), PATH=f"{tools}:{cli_dir}:/usr/bin:/bin", ORCH_OUTPUTS_DIR=str(self.root / "outputs"))
        env.pop("NODE_OPTIONS", None)
        # Create the owned server with a PATH that cannot find our CLI fixture.
        subprocess.run([real_tmux, "-S", str(socket), "-f", "/dev/null", "new-session", "-d", "-s", "keeper", "sleep 60"],
                       env=dict(os.environ, PATH="/usr/bin:/bin"), check=True, capture_output=True, timeout=5)
        try:
            for agent, resume in ((a, r) for a in ("claude", "codex", "cursor", "grok", "pi") for r in (False, True)):
                with self.subTest(agent=agent, resume=resume):
                    args = ["/bin/bash", str(scripts / "run.sh"), "--no-attach"]
                    if resume:
                        args += ["--resume-id", "saved-id"]
                    args += [agent, f"{agent}-{resume}", str(self.root)]
                    result = subprocess.run(args,
                                            env=env, capture_output=True, text=True, timeout=10)
                    self.assertEqual(result.returncode, 0, result.stderr)
                    session = next(line.split(":", 1)[1].strip() for line in result.stdout.splitlines() if line.startswith("Session:"))
                    for _ in range(50):
                        pane = subprocess.check_output([real_tmux, "-S", str(socket), "capture-pane", "-p", "-J", "-S", "-", "-t", session], text=True, timeout=5)
                        if "--- Agent exited ---" in pane:
                            break
                        time.sleep(0.02)
                    self.assertIn("CLI_FIXTURE", pane)
                    if agent == "cursor" and shutil.which("node"):
                        self.assertIn("CURSOR_PRELOAD_CLEAN=true", pane)
                    if resume:
                        self.assertIn("<saved-id>", pane)
                        if agent == "codex":
                            self.assertIn("<resume>", pane)
                        elif agent == "pi":
                            self.assertIn("<--session>", pane)
                        else:
                            self.assertIn("<--resume>", pane)
                    else:
                        self.assertNotIn("<saved-id>", pane)
                    if agent == "cursor":
                        self.assertIn("<--trust>", pane)
                        self.assertNotIn("<--model>", pane)
                    if agent == "grok":
                        self.assertIn("<--always-approve>", pane)
                        self.assertIn("<--no-alt-screen>", pane)
                        self.assertIn("<--rules>", pane)
                        self.assertNotIn("<claude-opus-4-7-high>", pane)
                    elif agent == "pi":
                        self.assertIn("<--approve>", pane)
                        self.assertIn("<--tui-mode>", pane)
                        self.assertIn("<regular>", pane)
                        self.assertIn("<--append-system-prompt>", pane)
                        self.assertNotIn("<claude-opus-4-7-high>", pane)
                    else:
                        self.assertIn(str(tools / "python3"), pane)
        finally:
            subprocess.run([real_tmux, "-S", str(socket), "kill-server"], capture_output=True, timeout=5)


class CursorResumePreallocationTests(unittest.TestCase):
    def test_create_chat_uses_resolved_cli_when_path_lacks_agent(self):
        from agent_orchestrator import dashboard, task_runner

        cli = "/fixture/bin/agent"
        proc = subprocess.CompletedProcess([cli, "create-chat"], 0, "chat-123\n", "")
        with patch.object(dashboard, "resolve_agent_cli", return_value=cli), \
                patch.object(dashboard.subprocess, "run", return_value=proc) as run:
            meta, err = dashboard._preallocate_native_resume_meta("cursor")
        self.assertEqual(err, "")
        self.assertEqual(meta["resume_id"], "chat-123")
        self.assertEqual(meta["resume_source"], "cursor-create-chat")
        self.assertEqual(run.call_args.args[0][:2], [cli, "create-chat"])

        with patch.object(task_runner, "resolve_agent_cli", return_value=cli), \
                patch.object(task_runner.subprocess, "run", return_value=proc) as task_run:
            resume_id, source, task_err = task_runner._preallocate_native_resume_id("cursor")
        self.assertEqual(task_err, "")
        self.assertEqual(resume_id, "chat-123")
        self.assertEqual(source, "cursor-create-chat")
        self.assertEqual(task_run.call_args.args[0][:2], [cli, "create-chat"])

    def test_missing_cli_does_not_spawn_a_bare_agent_command(self):
        from agent_orchestrator import dashboard

        with patch.object(dashboard, "resolve_agent_cli", side_effect=FileNotFoundError("agent missing")), \
                patch.object(dashboard.subprocess, "run") as run:
            meta, err = dashboard._preallocate_native_resume_meta("cursor")
        self.assertEqual(meta, {})
        self.assertIn("agent missing", err)
        run.assert_not_called()


if __name__ == "__main__":
    unittest.main()
