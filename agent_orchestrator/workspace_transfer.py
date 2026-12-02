"""Portable, data-only workspace bundles. Never starts agents or imports credentials."""
from __future__ import annotations

from contextlib import ExitStack
from datetime import datetime, timezone
import fcntl
import hashlib
import json
import os
from pathlib import Path, PurePosixPath
import re
import shutil
import stat
import tempfile
import uuid
import zipfile

from . import pane_groups, session_archives

MAX_UPLOAD = 1024 * 1024 * 1024
MAX_FILE = 512 * 1024 * 1024
MAX_TOTAL = 8 * 1024 * 1024 * 1024
MAX_FILES = 20000
MAX_MANIFEST = 8 * 1024 * 1024
CONTROLS = {"groups": ".pane-groups.json", "archives": ".session-archives.json",
            "snapshot": ".active_sessions_snapshot.json"}
FIELDS = frozenset("name agent label model effort effort_mode cwd launch_cwd started_at status "
                   "last_activity round max_rounds panel_state terminal_theme linked_folders "
                   "linked_files resume_id resume_agent resume_source resume_recorded_at "
                   "parent_run_id parent_display_name delegation_id delegated_at "
                   "initial_prompt proxy_mode runtime_config_updated_at resumed_from_run_id "
                   "forked_from_run_id forked_from_resume_id resumed_from_resume_id".split())
PATH_FIELDS = frozenset({"cwd", "launch_cwd", "path", "source_path", "source_run_dir",
                         "source_metadata_path", "resume_source_path"})
LAYOUTS = {"", "1", "cols-2", "cols-3", "cols-2x2", "cols-3x2", "cols-3x3",
           "cols-4x2", "cols-4x3", "cols-4x4", "cols-5x3"}
SAFE_NAME = re.compile(r"[A-Za-z0-9_.-]{1,180}\Z")


class TransferError(ValueError):
    pass


def _json(data):
    return (json.dumps(data, ensure_ascii=False, indent=2) + "\n").encode()


def _read(path, default):
    if any(p.is_symlink() for p in (path, *path.parents)):
        raise TransferError("Symbolic links are not supported in workspace transfers")
    if not path.exists():
        return default
    _regular(path)
    if path.stat().st_size > MAX_MANIFEST:
        raise TransferError("Workspace metadata is too large")
    return json.loads(path.read_bytes())


def _regular(path):
    if any(p.is_symlink() for p in (path, *path.parents)):
        raise TransferError("Symbolic links are not supported in workspace transfers")
    info = path.stat()
    if not stat.S_ISREG(info.st_mode) or info.st_nlink != 1:
        raise TransferError("Workspace transfers accept ordinary files only")


def _relative(value):
    if not isinstance(value, str) or len(value) > 2048 or "\\" in value or "\x00" in value:
        raise TransferError("Invalid bundle path")
    path = PurePosixPath(value)
    if path.is_absolute() or any(p in ("", ".", "..") for p in value.split("/")):
        raise TransferError("Invalid bundle path")
    return path


def _allowed(name):
    parts = _relative(name).parts
    if parts[0] == "projects":
        return (len(parts) == 3 and SAFE_NAME.fullmatch(parts[1])
                and SAFE_NAME.fullmatch(parts[2]) and parts[2].endswith(".log"))
    if parts[0] == "outputs" and len(parts) >= 3 and SAFE_NAME.fullmatch(parts[1]):
        return ((len(parts) == 3 and parts[2] in {"session.json", "state.json"})
                or (len(parts) == 4 and parts[2] == "logs" and SAFE_NAME.fullmatch(parts[3])
                    and parts[3].endswith(".log")))
    if parts[:3] == ("native", "claude", "projects"):
        return len(parts) >= 5 and parts[-1].endswith(".jsonl")
    if parts[:3] == ("native", "codex", "sessions"):
        return len(parts) == 7 and parts[-1].startswith("rollout-") and parts[-1].endswith(".jsonl")
    if parts[:3] == ("native", "cursor", "projects"):
        return len(parts) >= 7 and parts[4] == "agent-transcripts" and parts[-1].endswith(".jsonl")
    return False


