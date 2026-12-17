#!/bin/bash
# Lightweight interactive mode: start an agent with auto-permission + logging
# Usage: siling run [options] [claude|cursor|codex] [name]
# Examples:
#   siling run                       # cursor agent, auto-named
#   siling run claude                # claude code
#   siling run codex                 # OpenAI codex CLI (YOLO mode)
#   siling run grok                  # Grok Build TUI
#   siling run pi                    # Pi Coding Agent
#   siling run --fast                # cursor + composer-2-fast
#   siling run --think claude        # claude + sonnet-4-thinking
#   siling run --effort high claude  # claude + explicit effort
#   siling run -m gpt-5.2 cursor    # cursor + explicit model
#
# Model shortcuts: --fast --think --codex --codex-high --max --opus --sonnet --auto
# Claude Code supports --effort low|medium|high|xhigh|max.
# Codex effort is restored through `-c model_reasoning_effort="..."`.
# Default (no -m / shortcuts):
#   cursor/agent → installed CLI default (no --model passed)
#   claude       → agent default
#   codex        → codex CLI default (no --model passed)
#   grok         → Grok Build CLI default (no --model passed)
#   pi           → Pi Coding Agent default (no --model passed)

SCRIPT_DIR="$(cd "$(dirname "$0")" && pwd)"
REPO_DIR="$(cd "$SCRIPT_DIR/.." && pwd)"
OUTPUTS_DIR="${ORCH_OUTPUTS_DIR:-$REPO_DIR/outputs}"

# Make the real SiLing launcher available to agents even when the Dashboard
# was started without activating its virtualenv. Existing ORCH_* variables and
# orch-* tmux names remain unchanged for session/data compatibility.
export PATH="$REPO_DIR:$REPO_DIR/.venv/bin:$PATH"

# Keep macOS malloc debug toggles from leaking into Python helper processes.
unset MallocStackLogging MallocStackLoggingNoCompact MallocScribble MallocGuardEdges MallocNanoZone

MODEL=""
EFFORT=""
LABEL=""
RESUME_ID=""
FORK_ID=""
NATIVE_SESSION_ID=""
NATIVE_RESUME_SOURCE=""
RUN_NAME_OVERRIDE=""
TERMINAL_THEME="${ORCH_DEFAULT_TERMINAL_THEME:-soft-dark}"
NO_ATTACH=0
PROXY_MODE=""
INHERIT_PROXY=0
POSITIONAL=()

while [[ $# -gt 0 ]]; do
    case "$1" in
        --model|-m)   MODEL="$2"; shift 2 ;;
        --effort)     EFFORT="$2"; shift 2 ;;
        --label|-l)   LABEL="$2"; shift 2 ;;
        --fork-id) FORK_ID="$2"; shift 2 ;;
        --resume-id)  RESUME_ID="$2"; shift 2 ;;
        --native-session-id) NATIVE_SESSION_ID="$2"; shift 2 ;;
        --native-resume-source) NATIVE_RESUME_SOURCE="$2"; shift 2 ;;
        --run-name)   RUN_NAME_OVERRIDE="$2"; shift 2 ;;
        --theme|--terminal-theme) TERMINAL_THEME="$2"; shift 2 ;;
        --no-attach)  NO_ATTACH=1; shift ;;   # spawn tmux + watcher, don't attach
        --inherit-proxy-mode) INHERIT_PROXY=1; shift ;;
        --proxy-mode)
            if [ $# -lt 2 ]; then echo "--proxy-mode requires a mode" >&2; exit 2; fi
            PROXY_MODE="$2"; shift 2 ;;
        --fast)       MODEL="composer-2-fast"; shift ;;
        --think)      MODEL="claude-opus-4-7-thinking-high"; shift ;;
        --codex)      MODEL="gpt-5.3-codex"; shift ;;
        --codex-high) MODEL="gpt-5.3-codex-high"; shift ;;
        --max)        MODEL="gpt-5.3-codex-xhigh"; shift ;;
        --opus)       MODEL="claude-opus-4-7-high"; shift ;;
        --sonnet)     MODEL="claude-4.6-sonnet-medium"; shift ;;
        --auto)       MODEL="auto"; shift ;;
        *)            POSITIONAL+=("$1"); shift ;;
    esac
