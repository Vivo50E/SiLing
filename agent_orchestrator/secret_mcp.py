"""Session-bound stdio MCP bridge. Never receives credential values or approvals."""
from __future__ import annotations

import argparse
import json
from pathlib import Path
import re
import subprocess
import sys
import time

MAX_MESSAGE = 32768
GUIDANCE = (
    'When credentials are missing, use request_secret instead of asking for secrets in chat, '
    'terminal or files. The user enters and approves in the SiLing pane card. Never approve '
    'or bypass rejection yourself. Approval is required unless the user explicitly remembered this exact command in this session. '
    'Do not search unrelated credential stores. This tool waits briefly for approval and execution. '
    'On pending or running, continue calling get_secret_request_status for the SAME id; '
    'it also waits, so do not end your turn or ask the user to say approved. '
    'On completed with exit_code 0, continue the original task automatically. '
    'pending is not success. Only completed with exit_code 0 is successful. '
    'Cancelled, failed or timed_out requests require user guidance, not repeated requests. '
    'Execution is on the Dashboard host, not the terminal or SSH shell. '
    'One variable per command, at most 120 seconds, output withheld. '
    'Commands must read the named environment variable, never print, persist or export secrets. '
    'If unavailable, explain the limitation without asking for raw credentials.'
)
TOOLS = [
    {'name': 'request_secret', 'description': GUIDANCE,
     'inputSchema': {'type': 'object', 'additionalProperties': False,
        'required': ['name', 'cwd', 'argv', 'reason'], 'properties': {
            'name': {'type': 'string', 'pattern': '^[A-Za-z_][A-Za-z0-9_]{0,63}$',
                     'description': 'Environment variable name, never its value.'},
            'cwd': {'type': 'string', 'description': 'Absolute working directory on the Dashboard host.'},
            'argv': {'type': 'array', 'minItems': 1, 'maxItems': 64,
                     'items': {'type': 'string'}, 'description': 'Exact argv; absolute executable first. No secret values.'},
            'reason': {'type': 'string', 'maxLength': 500, 'description': 'Why this command needs a credential.'},
            'timeout': {'type': 'integer', 'minimum': 1, 'maximum': 120, 'default': 60}}},
     'annotations': {'readOnlyHint': False, 'destructiveHint': False, 'openWorldHint': False}},
    {'name': 'get_secret_request_status',
     'description': 'Wait up to 20 seconds for one request in this pane to finish. If still pending or running, call again with the same id without asking for another user message. Returns state and exit code only, never credentials or command output.',
     'inputSchema': {'type': 'object', 'additionalProperties': False,
                     'required': ['request_id'], 'properties': {
                         'request_id': {'type': 'string', 'pattern': '^[a-f0-9]{32}$'}}},
     'annotations': {'readOnlyHint': True, 'destructiveHint': False, 'openWorldHint': False}},
]