def _metadata(data, filename):
    def clean(row):
        if not isinstance(row, dict):
            raise TransferError("Invalid session metadata")
        result = {k: v for k, v in row.items() if k in FIELDS}
        for key, value in result.items():
            if key in {"round", "max_rounds"}:
                valid = value is None or type(value) is int
            elif key in {"linked_folders", "linked_files"}:
                valid = isinstance(value, list) and all(isinstance(v, (str, dict)) for v in value)
            else:
                valid = value is None or isinstance(value, str)
            if not valid:
                raise TransferError("Invalid session field: " + key)
        if result.get("name") and not SAFE_NAME.fullmatch(result["name"]):
            raise TransferError("Invalid session name")
        # A source machine's tmux name must never attach to a target process.
        result["tmux_session"] = ""
        result["status"] = result.get("status") if result.get("status") in {"failed", "completed", "stopped", "sleeping", "finished"} else "imported"
        return result
    if filename == "session.json":
        return clean(data)
    if not isinstance(data, dict) or any(not SAFE_NAME.fullmatch(k) for k in data):
        raise TransferError("Invalid task names in workspace")
    return {k: clean(v) for k, v in data.items()}


def export_bundle(outputs: Path, destination: Path, *, home=None, snapshot=None, projects=None):
    outputs, home = outputs.resolve(), Path(home or Path.home()).resolve()
    projects = Path(projects or outputs.parent / "projects").resolve()
    state = {k: _read(outputs / filename, {}) for k, filename in CONTROLS.items()}
    state["archives"] = session_archives.validate(state["archives"])
    state["groups"] = pane_groups._validate(state["groups"])
    if snapshot is not None:
        state["snapshot"] = snapshot
    files, total = [], 0
    warnings = ["Project files, running processes, browser drafts, login configuration and saved secrets are not included."]
    deleted = {key for key, row in state["archives"]["entries"].items() if row.get("deleted")}
    with zipfile.ZipFile(destination, "w", compression=zipfile.ZIP_DEFLATED, allowZip64=True) as archive:
        def add(name, path=None, content=None):
            nonlocal total
            if not _allowed(name):
                raise TransferError("Unsupported file in workspace")
            if path is not None:
                _regular(path)
                info = path.stat()
                size = info.st_size
            else:
                size = len(content)
            if size > MAX_FILE or total + size > MAX_TOTAL or len(files) >= MAX_FILES:
                raise TransferError("Workspace exceeds the transfer limits (512 MiB/file, 8 GiB total, 20000 files)")
            digest = hashlib.sha256()
            with archive.open(name, "w", force_zip64=True) as target:
                if path is None:
                    target.write(content); digest.update(content)
                else:
                    with path.open("rb") as source:
                        remaining = size
                        while remaining:
                            chunk = source.read(min(1024 * 1024, remaining))
                            if not chunk:
                                raise TransferError("History changed during export; wait for the agent to finish and retry")
                            target.write(chunk); digest.update(chunk); remaining -= len(chunk)
            descriptor = dict(path=name, size=size, sha256=digest.hexdigest())
            if path is not None:
                descriptor["mtime_ns"] = info.st_mtime_ns
            files.append(descriptor)
            total += size

        if outputs.exists():
            for directory in sorted(outputs.iterdir()):
                if directory.name.startswith(".") or not directory.is_dir():
                    continue
                if not SAFE_NAME.fullmatch(directory.name):
                    raise TransferError("Unsupported session directory name")
                for filename in ("session.json", "state.json"):
                    path = directory / filename
                    if path.exists():
                        data = _metadata(_read(path, {}), filename)
                        if filename == "state.json":
                            data = {k: v for k, v in data.items() if f"{directory.name}::{k}" not in deleted}
                            if not data:
                                break
                        elif f"{directory.name}::{data.get('name', directory.name)}" in deleted:
                            break
                        add(f"outputs/{directory.name}/{filename}", content=_json(data))
                        for log in sorted((directory / "logs").glob("*.log")):
                            if filename == "state.json" and log.stem not in data:
                                continue
                            add(f"outputs/{directory.name}/logs/{log.name}", path=log)
                        break
        for log in sorted(projects.glob("*/*.log")):
            add(f"projects/{log.parent.name}/{log.name}", path=log)
        for agent, pattern in (("claude", "projects/**/*.jsonl"),
                               ("codex", "sessions/*/*/*/rollout-*.jsonl"),
                               ("cursor", "projects/*/agent-transcripts/**/*.jsonl")):
            root = home / f".{agent}"
            for path in sorted(root.glob(pattern)):
                add(f"native/{agent}/{path.relative_to(root).as_posix()}", path=path)
        if any(f["path"].startswith("native/cursor/") for f in files):
            warnings.append("Cursor transcripts are included; native account history may also be needed to resume.")
        manifest = dict(format="siling-workspace", version=1, source_home=str(home),
                        source_outputs=str(outputs), source_projects=str(projects), created_at=datetime.now(timezone.utc).isoformat(),
                        files=files, state=state, warnings=warnings)
        payload = _json(manifest)
        if len(payload) > MAX_MANIFEST:
            raise TransferError("Workspace manifest is too large")
        archive.writestr("manifest.json", payload)
    if destination.stat().st_size > MAX_UPLOAD:
        raise TransferError("Compressed workspace exceeds the 1 GiB upload limit")
    return manifest