done

AGENT_TYPE="${POSITIONAL[0]:-cursor}"
TASK_NAME="${POSITIONAL[1]:-interactive}"
CWD="${POSITIONAL[2]:-$(pwd)}"

# Explicit mode changes are supplied as a fresh native user message, including
# on resume/fork. This reaches direct terminal input sessions too, without
# rewriting shared project instructions or the user's global CLI configuration.
PROXY_PROMPT=""
if [ -n "$PROXY_MODE" ]; then
    case "$AGENT_TYPE" in
        claude|codex|cursor|agent|grok|pi) ;;
        *) echo "Proxy mode requires a supported coding agent" >&2; exit 2 ;;
    esac
    PROXY_PROMPT=$(python3 "$REPO_DIR/agent_orchestrator/proxy_mode.py" "$PROXY_MODE") || exit $?
fi
PROXY_STATUS="${PROXY_MODE:+startup}"
if [ "$INHERIT_PROXY" = 1 ] && [ -n "$RESUME_ID" ] && [ -z "$FORK_ID" ] && [ -n "$PROXY_MODE" ]; then
    PROXY_PROMPT=""
    PROXY_STATUS="inherited"
fi

# Resolve before creating metadata/tmux. A launchd PATH often omits the
# user-local native CLI install; use the same lookup as restart preflight.
case "$AGENT_TYPE" in
    claude|codex|cursor|agent|grok|pi)
        AGENT_BIN=$(python3 "$REPO_DIR/agent_orchestrator/agent_cli.py" "$AGENT_TYPE") || exit $?
        AGENT_BIN_Q=$(printf '%q' "$AGENT_BIN")
        export PATH="$PATH:$(dirname "$AGENT_BIN")"
        ;;
esac

# Claude records transient API-error placeholder messages with
# model="<synthetic>". It is not a CLI model name; passing it to an
# unquoted shell command turns `<synthetic>` into input redirection.
if [[ "$MODEL" == \<*\> ]]; then
    MODEL=""
fi

# Terminal sessions never accept model or effort arguments. Hidden Dashboard
# inputs may still contain a previous agent's values when the type changes.
if [ "$AGENT_TYPE" = "terminal" ]; then
    MODEL=""
    EFFORT=""
fi

# Leave the model unset unless the caller chose one. The installed Cursor
# CLI rejects a forced id it no longer offers, and then never creates a chat
# that restart can resume. Resumed chats keep their saved model when the
# caller passes one. Claude, Codex and Grok keep their own CLI defaults.

TIMESTAMP="$(date +%Y%m%d-%H%M%S)"
RUN_NAME="${RUN_NAME_OVERRIDE:-${TASK_NAME}-${TIMESTAMP}}"
if [[ "$RUN_NAME" == *"/"* || "$RUN_NAME" == "." || "$RUN_NAME" == ".." ]]; then
    echo "Invalid --run-name: $RUN_NAME" >&2
    exit 2
fi
RUN_DIR="$OUTPUTS_DIR/$RUN_NAME"
LOG_DIR="$RUN_DIR/logs"
RUN_ID="${RUN_NAME}::${TASK_NAME}"

mkdir -p "$LOG_DIR"

LOGFILE="$LOG_DIR/${TASK_NAME}.log"
SESSION="orch-${TASK_NAME}-$$"
SESSION_JSON="$RUN_DIR/session.json"