class SecretMCP:
    def __init__(self, run_id: str, dashboard_url: str = '', runner=subprocess.run,
                 *, wait_seconds=20, clock=time.monotonic, sleep=time.sleep):
        if not run_id or len(run_id) > 1024:
            raise ValueError('A SiLing run identity is required')
        self.run_id, self.dashboard_url, self.runner = run_id, dashboard_url, runner
        self.wait_seconds, self.clock, self.sleep = wait_seconds, clock, sleep

    def call(self, name: str, args: dict) -> dict:
        deadline = self.clock() + self.wait_seconds
        result = self._call_once(name, args)
        while result['state'] in ('pending', 'running') and self.clock() < deadline:
            self.sleep(min(2, deadline - self.clock()))
            remaining = deadline - self.clock()
            if remaining <= 0:
                break
            # Only query the original request. Never resubmit or approve it.
            result = self._call_once('get_secret_request_status',
                                     {'request_id': result['id']},
                                     poll_timeout=min(30, remaining))
        state = result['state']
        if state in ('pending', 'running'):
            result['next_action'] = (
                'Call get_secret_request_status again with this id to keep waiting. '
                'Do not end the turn, create another request, or ask the user to say approved.')
        elif state == 'completed' and result.get('exit_code') == 0:
            result['next_action'] = 'Continue the original task now; no further user message is needed.'
        else:
            result['next_action'] = 'Explain this outcome and ask for user guidance; do not retry automatically.'
        return result

    def _call_once(self, name: str, args: dict, poll_timeout: float = 30) -> dict:
        if not isinstance(args, dict):
            raise ValueError()
        command = [sys.executable, str(Path(__file__).resolve().parents[1] / 'siling'), 'secret']
        scope = ['--run-id', self.run_id]
        if self.dashboard_url:
            scope += ['--dashboard-url', self.dashboard_url]
        if name == 'request_secret':
            if (set(args) - {'name', 'cwd', 'argv', 'reason', 'timeout'}
                    or not {'name', 'cwd', 'argv', 'reason'} <= set(args)):
                raise ValueError()
            variable, cwd, argv, reason = (args[k] for k in ('name', 'cwd', 'argv', 'reason'))
            timeout = args.get('timeout', 60)
            if (not isinstance(variable, str) or not re.fullmatch(r'[A-Za-z_][A-Za-z0-9_]{0,63}', variable)
                    or not isinstance(cwd, str) or not Path(cwd).is_absolute()
                    or not isinstance(argv, list) or not 1 <= len(argv) <= 64
                    or any(not isinstance(a, str) or '\0' in a for a in argv)
                    or not Path(argv[0]).is_absolute() or not isinstance(reason, str)
                    or len(reason) > 500 or type(timeout) is not int or not 1 <= timeout <= 120):
                raise ValueError()
            command += ['request', *scope, '--name', variable, '--cwd', cwd,
                        '--reason', reason, '--timeout', str(timeout), '--', *argv]
        elif name == 'get_secret_request_status':
            if set(args) != {'request_id'} or not isinstance(args['request_id'], str) or not re.fullmatch(r'[a-f0-9]{32}', args['request_id']):
                raise ValueError()
            command += ['requests', *scope]
        else:
            raise ValueError()
        result = self.runner(command, capture_output=True, text=True, timeout=poll_timeout, check=False)
        if result.returncode or len(result.stdout) > 65536:
            raise ValueError()
        rows = json.loads(result.stdout)['requests']
        if not isinstance(rows, list):
            raise ValueError()
        if name == 'get_secret_request_status':
            rows = [r for r in rows if r.get('id') == args['request_id']]
            if not rows:
                return {'id': args['request_id'], 'state': 'unavailable', 'output_withheld': True}
        if len(rows) != 1:
            raise ValueError()
        row = rows[0]
        if (not isinstance(row.get('id'), str) or not re.fullmatch(r'[a-f0-9]{32}', row['id'])
                or row.get('state') not in ('pending', 'running', 'completed', 'failed', 'timed_out', 'cancelled')):
            raise ValueError()
        code = row.get('exit_code')
        return {'id': row['id'], 'state': row['state'],
                'exit_code': code if type(code) is int else None, 'output_withheld': True}

    def handle(self, message: dict) -> dict | None:
        if not isinstance(message, dict) or message.get('jsonrpc') != '2.0':
            return {'jsonrpc': '2.0', 'id': None, 'error': {'code': -32600, 'message': 'Invalid request'}}
        if 'id' not in message:
            return None
        reply = {'jsonrpc': '2.0', 'id': message['id']}
        method, params = message.get('method'), message.get('params', {})
        if not isinstance(params, dict):
            return reply | {'error': {'code': -32602, 'message': 'Invalid parameters'}}
        if method == 'initialize':
            version = params.get('protocolVersion')
            if version not in ('2024-11-05', '2025-03-26', '2025-06-18', '2025-11-25'):
                version = '2025-03-26'
            result = {'protocolVersion': version, 'capabilities': {'tools': {}},
                      'serverInfo': {'name': 'siling-session-secrets', 'version': '1.0.0'},
                      'instructions': GUIDANCE}
        elif method == 'ping':
            result = {}
        elif method == 'tools/list':
            result = {'tools': TOOLS}
        elif method == 'tools/call':
            try:
                payload = self.call(params.get('name'), params.get('arguments', {}))
                result = {'content': [{'type': 'text', 'text': json.dumps(payload)}]}
            except (ValueError, TypeError, KeyError, AttributeError, OSError, subprocess.SubprocessError):
                result = {'isError': True, 'content': [{'type': 'text', 'text':
                    'Secret request unavailable or invalid. Check the pane card. Do not send secrets in chat.'}]}
        else:
            return reply | {'error': {'code': -32601, 'message': 'Method not found'}}
        return reply | {'result': result}


def main() -> None:
    parser = argparse.ArgumentParser()
    parser.add_argument('--run-id', required=True)
    parser.add_argument('--dashboard-url', default='')
    args = parser.parse_args()
    server = SecretMCP(args.run_id, args.dashboard_url)
    while True:
        raw = sys.stdin.buffer.readline(MAX_MESSAGE + 1)
        if not raw:
            return
        # End the connection rather than parsing the tail of an oversized frame.
        if len(raw) > MAX_MESSAGE:
            return
        try:
            reply = server.handle(json.loads(raw))
        except (ValueError, UnicodeError):
            reply = {'jsonrpc': '2.0', 'id': None, 'error': {'code': -32700, 'message': 'Invalid JSON'}}
        if reply is not None:
            print(json.dumps(reply), flush=True)


if __name__ == '__main__':
    main()
