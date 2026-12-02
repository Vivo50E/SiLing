"""Dashboard-local project groups, independent of priorities and terminal slots."""

from __future__ import annotations

import hashlib
import json
from pathlib import Path
import re
import uuid

from .json_store import edit_json


COLORS = ("blue", "teal", "purple", "orange", "pink", "gray")
COLOR_HEX = dict(zip(COLORS, ("#589bf1", "#39b5a4", "#ad87e5", "#dc9744", "#d47ead", "#8b96a4")))


def _is_hex_color(value: object) -> bool:
    return isinstance(value, str) and re.fullmatch(r"#[0-9a-fA-F]{6}", value) is not None


def _stored_color(value: str) -> dict:
    if value in COLORS:
        return {"color": value}
    # Keep a legacy color so older servers can still read the entire group file.
    def rgb(hex_color: str) -> tuple[int, ...]:
        return tuple(int(hex_color[i:i + 2], 16) for i in (1, 3, 5))
    target = rgb(value)
    nearest = min(COLORS, key=lambda name: sum((a - b) ** 2 for a, b in zip(target, rgb(COLOR_HEX[name]))))
    return {"color": nearest, "custom_color": value.lower()}


def _keys(row: dict) -> tuple[str, str]:
    node = str(row.get("node_id") or "local")
    resume = row.get("resume") if isinstance(row.get("resume"), dict) else {}
    native_id = row.get("resume_id") or resume.get("id")
    agent = resume.get("agent") or row.get("agent") or ""

    def key(parts: list) -> str:
        return hashlib.sha256(json.dumps(parts).encode()).hexdigest()

    return (
        key([node, "run", row["run_id"]]),
        key([node, "native", agent, native_id]) if native_id and agent else "",
    )


def _validate(data: dict) -> dict:
    if not isinstance(data, dict):
        raise ValueError("Invalid project-group storage")
    if not data:
        return {"version": 1, "groups": {}, "members": {}}
    if (data.get("version") != 1 or not isinstance(data.get("groups"), dict)
            or not isinstance(data.get("members"), dict)):
        raise ValueError("Invalid project-group storage; existing data was not overwritten")
    for group_id, group in data["groups"].items():
        if (not isinstance(group, dict) or group.get("id") != group_id
                or not isinstance(group.get("name"), str)
                or group.get("color") not in COLORS
                or ("jira_enabled" in group and not isinstance(group["jira_enabled"], bool))
                or ("custom_color" in group and not _is_hex_color(group["custom_color"]))
                or ("color2" in group and not _is_hex_color(group["color2"]))
                or group.get("color_style", "gradient") not in ("gradient", "split")):
            raise ValueError("Invalid project-group storage")
    if any(not isinstance(v, str) for v in data["members"].values()):
        raise ValueError("Invalid project-group membership storage")
    return data


def _backfill_members(data: dict, rows: list[dict]) -> bool:
    """Repair exact resume lineage without overriding explicit assignments."""
    members = data["members"]
    by_run = {(str(row.get("node_id") or "local"), row["run_id"]): row for row in rows}
    changed = False
    for row in rows:
        run, native = _keys(row)
        if run not in members and native not in members:
            node = str(row.get("node_id") or "local")
            parent = row.get("resumed_from_run_id")
            seen = {row["run_id"]}
            while isinstance(parent, str) and parent and parent not in seen:
                seen.add(parent)
                source = by_run.get((node, parent), {"node_id": node, "run_id": parent})
                source_run, source_native = _keys(source)
                if source_native in members or source_run in members:
                    group = members.get(source_native, members.get(source_run, ""))
                    if group in data["groups"]:
                        members[run] = group
                        changed = True
                    break
                parent = source.get("resumed_from_run_id")
        if native and native not in members and run in members:
            members[native] = members[run]
            changed = True
    return changed