case "$AGENT_TYPE" in
    claude)
        AGENT_CMD="$AGENT_BIN_Q"
        ;;
    cursor|agent)
        # Keep each Cursor repaint atomic across PTY chunks. Scope the Node
        # preload to this invocation; the hook removes itself from child envs.
        CURSOR_NODE_OPTIONS="${NODE_OPTIONS:-} --require=\"$SCRIPT_DIR/cursor-sync-output.cjs\""
        CURSOR_NODE_OPTIONS_Q=$(printf '%q' "$CURSOR_NODE_OPTIONS")
        CURSOR_PREVIOUS_NODE_OPTIONS_Q=$(printf '%q' "${NODE_OPTIONS:-}")
        # --trust skips the workspace-trust menu. That menu reads raw keys, and
        # the Dashboard will not type into it, so an unattended pane would stall.
        AGENT_CMD="env SILING_CURSOR_SYNC_ONCE=1 SILING_CURSOR_PREVIOUS_NODE_OPTIONS=$CURSOR_PREVIOUS_NODE_OPTIONS_Q NODE_OPTIONS=$CURSOR_NODE_OPTIONS_Q $AGENT_BIN_Q --trust"
        ;;
    grok)
        # Interactive TUI. Auto-approve matches SiLing's other unattended
        # agents, and inline rendering keeps the pane in tmux scrollback.
        # The updater env is process-local so a startup prompt cannot consume
        # the first queued task.
        AGENT_CMD="env GROK_DISABLE_AUTOUPDATER=1 $AGENT_BIN_Q --always-approve --no-alt-screen"
        ;;
    pi)
        # Trust project-local files for this run so the Dashboard pane does
        # not stall on an interactive trust prompt. Regular TUI keeps output
        # in tmux scrollback instead of the default fullscreen alt screen.
        AGENT_CMD="$AGENT_BIN_Q --approve --tui-mode regular"
        ;;
    codex)
        # YOLO mode: skip approval prompts + sandbox so the watcher doesn't
        # have to babysit per-command confirmations. Codex's permission
        # model is different from Cursor/Claude (it asks once at startup
        # for sandbox policy, not per-command), so the same auto-press-y
        # loop in perm_gate.py largely doesn't apply — but we still let
        # the watcher run for log capture.
        # Dashboard/delegated sessions are launched unattended.  A startup
        # update picker can otherwise consume the first queued task before the
        # Codex prompt exists.  Keep this invocation-local so ordinary Codex
        # launches still use the user's normal update preference.
        # Inline rendering preserves tmux scrollback for Dashboard wheel input.
        AGENT_CMD="$AGENT_BIN_Q --no-alt-screen --dangerously-bypass-approvals-and-sandbox -c check_for_update_on_startup=false"
        ;;
    terminal)
        TERMINAL_SHELL="${SHELL:-}"
        if [ ! -x "$TERMINAL_SHELL" ]; then
            if [ -x /bin/zsh ]; then
                TERMINAL_SHELL="/bin/zsh"
            elif [ -x /bin/bash ]; then
                TERMINAL_SHELL="/bin/bash"
            else
                TERMINAL_SHELL="/bin/sh"
            fi
        fi
        AGENT_CMD="$(printf '%q' "$TERMINAL_SHELL") -l"
        ;;
    *)
        AGENT_CMD="$AGENT_TYPE"
        ;;
esac

_append_effort_arg() {
    [ -n "$EFFORT" ] || return 0
    case "$AGENT_TYPE" in
        claude|grok)
            AGENT_CMD="$AGENT_CMD --effort $(printf '%q' "$EFFORT")"
            ;;
        pi)
            AGENT_CMD="$AGENT_CMD --thinking $(printf '%q' "$EFFORT")"
            ;;
        codex)
            local effort_cfg
            effort_cfg=$(printf '%q' "model_reasoning_effort=\"$EFFORT\"")
            AGENT_CMD="$AGENT_CMD -c $effort_cfg"
            ;;
    esac
}

if [ -n "$MODEL" ]; then
    MODEL_Q=$(printf '%q' "$MODEL")
    if [ "$AGENT_TYPE" = "codex" ]; then
        # codex uses `-m <MODEL>` (no --model long form in current CLI).
        AGENT_CMD="$AGENT_CMD -m $MODEL_Q"
    else
        AGENT_CMD="$AGENT_CMD --model $MODEL_Q"
    fi
fi

_append_effort_arg