def inspect_bundle(path):
    if path.stat().st_size > MAX_UPLOAD:
        raise TransferError("Bundle exceeds the 1 GiB upload limit")
    try:
        with zipfile.ZipFile(path) as archive:
            infos = archive.infolist()
            names = [i.filename for i in infos]
            if len(infos) > MAX_FILES + 1 or len(set(names)) != len(names):
                raise TransferError("Duplicate entries or too many files in bundle")
            for info in infos:
                mode = info.external_attr >> 16
                if (info.filename != "manifest.json" and not _allowed(info.filename)
                        or info.is_dir() or stat.S_IFMT(mode) not in (0, stat.S_IFREG)
                        or info.flag_bits & 1 or info.file_size > MAX_FILE
                        or info.compress_type not in (zipfile.ZIP_STORED, zipfile.ZIP_DEFLATED)):
                    raise TransferError("Unsupported bundle entry")
            if archive.getinfo("manifest.json").file_size > MAX_MANIFEST:
                raise TransferError("Workspace manifest is too large")
            manifest = json.loads(archive.read("manifest.json"))
            if (manifest.get("format") != "siling-workspace" or manifest.get("version") != 1
                    or not isinstance(manifest.get("files"), list) or not isinstance(manifest.get("state"), dict)):
                raise TransferError("Unsupported workspace bundle version")
            if any(not isinstance(manifest.get(key), str) or not manifest[key].startswith("/")
                   or len(manifest[key]) > 4096 for key in ("source_home", "source_outputs")):
                raise TransferError("Invalid source directories in workspace")
            expected = {f["path"] for f in manifest["files"]}
            if len(expected) != len(manifest["files"]) or set(names) != expected | {"manifest.json"}:
                raise TransferError("Bundle contents do not match its manifest")
            total = 0
            for item in manifest["files"]:
                if (not isinstance(item, dict) or type(item.get("size")) is not int
                        or item["size"] < 0 or not isinstance(item.get("sha256"), str)
                        or not re.fullmatch(r"[0-9a-f]{64}", item["sha256"])):
                    raise TransferError("Invalid bundle descriptor")
                if "mtime_ns" in item and (type(item["mtime_ns"]) is not int
                        or not 0 <= item["mtime_ns"] <= 4102444800000000000):
                    raise TransferError("Invalid history timestamp")
                info = archive.getinfo(item["path"])
                total += info.file_size
                if total > MAX_TOTAL or info.file_size != item["size"]:
                    raise TransferError("Invalid bundle size")
                digest = hashlib.sha256()
                with archive.open(info) as source:
                    while chunk := source.read(1024 * 1024):
                        digest.update(chunk)
                if digest.hexdigest() != item["sha256"]:
                    raise TransferError("Bundle checksum mismatch")
            warnings = manifest.get("warnings", [])
            if not isinstance(warnings, list) or len(warnings) > 32 or any(not isinstance(v, str) or len(v) > 2048 for v in warnings):
                raise TransferError("Invalid bundle warnings")
            session_archives.validate(manifest["state"].get("archives", {}))
            pane_groups._validate(manifest["state"].get("groups", {}))
            return manifest
    except (zipfile.BadZipFile, KeyError, TypeError, AttributeError, UnicodeError, json.JSONDecodeError) as exc:
        raise TransferError("Invalid workspace bundle") from exc


