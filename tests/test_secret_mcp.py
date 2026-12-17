import json
from pathlib import Path
import subprocess
import sys
import tempfile
import unittest
from unittest.mock import patch

from agent_orchestrator.secret_agent import launch_options
from agent_orchestrator.secret_mcp import SecretMCP, TOOLS


class SecretMCPTests(unittest.TestCase):
    def setUp(self):
        self.calls = []
        self.row = {'id': 'a'*32, 'state': 'pending', 'exit_code': None,
                    'value': 'must-not-escape', 'argv': ['also-withheld']}
        def run(command, **kwargs):
            self.calls.append(command)
            return subprocess.CompletedProcess(command, 0, json.dumps({'requests': [self.row]}), 'private-error')
        self.server = SecretMCP('fixture::pane', 'https://127.0.0.1:7860', run, wait_seconds=0)
        self.spec = dict(name='API_TOKEN', cwd='/tmp', argv=['/bin/true'], reason='Test')

    def call(self, name, args):
        return self.server.handle({'jsonrpc':'2.0', 'id':1, 'method':'tools/call',
                                   'params':{'name':name, 'arguments':args}})['result']

    def test_tools_only_request_and_status_and_fixed_pane(self):
        self.assertEqual([t['name'] for t in TOOLS], ['request_secret', 'get_secret_request_status'])
        result = self.call('request_secret', self.spec)
        self.assertNotIn('isError', result)
        command = self.calls[0]
        self.assertEqual(command[command.index('--run-id')+1], 'fixture::pane')
        self.assertEqual(command[-2:], ['--', '/bin/true'])
        self.assertNotIn('must-not-escape', json.dumps(result))
        self.assertNotIn('also-withheld', json.dumps(result))
        self.assertEqual(json.loads(result['content'][0]['text'])['state'], 'pending')

    def waiting_server(self, states):
        now = [0]
        calls = []
        def run(command, **kwargs):
            calls.append(command)
            state, code = states[min(len(calls)-1, len(states)-1)]
            row = self.row | {'state': state, 'exit_code': code}
            return subprocess.CompletedProcess(command, 0, json.dumps({'requests': [row]}), '')
        def sleep(seconds):
            now[0] += seconds
        return SecretMCP('fixture::pane', runner=run, clock=lambda: now[0], sleep=sleep), calls, now

    def test_request_waits_through_approval_and_execution_then_continues(self):
        server, calls, now = self.waiting_server([('pending', None), ('running', None), ('completed', 0)])
        result = server.call('request_secret', self.spec)
        self.assertEqual(result['state'], 'completed')
        self.assertIn('Continue the original task now', result['next_action'])
        self.assertEqual(now[0], 4)
        self.assertEqual([c[3] for c in calls], ['request', 'requests', 'requests'])
        self.assertNotIn('must-not-escape', json.dumps(result))

    def test_bounded_wait_returns_same_request_and_continuation_instruction(self):
        server, calls, now = self.waiting_server([('pending', None)])
        result = server.call('request_secret', self.spec)
        self.assertEqual(now[0], 20)
        self.assertEqual(result['id'], self.row['id'])
        self.assertIn('Call get_secret_request_status again', result['next_action'])
        self.assertLessEqual(len(calls), 11)
        self.assertEqual(sum(c[3] == 'request' for c in calls), 1)

    def test_status_waits_and_terminal_failures_never_continue_or_resubmit(self):
        for state in ('failed', 'cancelled', 'timed_out'):
            with self.subTest(state=state):
                server, calls, now = self.waiting_server([('running', None), (state, 1)])
                result = server.call('get_secret_request_status', {'request_id': self.row['id']})
                self.assertEqual(result['state'], state)
                self.assertIn('ask for user guidance', result['next_action'])
                self.assertTrue(all(c[3] == 'requests' for c in calls))
                self.assertEqual(now[0], 2)

    def test_rejects_values_approvals_cross_pane_and_invalid_commands(self):
        for field in ('value', 'run_id', 'dashboard_url', 'approve', 'source'):
            self.assertTrue(self.call('request_secret', self.spec | {field:'private-value'})['isError'])
        for patch_spec in ({'argv':['relative']}, {'cwd':'relative'}, {'timeout':True}, {'timeout':121}, {'argv':[]}, {'name':'KEY; echo x'}):
            self.assertTrue(self.call('request_secret', self.spec | patch_spec)['isError'])
        self.assertTrue(self.call('approve_secret', {})['isError'])
        self.assertEqual(self.calls, [])

    def test_status_filter_and_missing_expired_request(self):
        for state, code in [('running',None),('completed',0),('failed',1),('cancelled',None),('timed_out',None)]:
            self.row.update(state=state, exit_code=code)
            result = json.loads(self.call('get_secret_request_status', {'request_id':'a'*32})['content'][0]['text'])
            self.assertEqual((result['state'],result['exit_code']), (state,code))
        result = self.call('get_secret_request_status', {'request_id':'b'*32})
        self.assertEqual(json.loads(result['content'][0]['text'])['state'], 'unavailable')
        self.assertNotIn('a'*32, json.dumps(result))

    def test_errors_do_not_echo_backend_output(self):
        self.server.runner = lambda *a, **kw: subprocess.CompletedProcess([],1,'private-value','private-value')
        result = self.call('request_secret', self.spec)
        self.assertTrue(result['isError'])
        self.assertNotIn('private-value', json.dumps(result))

    def test_real_stdio_initialize_list_notifications_invalid_json_and_eof(self):
        script = Path(__file__).resolve().parents[1]/'agent_orchestrator/secret_mcp.py'
        messages = [dict(jsonrpc='2.0', id=1, method='initialize', params={'protocolVersion':'2025-06-18'}),
                    dict(jsonrpc='2.0', method='notifications/initialized'),
                    dict(jsonrpc='2.0', id=2, method='tools/list'),
                    dict(jsonrpc='2.0', id=3, method='tools/call', params={'name':'approve_secret'})]
        result = subprocess.run([sys.executable,str(script),'--run-id','fixture::pane'],
                                input='\n'.join(json.dumps(m) for m in messages)+'\ninvalid\n',
                                capture_output=True,text=True,timeout=10,check=True)
        rows = [json.loads(line) for line in result.stdout.splitlines()]
        self.assertEqual(len(rows),4)
        self.assertEqual(rows[0]['result']['protocolVersion'],'2025-06-18')
        self.assertIn('user enters and approves',rows[0]['result']['instructions'])
        self.assertEqual(rows[1]['result']['tools'],TOOLS)
        self.assertTrue(rows[2]['result']['isError'])
        self.assertEqual(rows[3]['error']['code'],-32700)
        self.assertEqual(result.stderr,'')
        result = subprocess.run([sys.executable,str(script),'--run-id','fixture::pane'],
                                input='x'*32769+'\n',capture_output=True,text=True,timeout=10,check=True)
        self.assertEqual(result.stdout,'')