if [ -n "$FORK_ID" ]; then
    if [ -n "$RESUME_ID" ] || [[ ! "$FORK_ID" =~ ^[a-zA-Z0-9_-]+$ ]]; then
        echo "Invalid fork identity or conflicting resume request" >&2; exit 2
    fi
    case "$AGENT_TYPE" in
        claude|grok)
            AGENT_CMD="$AGENT_CMD --resume $(printf '%q' "$FORK_ID") --fork-session"
            ;;
        pi)
            AGENT_CMD="$AGENT_CMD --fork $(printf '%q' "$FORK_ID")"
            ;;
        codex)
            AGENT_CMD="$AGENT_BIN_Q fork --no-alt-screen --dangerously-bypass-approvals-and-sandbox -c check_for_update_on_startup=false"
            if [ -n "$MODEL" ]; then AGENT_CMD="$AGENT_CMD -m $(printf '%q' "$MODEL")"; fi
            _append_effort_arg
            AGENT_CMD="$AGENT_CMD $(printf '%q' "$FORK_ID")"
            ;;
        *) echo "Native fork is supported only for Claude, Codex, Grok Build and Pi" >&2; exit 2 ;;
    esac
fi

if [ -n "$NATIVE_SESSION_ID" ] && [ -z "$RESUME_ID" ]; then
    case "$AGENT_TYPE" in
        claude)
            # Claude Code lets callers choose the session id up front.
            AGENT_CMD="$AGENT_CMD --session-id $(printf '%q' "$NATIVE_SESSION_ID")"
            ;;
        cursor|agent)
            # Cursor Agent can pre-create a chat id, then start by resuming it.
            AGENT_CMD="$AGENT_CMD --resume $(printf '%q' "$NATIVE_SESSION_ID")"
            ;;
        grok|pi)
            # --session-id names the new conversation; it does not resume one.
            AGENT_CMD="$AGENT_CMD --session-id $(printf '%q' "$NATIVE_SESSION_ID")"
            ;;
    esac
fi

if [ -n "$RESUME_ID" ]; then
    case "$AGENT_TYPE" in
        claude)
            AGENT_CMD="$AGENT_CMD --resume $(printf '%q' "$RESUME_ID")"
            ;;
        cursor|agent|grok)
            AGENT_CMD="$AGENT_CMD --resume $(printf '%q' "$RESUME_ID")"
            ;;
        pi)
            # --resume opens a picker; --session opens a specific id/path.
            AGENT_CMD="$AGENT_CMD --session $(printf '%q' "$RESUME_ID")"
            ;;
        codex)
            # `codex resume` is a subcommand; keep any model/sandbox flags
            # before the session id.
            AGENT_CMD="$AGENT_BIN_Q resume --no-alt-screen --dangerously-bypass-approvals-and-sandbox -c check_for_update_on_startup=false"
            if [ -n "$MODEL" ]; then
                MODEL_Q=$(printf '%q' "$MODEL")
                AGENT_CMD="$AGENT_CMD -m $MODEL_Q"
            fi
            _append_effort_arg
            AGENT_CMD="$AGENT_CMD $(printf '%q' "$RESUME_ID")"
            ;;
        *)
            AGENT_CMD="$AGENT_CMD --resume $(printf '%q' "$RESUME_ID")"
            ;;
    esac
fi

# Register tools for this invocation, including resume/fork. No global config
# changes and no credential-guidance user turn on MCP-capable clients.
case "$AGENT_TYPE" in
    claude|codex|cursor|agent)
        SECRET_ARGS=$(python3 "$REPO_DIR/agent_orchestrator/secret_agent.py" "$AGENT_TYPE" "$RUN_ID" "$RUN_DIR" "$AGENT_BIN") || exit $?
        AGENT_CMD="$AGENT_CMD $SECRET_ARGS"
        ;;
    grok)
        # Fold startup proxy text into the same --rules value. A positional
        # prompt would switch Grok into one-shot headless mode.
        SECRET_ARGS=$(python3 "$REPO_DIR/agent_orchestrator/secret_agent.py" "$AGENT_TYPE" "$RUN_ID" "$RUN_DIR" "$AGENT_BIN" "$PROXY_PROMPT") || exit $?
        AGENT_CMD="$AGENT_CMD $SECRET_ARGS"
        PROXY_PROMPT=""
        ;;
    pi)
        SECRET_ARGS=$(python3 "$REPO_DIR/agent_orchestrator/secret_agent.py" "$AGENT_TYPE" "$RUN_ID" "$RUN_DIR" "$AGENT_BIN") || exit $?
        AGENT_CMD="$AGENT_CMD $SECRET_ARGS"
        ;;
