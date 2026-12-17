"""Read CLI model catalogs without starting a conversation or inference turn."""
from __future__ import annotations

import asyncio
import json
import os
from pathlib import Path
import re
import shutil
import signal
import time


QUERY_TIMEOUT = 15


class CatalogUnavailable(Exception):
    pass


def executable(agent: str) -> str:
    names = {"cursor": ("agent", "cursor-agent"), "claude": ("claude",), "codex": ("codex",),
             "grok": ("grok",), "pi": ("pi",)}[agent]
    for name in names:
        found = shutil.which(name)
        if found:
            return found
        candidate = Path.home() / ".local/bin" / name
        if candidate.is_file() and os.access(candidate, os.X_OK):
            return str(candidate)
    raise CatalogUnavailable("Agent CLI is not installed on this node")


def normalize(rows: list, agent: str) -> list[dict]:
    if not isinstance(rows, list):
        raise CatalogUnavailable("Invalid CLI model catalog")
    models = []
    seen = set()
    for row in rows:
        if not isinstance(row, dict) or row.get("hidden"):
            continue
        value = row.get("value") if agent == "claude" else row.get("model", row.get("id"))
        if (not isinstance(value, str) or not value or len(value) > 240
                or any(ord(c) < 32 for c in value) or value in seen):
            continue
        seen.add(value)
        label = row.get("displayName", row.get("label", value))
        models.append({"id": value, "label": str(label)[:240]})
        if len(models) == 200:
            break
    if not models:
        raise CatalogUnavailable("CLI returned no selectable models; use a custom model")
    return models


def _grok_rows_from_json(text: str):
    if not text or text[0] not in "[{":
        return None
    try:
        data = json.loads(text)
    except ValueError:
        return None
    if isinstance(data, dict):
        data = data.get("models", data.get("data"))
    if not isinstance(data, list):
        return None
    rows = []
    for row in data:
        if isinstance(row, str):
            rows.append({"model": row, "label": row})
        elif isinstance(row, dict):
            rows.append(row)
    return rows


def parse_grok_catalog(text: str) -> list[dict]:
    """Accept `grok models` JSON or a plain id/label listing."""
    stripped = re.sub(r"\x1b\[[0-?]*[ -/]*[@-~]", "", text).strip()
    rows = _grok_rows_from_json(stripped)
    if rows is None:
        rows = []
        for line in stripped.splitlines():
            clean = line.strip().lstrip("-*•").strip()
            if not clean:
                continue
            parsed = _grok_rows_from_json(clean)
            if parsed:
                rows.extend(parsed)
                continue
            match = re.fullmatch(r"([\w.:/+-]{1,240})(?:\s+[-–—:]\s+|\s{2,})(.+)", clean)
            if match:
                rows.append({"model": match[1], "label": match[2].strip()})
                continue
            # `grok models` prints "- id" and marks the default as "* id (default)".
            marked = re.fullmatch(r"([\w.:/+-]{1,240})(?:\s+\(([^)]{1,80})\))?", clean)
            if marked:
                rows.append({"model": marked[1], "label": clean})
    return normalize(rows, "grok")


def parse_pi_catalog(text: str) -> list[dict]:
    """Accept `pi --list-models` table rows as provider/model ids."""
    stripped = re.sub(r"\x1b\[[0-?]*[ -/]*[@-~]", "", text).strip()
    rows = []
    for line in stripped.splitlines():
        clean = line.strip()
        if not clean or clean.lower().startswith("provider"):
            continue
        parts = clean.split()
        if len(parts) < 2:
            continue
        provider, model = parts[0], parts[1]
        if not re.fullmatch(r"[\w.:/+-]{1,120}", provider):
            continue
        if not re.fullmatch(r"[\w.:/+-]{1,120}", model):
            continue
        model_id = f"{provider}/{model}"
        rows.append({"model": model_id, "label": model_id})
    return normalize(rows, "pi")


