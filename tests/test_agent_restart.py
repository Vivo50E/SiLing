"""Restart is an explicit, resumable process replacement, never a force kill."""
from concurrent.futures import ThreadPoolExecutor
from contextlib import ExitStack
import os
import json
from pathlib import Path
import subprocess
import shlex
import shutil
import sys
import tempfile
import threading
import time
import unittest
from types import SimpleNamespace
from unittest.mock import AsyncMock, patch

import httpx

from fastapi.testclient import TestClient
from agent_orchestrator import dashboard


class AgentRestartTests(unittest.TestCase):
    def setUp(self):
        self.stack = ExitStack()
        self.addCleanup(self.stack.close)
        self.root = Path(self.stack.enter_context(tempfile.TemporaryDirectory()))
        self.stack.enter_context(patch.dict(os.environ, {
            "ORCH_ACTIVE_SNAPSHOT_AUTOSAVE": "0",
            "ORCH_DASHBOARD_CONFIG": str(self.root / "missing.json"),
        }))
        self.src = {"run_id": "source", "kind": "run", "alive": True,
                    "agent": "codex", "tmux_session": "orch-restart-fixture",
                    "resume_id": "conversation-123", "cwd": str(self.root),
                    "model": "fixture-model", "effort": "high",
                    "display_name": "Keep my name", "panel_state": "p1",
                    "terminal_theme": "light", "run_dir": str(self.root / "old")}
        self.alive = True
        self.native_root = self.root / "claude-config"
        self.stack.enter_context(patch.dict(os.environ, {"CLAUDE_CONFIG_DIR": str(self.native_root)}))
        self.transcript = self.native_root / "projects" / "original-project" / "conversation-123.jsonl"
        self.transcript.parent.mkdir(parents=True)
        self.transcript.write_text('{"type":"user","message":{"content":"fixture"}}\n')
        self.resolve_cli = self.stack.enter_context(patch.object(dashboard, "resolve_agent_cli", return_value="/fixture/claude"))
        self.auth = self.stack.enter_context(patch.object(dashboard.cursor_runtime, "check_auth"))
        self.grok_auth = self.stack.enter_context(patch.object(dashboard.grok_runtime, "check_auth"))
        self.pi_auth = self.stack.enter_context(patch.object(dashboard.pi_runtime, "check_auth"))
        self.lookup = self.stack.enter_context(patch.object(dashboard, "_lookup_run", side_effect=lambda *_: dict(self.src)))
        self.stack.enter_context(patch.object(dashboard, "tmux_alive", side_effect=lambda _: self.alive))
        self.stop = self.stack.enter_context(patch.object(dashboard, "_graceful_stop_agent", return_value={"ok": True}))
        self.kill = self.stack.enter_context(patch.object(dashboard, "tmux_kill", side_effect=self.kill_wrapper))
        self.shadow = self.stack.enter_context(patch.object(dashboard, "kill_shadow_session"))
        self.persist = self.stack.enter_context(patch.object(dashboard, "_persist_resume_metadata", return_value=True))
        self.discover = self.stack.enter_context(patch.object(dashboard, "_discover_resume_metadata"))
        self.stack.enter_context(patch.object(dashboard, "_schedule_native_resume_capture"))
        self.links = self.stack.enter_context(patch.object(dashboard, "_copy_linked_folders_to_spawned_run", return_value={"copied": 2}))
        self.ui = self.stack.enter_context(patch.object(dashboard, "_copy_snapshot_ui_metadata_to_spawned_run", return_value={"copied": True, "panel_state": "p1"}))
        self.secret_service = self.stack.enter_context(patch.object(dashboard, "SessionSecrets")).return_value
        app = dashboard.create_app(self.root / "outputs", token="fixture-token", ttyd_enabled=False, remote_nodes_enabled=False)
        # No lifespan: these focused route tests must not start inventory workers.
        self.client = TestClient(app)
        self.addCleanup(self.client.close)
        self.spawn = self.stack.enter_context(patch.object(dashboard.subprocess, "run", return_value=subprocess.CompletedProcess([], 0, "Session: orch-new-fixture\n", "")))

    def kill_wrapper(self, session):
        self.alive = False
        return True

    def restart(self):
        return self.client.post("/api/sessions/source/restart", headers={"Authorization": "Bearer fixture-token"})

    def test_restart_revokes_session_secrets_before_resuming(self):
        response = self.restart()
        self.assertEqual(response.status_code, 200, response.text)
        self.secret_service.revoke_run.assert_called_once_with("source")

    def test_failed_restart_preflight_preserves_secret_authorization(self):
        self.src["resume_id"] = ""
        self.assertEqual(self.restart().status_code, 409)
        self.secret_service.revoke_run.assert_not_called()

    def test_restart_does_not_repeat_confirmed_proxy_prompt(self):
        self.src.update(proxy_mode="devin", proxy_mode_applied="devin", proxy_delivery_status="sent")
        response = self.restart()
        self.assertEqual(response.status_code, 200, response.text)
        args = self.spawn.call_args.args[0]
        self.assertIn("--inherit-proxy-mode", args)
        self.assertEqual(args[args.index("--resume-id") + 1], "conversation-123")

    def test_restart_applies_pending_proxy_change(self):
        self.src.update(proxy_mode="local", proxy_mode_applied="devin", proxy_delivery_status="queued")
        response = self.restart()
        self.assertEqual(response.status_code, 200, response.text)
        args = self.spawn.call_args.args[0]
        self.assertNotIn("--inherit-proxy-mode", args)
        self.assertEqual(args[args.index("--proxy-mode") + 1], "local")

    def test_missing_claude_conversation_never_stops_or_launches(self):
        self.src["agent"] = "claude"
        self.transcript.unlink()
        response = self.restart()
        self.assertEqual(response.status_code, 409, response.text)
        self.stop.assert_not_called()
        self.kill.assert_not_called()
        self.src["alive"] = False
        response = self.client.post("/api/resume", json={"run_id": "source"},
                                    headers={"Authorization": "Bearer fixture-token"})
        self.assertEqual(response.status_code, 409)
        self.spawn.assert_not_called()

    def test_confirmed_new_conversation_gets_new_identity_and_keeps_metadata(self):
        self.src.update(agent="claude", alive=False, launch_cwd=str(self.root))
        self.transcript.unlink()
        groups = dashboard.PaneGroups(self.root / "outputs")
        groups.change({"action": "create", "name": "Fixture group", "color": "blue"})
        group_id = next(iter(groups.read()["groups"]))
        groups.change({"action": "assign", "group_id": group_id}, [self.src])
        response = self.client.post("/api/resume", json={"run_id": "source", "start_new_if_missing": True},
                                    headers={"Authorization": "Bearer fixture-token"})
        self.assertEqual(response.status_code, 200, response.text)
        self.assertTrue(response.json()["started_new_conversation"])
        args = self.spawn.call_args.args[0]
        self.assertNotIn("--resume-id", args)
        self.assertIn("--native-session-id", args)
        self.assertNotEqual(args[args.index("--native-session-id") + 1], "conversation-123")
        self.assertEqual(args[args.index("--label") + 1], "Keep my name")
        self.assertEqual(args[-1], str(self.root))
        self.ui.assert_called_once()
        self.links.assert_called_once()
        result = response.json()
        self.assertEqual(result["group_id"], group_id)
        self.assertEqual(groups.view([{"run_id": result["run_id"]}])["members"][result["run_id"]], group_id)
        self.assertEqual(groups.view([self.src])["members"]["source"], group_id)

    def test_snapshot_restore_skips_missing_conversation(self):
        self.transcript.unlink()
        entry = {**self.src, "agent": "claude", "source_run_id": "source"}
        with patch.object(dashboard, "_load_active_snapshot", return_value={"sessions": [entry]}), \
                patch.object(dashboard, "_discover_runs", return_value=[]):
            response = self.client.post("/api/active-snapshot/restore", json={},
                                        headers={"Authorization": "Bearer fixture-token"})
        self.assertEqual(response.status_code, 200, response.text)
        self.assertEqual(response.json()["restored_count"], 0)
        self.assertIn("No saved Claude", response.json()["skipped"][0]["reason"])
        self.spawn.assert_not_called()

    def test_recheck_does_not_replace_existing_conversation(self):
        self.src.update(agent="claude", alive=False)
        response = self.client.post("/api/resume", json={"run_id": "source", "start_new_if_missing": True},
                                    headers={"Authorization": "Bearer fixture-token"})
        self.assertEqual(response.status_code, 409)
        self.spawn.assert_not_called()

    def test_resume_check_is_authenticated_read_only_and_cross_project(self):
        self.src["agent"] = "claude"
        url = "/api/sessions/source/resume-check"
        self.assertEqual(self.client.get(url).status_code, 401)
        auth = {"Authorization": "Bearer fixture-token"}
        self.assertEqual(self.client.get(url, headers=auth).json()["status"], "ready")
        self.transcript.write_text("")
        self.assertEqual(self.client.get(url, headers=auth).json()["status"], "unknown")
        self.transcript.unlink()
        self.assertEqual(self.client.get(url, headers=auth).json()["status"], "missing")
        with patch.object(Path, "iterdir", side_effect=PermissionError):
            self.assertEqual(self.client.get(url, headers=auth).json()["status"], "unknown")
        self.stop.assert_not_called()
        self.spawn.assert_not_called()

    def test_restart_and_resume_use_saved_launch_directory(self):
        target = self.root / "new project"
        target.mkdir()
        self.src["launch_cwd"] = str(target)
        response = self.restart()
        self.assertEqual(response.status_code, 200, response.text)
        self.assertEqual(self.spawn.call_args.args[0][-1], str(target))
        self.assertEqual(self.src["cwd"], str(self.root))
        self.src["alive"] = False
        response = self.client.post("/api/resume", json={"run_id": "source"},
                                    headers={"Authorization": "Bearer fixture-token"})
        self.assertEqual(response.status_code, 200, response.text)
        self.assertEqual(self.spawn.call_args.args[0][-1], str(target))

    def test_missing_launch_directory_does_not_stop_agent(self):
        self.src["launch_cwd"] = str(self.root / "missing")
        self.assertEqual(self.restart().status_code, 400)
        self.stop.assert_not_called()

    def test_restart_requires_authentication(self):
        self.assertEqual(self.client.post("/api/sessions/source/restart").status_code, 401)
        self.stop.assert_not_called()

    def test_supported_agents_resume_exact_identity_and_copy_metadata(self):
        for agent in ("codex", "claude", "cursor", "grok", "pi"):
            with self.subTest(agent=agent):
                self.alive = True
                self.src["agent"] = agent
                result = self.restart()
                self.assertEqual(result.status_code, 200, result.text)
                data = result.json()
                self.assertTrue(data["ok"])
                self.resolve_cli.assert_called_with(agent)
                self.assertEqual(data["resume_id"], "conversation-123")
                self.assertEqual(data["restarted_from"], "source")
                args = self.spawn.call_args.args[0]
                self.assertEqual(args[args.index("--resume-id") + 1], "conversation-123")
                self.assertEqual(args[args.index("--label") + 1], "Keep my name")
                if agent == "cursor":
                    self.assertNotIn("--model", args)
                else:
                    self.assertEqual(args[args.index("--model") + 1], "fixture-model")
                if agent == "grok":
                    self.grok_auth.assert_called_with("/fixture/claude", str(self.root))
                    self.assertEqual(args[args.index("--effort") + 1], "high")
                if agent == "pi":
                    self.pi_auth.assert_called_with("/fixture/claude", str(self.root))
                    self.assertEqual(args[args.index("--effort") + 1], "high")
                self.assertIn(agent, args)
                self.assertEqual(args[-1], str(self.root))
                self.assertTrue(data["ui_metadata_copied"])
                self.assertEqual(data["linked_folders_copied"], 2)
                self.assertEqual(self.ui.call_args.args[1]["terminal_theme"], "light")
        self.discover.assert_not_called()

    def test_restart_uses_newer_native_model_for_claude_and_codex(self):
        for agent in ("claude", "codex"):
            with self.subTest(agent=agent):
                self.alive = True
                self.src.update(agent=agent, started_at="2026-10-15T10:00:00Z",
                                resume={"agent": agent, "source_path": str(self.transcript)})
                record = {"timestamp": "2026-10-15T11:00:00Z",
                          "type": "assistant" if agent == "claude" else "turn_context",
                          "message" if agent == "claude" else "payload": {"model": "new-choice"}}
                header = (json.dumps({"type": "session_meta", "payload": {"id": "conversation-123"}}) + "\n"
                          if agent == "codex" else "")
                self.transcript.write_text(header + json.dumps(record) + "\n")
                response = self.restart()
                self.assertEqual(response.status_code, 200, response.text)
                args = self.spawn.call_args.args[0]
                self.assertEqual(args[args.index("--model") + 1], "new-choice")
                self.assertEqual(args[args.index("--resume-id") + 1], "conversation-123")

    def codex_cross_day_fixture(self):
        self.stack.enter_context(patch.dict(os.environ, {'CODEX_HOME': str(self.root / 'codex')}))
        path = self.root / 'codex' / 'sessions' / '2026' / '09' / '01' / 'rollout-conversation-123.jsonl'
        path.parent.mkdir(parents=True)
        path.write_text(json.dumps({'type': 'session_meta', 'payload': {'id': 'conversation-123'}}) + '\n'
                        + json.dumps({'type': 'turn_context', 'timestamp': '2026-10-15T11:00:00Z',
                                      'payload': {'model': 'new-choice'}}) + '\n')
        self.src.update(started_at='2026-10-15T10:00:00Z',
                        resume={'agent': 'codex', 'source_path': str(self.root / 'old' / 'session.json')})

    def test_restart_cross_day_keeps_model_and_conversation(self):
        self.codex_cross_day_fixture()
        response = self.restart()
        self.assertEqual(response.status_code, 200, response.text)
        args = self.spawn.call_args.args[0]
        self.assertEqual(args[args.index('--model') + 1], 'new-choice')
        self.assertEqual(args[args.index('--resume-id') + 1], 'conversation-123')

    def test_snapshot_restore_recovers_native_model_and_respects_newer_dashboard_choice(self):
        self.codex_cross_day_fixture()
        entry = dashboard._snapshot_entry_from_run(self.src, 0, 0)
        for latest in (None, {**self.src, 'model': 'dashboard-choice',
                             'runtime_config_updated_at': '2026-10-15T12:00:00Z'}):
            with self.subTest(latest=bool(latest)), \
                    patch.object(dashboard, '_load_active_snapshot', return_value={'sessions': [entry]}), \
                    patch.object(dashboard, '_discover_runs', return_value=[]), \
                    patch.object(dashboard, '_lookup_run_light', return_value=latest):
                response = self.client.post('/api/active-snapshot/restore', json={},
                                            headers={'Authorization': 'Bearer fixture-token'})
                self.assertEqual(response.status_code, 200, response.text)
                self.assertEqual(response.json()['restored_count'], 1)
                args = self.spawn.call_args.args[0]
                self.assertEqual(args[args.index('--model') + 1],
                                 'dashboard-choice' if latest else 'new-choice')
                self.assertEqual(args[args.index('--resume-id') + 1], 'conversation-123')

    def test_resume_and_snapshot_restore_copy_group_before_native_capture(self):
        from agent_orchestrator.pane_groups import PaneGroups
        store = PaneGroups(self.root / "outputs")
        store.change({"action": "create", "name": "Restored group", "color": "teal"})
        gid = store.view([])["groups"][0]["id"]
        store.change({"action": "assign", "group_id": gid}, [self.src])
        self.src["alive"] = False
        headers = {"Authorization": "Bearer fixture-token"}
        resumed = self.client.post("/api/resume", json={"run_id": "source"}, headers=headers)
        self.assertEqual(resumed.status_code, 200, resumed.text)
        result = resumed.json()
        self.assertEqual(store.view([{"run_id": result["run_id"], "agent": "codex"}])["members"][result["run_id"]], gid)
        entry = {**self.src, "source_run_id": "source"}
        with patch.object(dashboard, "_load_active_snapshot", return_value={"sessions": [entry]}), \
                patch.object(dashboard, "_discover_runs", return_value=[]):
            restored = self.client.post("/api/active-snapshot/restore", json={}, headers=headers)
        self.assertEqual(restored.status_code, 200, restored.text)
        result = restored.json()["restored"][0]
        self.assertEqual(store.view([{"run_id": result["run_id"], "agent": "codex"}])["members"][result["run_id"]], gid)

    def test_resume_uses_new_model_but_respects_later_dashboard_selection(self):
        self.src.update(agent="claude", alive=False, started_at="2026-10-15T10:00:00Z",
                        resume={"agent": "claude", "source_path": str(self.transcript)})
        self.transcript.write_text(json.dumps({"timestamp": "2026-10-15T11:00:00Z",
            "type": "assistant", "message": {"model": "new-choice"}}) + "\n")
        for selected_at, expected in (("", "new-choice"), ("2026-10-15T12:00:00Z", "fixture-model")):
            with self.subTest(selected_at=selected_at):
                self.src["runtime_config_updated_at"] = selected_at
                response = self.client.post("/api/resume", json={"run_id": "source"},
                    headers={"Authorization": "Bearer fixture-token"})
                self.assertEqual(response.status_code, 200, response.text)
                args = self.spawn.call_args.args[0]
                self.assertEqual(args[args.index("--model") + 1], expected)

    def test_cursor_resume_does_not_override_native_model_with_stale_record(self):
        self.src.update(agent="cursor", alive=False, model="claude-opus-4-7-high")
        result = self.client.post("/api/resume", json={"run_id": "source"},
                                  headers={"Authorization": "Bearer fixture-token"})
        self.assertEqual(result.status_code, 200, result.text)
        args = self.spawn.call_args.args[0]
        self.assertNotIn("--model", args)
        self.assertEqual(args[args.index("--resume-id") + 1], "conversation-123")

    def test_cursor_login_failure_preserves_running_process(self):
        self.src['agent'] = 'cursor'
        self.auth.side_effect = RuntimeError('Cursor login could not be verified')
        result = self.restart()
        self.assertEqual(result.status_code, 409)
        self.stop.assert_not_called()
        self.kill.assert_not_called()
        self.spawn.assert_not_called()

    def test_cursor_restart_uses_captured_menu_selection_not_last_used_model(self):
        self.src['agent'] = 'cursor'
        root = Path(self.src['run_dir'])
        root.mkdir()
        state = {'version': 1, 'conversation_id': self.src['resume_id'],
                 'fields': {'model': {'modelId': 'sonnet-fixture'},
                            'selectedModel': {'modelId': 'sonnet-fixture', 'parameters': []}}}
        (root / '.cursor-model.json').write_text(json.dumps(state))
        result = self.restart()
        self.assertEqual(result.status_code, 200, result.text)
        args = self.spawn.call_args.args[0]
        self.assertEqual(args[args.index('--model') + 1], 'sonnet-fixture')
        copied = json.loads((Path(result.json()['run_dir']) / '.cursor-model.json').read_text())
        self.assertEqual(copied, state)
        self.auth.assert_called_once()

    def test_preflight_failure_never_stops_agent(self):
        for changes, code in [({"resume_id": ""}, 409), ({"agent": "terminal"}, 400),
                              ({"agent": "unknown"}, 400), ({"alive": False}, 409),
                              ({"cwd": ""}, 409), ({"cwd": str(self.root / "absent")}, 400),
                              ({"resume": {"agent": "claude"}}, 409)]:
            original = dict(self.src)
            with self.subTest(changes=changes):
                self.src.update(changes)
                self.assertEqual(self.restart().status_code, code)
                self.stop.assert_not_called()
                self.kill.assert_not_called()
                self.spawn.assert_not_called()
            self.src = original

    def test_missing_run_returns_404(self):
        self.lookup.side_effect = None
        self.lookup.return_value = None
        self.assertEqual(self.restart().status_code, 404)
        self.stop.assert_not_called()

    def test_missing_cli_never_stops_or_kills_the_source(self):
        self.resolve_cli.side_effect = FileNotFoundError("claude executable not found")
        result = self.restart()
        self.assertEqual(result.status_code, 409, result.text)
        self.assertIn("agent was not stopped", result.json()["detail"])
        self.stop.assert_not_called()
        self.kill.assert_not_called()
        self.persist.assert_not_called()
        self.spawn.assert_not_called()

    def test_failed_persistence_never_stops_agent(self):
        self.persist.return_value = False
        self.assertEqual(self.restart().status_code, 409)
        self.stop.assert_not_called()

    def test_exit_timeout_never_force_kills_or_launches(self):
        self.stop.return_value = {"ok": False, "reason": "still running"}
        result = self.restart().json()
        self.assertFalse(result["ok"])
        self.assertEqual(result["stage"], "stop")
        self.kill.assert_not_called()
        self.spawn.assert_not_called()

    def test_failed_wrapper_close_never_launches_duplicate(self):
        self.kill.side_effect = None
        self.kill.return_value = False
        self.assertFalse(self.restart().json()["ok"])
        self.spawn.assert_not_called()

    def test_failed_launch_reports_stopped_source_and_retains_resume(self):
        self.spawn.return_value = subprocess.CompletedProcess([], 1, "", "fixture launch failed")
        result = self.restart().json()
        self.assertEqual(result["stage"], "resume")
        self.assertFalse(result["ok"])
        self.assertIn("saved source", result["hint"])
        self.assertEqual(self.persist.call_args.args[1]["resume_id"], "conversation-123")
        self.assertEqual(self.persist.call_args.kwargs["status"], "stopped")

    def test_concurrent_restart_is_rejected_and_guard_is_released(self):
        entered, release = threading.Event(), threading.Event()
        def stop(*args, **kwargs):
            entered.set()
            self.assertTrue(release.wait(5))
            return {"ok": False, "reason": "fixture timeout"}
        self.stop.side_effect = stop
        with ThreadPoolExecutor(max_workers=2) as pool:
            first = pool.submit(self.restart)
            try:
                self.assertTrue(entered.wait(5))
                self.assertEqual(self.restart().status_code, 409)
            finally:
                release.set()
            self.assertEqual(first.result().status_code, 200)
        self.stop.side_effect = None
        self.assertTrue(self.restart().json()["ok"])

    def test_exit_marker_quoted_in_agent_output_is_not_proof_of_exit(self):
        self.assertFalse(dashboard._agent_exited("fixture", "The marker --- Agent exited --- is displayed after exit."))
        self.assertTrue(dashboard._agent_exited("fixture", "done\n--- Agent exited ---\n"))

    def test_remote_restart_proxies_once_and_qualifies_returned_ids(self):
        node = SimpleNamespace(id="remote", label="Remote", authorization_headers={"Authorization": "Bearer remote-token"},
                               connect_timeout_seconds=3, request_timeout_seconds=10,
                               upstream_url=lambda path: "https://fixture.invalid" + path)
        response = httpx.Response(200, json={"ok": True, "run_id": "new", "restarted_from": "source"})
        with patch.object(dashboard.RemoteNodeRegistry, "get", return_value=node), \
                patch.object(dashboard.httpx.AsyncClient, "request", new=AsyncMock(return_value=response)) as request:
            qualified = dashboard.qualify_run_id("remote", "source")
            result = self.client.post(f"/api/sessions/{qualified}/restart", headers={"Authorization": "Bearer fixture-token"})
        self.assertEqual(result.status_code, 200, result.text)
        self.assertEqual(result.json()["run_id"], dashboard.qualify_run_id("remote", "new"))
        self.assertEqual(result.json()["restarted_from"], qualified)
        request.assert_awaited_once()
        self.assertEqual(request.call_args.args[:2], ("POST", "https://fixture.invalid/api/sessions/source/restart"))
        self.assertEqual(request.call_args.kwargs["timeout"].read, 60)
        self.stop.assert_not_called()