class SecretAgentTests(unittest.TestCase):
    def test_native_options_do_not_contain_credentials_or_user_prompts(self):
        with tempfile.TemporaryDirectory() as tmp:
            root=Path(tmp)
            for agent in ('claude','codex','cursor','agent','terminal'):
                with self.subTest(agent=agent), patch('agent_orchestrator.secret_agent.subprocess.run', return_value=subprocess.CompletedProcess([],0,'--plugin-dir','')):
                    args,fallback=launch_options(agent,'unique::pane',root/'run', '/fake/agent')
                    self.assertEqual(fallback,'')
                    self.assertNotIn('session secret requests',' '.join(args))
                    if agent=='terminal': self.assertEqual(args,[])
                    elif agent in ('cursor','agent'):
                        plugin=Path(args[1])
                        config=json.loads((plugin/'.mcp.json').read_text())
                        self.assertIn('unique::pane',config['mcpServers']['siling_secrets']['args'])
                        self.assertEqual((plugin/'.mcp.json').stat().st_mode & 0o777,0o600)
                    elif agent=='claude':
                        self.assertIn('unique::pane',json.loads(args[1])['mcpServers']['siling_secrets']['args'])
                    else:
                        self.assertIn('unique::pane',json.loads(args[3].split('=',1)[1]))
            self.assertEqual(sorted(p.name for p in root.iterdir()),['run'])

    def test_grok_rules_stay_invocation_local(self):
        with tempfile.TemporaryDirectory() as tmp:
            args, fallback = launch_options(
                'grok', 'fixture::pane', Path(tmp) / 'run', '/fake/grok',
                extra_rules='[SiLing pane execution preference]\nkeep local')
            self.assertEqual(fallback, '')
            self.assertEqual(args[0], '--rules')
            self.assertIn('siling secret request', args[1])
            self.assertIn('keep local', args[1])
            self.assertFalse(any(Path(tmp).iterdir()))

    def test_pi_append_system_prompt_stays_invocation_local(self):
        with tempfile.TemporaryDirectory() as tmp:
            args, fallback = launch_options(
                'pi', 'fixture::pane', Path(tmp) / 'run', '/fake/pi',
                extra_rules='[SiLing pane execution preference]\nkeep local')
            self.assertEqual(fallback, '')
            self.assertEqual(args[0], '--append-system-prompt')
            self.assertIn('siling secret request', args[1])
            self.assertIn('keep local', args[1])
            self.assertFalse(any(Path(tmp).iterdir()))

    def test_older_cursor_falls_back_without_changing_config(self):
        with tempfile.TemporaryDirectory() as tmp, patch('agent_orchestrator.secret_agent.subprocess.run', return_value=subprocess.CompletedProcess([],0,'--model','')):
            args,fallback=launch_options('cursor','fixture',Path(tmp),'/fake/agent')
            self.assertEqual(args,[])
            self.assertIn('siling secret request',fallback)
            self.assertEqual(list(Path(tmp).iterdir()),[])