def _mappings(manifest, outputs, home, mappings):
    pairs = [(manifest["source_outputs"], str(outputs))]
    for row in mappings or []:
        if not isinstance(row, dict) or set(row) != {"from", "to"}:
            raise TransferError("Invalid path mapping")
        pairs.append((row["from"], row["to"]))
    pairs.append((manifest["source_home"], str(home)))
    for old, new in pairs:
        if (not isinstance(old, str) or not isinstance(new, str) or not old.startswith("/")
                or not new.startswith("/") or old == "/" or new == "/"
                or ".." in PurePosixPath(old).parts or ".." in PurePosixPath(new).parts
                or any(ord(c) < 32 for c in old + new)):
            raise TransferError("Path mappings require absolute directories")
    return sorted(pairs, key=lambda pair: len(pair[0]), reverse=True)


def _remap(value, mappings, key=""):
    if isinstance(value, dict):
        return {k: _remap(v, mappings, k) for k, v in value.items()}
    if isinstance(value, list):
        return [_remap(v, mappings, key) for v in value]
    if isinstance(value, str) and key in PATH_FIELDS:
        for old, new in mappings:
            if value == old or value.startswith(old.rstrip("/") + "/"):
                return new.rstrip("/") + value[len(old.rstrip("/")):]
    return value


def _target(name, outputs, home, mappings, projects):
    parts = _relative(name).parts
    if parts[0] == "outputs":
        target = outputs.joinpath(*parts[1:])
    elif parts[0] == "projects":
        target = projects.joinpath(*parts[1:])
    else:
        tail = list(parts[2:])
        if parts[1] in {"claude", "cursor"}:
            for old, new in mappings:
                old_slug, new_slug = old.replace("/", "-"), new.replace("/", "-")
                if tail[1] == old_slug or tail[1].startswith(old_slug + "-"):
                    tail[1] = new_slug + tail[1][len(old_slug):]
                    break
        target = home.joinpath("." + parts[1], *tail)
    if any(p.is_symlink() for p in (target, *target.parents)):
        raise TransferError("Target paths must not contain symbolic links")
    return target


def _merge(current, incoming, key):
    if key == "groups":
        current, incoming = pane_groups._validate(current), pane_groups._validate(incoming)
        for field in ("groups", "members"):
            for name, value in incoming[field].items():
                if name in current[field] and current[field][name] != value:
                    raise TransferError("Project groups conflict with this machine; existing data was kept")
                current[field][name] = value
        if len(current["groups"]) > 100:
            raise TransferError("Import would exceed the 100 project-group limit")
    elif key == "archives":
        current, incoming = session_archives.validate(current), session_archives.validate(incoming)
        for name, value in incoming["entries"].items():
            previous = current["entries"].get(name)
            if previous and previous != value:
                raise TransferError("Archive state conflicts with this machine; existing data was kept")
            current["entries"][name] = value
        current["revision"] = max(current["revision"], incoming["revision"]) + 1
    return current


