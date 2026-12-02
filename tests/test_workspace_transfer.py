"""Workspace transfer uses isolated homes and never launches an agent."""
import json
import io
import os
from pathlib import Path
import tempfile
import unittest
from unittest.mock import patch
import subprocess
import zipfile

from fastapi import FastAPI
from fastapi.testclient import TestClient

from agent_orchestrator import pane_groups, workspace_transfer as transfer
from agent_orchestrator.workspace_transfer_api import install


class WorkspaceTransferTests(unittest.TestCase):
    def setUp(self):
        self.temp = tempfile.TemporaryDirectory()
        self.addCleanup(self.temp.cleanup)
        self.root = Path(self.temp.name).resolve()
        self.home = self.root / 'old-home'
        self.new_home = self.root / 'new-home'
        self.outputs = self.home / 'SiLing' / 'outputs'
        self.target = self.new_home / 'SiLing' / 'outputs'
        self.outputs.mkdir(parents=True)
        self.new_home.mkdir()
        self.bundle = self.root / 'workspace.zip'
        self.project = self.home / 'code' / 'project'
        self.project.mkdir(parents=True)
        self.run = self.outputs / 'session-1'
        self.run.mkdir()
        self.write(self.run / 'session.json', dict(name='task', agent='claude', cwd=str(self.project),
                   tmux_session='must-not-attach', resume_id='native-id', label='Archived session',
                   model='model', panel_state='p1', linked_folders=[{'path': str(self.project)}],
                   token='never-transfer', env={'PRIVATE':'never-transfer'}))
        (self.run / 'logs').mkdir()
        (self.run / 'logs' / 'task.log').write_text('historical terminal output\n')
        (self.run / '.perm_gate_stream.log').write_text('private runtime state')
        self.archives = {'version':1,'revision':2,'entries':{
            'session-1::task':{'archived':True,'revision':1,'archived_at':100},
            'deleted::task':{'archived':True,'revision':2,'archived_at':90,'deleted':True}}}
        self.write(self.outputs / '.session-archives.json', self.archives)
        row = dict(run_id='session-1::task', agent='claude', resume_id='native-id')
        run_key, native_key = pane_groups._keys(row)
        self.groups = {'version':1, 'groups':{'g':{'id':'g','name':'Archived group','color':'teal','color2':'#a477ef'}},
                       'members':{run_key:'g',native_key:'g'}}
        self.write(self.outputs / '.pane-groups.json', self.groups)
        self.snapshot = {'schema_version':3,'layout':'cols-2','slots':['session-1::task'],
                         'sessions':[dict(source_run_id='session-1::task',agent='claude',resume_id='native-id',
                                          cwd=str(self.project),kind='run',slot=0)]}
        self.write(self.outputs / '.active_sessions_snapshot.json', self.snapshot)
        slug = str(self.project).replace('/', '-')
        self.transcript = self.home / '.claude' / 'projects' / slug / 'native-id.jsonl'
        self.transcript.parent.mkdir(parents=True)
        self.transcript.write_text(json.dumps({'sessionId':'native-id','cwd':str(self.project),'type':'user'})+'\n')
        (self.home / '.claude' / '.credentials.json').write_text('private authentication')

    def write(self, path, data):
        path.parent.mkdir(parents=True, exist_ok=True)
        path.write_text(json.dumps(data))

    def export(self):
        return transfer.export_bundle(self.outputs, self.bundle, home=self.home)

    def import_(self, **kwargs):
        return transfer.import_bundle(self.bundle, self.target, home=self.new_home, **kwargs)

    def rewrite(self, mutate):
        with zipfile.ZipFile(self.bundle) as archive:
            entries = {i.filename: archive.read(i) for i in archive.infolist()}
        mutate(entries)
        with zipfile.ZipFile(self.bundle, 'w') as archive:
            for name, content in entries.items():
                archive.writestr(name, content)

    def test_archived_history_groups_snapshot_and_native_transcripts_round_trip(self):
        manifest = self.export()
        self.assertFalse(any('credentials' in row['path'] or 'perm_gate' in row['path'] for row in manifest['files']))
        preview = self.import_()
        self.assertEqual(preview['archived'], 1)
        self.assertEqual(preview['deleted'], 1)
        self.assertFalse(self.target.exists(), 'Preview must not write target state')
        with patch('subprocess.run', side_effect=AssertionError('must not launch anything')):
            result = self.import_(apply=True, use_snapshot=True)
        self.assertTrue(result['ok'])
        data = json.loads((self.target / 'session-1' / 'session.json').read_text())
        self.assertEqual(data['tmux_session'], '')
        self.assertNotIn('token',data); self.assertNotIn('env',data)
        self.assertEqual(data['cwd'],str(self.new_home / 'code/project'))
        self.assertEqual(data['linked_folders'][0]['path'],data['cwd'])
        self.assertEqual((self.target / 'session-1/logs/task.log').read_text(),'historical terminal output\n')
        archived = json.loads((self.target / '.session-archives.json').read_text())
        self.assertEqual(archived['entries'], self.archives['entries'])
        self.assertEqual(pane_groups.PaneGroups(self.target).view([dict(run_id='session-1::task',agent='claude',resume_id='native-id')])['members'],{'session-1::task':'g'})
        snapshot = json.loads((self.target / '.active_sessions_snapshot.json').read_text())
        self.assertEqual(snapshot['layout'],'cols-2')
        self.assertEqual(snapshot['sessions'][0]['source_run_dir'],str(self.target / 'session-1'))
        native = list((self.new_home / '.claude/projects').glob('*/*.jsonl'))
        self.assertEqual(len(native),1)
        self.assertEqual(native[0].parent.name,str(self.new_home / 'code/project').replace('/','-'))
        self.assertEqual(native[0].read_bytes(),self.transcript.read_bytes())
        self.assertEqual(self.import_(apply=True)['new_files'],0,'Reimport does not duplicate history')

    def test_group_order_colors_and_membership_survive_import_and_resume(self):
        self.groups['groups']['second'] = dict(id='second', name='Second', color='blue',
                                               color2='#ef645a', color_style='split')
        self.groups['groups']['empty'] = dict(id='empty', name='Empty', color='gray')
        row = dict(run_id='session-2::task', agent='codex', resume_id='codex-native')
        run_key, _ = pane_groups._keys(row)
        self.groups['members'][run_key] = 'second'
        self.write(self.outputs / '.pane-groups.json', self.groups)
        self.write(self.outputs / 'session-2/session.json',
                   dict(name='task', agent='codex', resume_id='codex-native', status='stopped'))
        self.export()
        self.import_(apply=True, use_snapshot=True)
        store = pane_groups.PaneGroups(self.target)
        # Inventory learns native aliases even for older run-only assignments.
        view = store.view([dict(run_id='session-1::task', agent='claude', resume_id='native-id'), row])
        self.assertEqual([g['id'] for g in view['groups']], ['g', 'second', 'empty'])
        self.assertEqual(view['groups'][1]['color2'], '#ef645a')
        self.assertEqual(view['groups'][1]['color_style'], 'split')
        self.assertEqual(view['members'], {'session-1::task': 'g', 'session-2::task': 'second'})
        resumed = store.view([dict(run_id='restored-1::task', agent='claude', resume_id='native-id'),
                              dict(run_id='restored-2::task', agent='codex', resume_id='codex-native')])
        self.assertEqual(resumed['members'], {'restored-1::task': 'g', 'restored-2::task': 'second'})

    def test_import_then_restore_route_assigns_group_before_native_capture(self):
        from agent_orchestrator import dashboard
        (self.new_home / 'code/project').mkdir(parents=True)
        self.archives['entries']['session-1::task']['archived'] = False
        self.write(self.outputs / '.session-archives.json', self.archives)
        self.export()
        self.import_(apply=True, use_snapshot=True)
        with patch.dict(os.environ, {'ORCH_ACTIVE_SNAPSHOT_AUTOSAVE': '0',
                                     'ORCH_DASHBOARD_CONFIG': str(self.root / 'missing-config.json')}), \
                patch.object(dashboard, '_schedule_native_resume_capture'), \
                patch.object(dashboard, '_discover_runs', return_value=[]), \
                patch.object(dashboard, '_native_resume_check', return_value={'status': 'ready'}), \
                patch.object(dashboard, '_copy_linked_folders_to_spawned_run', return_value={}), \
                patch.object(dashboard, '_copy_snapshot_ui_metadata_to_spawned_run', return_value={}):
            app = dashboard.create_app(self.target, token='fixture', ttyd_enabled=False, remote_nodes_enabled=False)
            with TestClient(app) as client, patch.object(dashboard.subprocess, 'run', return_value=
                    subprocess.CompletedProcess([], 0, 'Session: orch-restored-fixture\n', '')):
                response = client.post('/api/active-snapshot/restore', json={},
                                       headers={'Authorization': 'Bearer fixture'})
                self.assertEqual(response.status_code, 200, response.text)
                restored = response.json()['restored'][0]
                # No native capture or session.json is available for the new run.
                view = pane_groups.PaneGroups(self.target).view([
                    {'run_id': restored['run_id'], 'agent': 'claude'}])
                self.assertEqual(view['members'][restored['run_id']], 'g')

    def test_snapshot_is_opt_in_and_existing_snapshot_is_backed_up(self):
        self.export()
        existing = {'layout':'1','sessions':[]}
        path = self.target / '.active_sessions_snapshot.json'
        self.write(path,existing)
        self.import_(apply=True)
        self.assertEqual(json.loads(path.read_text()),existing)
        self.import_(apply=True,use_snapshot=True)
        backups = list(self.target.glob('.workspace-before-import-*.json'))
        self.assertEqual(len(backups),1)
        self.assertEqual(json.loads(backups[0].read_text()),existing)

    def test_conflict_is_previewed_and_apply_changes_nothing(self):
        self.export()
        path = self.target / 'session-1/session.json'
        self.write(path,{'label':'keep local data'})
        self.assertEqual(self.import_()['conflict_count'],1)
        with self.assertRaisesRegex(transfer.TransferError,'conflict'):
            self.import_(apply=True)
        self.assertEqual(json.loads(path.read_text()),{'label':'keep local data'})
        self.assertFalse((self.new_home / '.claude').exists())
        self.assertFalse((self.target / '.session-archives.json').exists())

    def test_extra_project_mapping_and_missing_project_preview(self):
        self.export()
        destination = self.new_home / 'different-project';destination.mkdir()
        result = self.import_(mappings=[{'from':str(self.project),'to':str(destination)}],apply=True)
        self.assertEqual(result['missing_directories'],[])
        self.assertEqual(json.loads((self.target/'session-1/session.json').read_text())['cwd'],str(destination))
        self.assertTrue((self.new_home/'.claude/projects'/str(destination).replace('/','-')/'native-id.jsonl').is_file())

    def test_full_mode_tasks_and_legacy_project_logs_are_preserved(self):
        self.export()
        full = self.outputs / 'full'
        self.write(full/'state.json',{'a':{'agent':'codex','cwd':str(self.project),'status':'completed'},
                                     'b':{'agent':'codex','cwd':str(self.project)}})
        (full/'logs').mkdir();(full/'logs/a.log').write_text('a');(full/'logs/b.log').write_text('b')
        self.archives['entries']['full::b']={'archived':True,'revision':2,'archived_at':90,'deleted':True}
        self.write(self.outputs/'.session-archives.json',self.archives)
        log=self.outputs.parent/'projects/topic/old.log';log.parent.mkdir(parents=True);log.write_text('legacy')
        self.export();self.import_(apply=True)
        state=json.loads((self.target/'full/state.json').read_text())
        self.assertEqual(set(state),{'a'});self.assertEqual(state['a']['status'],'completed')
        self.assertFalse((self.target/'full/logs/b.log').exists())
        self.assertEqual((self.target.parent/'projects/topic/old.log').read_text(),'legacy')

    def test_tampered_checksum_and_unexpected_files_are_rejected(self):
        self.export();self.rewrite(lambda entries:entries.update({'outputs/session-1/logs/task.log':b'tampered'}))
        with self.assertRaises(transfer.TransferError):self.import_(apply=True)
        self.export();self.rewrite(lambda entries:entries.update({'../../escape':b'bad'}))
        with self.assertRaises(transfer.TransferError):self.import_(apply=True)
        self.assertFalse(self.target.exists())

    def test_source_and_target_symlinks_cannot_escape(self):
        self.transcript.unlink();self.transcript.symlink_to(self.home/'.claude/.credentials.json')
        with self.assertRaisesRegex(transfer.TransferError,'Symbolic'):self.export()
        self.transcript.unlink();self.transcript.write_text('{}\n');self.export()
        (self.new_home/'.claude').symlink_to(self.home/'.claude',target_is_directory=True)
        with self.assertRaisesRegex(transfer.TransferError,'symbolic'):self.import_(apply=True)
        self.assertFalse(self.target.exists())

    def test_apply_failure_rolls_back_published_history_and_controls(self):
        self.export()
        original_replace=os.replace
        def fail_snapshot(source,target):
            if Path(target).name=='.active_sessions_snapshot.json':raise OSError('fixture disk failure')
            return original_replace(source,target)
        with patch.object(transfer.os,'replace',side_effect=fail_snapshot):
            with self.assertRaises(OSError):self.import_(apply=True,use_snapshot=True)
        self.assertFalse((self.target/'session-1/session.json').exists())
        self.assertFalse((self.target/'.pane-groups.json').exists())
        self.assertFalse(list(self.new_home.rglob('*.jsonl')))

    def test_archive_and_group_conflicts_cannot_change_local_filing(self):
        self.export()
        changed=json.loads(json.dumps(self.groups));changed['groups']['g']['name']='Keep local group'
        self.write(self.target/'.pane-groups.json',changed)
        with self.assertRaisesRegex(transfer.TransferError,'groups conflict'):self.import_(apply=True)
        self.assertEqual(json.loads((self.target/'.pane-groups.json').read_text()),changed)

    def test_unpinned_active_sessions_and_unrelated_target_groups_are_preserved(self):
        self.snapshot['sessions'][0]['slot']=None
        self.write(self.outputs/'.active_sessions_snapshot.json',self.snapshot)
        self.write(self.target/'.pane-groups.json',{'version':1,'groups':{'local':{'id':'local','name':'Keep local','color':'blue'}},'members':{}})
        self.export();self.import_(apply=True,use_snapshot=True)
        self.assertIsNone(json.loads((self.target/'.active_sessions_snapshot.json').read_text())['sessions'][0]['slot'])
        self.assertEqual(set(json.loads((self.target/'.pane-groups.json').read_text())['groups']),{'g','local'})

    def test_native_codex_and_cursor_transcripts_use_only_history_roots(self):
        codex=self.home/'.codex/sessions/2026/12/01/rollout-test.jsonl'
        cursor=self.home/'.cursor/projects/project/agent-transcripts/native/native.jsonl'
        for path in (codex,cursor):path.parent.mkdir(parents=True);path.write_text('{}\n')
        original_time=1609459200000000000
        os.utime(cursor,ns=(original_time,original_time))
        (self.home/'.codex/auth.json').write_text('credentials')
        (self.home/'.cursor/config.json').write_text('configuration')
        self.export();self.import_(apply=True)
        self.assertEqual((self.new_home/'.codex/sessions/2026/12/01/rollout-test.jsonl').read_text(),'{}\n')
        self.assertTrue((self.new_home/'.cursor/projects/project/agent-transcripts/native/native.jsonl').is_file())
        self.assertEqual((self.new_home/'.cursor/projects/project/agent-transcripts/native/native.jsonl').stat().st_mtime_ns,original_time)
        self.assertFalse((self.new_home/'.codex/auth.json').exists())
        self.assertFalse((self.new_home/'.cursor/config.json').exists())

    def test_oversize_duplicate_and_symlink_archives_are_rejected(self):
        self.export()
        with patch.object(transfer,'MAX_TOTAL',1):
            with self.assertRaises(transfer.TransferError):self.import_()
        self.export()
        # Build a ZIP symlink without touching the host filesystem.
        with zipfile.ZipFile(self.bundle,'a') as archive:
            item=zipfile.ZipInfo('native/claude/projects/p/link.jsonl')
            item.create_system=3;item.external_attr=(0o120777 << 16)
            archive.writestr(item,'/outside')
        with self.assertRaises(transfer.TransferError):self.import_(apply=True)
        self.export()
        import warnings
        with warnings.catch_warnings():
            warnings.simplefilter('ignore',UserWarning)
            with zipfile.ZipFile(self.bundle,'a') as archive:archive.writestr('manifest.json','{}')
        with self.assertRaises(transfer.TransferError):self.import_(apply=True)
        self.assertFalse(self.target.exists())

    def test_foreign_snapshot_sources_and_invalid_layouts_are_rejected(self):
        for patch in [{'layout':'cols-999999'}, {'sessions':[dict(source_run_id='outside::task',agent='claude',resume_id='native-id')]}]:
            self.write(self.outputs/'.active_sessions_snapshot.json',{**self.snapshot,**patch})
            self.export()
            with self.assertRaises(transfer.TransferError):self.import_(apply=True,use_snapshot=True)
            self.assertFalse(self.target.exists())

    def test_export_download_and_preview_binding(self):
        app=FastAPI()
        service=install(app,self.outputs,snapshot=lambda _:self.snapshot,refresh=lambda:None)
        self.addCleanup(service.close)
        headers={'Origin':'http://testserver','X-Siling-User-Intent':'workspace-transfer'}
        with TestClient(app) as client,patch.object(Path,'home',return_value=self.home):
            response=client.post('/api/workspace-transfer/export',json={'confirmation':'EXPORT'},headers=headers)
            self.assertEqual(response.status_code,200,response.text[:100])
            self.assertEqual(response.headers['cache-control'],'no-store')
            with zipfile.ZipFile(io.BytesIO(response.content)) as archive:
                self.assertEqual(json.loads(archive.read('manifest.json'))['format'],'siling-workspace')
        self.export()
        app=FastAPI();service=install(app,self.target,snapshot=lambda _: {},refresh=lambda:None)
        self.addCleanup(service.close)
        with TestClient(app) as client,patch.object(Path,'home',return_value=self.new_home):
            token=client.post('/api/workspace-transfer/preview',content=self.bundle.read_bytes(),headers=headers).json()['token']
            options={'confirmation':'IMPORT','use_snapshot':True}
            self.assertEqual(client.post(f'/api/workspace-transfer/{token}/apply',json=options,headers=headers).status_code,409)
            self.assertFalse(self.target.exists())
            self.assertEqual(client.post(f'/api/workspace-transfer/{token}/preview',json=options,headers=headers).status_code,200)
            self.assertEqual(client.post(f'/api/workspace-transfer/{token}/apply',json=options,headers=headers).status_code,200)

    def test_upload_cancel_and_explicit_same_origin_approval(self):
        self.export()
        app=FastAPI()
        refreshed=[]
        service=install(app,self.target,snapshot=lambda _: {},refresh=lambda:refreshed.append(True))
        self.addCleanup(service.close)
        headers={'Origin':'http://testserver','X-Siling-User-Intent':'workspace-transfer'}
        with TestClient(app) as client, patch.object(Path,'home',return_value=self.new_home):
            self.assertEqual(client.post('/api/workspace-transfer/preview',content=self.bundle.read_bytes()).status_code,403)
            wrong={**headers,'Origin':'http://other.invalid'}
            self.assertEqual(client.post('/api/workspace-transfer/preview',content=self.bundle.read_bytes(),headers=wrong).status_code,403)
            response=client.post('/api/workspace-transfer/preview',content=self.bundle.read_bytes(),headers=headers)
            self.assertEqual(response.status_code,200,response.text)
            token=response.json()['token']
            response=client.post(f'/api/workspace-transfer/{token}/apply',json={},headers=headers)
            self.assertEqual(response.status_code,403)
            self.assertFalse(self.target.exists())
            self.assertEqual(client.post(f'/api/workspace-transfer/{token}/cancel',headers=headers).status_code,200)
            self.assertEqual(client.post(f'/api/workspace-transfer/{token}/apply',json={'confirmation':'IMPORT'},headers=headers).status_code,410)
            self.assertEqual(refreshed,[])

    def test_upload_apply_keeps_archive_and_starts_no_sessions(self):
        self.export();app=FastAPI();refreshed=[]
        service=install(app,self.target,snapshot=lambda _: {},refresh=lambda:refreshed.append(True))
        self.addCleanup(service.close)
        headers={'Origin':'http://testserver','X-Siling-User-Intent':'workspace-transfer'}
        with TestClient(app) as client, patch.object(Path,'home',return_value=self.new_home):
            token=client.post('/api/workspace-transfer/preview',content=self.bundle.read_bytes(),headers=headers).json()['token']
            response=client.post(f'/api/workspace-transfer/{token}/apply',json={'confirmation':'IMPORT'},headers=headers)
            self.assertEqual(response.status_code,200,response.text)
            self.assertEqual(refreshed,[True]);self.assertEqual(service.pending,{})
            self.assertTrue(json.loads((self.target/'.session-archives.json').read_text())['entries']['session-1::task']['archived'])