esac
if [ -n "$PROXY_PROMPT" ]; then
    # Claude's --mcp-config is variadic: end options before the user message.
    if [ "$AGENT_TYPE" = "claude" ]; then AGENT_CMD="$AGENT_CMD --"; fi
    AGENT_CMD="$AGENT_CMD $(printf '%q' "$PROXY_PROMPT")"
fi

METADATA_RESUME_ID="${RESUME_ID:-$NATIVE_SESSION_ID}"
METADATA_RESUME_SOURCE="$NATIVE_RESUME_SOURCE"
if [ -n "$METADATA_RESUME_ID" ] && [ -z "$METADATA_RESUME_SOURCE" ]; then
    if [ -n "$RESUME_ID" ]; then
        METADATA_RESUME_SOURCE="run-sh-resume-id"
    else
        METADATA_RESUME_SOURCE="run-sh-native-session-id"
    fi
fi
METADATA_RESUME_CMD=""
if [ -n "$METADATA_RESUME_ID" ]; then
    case "$AGENT_TYPE" in
        claude)
            METADATA_RESUME_CMD="claude --resume $METADATA_RESUME_ID"
            ;;
        cursor|agent)
            METADATA_RESUME_CMD="agent --resume $METADATA_RESUME_ID"
            ;;
        grok)
            METADATA_RESUME_CMD="grok --resume $METADATA_RESUME_ID --always-approve --no-alt-screen"
            ;;
        pi)
            METADATA_RESUME_CMD="pi --session $METADATA_RESUME_ID --approve --tui-mode regular"
            ;;
        codex)
            METADATA_RESUME_CMD="codex resume --no-alt-screen --dangerously-bypass-approvals-and-sandbox -c check_for_update_on_startup=false"
            if [ -n "$MODEL" ]; then
                METADATA_RESUME_CMD="$METADATA_RESUME_CMD -m $MODEL"
            fi
            if [ -n "$EFFORT" ]; then
                METADATA_RESUME_CMD="$METADATA_RESUME_CMD -c model_reasoning_effort=\\\"$EFFORT\\\""
            fi
            METADATA_RESUME_CMD="$METADATA_RESUME_CMD $METADATA_RESUME_ID"
            ;;
        *)
            METADATA_RESUME_CMD="$AGENT_TYPE --resume $METADATA_RESUME_ID"
            ;;
    esac
fi
METADATA_RESUME_AGENT="$AGENT_TYPE"
MODEL_METADATA="${MODEL:-default}"
if [ "$AGENT_TYPE" = "terminal" ]; then
    METADATA_RESUME_AGENT=""
    MODEL_METADATA=""
fi

# Permission-prompt detection (`perm_gate.py`) and the pane-tailing
# log/autoreply loop (`watcher.sh`) are factored out as separate
# scripts; this shell just launches tmux + the watcher and (in the
# attach path) hands the user to `tmux attach`.
WATCHER_SH="$SCRIPT_DIR/watcher.sh"

echo "Agent:   $AGENT_TYPE"
if [ "$AGENT_TYPE" = "terminal" ]; then
    echo "Shell:   $TERMINAL_SHELL"
else
    echo "Model:   ${MODEL:-default}"
fi
if [ -n "$EFFORT" ]; then
    echo "Effort:  $EFFORT"
fi
echo "Session: $SESSION"
echo "CWD:     $CWD"
echo "Output:  $RUN_DIR"
echo "Log:     $LOGFILE"
echo ""

COLS=$(tput cols 2>/dev/null || echo 200)
ROWS=$(tput lines 2>/dev/null || echo 50)
CWD_Q=$(printf "%q" "$CWD")
RUN_DIR_Q=$(printf "%q" "$RUN_DIR")
SESSION_Q=$(printf "%q" "$SESSION")
SESSION_JSON_Q=$(printf "%q" "$SESSION_JSON")
RUN_ID_Q=$(printf "%q" "$RUN_ID")
TASK_NAME_Q=$(printf "%q" "$TASK_NAME")
AGENT_TYPE_Q=$(printf "%q" "$AGENT_TYPE")
DASHBOARD_URL_Q=$(printf "%q" "${ORCH_DASHBOARD_URL:-}")
PATH_Q=$(printf '%q' "$PATH")