def import_bundle(bundle: Path, outputs: Path, *, home=None, mappings=None, use_snapshot=False, apply=False, projects=None):
    """Validate all writes first. Existing session/native history files are never replaced."""
    manifest = inspect_bundle(bundle)
    outputs, home = outputs.resolve(), Path(home or Path.home()).resolve()
    projects = Path(projects or outputs.parent / "projects").resolve()
    pairs = _mappings(manifest, outputs, home, mappings)
    plan, conflicts, missing, targets = [], [], set(), set()
    session_count = 0
    with zipfile.ZipFile(bundle) as archive:
        for item in manifest["files"]:
            name = item["path"]
            target = _target(name, outputs, home, pairs, projects)
            if target in targets:
                raise TransferError("Two bundle files map to the same target")
            targets.add(target)
            data = None
            if name.startswith("outputs/") and name.endswith(".json"):
                if item["size"] > MAX_MANIFEST:
                    raise TransferError("Session metadata is too large")
                data = _remap(_metadata(json.loads(archive.read(name)), target.name), pairs)
                rows = [data] if target.name == "session.json" else list(data.values())
                session_count += len(rows)
                for row in rows:
                    cwd = row.get("launch_cwd") or row.get("cwd")
                    if cwd and (not isinstance(cwd, str) or not Path(cwd).is_dir()):
                        missing.add(str(cwd))
                data = _json(data)
            expected = hashlib.sha256(data).hexdigest() if data is not None else item["sha256"]
            if target.exists():
                _regular(target)
                digest = hashlib.sha256()
                with target.open("rb") as source:
                    while chunk := source.read(1024 * 1024):
                        digest.update(chunk)
                if digest.hexdigest() != expected:
                    conflicts.append(str(target))
            else:
                plan.append((name, target, data, item.get("mtime_ns")))

        state = manifest["state"]
        # Only reconstructed snapshot fields can become future launch sources.
        snapshot = state.get("snapshot", {})
        if not isinstance(snapshot, dict) or not isinstance(snapshot.get("sessions", []), list):
            raise TransferError("Invalid saved workspace")
        if (len(snapshot.get("sessions", [])) > 100
                or not isinstance(snapshot.get("slots", []), list) or len(snapshot.get("slots", [])) > 100
                or any(not isinstance(v, str) for v in snapshot.get("slots", []))
                or not isinstance(snapshot.get("layout", ""), str)
                or snapshot.get("layout", "") not in LAYOUTS):
            raise TransferError("Invalid saved workspace layout")
        incoming_snapshot = {k: snapshot[k] for k in ("schema_version", "saved_at", "layout", "slots", "backend_id") if k in snapshot}
        incoming_snapshot["sessions"] = []
        for row in snapshot.get("sessions", []):
            if not isinstance(row, dict):
                raise TransferError("Invalid saved session")
            run_id = str(row.get("source_run_id") or "")
            run_name = run_id.split("::", 1)[0]
            if (not SAFE_NAME.fullmatch(run_name) or "::" not in run_id
                    or not SAFE_NAME.fullmatch(run_id.split("::", 1)[1])
                    or (row.get("slot") is not None and
                        (type(row["slot"]) is not int or not 0 <= row["slot"] < 100))):
                raise TransferError("Invalid saved session identity")
            _metadata({k: v for k, v in row.items() if k in FIELDS}, "session.json")
            source_meta = f"outputs/{run_name}/{'state.json' if row.get('kind') == 'task' else 'session.json'}"
            if source_meta not in {item["path"] for item in manifest["files"]}:
                raise TransferError("Saved workspace references a session outside the bundle")
            clean = _remap({k: v for k, v in row.items() if k in FIELDS | {"source_run_id", "task", "kind", "run_name", "display_name", "slot"}}, pairs)
            clean["task"] = run_id.split("::", 1)[1]
            clean["run_name"] = run_name
            clean["source_run_dir"] = str(outputs / run_name)
            clean["source_metadata_path"] = str(outputs / run_name / ("state.json" if row.get("kind") == "task" else "session.json"))
            clean["resume_source"] = "workspace-import"
            incoming_snapshot["sessions"].append(clean)

        controls = {}
        for key in ("groups", "archives"):
            controls[outputs / CONTROLS[key]] = _json(_merge(_read(outputs / CONTROLS[key], {}), state.get(key, {}), key))
        snapshot_path = outputs / CONTROLS["snapshot"]
        if snapshot_path.is_symlink():
            raise TransferError("Snapshot must not be a symbolic link")
        if snapshot_path.exists():
            _regular(snapshot_path)
        if use_snapshot:
            controls[snapshot_path] = _json(incoming_snapshot)
        summary = dict(files=len(manifest["files"]), new_files=len(plan), conflicts=conflicts[:50],
                       conflict_count=len(conflicts), missing_directories=sorted(missing),
                       archived=sum(r["archived"] and not r.get("deleted") for r in state.get("archives", {}).get("entries", {}).values()),
                       deleted=sum(bool(r.get("deleted")) for r in state.get("archives", {}).get("entries", {}).values()),
                       sessions=session_count,
                       native_files=sum(i["path"].startswith("native/") for i in manifest["files"]),
                       source_home=manifest["source_home"], target_home=str(home),
                       source_outputs=manifest["source_outputs"], target_outputs=str(outputs),
                       warnings=manifest.get("warnings", []), saved_sessions=len(incoming_snapshot["sessions"]))
        if not apply:
            return summary
        if conflicts:
            raise TransferError("Import conflicts with existing history; no files were changed")
        # A private staging area keeps failed/partial transfers out of discovery.
        outputs.mkdir(parents=True, exist_ok=True)
        with ExitStack() as stack, tempfile.TemporaryDirectory(prefix=".workspace-stage-", dir=outputs) as temporary:
            staging = Path(temporary)
            previous, published, staged = {}, [], []
            for key in sorted(controls, key=str):
                lock_path = key.with_name(f".{key.name}.lock")
                if lock_path.is_symlink():
                    raise TransferError("Invalid workspace lock")
                lock = stack.enter_context(lock_path.open("a"))
                fcntl.flock(lock.fileno(), fcntl.LOCK_EX)
                previous[key] = key.read_bytes() if key.exists() else None
            # Refresh mutable filing state while holding the same locks as the UI.
            for key in ("groups", "archives"):
                target = outputs / CONTROLS[key]
                controls[target] = _json(_merge(_read(target, {}), state.get(key, {}), key))
            for index, (name, target, data, mtime) in enumerate(plan):
                temp = staging / str(index)
                with temp.open("xb") as output:
                    os.chmod(temp, 0o600)
                    if data is None:
                        with archive.open(name) as source:
                            shutil.copyfileobj(source, output, 1024 * 1024)
                    else:
                        output.write(data)
                staged.append((temp, target, mtime))
            try:
                for temp, target, mtime in staged:
                    if any(p.is_symlink() for p in (target, *target.parents)):
                        raise TransferError("Target paths changed during import")
                    target.parent.mkdir(parents=True, exist_ok=True, mode=0o700)
                    # Native histories can be on a different filesystem. Exclusive
                    # creation, rather than replace, also protects concurrent CLI writes.
                    with target.open("xb") as output:
                        published.append(target)
                        os.chmod(target, 0o600)
                        with temp.open("rb") as source:
                            shutil.copyfileobj(source, output, 1024 * 1024)
                    if mtime is not None:
                        os.utime(target, ns=(mtime, mtime), follow_symlinks=False)
                if use_snapshot and previous[snapshot_path] is not None:
                    backup = outputs / f".workspace-before-import-{uuid.uuid4().hex}.json"
                    with backup.open("xb") as output:
                        published.append(backup)
                        backup.chmod(0o600)
                        output.write(previous[snapshot_path])
                for target, data in controls.items():
                    temp = staging / (uuid.uuid4().hex + ".json")
                    temp.write_bytes(data); temp.chmod(0o600)
                    os.replace(temp, target)
            except BaseException:
                for target in reversed(published):
                    target.unlink(missing_ok=True)
                for target, data in previous.items():
                    if data is None:
                        target.unlink(missing_ok=True)
                    else:
                        temp = staging / uuid.uuid4().hex
                        temp.write_bytes(data); temp.chmod(0o600); os.replace(temp, target)
                raise
        return {**summary, "ok": True}