class PaneGroups:
    def __init__(self, outputs_dir: Path):
        self.path = outputs_dir / ".pane-groups.json"

    def read(self) -> dict:
        try:
            return _validate(json.loads(self.path.read_text()))
        except FileNotFoundError:
            return _validate({})

    def view(self, rows: list[dict]) -> dict:
        data = self.read()
        # A restored run can be visible before native ID capture completes.
        # Persist its source assignment, then retain native aliases for later resumes.
        if _backfill_members(data, rows):
            with edit_json(self.path) as current:
                _validate(current)
                _backfill_members(current, rows)
                data = current
        members = {}
        for row in rows:
            run, native = _keys(row)
            group_id = data["members"].get(native, data["members"].get(run, ""))
            members[row["run_id"]] = group_id if group_id in data["groups"] else ""
        groups = [dict(group, color=group.get("custom_color", group["color"]))
                  for group in data["groups"].values()]
        return {"groups": groups, "members": members}

    def change(self, body: dict, rows: list[dict] | None = None) -> None:
        action = body.get("action")
        if action not in ("create", "update", "delete", "assign", "reorder"):
            raise ValueError("Unknown project-group action")
        group_id = body.get("group_id", "")
        if not isinstance(group_id, str):
            raise ValueError("group_id must be a string")
        if action == "create":
            group_id = ""
        if action in ("create", "update"):
            name, color = body.get("name"), body.get("color")
            if (not isinstance(name, str) or not 1 <= len(name.strip()) <= 64
                    or any(ord(c) < 32 for c in name)):
                raise ValueError("Group name must contain 1–64 characters without control characters")
            if color not in COLORS and not _is_hex_color(color):
                raise ValueError("Unsupported group color")
            color2 = body.get("color2")
            if color2 is not None and color2 not in COLORS and not _is_hex_color(color2):
                raise ValueError("Unsupported second group color")
        if "color_style" in body and body["color_style"] not in ("gradient", "split"):
            raise ValueError("Unsupported group color style")
        if "jira_enabled" in body and not isinstance(body["jira_enabled"], bool):
            raise ValueError("jira_enabled must be a boolean")
        self.path.parent.mkdir(parents=True, exist_ok=True)
        with edit_json(self.path, create=True) as raw:
            data = _validate(raw)
            groups, members = data["groups"], data["members"]
            if action != "create" and group_id not in groups:
                if action != "assign" or group_id:
                    raise ValueError("Project group no longer exists; refresh and try again")
            if action in ("create", "update"):
                if any(g["name"].casefold() == name.strip().casefold()
                       and gid != group_id for gid, g in groups.items()):
                    raise ValueError("A project group with this name already exists")
                if action == "create":
                    if len(groups) >= 100:
                        raise ValueError("At most 100 project groups are supported")
                    group_id = uuid.uuid4().hex
                # Old clients omit color2; preserve it on unrelated edits.
                second = body.get("color2", groups.get(group_id, {}).get("color2"))
                groups[group_id] = {"id": group_id, "name": name.strip(), **_stored_color(color),
                                    "color_style": body.get("color_style", groups.get(group_id, {}).get("color_style", "gradient")),
                                    "jira_enabled": body.get("jira_enabled", groups.get(group_id, {}).get("jira_enabled", False))}
                if second is not None:
                    groups[group_id]["color2"] = COLOR_HEX[second] if second in COLORS else second.lower()
            elif action == "reorder":
                before_id = body.get("before_id", "")
                if not isinstance(before_id, str):
                    raise ValueError("before_id must be a string")
                if before_id and before_id not in groups:
                    raise ValueError("Project group no longer exists; refresh and try again")
                if before_id == group_id:
                    return
                # Move one group inside the lock. A stale client cannot remove
                # groups created by another device by submitting an old list.
                moved = groups[group_id]
                ordered = {}
                for gid, group in groups.items():
                    if gid == group_id:
                        continue
                    if gid == before_id:
                        ordered[group_id] = moved
                    ordered[gid] = group
                if not before_id:
                    ordered[group_id] = moved
                data["groups"] = ordered
            elif action == "delete":
                del groups[group_id]
                data["members"] = {k: "" if v == group_id else v for k, v in members.items()}
            else:
                for row in rows or []:
                    for key in _keys(row):
                        if key:
                            # Empty values deliberately override old conversation aliases.
                            members[key] = group_id
            raw.update(data)
