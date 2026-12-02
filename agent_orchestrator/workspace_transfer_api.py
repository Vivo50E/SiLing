"""Authenticated browser-mediated upload, preview and explicit workspace import."""
from __future__ import annotations

import asyncio
import json
from pathlib import Path
import shutil
import tempfile
import time
import uuid

from fastapi import HTTPException, Request
from fastapi.responses import FileResponse
from starlette.background import BackgroundTask

from . import workspace_transfer as transfer
from .secret_config import same_origin


class Transfers:
    def __init__(self):
        self.pending = {}
        self.lock = asyncio.Lock()

    def close(self):
        for path, _, _ in self.pending.values():
            shutil.rmtree(path.parent, ignore_errors=True)
        self.pending.clear()

    def expire(self):
        for token, (path, expires, _) in list(self.pending.items()):
            if time.monotonic() >= expires:
                shutil.rmtree(path.parent, ignore_errors=True)
                del self.pending[token]


def install(app, outputs, *, snapshot, refresh, projects=None):
    service = Transfers()

    def guard(request):
        if (request.headers.get("x-siling-user-intent") != "workspace-transfer"
                or not same_origin(request.headers.get("origin", ""), str(request.url))):
            raise HTTPException(403, "Use Workspace export/import in this Dashboard")

    async def body(request):
        raw = bytearray()
        async for chunk in request.stream():
            raw.extend(chunk)
            if len(raw) > 32768:
                raise HTTPException(413, "Transfer options are too large")
        value = json.loads(raw)
        if not isinstance(value, dict):
            raise transfer.TransferError("Invalid transfer options")
        return value

    def error(exc):
        # Do not return filesystem exceptions containing history/config content.
        if isinstance(exc, ValueError):
            raise HTTPException(400, str(exc)) from None
        raise HTTPException(400, "Workspace transfer failed; check disk space and file permissions") from None

    @app.post("/api/workspace-transfer/export")
    async def export_workspace(request: Request):
        guard(request)
        directory = None
        async with service.lock:
            try:
                options = await body(request)
                if options.get("confirmation") != "EXPORT":
                    raise HTTPException(403, "Confirm export of workspace history")
                saved = await asyncio.to_thread(snapshot, options)
                directory = Path(tempfile.mkdtemp(prefix="siling-export-"))
                path = directory / "workspace.siling.zip"
                path.touch(mode=0o600)
                await asyncio.to_thread(transfer.export_bundle, outputs, path, snapshot=saved, projects=projects)
                return FileResponse(path, media_type="application/zip", filename="workspace.siling.zip",
                                    headers={"Cache-Control": "no-store"},
                                    background=BackgroundTask(shutil.rmtree, directory, ignore_errors=True))
            except BaseException as exc:
                if directory:
                    shutil.rmtree(directory, ignore_errors=True)
                if isinstance(exc, (ValueError, OSError)):
                    error(exc)
                raise

    @app.post("/api/workspace-transfer/preview")
    async def upload_workspace(request: Request):
        guard(request)
        async with service.lock:
            service.expire()
            if len(service.pending) >= 3:
                raise HTTPException(429, "Cancel an existing import preview before uploading another bundle")
            directory = Path(tempfile.mkdtemp(prefix="siling-import-"))
            path = directory / "workspace.zip"
            try:
                size = 0
                with path.open("xb") as handle:
                    path.chmod(0o600)
                    async for chunk in request.stream():
                        size += len(chunk)
                        if size > transfer.MAX_UPLOAD:
                            raise HTTPException(413, "Bundle exceeds the 1 GiB upload limit")
                        handle.write(chunk)
                summary = await asyncio.to_thread(transfer.import_bundle, path, outputs, projects=projects)
                token = uuid.uuid4().hex
                service.pending[token] = (path, time.monotonic() + 15 * 60, {"mappings": [], "use_snapshot": False})
                return {"token": token, "preview": summary}
            except BaseException as exc:
                shutil.rmtree(directory, ignore_errors=True)
                if isinstance(exc, (ValueError, OSError)):
                    error(exc)
                raise

    @app.post("/api/workspace-transfer/{token}/{action}")
    async def import_workspace(token: str, action: str, request: Request):
        guard(request)
        async with service.lock:
            service.expire()
            pending = service.pending.get(token)
            if pending is None:
                raise HTTPException(410, "Import preview expired; select the bundle again")
            path, expires, reviewed = pending
            if action == "cancel":
                del service.pending[token]
                shutil.rmtree(path.parent, ignore_errors=True)
                return {"ok": True}
            if action not in {"preview", "apply"}:
                raise HTTPException(404, "Unknown transfer action")
            try:
                options = await body(request)
                mappings = options.get("mappings", [])
                use_snapshot = options.get("use_snapshot", False)
                if not isinstance(mappings, list) or len(mappings) > 32 or type(use_snapshot) is not bool:
                    raise transfer.TransferError("Invalid transfer options")
                if action == "apply" and options.get("confirmation") != "IMPORT":
                    raise HTTPException(403, "Review and confirm this import")
                choices = {"mappings": mappings, "use_snapshot": use_snapshot}
                if action == "apply" and choices != reviewed:
                    raise HTTPException(409, "Preview these import options before applying")
                result = await asyncio.to_thread(transfer.import_bundle, path, outputs,
                                                mappings=mappings, use_snapshot=use_snapshot,
                                                apply=action == "apply", projects=projects)
                if action == "preview":
                    service.pending[token] = (path, expires, choices)
                if action == "apply":
                    del service.pending[token]
                    shutil.rmtree(path.parent, ignore_errors=True)
                    refresh()
                return {"preview": result} if action == "preview" else result
            except (ValueError, OSError) as exc:
                error(exc)
    return service