# Node-based CLIs (such as Cursor Agent) do not read macOS system proxy
# settings automatically. When no explicit proxy env var is set, inherit
# the active macOS HTTP/HTTPS proxy from `scutil --proxy` while keeping
# loopback direct so local Dashboard calls never traverse the proxy.
PROXY_ENV_PREFIX=""
if [ -z "${HTTPS_PROXY:-}${https_proxy:-}${HTTP_PROXY:-}${http_proxy:-}" ] && command -v scutil >/dev/null 2>&1; then
    _proxy_kv=$(scutil --proxy 2>/dev/null | awk '
        /^[[:space:]]*HTTPSEnable[[:space:]]*:/ { https_en=$3 }
        /^[[:space:]]*HTTPSProxy[[:space:]]*:/  { https_host=$3 }
        /^[[:space:]]*HTTPSPort[[:space:]]*:/   { https_port=$3 }
        /^[[:space:]]*HTTPEnable[[:space:]]*:/  { http_en=$3 }
        /^[[:space:]]*HTTPProxy[[:space:]]*:/   { http_host=$3 }
        /^[[:space:]]*HTTPPort[[:space:]]*:/    { http_port=$3 }
        END {
            if (https_en == "1" && https_host != "" && https_port != "")
                printf "HTTPS=http://%s:%s\n", https_host, https_port
            if (http_en == "1" && http_host != "" && http_port != "")
                printf "HTTP=http://%s:%s\n", http_host, http_port
        }
    ')
    _sys_https=""
    _sys_http=""
    while IFS='=' read -r _k _v; do
        case "$_k" in
            HTTPS) _sys_https="$_v" ;;
            HTTP)  _sys_http="$_v" ;;
        esac
    done <<< "$_proxy_kv"
    if [ -n "$_sys_https" ]; then
        PROXY_ENV_PREFIX="${PROXY_ENV_PREFIX}HTTPS_PROXY=$(printf '%q' "$_sys_https") "
    fi
    if [ -n "$_sys_http" ]; then
        PROXY_ENV_PREFIX="${PROXY_ENV_PREFIX}HTTP_PROXY=$(printf '%q' "$_sys_http") "
    fi
    if [ -n "$PROXY_ENV_PREFIX" ]; then
        _no_proxy="${NO_PROXY:-${no_proxy:-}}"
        if [ -n "$_no_proxy" ]; then
            _no_proxy="${_no_proxy},localhost,127.0.0.1,::1"
        else
            _no_proxy="localhost,127.0.0.1,::1"
        fi
        PROXY_ENV_PREFIX="${PROXY_ENV_PREFIX}NO_PROXY=$(printf '%q' "$_no_proxy") "
    fi
fi

# Create the initial metadata before the agent can issue concurrent `siling`
# updates. Every later writer uses the shared JSON lock protocol.
cat > "$SESSION_JSON" <<EOF
{
  "kind": "run",
  "run_id": "$RUN_ID",
  "name": "$TASK_NAME",
  "agent": "$AGENT_TYPE",
  "model": "$MODEL_METADATA",
  "effort": "$EFFORT",
  "proxy_mode": "$PROXY_MODE",
  "proxy_mode_applied": "$PROXY_MODE",
  "proxy_delivery_status": "$PROXY_STATUS",
  "cwd": "$CWD",
  "tmux_session": "$SESSION",
  "log_file": "logs/${TASK_NAME}.log",
  "started_at": "$(date +%Y-%m-%dT%H:%M:%S)",
  "forked_from_resume_id": "$FORK_ID",
  "resume_agent": "$METADATA_RESUME_AGENT",
  "resume_id": "$METADATA_RESUME_ID",
  "resume_cmd": "$METADATA_RESUME_CMD",
  "resume_source": "$METADATA_RESUME_SOURCE",
  "resume_recorded_at": "$(date +%Y-%m-%dT%H:%M:%S)",
  "terminal_theme": "$TERMINAL_THEME",
  "linked_folders": [],
  "label": "${LABEL//\"/\\\"}"
}
EOF