class GracefulExitTimingTests(unittest.TestCase):
    def run_exit(self, *, timeout=12, exits_after=2, window=0.8, send_failure=0, probe_delay=0):
        now = [0.0]
        presses = []
        exited = [False]
        def send(_session, key):
            self.assertEqual(key, "C-c")
            presses.append(now[0])
            if len(presses) == send_failure:
                return False, "fixture send failure"
            if len(presses) == exits_after:
                exited[0] = len(presses) == 1 or presses[-1] - presses[-2] < window
            return True, ""
        def sleep(seconds):
            now[0] += seconds
        def capture(_session):
            now[0] += probe_delay
            return dashboard._AGENT_EXIT_MARKER if exited[0] else "idle"
        with patch.object(dashboard, "tmux_alive", return_value=True), \
                patch.object(dashboard, "tmux_capture", side_effect=capture), \
                patch.object(dashboard, "tmux_send_key", side_effect=send), \
                patch.object(dashboard.time, "monotonic", side_effect=lambda: now[0]), \
                patch.object(dashboard.time, "time", side_effect=lambda: now[0]), \
                patch.object(dashboard.time, "sleep", side_effect=sleep), \
                patch.object(dashboard, "tmux_kill") as kill:
            result = dashboard._graceful_stop_agent("synthetic", "codex", timeout_s=timeout)
            kill.assert_not_called()
        return result, presses, now[0]

    def test_confirmation_interval_is_short_and_independent_of_exit_timeout(self):
        for timeout in (2, 12, 60):
            with self.subTest(timeout=timeout):
                result, presses, _ = self.run_exit(timeout=timeout)
                self.assertTrue(result["ok"], result)
                self.assertEqual(len(presses), 2)
                self.assertLess(presses[1] - presses[0], 0.8)

    def test_confirmation_leaves_time_for_a_slow_tmux_probe(self):
        result, presses, _ = self.run_exit(probe_delay=0.45)
        self.assertTrue(result["ok"], result)
        self.assertEqual(len(presses), 2)
        self.assertLess(presses[1] - presses[0], 0.8)

    def test_first_press_exit_does_not_receive_a_second_key(self):
        result, presses, _ = self.run_exit(exits_after=1)
        self.assertTrue(result["ok"])
        self.assertEqual(len(presses), 1)

    def test_unresponsive_agent_gets_only_two_keys_and_a_bounded_wait(self):
        result, presses, elapsed = self.run_exit(exits_after=99)
        self.assertFalse(result["ok"])
        self.assertEqual(len(presses), 2)
        self.assertGreaterEqual(elapsed, 12)
        self.assertLess(elapsed, 12.5)

    def test_send_errors_are_reported_without_repeated_keys(self):
        for failure in (1, 2):
            with self.subTest(failure=failure):
                result, presses, _ = self.run_exit(send_failure=failure)
                self.assertFalse(result["ok"])
                self.assertIn("fixture send failure", result["reason"])
                self.assertEqual(len(presses), failure)

    @unittest.skipUnless(shutil.which("tmux"), "tmux required")
    def test_real_tty_process_confirms_and_exits_within_short_window(self):
        fixture = Path(__file__).parent / "fixtures" / "exit_confirmation.py"
        real_run = subprocess.run
        with tempfile.TemporaryDirectory(prefix="siling-exit-", dir="/tmp") as temp:
            base = ["tmux", "-S", str(Path(temp) / "tmux.sock")]
            def tmux(*args):
                return real_run(base + list(args), capture_output=True, text=True, check=True, timeout=5).stdout
            def isolated_run(args, **kwargs):
                self.assertEqual(args[0], "tmux")
                return real_run(base + list(args[1:]), **kwargs)
            try:
                command = (f"{shlex.quote(sys.executable)} {shlex.quote(str(fixture))}; "
                           "printf '\\n--- Agent exited ---\\n'; sleep 30")
                tmux("-f", "/dev/null", "new-session", "-d", "-s", "fixture", "-x", "100", "-y", "25", command)
                for _ in range(100):
                    if "EXIT_FIXTURE_READY" in tmux("capture-pane", "-p", "-t", "fixture"):
                        break
                    time.sleep(0.02)
                else:
                    self.fail("terminal fixture did not start")
                # Only redirect the tmux socket: execute real capture/send/exit
                # logic against an actual raw-mode process, not a mocked result.
                with patch.object(dashboard.subprocess, "run", side_effect=isolated_run):
                    result = dashboard._graceful_stop_agent("fixture", "codex", timeout_s=12)
                self.assertTrue(result["ok"], result)
                output = tmux("capture-pane", "-p", "-t", "fixture")
                self.assertIn("EXIT_FIXTURE_CONFIRMED", output)
                self.assertIn(dashboard._AGENT_EXIT_MARKER, output)
            finally:
                real_run(base + ["kill-server"], capture_output=True, timeout=5)


if __name__ == "__main__":
    unittest.main()