async def discover(agent: str, cwd: str) -> list[dict]:
    binary = executable(agent)
    if agent == "cursor":
        args = [binary, "--list-models"]
    elif agent == "grok":
        args = [binary, "models"]
    elif agent == "pi":
        args = [binary, "--list-models"]
    elif agent == "claude":
        args = [binary, "--print", "--input-format", "stream-json", "--output-format", "stream-json",
                "--verbose", "--no-session-persistence", "--tools", "", "--strict-mcp-config",
                "--mcp-config", '{"mcpServers":{}}', "--settings", '{"disableAllHooks":true}']
    else:
        args = [binary, "app-server"]
    process = await asyncio.create_subprocess_exec(
        *args, cwd=cwd, stdin=asyncio.subprocess.PIPE, stdout=asyncio.subprocess.PIPE,
        stderr=asyncio.subprocess.DEVNULL, start_new_session=True, limit=1024 * 1024,
    )

    stdin_open = True

    async def send(message):
        process.stdin.write((json.dumps(message) + "\n").encode())
        await process.stdin.drain()

    async def read_catalog():
        nonlocal stdin_open
        if agent == "claude":
            await send({"type": "control_request", "request_id": "models", "request": {"subtype": "initialize"}})
        elif agent == "codex":
            await send({"id": 1, "method": "initialize", "params": {"clientInfo": {"name": "siling_model_picker", "version": "1"}}})
        total = 0
        cursor_rows = []
        text_parts = []
        if agent in {"grok", "pi"}:
            process.stdin.close()
            stdin_open = False
        while True:
            line = await process.stdout.readline()
            total += len(line)
            if total > 1024 * 1024:
                raise CatalogUnavailable("CLI model response is too large")
            if not line:
                if agent == "cursor" and await process.wait() == 0:
                    return normalize(cursor_rows, agent)
                if agent == "grok" and await process.wait() == 0:
                    return parse_grok_catalog("".join(text_parts))
                if agent == "pi" and await process.wait() == 0:
                    return parse_pi_catalog("".join(text_parts))
                raise CatalogUnavailable("CLI model query failed; use a custom model")
            if agent in {"grok", "pi"}:
                text_parts.append(line.decode(errors="replace"))
                continue
            if agent == "cursor":
                text = re.sub(r"\x1b\[[0-?]*[ -/]*[@-~]", "", line.decode(errors="replace")).strip()
                match = re.fullmatch(r"([\w.:-]+)\s+-\s+(.+)", text)
                if match:
                    cursor_rows.append({"model": match[1], "label": match[2]})
                continue
            try:
                data = json.loads(line)
            except ValueError:
                continue
            if not isinstance(data, dict):
                continue
            if agent == "claude" and data.get("type") == "control_response":
                response = data.get("response", {})
                if response.get("request_id") == "models":
                    return normalize(response.get("response", {}).get("models", []), agent)
            elif agent == "codex" and data.get("id") == 1:
                if "error" in data:
                    raise CatalogUnavailable("Codex model query initialization failed")
                await send({"method": "initialized"})
                await send({"id": 2, "method": "model/list", "params": {"limit": 200}})
            elif agent == "codex" and data.get("id") == 2:
                return normalize(data.get("result", {}).get("data", []), agent)
    try:
        return await asyncio.wait_for(read_catalog(), timeout=QUERY_TIMEOUT)
    except (asyncio.TimeoutError, OSError, ValueError, TypeError, AttributeError) as exc:
        raise CatalogUnavailable("CLI model query unavailable; retry or use a custom model") from exc
    finally:
        try:
            os.killpg(process.pid, signal.SIGTERM)
        except ProcessLookupError:
            pass
        try:
            await asyncio.wait_for(process.wait(), timeout=2)
        except asyncio.TimeoutError:
            try:
                os.killpg(process.pid, signal.SIGKILL)
            except ProcessLookupError:
                pass
            await process.wait()
        if stdin_open:
            process.stdin.close()


class ModelCatalog:
    def __init__(self):
        self.cache = {}
        self.lock = asyncio.Lock()

    async def query(self, agent: str, cwd: str, refresh: bool = False) -> dict:
        key = (agent, cwd)
        async with self.lock:
            cached = self.cache.get(key)
            if not refresh and cached and time.monotonic() - cached[0] < 300:
                return cached[1]
            try:
                result = {"models": await discover(agent, cwd), "error": ""}
            except (CatalogUnavailable, OSError) as exc:
                result = {"models": [], "error": str(exc) if isinstance(exc, CatalogUnavailable) else "Unable to start agent CLI"}
            if len(self.cache) >= 64:
                self.cache.pop(next(iter(self.cache)))
            self.cache[key] = (time.monotonic(), result)
            return result