if [ "$AGENT_TYPE" = "terminal" ]; then
    tmux new-session -d -s "$SESSION" -x "$COLS" -y "$ROWS" \
        "cd $CWD_Q && exec env ${PROXY_ENV_PREFIX}ORCH_RUN_ID=$RUN_ID_Q ORCH_RUN_DIR=$RUN_DIR_Q ORCH_TMUX_SESSION=$SESSION_Q ORCH_SESSION_JSON=$SESSION_JSON_Q ORCH_TASK_NAME=$TASK_NAME_Q ORCH_AGENT_TYPE=$AGENT_TYPE_Q ORCH_DASHBOARD_URL=$DASHBOARD_URL_Q PATH=$PATH_Q $AGENT_CMD"
else
    tmux new-session -d -s "$SESSION" -x "$COLS" -y "$ROWS" \
        "cd $CWD_Q && ${PROXY_ENV_PREFIX}ORCH_RUN_ID=$RUN_ID_Q ORCH_RUN_DIR=$RUN_DIR_Q ORCH_TMUX_SESSION=$SESSION_Q ORCH_SESSION_JSON=$SESSION_JSON_Q ORCH_TASK_NAME=$TASK_NAME_Q ORCH_AGENT_TYPE=$AGENT_TYPE_Q ORCH_DASHBOARD_URL=$DASHBOARD_URL_Q PATH=$PATH_Q $AGENT_CMD; echo '--- Agent exited ---'; read"
fi

# Kill any pre-existing watcher for this RUN_DIR (re-run after crash,
# or an `siling continue` replacing a daemon). We MUST wait for the old
# watcher to actually die before starting the new one, because the
# old watcher's cleanup() unlinks $RUN_DIR/.watcher.pid as its last
# step — if it runs late, it would happily delete the new watcher's
# pid file and you'd end up with a running-but-orphaned new daemon.
_kill_stale_watcher() {
    [ -f "$RUN_DIR/.watcher.pid" ] || return 0
    local old_pid
    old_pid=$(cat "$RUN_DIR/.watcher.pid" 2>/dev/null || true)
    if [ -z "$old_pid" ] || ! kill -0 "$old_pid" 2>/dev/null; then
        rm -f "$RUN_DIR/.watcher.pid"
        return 0
    fi
    kill "$old_pid" 2>/dev/null || true
    # Wait up to ~5s for graceful exit, then SIGKILL.
    for _ in $(seq 1 25); do
        kill -0 "$old_pid" 2>/dev/null || break
        sleep 0.2
    done
    if kill -0 "$old_pid" 2>/dev/null; then
        kill -9 "$old_pid" 2>/dev/null || true
        sleep 0.2
    fi
    rm -f "$RUN_DIR/.watcher.pid"
}
_kill_stale_watcher

# Launch the watcher as a daemonized process. `nohup` + `disown` +
# the HUP trap inside watcher.sh together make it survive:
#   - SIGHUP when the parent terminal window is closed,
#   - this shell exiting after `tmux attach` returns (detach),
#   - user logout (modulo launchd decisions).
# The watcher naturally exits when `tmux has-session` goes false.
nohup bash "$WATCHER_SH" "$SESSION" "$LOGFILE" "$RUN_DIR" "$AGENT_TYPE" \
    >> "$RUN_DIR/.watcher.log" 2>&1 </dev/null &
WATCHER_PID=$!
disown "$WATCHER_PID" 2>/dev/null || true

cleanup() {
    # Note: we intentionally do NOT kill the watcher here. Detaching
    # from the tmux session must not take the watcher down — that was
    # the bug this script was reworked to fix. The watcher self-exits
    # when the tmux session dies.
    echo ""
    echo "Log saved to: $LOGFILE"
    echo "Watcher PID:  $WATCHER_PID (keeps running until session ends)"

    if [ -n "${SLACK_WEBHOOK_URL:-}" ]; then
        python3 -c "
import sys; sys.path.insert(0, '$REPO_DIR')
from notifier import notify_task_done
notify_task_done('interactive', '$TASK_NAME', 'finished')
"
    fi
}
trap cleanup EXIT INT TERM

if [ "$NO_ATTACH" = "1" ]; then
    echo "tmux session $SESSION started in background."
    echo "Attach with: tmux attach -t $SESSION"
    # Don't run the cleanup echo either — keep stdout minimal for Popen.
    trap - EXIT INT TERM
    exit 0
fi

tmux attach-session -t "$SESSION"
