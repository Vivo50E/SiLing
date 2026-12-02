from contextlib import ExitStack
import argparse
import io
import json
import os
import re
from pathlib import Path
import sys
import tempfile
import time
import unittest
from unittest.mock import MagicMock, patch
from fastapi.testclient import TestClient
from agent_orchestrator import dashboard, cli
from agent_orchestrator.session_secrets import SessionSecrets, SessionKeychain


class MemoryStore:
    entries = {}
    def __init__(self, account):
        # Match the production adapter's account contract without touching Keychain.
        if not re.fullmatch(r'[a-f0-9]{32}', account):
            raise ValueError('invalid_keychain_account')
        self.account = account
    def set(self, value): self.entries[self.account] = value
    def get(self): return self.entries.get(self.account)
    def delete(self): self.entries.pop(self.account, None)


class SessionSecretTests(unittest.TestCase):
    def setUp(self):
        self.temp = tempfile.TemporaryDirectory()
        self.addCleanup(self.temp.cleanup)
        MemoryStore.entries = {}
        self.service = SessionSecrets(store=MemoryStore)
        self.addCleanup(self.service.close)
        self.spec = {'name':'TEST_KEY', 'cwd':self.temp.name,
                     'argv':[sys.executable, '-c', 'import os,hashlib; assert hashlib.sha256(os.environ["TEST_KEY"].encode()).hexdigest() == "0248f56577e62962fd6ae2f4d93b4ae9323f4976469d53ffa6953d3bd0f1664d"; print(os.environ["TEST_KEY"])']}

    def finish(self, row):
        self.service.requests[row['id']]['worker'].join(5)
        return next(r for r in self.service.list('a') if r['id'] == row['id'])

    def test_explicit_approval_env_only_no_output_or_unrelated_credentials(self):
        spec = {**self.spec, 'argv':[sys.executable, '-c', 'import os,sys,hashlib; assert hashlib.sha256(os.environ["TEST_KEY"].encode()).hexdigest() == "0248f56577e62962fd6ae2f4d93b4ae9323f4976469d53ffa6953d3bd0f1664d"; assert "UNRELATED_TOKEN" not in os.environ; print(os.environ["TEST_KEY"]); sys.stderr.write(os.environ["TEST_KEY"])']}
        with patch.dict(os.environ, {'UNRELATED_TOKEN':'private-other'}):
            row = self.service.request('a', spec)
            self.assertEqual(row['state'], 'pending')
            self.assertEqual(self.service.list('b'), [])
            self.assertEqual(os.listdir(self.temp.name), [])
            self.service.approve('a', row['id'], {'source':'input','value':'fixture-value'})
            result = self.finish(row)
        self.assertEqual(result['state'], 'completed')
        self.assertEqual(result['exit_code'], 0)
        self.assertNotIn("fixture-value", json.dumps(result))
        self.assertNotIn('stdout', result)
        self.assertNotIn('value', result)
        self.assertEqual(os.listdir(self.temp.name), [])
        with self.assertRaises(ValueError):
            self.service.approve('a', row['id'], {'source':'input','value':'fixture-value'})

    def test_request_validation_scope_dedup_and_no_overrides(self):
        row = self.service.request('a', self.spec)
        self.assertEqual(self.service.request('a', self.spec)['id'], row['id'])
        with self.assertRaises(ValueError): self.service.approve('b', row['id'], {'source':'input','value':'secret'})
        with self.assertRaises(ValueError): self.service.request('a', {**self.spec,'value':'secret'})
        with self.assertRaises(ValueError): self.service.approve('a', row['id'], {'source':'input','value':'secret','argv':['/bin/echo']})
        for change in ({'name':'X=Y'}, {'argv':['echo']}, {'cwd':'relative'}, {'timeout':999}, {'argv':[]}):
            with self.assertRaises(ValueError): self.service.request('a', {**self.spec, **change})

    def remembered(self, spec=None):
        row = self.service.request('a', spec or self.spec)
        self.service.approve('a', row['id'], {
            'source':'input', 'value':'fixture-value', 'remember_approval':True})
        self.finish(row)
        return row

    def test_remembered_exact_request_executes_once_without_reading_keychain(self):
        first = self.remembered()
        self.assertTrue(self.service.list('a')[0]['approval_remembered'])
        with patch.object(MemoryStore, 'get', side_effect=AssertionError('no Keychain read')):
            second = self.service.request('a', self.spec | {'reason':'repeat operation'})
            self.assertEqual(second['state'], 'running')
            self.assertTrue(second['auto_approved'])
            result = self.finish(second)
        self.assertNotEqual(first['id'], second['id'])
        self.assertEqual(result['exit_code'], 0)
        self.assertNotIn('fixture-value', json.dumps(result))

    def test_remembered_authorization_cannot_expand_scope_or_be_requested_by_agent(self):
        self.remembered()
        other = Path(self.temp.name) / 'other'
        other.mkdir()
        for owner, change in [('b', {}), ('a', {'cwd':str(other)}),
                              ('a', {'name':'OTHER_KEY'}), ('a', {'timeout':61}),
                              ('a', {'argv':[sys.executable,'-c','pass']})]:
            with self.subTest(owner=owner, change=change):
                self.assertEqual(self.service.request(owner, self.spec | change)['state'], 'pending')
        with self.assertRaises(ValueError):
            self.service.request('a', self.spec | {'remember_approval':True})
        pending = self.service.request('c', self.spec)
        with self.assertRaises(ValueError):
            self.service.approve('c', pending['id'], {
                'source':'input','value':'fixture-value','remember_approval':'yes'})
        self.assertEqual(self.service.list('c')[0]['state'], 'pending')

    def test_multiple_exact_grants_survive_reuse_but_not_value_replacement(self):
        first = self.remembered()
        other = self.spec | {'argv':[sys.executable, '-c', 'pass']}
        row = self.service.request('a', other)
        self.service.approve('a', row['id'], {'source':'session','remember_approval':True})
        self.finish(row)
        self.assertEqual(len(self.service.approvals), 2)
        self.service.revoke_approval('a', row['id'])
        self.assertTrue(self.finish(self.service.request('a', self.spec))['auto_approved'])
        replacement = self.service.request('a', other)
        self.service.approve('a', replacement['id'], {'source':'input','value':'new-fixture'})
        self.finish(replacement)
        self.assertFalse(self.service.approvals)
        self.assertEqual(self.service.request('a', self.spec)['state'], 'pending')

    def test_revocation_preserves_value_and_disables_future_automatic_runs(self):
        row = self.remembered()
        result = self.service.revoke_approval('a', row['id'])
        self.assertFalse(result['approval_remembered'])
        self.assertTrue(result['session_value_available'])
        self.assertEqual(self.service.request('a', self.spec)['state'], 'pending')
        with self.assertRaises(ValueError):
            self.service.revoke_approval('b', row['id'])

    def test_grants_expire_without_sliding_or_keychain_reload_and_clear_on_restart(self):
        now = [1000]
        self.service.clock = lambda: now[0]
        row = self.remembered()
        now[0] += 3500
        self.finish(self.service.request('a', self.spec))
        now[0] += 101
        self.assertEqual(self.service.request('a', self.spec)['state'], 'pending')
        self.assertFalse(self.service.approvals)
        self.service.revoke_run('a')
        self.remembered()
        self.service.revoke_run('a')
        self.assertFalse(self.service.approvals)
        self.assertEqual(self.service.request('a', self.spec)['state'], 'pending')
        self.service.close()
        self.assertFalse(self.service.approvals)

    def test_forget_cancel_and_failure_revoke_grants(self):
        row = self.remembered()
        self.service.forget('a', row['id'])
        self.assertFalse(self.service.approvals)
        self.service.revoke_run('a')
        row = self.remembered()
        self.service.cancel('a', row['id'])
        self.assertFalse(self.service.approvals)
        self.service.revoke_run('a')
        self.remembered(self.spec | {'argv':[sys.executable,'-c','raise SystemExit(1)']})
        self.assertFalse(self.service.approvals)

    def test_keychain_opt_in_reuse_and_delete_scoped_by_directory_and_name(self):
        row = self.service.request('a', self.spec)
        self.service.approve('a', row['id'], {'source':'input','value':'fixture-value'})
        self.finish(row)
        self.assertEqual(MemoryStore.entries, {})
        second = self.service.request('a', self.spec)
        self.assertTrue(second['session_value_available'])
        self.service.approve('a', second['id'], {'source':'session','save':True})
        self.finish(second)
        self.assertEqual(len(MemoryStore.entries), 1)
        third = self.service.request('b', self.spec)
        self.assertFalse(third['session_value_available'])
        with self.assertRaises(ValueError): self.service.approve('b', third['id'], {'source':'session'})
        self.service.approve('b', third['id'], {'source':'keychain'})
        self.service.requests[third['id']]['worker'].join(5)
        self.service.forget('b', third['id'], saved=True)
        self.assertEqual(MemoryStore.entries, {})
        other = self.service.request('c', {**self.spec,'name':'OTHER_KEY'})
        with self.assertRaises(ValueError): self.service.approve('c', other['id'], {'source':'keychain'})
        self.assertNotEqual(SessionKeychain.service, 'SiLing.JiraMCP.OAuth.v1')

    def test_shared_keychain_is_explicit_cross_directory_cross_pane_and_name_bound(self):
        first = self.service.request('a', self.spec)
        self.service.approve('a', first['id'], {'source':'input', 'value':'fixture-value',
                                               'save':True, 'save_scope':'shared'})
        self.finish(first)
        other_dir = Path(self.temp.name) / 'other'
        other_dir.mkdir()
        second = self.service.request('b', {**self.spec, 'cwd':str(other_dir)})
        self.assertFalse(second['session_value_available'])
        with self.assertRaises(ValueError):
            self.service.approve('b', second['id'], {'source':'keychain'})
        with self.assertRaises(ValueError):
            self.service.approve('b', second['id'], {'source':'session'})
        self.assertEqual(self.service.list('b')[0]['state'], 'pending')
        self.service.approve('b', second['id'], {'source':'shared_keychain'})
        self.service.requests[second['id']]['worker'].join(5)
        self.assertEqual(self.service.list('b')[0]['exit_code'], 0)
        with self.assertRaises(ValueError):
            self.service.approve('b', second['id'], {'source':'shared_keychain'})
        missing = self.service.request('c', {**self.spec, 'name':'OTHER_KEY'})
        with self.assertRaises(ValueError):
            self.service.approve('c', missing['id'], {'source':'shared_keychain'})
        self.assertNotIn('fixture-value', json.dumps(self.service.list()))
        # Same backing store survives service restart without a plaintext export.
        other = SessionSecrets(store=MemoryStore)
        self.addCleanup(other.close)
        restored = other.request('new-pane', {**self.spec, 'cwd':str(other_dir)})
        other.approve('new-pane', restored['id'], {'source':'shared_keychain'})
        other.requests[restored['id']]['worker'].join(5)
        self.assertEqual(other.list('new-pane')[0]['exit_code'], 0)

    def test_shared_overwrite_and_deletion_revoke_borrowed_cache_only(self):
        local = self.service.request('local', self.spec)
        self.service.approve('local', local['id'], {'source':'input','value':'fixture-value','save':True})
        self.service.requests[local['id']]['worker'].join(5)
        for owner in ('shared-a', 'shared-b'):
            row = self.service.request(owner, self.spec)
            spec = {'source':'shared_keychain'} if owner == 'shared-b' else {
                'source':'input','value':'fixture-value','save':True,'save_scope':'shared'}
            self.service.approve(owner, row['id'], spec)
            self.service.requests[row['id']]['worker'].join(5)
        self.assertEqual(len(MemoryStore.entries), 2)
        shared_bytes = [self.service.values[k][0] for k in self.service.shared_scopes]
        replacement = self.service.request('replace', self.spec)
        self.service.approve('replace', replacement['id'], {
            'source':'input','value':'fixture-value','save':True,'save_scope':'shared'})
        self.service.requests[replacement['id']]['worker'].join(5)
        self.assertTrue(all(not any(value) for value in shared_bytes))
        self.assertTrue(self.service.list('local')[0]['session_value_available'])
        self.service.forget('replace', replacement['id'], saved=True, scope='shared')
        self.assertEqual(len(MemoryStore.entries), 1)
        self.assertFalse(self.service.shared_scopes)
        self.assertTrue(self.service.list('local')[0]['session_value_available'])
        self.assertEqual(self.service._store(self.service.requests[local['id']]).get()['value'], 'fixture-value')
        missing = self.service.request('missing', self.spec)
        with self.assertRaises(ValueError):
            self.service.approve('missing', missing['id'], {'source':'shared_keychain'})

    def test_shared_scope_validation_and_store_failure_never_execute(self):
        row = self.service.request('a', self.spec)
        for spec in ({'source':'input','value':'fixture-value','save_scope':'shared'},
                     {'source':'input','value':'fixture-value','save':True,'save_scope':'all'},
                     {'source':'shared_keychain','scope':'shared'}):
            with self.assertRaises(ValueError):
                self.service.approve('a', row['id'], spec)
        for spec in ({'saved':False,'scope':'shared'}, {'saved':True,'scope':'all'}):
            with self.assertRaises(ValueError):
                self.service.forget('a', row['id'], **spec)
        with patch.object(MemoryStore, 'set', side_effect=ValueError('fixture-error')):
            with self.assertRaises(ValueError):
                self.service.approve('a', row['id'], {'source':'input','value':'fixture-value',
                                                     'save':True,'save_scope':'shared'})
        with patch.object(MemoryStore, 'get', side_effect=ValueError('locked')):
            with self.assertRaises(ValueError):
                self.service.approve('a', row['id'], {'source':'shared_keychain'})
        for field in ('source', 'save_scope'):
            with self.assertRaises(ValueError):
                self.service.request('a', {**self.spec, field:'shared'})
        self.assertEqual(self.service.list('a')[0]['state'], 'pending')
        self.assertEqual(self.service.values, {})
        self.assertEqual(MemoryStore.entries, {})

    def test_keychain_failure_never_executes_or_falls_back(self):
        row = self.service.request('a', self.spec)
        with patch.object(MemoryStore,'set',side_effect=ValueError('fixture-private-error')):
            with self.assertRaises(ValueError): self.service.approve('a', row['id'], {'source':'input','value':'fixture-value','save':True})
        self.assertEqual(self.service.list('a')[0]['state'], 'pending')
        self.assertEqual(self.service.values, {})

    def test_cancel_timeout_shutdown_and_expiry(self):
        row = self.service.request('a', self.spec)
        self.service.cancel('a',row['id'])
        with self.assertRaises(ValueError): self.service.approve('a', row['id'], {'source':'input','value':'secret'})
        row = self.service.request('a', {**self.spec,'argv':[sys.executable,'-c','import time; time.sleep(10)'],'timeout':1})
        self.service.approve('a',row['id'], {'source':'input','value':'secret'})
        self.assertEqual(self.finish(row)['state'], 'timed_out')
        retained = next(iter(self.service.values.values()))[0]
        self.service.clock = lambda: time.time()+7200
        self.assertEqual(self.service.list(), [])
        self.assertEqual(bytes(retained), b'\0'*6)
        self.service.close()
        self.assertEqual(self.service.values, {})

    def test_revoke_kills_running_command_and_erases_session(self):
        row = self.service.request('a', {**self.spec,'argv':[sys.executable,'-c','import time; time.sleep(10)']})
        self.service.approve('a',row['id'], {'source':'input','value':'secret'})
        worker = self.service.requests[row['id']]['worker']
        self.service.revoke_run('a')
        worker.join(3)
        self.assertFalse(worker.is_alive())
        self.assertEqual(self.service.list('a'), [])
        self.assertEqual(self.service.values, {})

    def test_api_transport_auth_same_origin_approval_and_safe_errors(self):
        with ExitStack() as stack:
            stack.enter_context(patch.dict(os.environ, {'ORCH_ACTIVE_SNAPSHOT_AUTOSAVE':'0'}))
            lookup = stack.enter_context(patch.object(dashboard,'_lookup_run_light',return_value={'tmux_session':'fixture'}))
            stack.enter_context(patch.object(dashboard,'tmux_alive',return_value=True))
            stack.enter_context(patch.object(dashboard,'SessionSecrets',return_value=self.service))
            app = dashboard.create_app(Path(self.temp.name), token='fixture-auth', ttyd_enabled=False, remote_nodes_enabled=False)
            client = stack.enter_context(TestClient(app,base_url='https://testserver'))
            auth = {'Authorization':'Bearer fixture-auth'}
            base = '/api/sessions/a/secret-requests'
            self.assertEqual(client.get(base).status_code,401)
            row = client.post(base,json=self.spec,headers=auth).json()['request']
            self.assertEqual(client.get('/api/secret-requests',headers=auth).headers['cache-control'],'no-store')
            url = base+'/'+row['id']+'/approve'
            value = {'source':'input','value':'fixture-value','save':True,'save_scope':'shared','remember_approval':True}
            self.assertEqual(client.post(url,json=value,headers=auth).status_code,403)
            headers = {**auth,'Origin':'https://testserver','X-Siling-User-Intent':'approve-secret'}
            self.assertEqual(client.post(url,json=value,headers={**headers,'Origin':'https://evil.test'}).status_code,403)
            response = client.post(url,json=value,headers=headers)
            self.assertEqual(response.status_code,200,response.text)
            self.finish(row)
            self.assertTrue(self.service.list('a')[0]['approval_remembered'])
            revoke_url = base+'/'+row['id']+'/revoke-approval'
            self.assertEqual(client.post(revoke_url,json={},headers=auth).status_code,403)
            self.assertEqual(client.post(revoke_url,json={'remember':True},headers=headers).status_code,409)
            self.assertEqual(client.post(revoke_url,json={},headers=headers).status_code,200)
            self.assertFalse(self.service.list('a')[0]['approval_remembered'])
            forget_url = base+'/'+row['id']+'/forget'
            forget_body = {'saved':True,'scope':'shared'}
            self.assertEqual(client.post(forget_url,json=forget_body,headers=auth).status_code,403)
            self.assertEqual(client.post(forget_url,json=forget_body,headers=headers).status_code,200)
            self.assertEqual(MemoryStore.entries, {})
            self.assertEqual(client.post(url,json=value,headers=headers).status_code,409)
            response = client.post(base,content=b'{broken fixture-private',headers=auth)
            self.assertNotIn('fixture-private',response.text)
            self.assertEqual(response.status_code,400)
            insecure = stack.enter_context(TestClient(app,base_url='http://testserver'))
            self.assertEqual(insecure.get('/api/secret-requests',headers=auth).status_code,403)
            lookup.return_value = None
            self.assertEqual(client.get(base,headers=auth).status_code,404)
            self.assertEqual(self.service.values,{})

    def test_cli_request_sends_no_value_and_prints_status_only(self):
        args = argparse.Namespace(run_id='a', dashboard_url='', secret_action='request', name='TEST_KEY',
                                  cwd=self.temp.name, command=['--','/usr/bin/true'],reason='test',timeout=60)
        response = MagicMock()
        response.__enter__.return_value.read.return_value = json.dumps({'request':{'id':'a'*32,'state':'pending','value':'unexpected-private'}}).encode()
        with patch.object(cli,'_dashboard_api_base',return_value='http://127.0.0.1:7860'), patch.object(cli,'dashboard_token',return_value=''), patch.object(cli,'build_opener') as build, patch('sys.stdout',new_callable=io.StringIO) as output:
            build.return_value.open.return_value = response
            cli.cmd_secret_request(args)
            request = build.return_value.open.call_args.args[0]
            self.assertNotIn('value',json.loads(request.data))
            self.assertNotIn('unexpected-private',output.getvalue())
            self.assertEqual(json.loads(request.data)['argv'], ['/usr/bin/true'])

    def test_idle_lifecycle_reaps_ended_session_and_pending_expiry(self):
        now = [1000]
        service = SessionSecrets(store=MemoryStore, clock=lambda:now[0], alive=lambda _:False)
        self.addCleanup(service.close)
        service.request('a', self.spec)
        now[0] += 901
        self.assertEqual(service.list(), [])
        service.request('a', self.spec)
        service.start()
        for _ in range(65):
            if not service.list(): break
            time.sleep(.1)
        self.assertEqual(service.list(), [])

    def test_remote_command_requests_never_forward_to_wrong_host(self):
        import httpx
        from unittest.mock import AsyncMock
        from agent_orchestrator.remote_nodes import RemoteNodeRegistry, RemoteNodeSettings, qualify_run_id
        from urllib.parse import quote
        with ExitStack() as stack:
            registry = RemoteNodeRegistry([RemoteNodeSettings(id='fixture-node',label='Fixture',url='https://node.invalid',token='fixture-auth')])
            stack.enter_context(patch.object(dashboard,'RemoteNodeRegistry',return_value=registry))
            stack.enter_context(patch.object(registry,'start'))
            stack.enter_context(patch.object(registry,'stop'))
            upstream = stack.enter_context(patch.object(httpx.AsyncClient,'request',new_callable=AsyncMock))
            app = dashboard.create_app(Path(self.temp.name),token='fixture-auth',ttyd_enabled=False)
            client = stack.enter_context(TestClient(app,base_url='https://testserver'))
            run_id = quote(qualify_run_id('fixture-node','fixture'),safe='')
            response = client.post('/api/sessions/'+run_id+'/secret-requests',json=self.spec,headers={'Authorization':'Bearer fixture-auth'})
            self.assertEqual(response.status_code,409)
            upstream.assert_not_awaited()
