import { checkSessionSecrets } from './session_secrets_browser.mjs';
import { checkInlineSecrets } from './secret_inline_browser.mjs';
import { checkWorkspaceTransfer } from './workspace_transfer_browser.mjs';
import { checkSessionSleep } from './session_sleep_browser.mjs';
// Opt-in full-page browser checks. No dependencies or running Dashboard needed.
// UI_BROWSER=/path/to/chromium node tests/ui_browser.mjs [screenshot-directory]
import './pane_link_counts.mjs';
import fs from 'node:fs';
import path from 'node:path';
import os from 'node:os';
import http from 'node:http';
import { spawn, execFileSync } from 'node:child_process';
import assert from 'node:assert/strict';
import { fileURLToPath } from 'node:url';
import { checkUpdateDiagnostics } from './update_diagnostics_browser.mjs';
import { checkMobileReader } from './mobile_browser.mjs';
import { checkMobileCompose } from './mobile_compose_browser.mjs';
import { checkResources } from './resources_browser.mjs';
import { checkPanePlacement } from './pane_placement_browser.mjs';
import { checkPlainPolling } from './plain_polling_browser.mjs';
import { checkFork } from './fork_browser.mjs';
import { checkTerminalFileResources } from './terminal_file_resources_browser.mjs';
import { checkPaneCache } from './pane_cache_browser.mjs';
import { checkPaneBorders } from './pane_borders_browser.mjs';
import { checkPaneActivityBar } from './pane_activity_bar_browser.mjs';
import { checkPaneHeader } from './pane_header_browser.mjs';
import { checkPaneMenu } from './pane_menu_browser.mjs';
import { checkSidebarMenu } from './sidebar_menu_browser.mjs';
import { checkJira } from './jira_browser.mjs';
import { checkRestartAll } from './restart_all_browser.mjs';
import { checkResumeAll } from './resume_all_browser.mjs';
import { checkGroupOutlines } from './group_outlines_browser.mjs';
import { checkArrangeNames } from './arrange_names_browser.mjs';
import { checkMissingConversation } from './missing_conversation_browser.mjs';
import { checkReviews } from './reviews_browser.mjs';
import { checkProxyMode } from './proxy_mode_browser.mjs';
import { checkWorkingDirectory } from './working_directory_browser.mjs';
import { checkRename } from './rename_browser.mjs';
import { checkArchives } from './archives_browser.mjs';
import { checkGroupOrder } from './group_order_browser.mjs';
import { checkSessionOptions } from './session_options_browser.mjs';
import { checkSessionHelp } from './session_help_browser.mjs';
import { checkPaneStartup } from './pane_startup_browser.mjs';

const root = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');
const executable = process.env.UI_BROWSER;
if (!executable) throw Error('Set UI_BROWSER to a Chromium-based browser executable.');
const pause = ms => new Promise(resolve => setTimeout(resolve, ms));
const artifacts = process.argv[2] || fs.mkdtempSync(path.join(os.tmpdir(), 'siling-ui-artifacts-'));
fs.mkdirSync(artifacts, { recursive: true });
const profile = fs.mkdtempSync(path.join(os.tmpdir(), 'siling-ui-test-'));
const baseline = process.env.UI_BASELINE === '1';
const sessions = ['claude', 'codex', 'terminal', 'cursor', 'custom-agent'].map((agent, i) => ({
  run_id: `fixture-${i}`, kind: 'task', agent, task: `Task ${i + 1} — a long title for narrow panes`,
  display_name: `Task ${i + 1} — a long title for narrow panes${i === 0 ? " (resume) (resume)" : ""}`, alive: true,
  tmux_session: `fixture-${i}`, terminal_theme: 'soft-dark', panel_state: i === 0 ? 'p0' : '',
  remote: i === 4, node_id: i === 4 ? 'fixture-remote' : '', node_online: i !== 4,
}));
let plainText='',plainFailure=false,plainReads=0;
let updateHead = "b".repeat(40), updateMode = "ok", updateReply;
const updateApplies = [];
const updateVerifications = [];
let lastVerification = null;
const updateCandidate = () => ({eligible:true,branch:"agent/self-improve-fixture",head:updateHead,short_head:updateHead.slice(0,7),target_head:"a".repeat(40),ahead:1});
const requests = [];
let transferMode='ok';const transferSubmissions=[];
let sleepFailure=false, sleepCalls=0;
let holdBootRequests = false;
let bootRequestsFail = false;
const heldBootRequests = [];
let cwdMode='ok';
let pickerMode='ok', pickerReply=null;
const pickerRequests=[];
const cwdSubmissions=[];
let renameMode='ok',renameReply;
const renameSubmissions=[];
const originalNames=new Map(sessions.map(s=>[s.run_id,s.display_name]));
const mobileInputs = [];
let mobileInputMode = 'ok', mobileInputReply;
const archiveFixture = {version:1, revision:0, entries:{}};
let archiveMode = 'ok';
const archiveSubmissions = [];
let readerMode = 'ok';
let resourceMode = 'ok';
let delayedResource;
let delayedRead;
let delayTty = false;
const delayedTtys = [];
const sentPrompts = [];
const fileDiscoveries = [];
const linkJobs = new Map();
const linkSubmissions = [];
let delayLinkRun = "";
let delayedLinkReply;
const brokerOperations = new Map();
const brokerRegistrations = [];
let brokerFailure = false;
const privateSubmissions = [];
let privateMode = 'ok';
let privateReply;
let frameLoads = 0;
let forkMode='ok',forkReply;
const forkSubmissions=[];
let pendingCreation;
const creationRequests = [];
let modelMode = "ok", delayedModels;
let pendingRestart;
let pendingSwitch;
const switchRequests = [];
let sshDisconnects = 0;
let reviewMode='ok';
let missingConversationStatus='missing';
let pendingResume;
let resumeBody;
const groupFixture = {groups: [], members: {}};
let failGroupSave = false;
let systemBrowserAvailable = false;
let failBrowserOpen = false;
let versionMode = 'ok';
let versionCommit = 'a'.repeat(40);
const systemBrowserOpens = [];
const linkedFixtures = new Map();
let specKitEnabled = false;
const specKitLaunches = [];
const workflowFixtures = [];
const workflowSubmissions = [];
const artifactPreviewRequests = [];
const previewSource = '# Readable Markdown\n\nAn isolated preview fixture.';
const completeSource = previewSource + '\n' + 'Full source line\n'.repeat(18000) + 'END OF FILE';
let truncatePreview = false;
let jiraMode='ok';
let jiraConnection={enabled:false};
let jiraOAuth={state:'idle'},jiraOAuthBody={},jiraOAuthPolls=0;
const jiraConnections=[];
let bulkMode=false,bulkHold=null;const bulkBodies=[];
let sessionSecretRequests = [];
let secretApprovalReply = null;
const sessionSecretSubmissions = [];
const server = http.createServer((req, res) => {
  const url = new URL(req.url, 'http://localhost');
  requests.push({ method: req.method, path: url.pathname });
  if (holdBootRequests && ['/api/sync/status', '/api/self-update', '/api/self-update/fetch'].includes(url.pathname)) {
    heldBootRequests.push({path:url.pathname, release:(fail=false)=>{
      res.setHeader('Content-Type','application/json');
      res.writeHead(fail ? 503 : 200);
      res.end(JSON.stringify(fail ? {detail:'Fixture background check failed'} : {available:true,candidates:[updateCandidate()]}));
    }});
    return;
  }
  if (url.pathname.startsWith('/api/workspace-transfer/')) {
    let raw='';req.on('data',chunk=>raw+=chunk);req.on('end',()=>{
      assert.equal(req.headers['x-siling-user-intent'],'workspace-transfer');
      const body=url.pathname.endsWith('/preview')&&url.pathname==='/api/workspace-transfer/preview' ? null : raw ? JSON.parse(raw) : {};
      transferSubmissions.push({path:url.pathname,body});
      if(url.pathname.endsWith('/export')) {res.setHeader('Content-Type','application/zip');return res.end('fixture zip');}
      res.setHeader('Content-Type','application/json');
      if(url.pathname.endsWith('/apply')&&transferMode==='failure') {res.writeHead(409);return res.end(JSON.stringify({detail:'fixture import failed'}));}
      const preview={sessions:5,archived:3,deleted:1,native_files:7,new_files:12,conflict_count:transferMode==='conflict'?1:0,conflicts:transferMode==='conflict'?['/fixture/history.jsonl']:[],missing_directories:['/new/project'],source_home:'/old/home',target_home:'/new/home',source_outputs:'/old/outputs',target_outputs:'/new/outputs',saved_sessions:2};
      res.end(JSON.stringify(url.pathname.endsWith('/preview')?{token:'transfer-fixture',preview}:{ok:true}));
    });return;
  }
  if (url.pathname.startsWith('/api/jira/mcp')) {
    res.setHeader('Content-Type','application/json');
    if (req.method==='GET') return res.end(JSON.stringify(jiraConnection));
    assert.equal(req.headers['x-siling-jira-mcp'],'user-click');
    let raw='';req.on('data',chunk=>raw+=chunk);req.on('end',()=>{
      const body=JSON.parse(raw);
      if (url.pathname.endsWith('/local-servers')) return res.end(JSON.stringify({servers:[
        {source:'codex',config_file:'/fixture/codex/config.toml',name:'jira-fixture'},
        {source:'claude',config_file:'/fixture/.claude.json',name:'jira-fixture'}],sources:[]}));
      if (url.pathname.endsWith('/servers')) return res.end(JSON.stringify({servers:[{name:'jira-fixture'}]}));
      if(url.pathname.endsWith('/oauth-start')) {
        jiraOAuthBody=body;jiraOAuthPolls=0;
        jiraOAuth=jiraMode==='oauth-denied'?{id:'fixture-login',state:'failed',error:'oauth_denied'}:{id:'fixture-login',state:'waiting'};
        return res.end(JSON.stringify(jiraOAuth));
      }
      if(url.pathname.endsWith('/oauth-cancel')) {jiraOAuth={...jiraOAuth,state:'cancelled'};return res.end(JSON.stringify(jiraOAuth));}
      if(url.pathname.endsWith('/oauth-status')) {
        if(jiraOAuth.state==='waiting' && jiraMode!=='oauth-wait' && ++jiraOAuthPolls>=2) {
          jiraOAuth.state='connected';jiraConnection={enabled:true,...jiraOAuthBody,config_source:'custom',oauth_connected:true};
        }
        return res.end(JSON.stringify(jiraOAuth));
      }
      if (url.pathname.endsWith('/disconnect')) jiraConnection={enabled:false};
      else {
        jiraConnections.push(body);
        if(!body.base_url)return res.end(JSON.stringify({error:'jira_url_required'}));
        if(jiraMode==='native-auth')return res.end(JSON.stringify({error:'auth_required'}));
        jiraConnection={enabled:true,...body,config_source:body.config_file==='/fixture/.claude.json'?'claude':body.config_file.endsWith('config.toml')?'codex':'custom'};
      }
      res.end(JSON.stringify(jiraConnection));
    });return;
  }
  if (url.pathname.endsWith('/jira')) {
    requests[requests.length-1].search=url.search;
    res.setHeader('Content-Type','application/json');
    if(jiraMode==='error'){res.writeHead(503);res.end(JSON.stringify({detail:'Fixture unavailable'}));return;}
    res.end(JSON.stringify({items:['empty','no-keywords','empty-topic'].includes(jiraMode)?[]:[{url:'https://jira.example/browse/DEMO-12',key:'DEMO-12',title:'Ticket <img src=x>',source:jiraConnection.enabled?'mcp':'linked',state:jiraConnection.enabled?'In Progress':''}],
      ...(jiraMode==='mcp-error'?{mcp_error:'connection_failed'}:jiraMode==='changed'?{mcp_error:'config_changed'}:jiraMode==='partial'?{failed:1}:jiraMode==='pending'?{pending:3}:jiraMode==='no-keywords'?{search_skipped:'no_keywords'}:jiraMode==='empty-topic'?{search_skipped:'no_keywords',topic_error:'topic_no_keywords'}:{})}));return;
  }
  if (url.pathname.endsWith('/reviews')) {
    requests[requests.length-1].search=url.search;
    res.setHeader('Content-Type','application/json');
    if(reviewMode==='error'){res.writeHead(503);res.end(JSON.stringify({detail:'Fixture unavailable'}));return;}
    res.end(JSON.stringify({branch:'feature/demo',warning:'',history_pending:reviewMode==='history',status_pending:reviewMode==='status-partial'?3:0,status_failed:reviewMode==='status-error'?1:0,items:reviewMode==='empty'?[]:[
      {url:'https://github.com/demo/repo/pull/4',title:'Improve dashboard <img src=x>',project:'demo/repo',kind:'PR',number:4,status_error:reviewMode==='status-error'?'unavailable':'',status_checked_at:1730000000,state:reviewMode==='status-error'?'merged':reviewMode==='merged'?'merged':reviewMode==='closed'?'closed':reviewMode==='unknown'?'unknown':'open',source:'branch'},
      {url:'https://gitlab.example/team/repo/-/merge_requests/8',title:'Fix terminal layout',project:'team/repo',kind:'MR',number:8,state:'merged',source:'linked'}]}));return;
  }
  if (url.pathname === '/api/sessions/missing-native/stop') {
    res.setHeader('Content-Type','application/json');res.end(JSON.stringify({ok:true}));return;
  }
  if (bulkMode && url.pathname.endsWith('/resume-check')) {
    res.setHeader('Content-Type','application/json');res.end(JSON.stringify({status:url.pathname.includes('bulk-missing')?'missing':'ready',reason:'Fixture conversation missing'}));return;
  }
  if (url.pathname.endsWith('/resume-check')) {
    res.setHeader('Content-Type','application/json');res.end(JSON.stringify({status:missingConversationStatus,reason:'Fixture storage unavailable'}));return;
  }
  if (req.method==='POST' && url.pathname.endsWith('/label')) {
    res.setHeader('Content-Type','application/json');
    let raw='';req.on('data',chunk=>raw+=chunk);req.on('end',()=>{
      const body=JSON.parse(raw);renameSubmissions.push(body);
      if(renameMode==='error'){res.writeHead(503);res.end(JSON.stringify({detail:'Fixture rename failure'}));return;}
      const reply=()=>{const session=sessions.find(s=>s.run_id===decodeURIComponent(url.pathname.split('/')[3]));session.label=body.label.trim();session.display_name=session.label||originalNames.get(session.run_id);res.end(JSON.stringify({ok:true,label:session.label}));};
      if(renameMode==='delay'){renameReply=reply;return;}reply();
    });return;
  }
  if (url.pathname === '/api/directories/pick') {
    let raw='';req.on('data',c=>raw+=c);req.on('end',()=>{
      pickerRequests.push({body:JSON.parse(raw),intent:req.headers['x-siling-directory-pick']});
      res.setHeader('Content-Type','application/json');
      const send=()=>res.end(JSON.stringify({ok:true,cancelled:pickerMode==='cancel',path:pickerMode==='cancel'?null:'/fixture/picked folder'}));
      if(pickerMode==='error'){res.writeHead(503);res.end('{}');return;}
      if(pickerMode==='delay'){pickerReply=send;return;}
      send();
    });return;
  }
  if (url.pathname.endsWith('/proxy-mode')) {
    res.setHeader('Content-Type','application/json');
    const row=sessions.find(s=>s.run_id===decodeURIComponent(url.pathname.split('/')[3]));
    if(req.method==='GET'){res.end(JSON.stringify({mode:row.proxy_mode||'local',proxy_delivery_status:row.proxy_delivery_status||'',available:{devin:true,'cmux-cloud':false}}));return;}
    let raw='';req.on('data',c=>raw+=c);req.on('end',()=>{
      const body=JSON.parse(raw);row.proxy_mode=body.mode;row.proxy_delivery_status='queued';
      res.end(JSON.stringify({ok:true,proxy_mode:body.mode,proxy_mode_applied:row.proxy_mode_applied||'local',proxy_delivery_status:row.proxy_delivery_status}));
    });return;
  }
  if (url.pathname.endsWith('/working-directory')) {
    res.setHeader('Content-Type','application/json');
    let raw='';req.on('data',chunk=>raw+=chunk);req.on('end',()=>{
      const body=JSON.parse(raw);cwdSubmissions.push(body);
      if(cwdMode==='error'){res.writeHead(400);res.end(JSON.stringify({detail:'Directory unavailable'}));return;}
      const session=sessions.find(s=>s.run_id===decodeURIComponent(url.pathname.split('/')[3]));
      session.launch_cwd=body.cwd;res.end(JSON.stringify({ok:true,launch_cwd:body.cwd}));
    });return;
  }
  if (url.pathname.startsWith('/api/self-update')) {
    res.setHeader('Content-Type','application/json');
    if (bootRequestsFail) {res.writeHead(503);res.end(JSON.stringify({detail:'Fixture background check failed'}));return;}
    if (url.pathname.endsWith('/verify')) {
      const candidate = updateCandidate();
      let raw='';req.on('data',chunk=>raw+=chunk);req.on('end',()=>{
        const body=JSON.parse(raw);updateVerifications.push(body);
        const reply = () => {lastVerification = {...candidate,candidate_head:candidate.head,verification_mode:body.full?'full_local':'ci_and_local',ok:updateMode !== 'failed',output:updateMode === 'failed' ? 'Fixture tests failed\nDiagnostic <img src=x> detail' : 'Tests passed'};res.end(JSON.stringify({...lastVerification,...(lastVerification.ok ? {verification_token:'fixture-'+candidate.head,expires_in_seconds:600} : {})}));};
        if (updateMode === 'delay') {updateReply=reply;return;}
        reply();
      });return;
    }
    if (url.pathname.endsWith('/apply')) {
      let raw='';req.on('data',c=>raw+=c);req.on('end',()=>{updateApplies.push(JSON.parse(raw));res.end('{"ok":true}');});return;
    }
    return res.end(JSON.stringify({available:true,candidates:[updateCandidate()],last_verification:lastVerification}));
  }
  if (url.pathname.endsWith('/input')) {
    res.setHeader('Content-Type','application/json');
    let raw='';req.on('data',chunk=>raw+=chunk);req.on('end',()=>{
      mobileInputs.push({path:url.pathname,body:JSON.parse(raw)});
      if (mobileInputMode==='delay') {mobileInputReply=()=>res.end(JSON.stringify({ok:true,delivery:'accepted'}));return;}
      if (mobileInputMode==='auth') {res.writeHead(401);return res.end('{}');}
      if (mobileInputMode==='error') {res.writeHead(502);return res.end('{}');}
      res.end(JSON.stringify({ok:true,delivery:'accepted'}));
    });return;
  }
  if (url.pathname.startsWith('/api/session-archives/') && req.method === 'DELETE') {
    res.setHeader('Content-Type', 'application/json');
    let raw='';req.on('data',chunk=>raw+=chunk);req.on('end',()=>{
      const data=JSON.parse(raw),id=decodeURIComponent(url.pathname.slice('/api/session-archives/'.length));
      if(archiveMode==='delete-error'){res.writeHead(409);return res.end(JSON.stringify({detail:'Run folder is shared with another session; nothing was deleted'}));}
      const previous=archiveFixture.entries[id];
      if(!data.confirm || !previous?.archived || previous.revision!==data.expected_revision || sessions.find(s=>s.run_id===id)?.alive){res.writeHead(409);return res.end('{}');}
      archiveFixture.entries[id]={...previous,deleted:true,revision:previous.revision+1};archiveFixture.revision++;
      if(archiveMode==='delete-lost'){res.writeHead(503);return res.end('{}');}
      res.end(JSON.stringify({ok:true,run_id:id,session_archives:archiveFixture}));
    });return;
  }
  if (url.pathname === '/api/session-archives') {
    res.setHeader('Content-Type', 'application/json');
    let raw=''; req.on('data', chunk=>raw+=chunk); req.on('end', ()=>{
      const data=JSON.parse(raw); archiveSubmissions.push(data);
      if (archiveMode==='error') {res.writeHead(503); return res.end('{}');}
      const previous=archiveFixture.entries[data.run_id];
      if (data.expected_revision!==(previous?.revision || 0)) {res.writeHead(409); return res.end('{}');}
      archiveFixture.entries[data.run_id]={archived:data.archived, revision:(previous?.revision || 0)+1, archived_at:data.archived?Date.now()/1000:0};
      archiveFixture.revision++;
      if (archiveMode==='lost') {res.writeHead(503); return res.end('{}');}
      res.end(JSON.stringify({ok:true,session_archives:archiveFixture}));
    }); return;
  }
  if (url.pathname === '/api/secret-requests') {
    res.setHeader('Content-Type','application/json');
    return res.end(JSON.stringify({requests:sessionSecretRequests}));
  }
  if (url.pathname.includes('/secret-requests/')) {
    res.setHeader('Content-Type','application/json');
    let raw='';req.on('data',c=>raw+=c);req.on('end',()=>{
      const body=JSON.parse(raw),id=url.pathname.split('/').at(-2),action=url.pathname.split('/').at(-1);
      sessionSecretSubmissions.push({body,action,intent:req.headers['x-siling-user-intent']});
      const row=sessionSecretRequests.find(r=>r.id===id);
      const reply=()=>{
        if(action==='revoke-approval') row.approval_remembered=false;
        else {row.state=action==='approve'?'running':'cancelled';row.approval_remembered=!!body.remember_approval;}
        res.end(JSON.stringify({request:row}));
      };
      if(action==='approve' && secretApprovalReply) {secretApprovalReply(res,reply);return;}
      reply();
    });return;
  }
  if (url.pathname === '/api/resources') {
    res.setHeader('Content-Type', 'application/json');
    if (resourceMode === 'error') {res.writeHead(503); return res.end('{}');}
    if (resourceMode === 'unauthorized') {res.writeHead(401); return res.end('{}');}
    if (resourceMode === 'delay') {delayedResource = () => res.end('{}'); return;}
    if (['dependency_missing','dependency_unavailable'].includes(resourceMode)) {
      return res.end(JSON.stringify({schema_version:1, enabled:true, host:'fixture-host', scope:'dashboard_host',
        metrics:Object.fromEntries(['cpu','memory','swap','outputs_disk','projects_disk'].map(key=>[key,
          {value:null,observed_at:null,age_s:null,status:'unavailable',source:'psutil',error:resourceMode}]))}));
    }
    const metric = value => ({value, observed_at:Date.now()/1000, age_s:0,
      status:resourceMode === 'disabled' ? 'disabled' : 'fresh', source:'psutil', error:''});
    return res.end(JSON.stringify({schema_version:1, enabled:resourceMode !== 'disabled',
      host:'fixture-host <literal>', scope:'dashboard_host', interval_s:5, max_age_s:15,
      metrics:{cpu:resourceMode === 'warming_up'
          ? {value:null, observed_at:null, age_s:null, status:'unknown', error:'warming_up', source:'psutil'}
          : metric({percent:resourceMode === 'zero' ? 0 : 37.5,logical_cpus:8}),
        memory:metric({total_bytes:8589934592,available_bytes:2147483648}),
        swap:metric({total_bytes:1073741824,used_bytes:0}),
        outputs_disk:metric({total_bytes:100000000000,free_bytes:50000000000}),
        projects_disk:resourceMode === 'healthy' ? metric({total_bytes:100000000000,free_bytes:50000000000})
          : {value:null,observed_at:null,age_s:null,status:resourceMode==='path_missing'?'unavailable':'unknown',error:resourceMode==='path_missing'?'path_missing':'unavailable',source:'psutil'}}}));
  }
  if (url.pathname.endsWith('/read')) {
    res.setHeader('Content-Type','application/json');
    if (readerMode === 'delay') {readerMode='ok';delayedRead=()=>res.end(JSON.stringify({ok:true,text:'WRONG LATE SESSION',source:'tmux'}));return;}
    if (readerMode === 'error') {res.writeHead(502);return res.end(JSON.stringify({detail:'fixture offline'}));}
    if (readerMode === 'legacy') return res.end(JSON.stringify({ok:true,text:'legacy snapshot',source:'log'}));
    if (readerMode === 'empty') return res.end(JSON.stringify({ok:true,text:'',source:'tmux',observed_at:1791220000,truncated:false}));
    return res.end(JSON.stringify({ok:true,text:'<literal> snapshot\n',source:'tmux',observed_at:1791220000,content_updated_at:null,truncated:true}));
  }
  if (url.pathname === '/fixture-web-page') {res.setHeader('Content-Type','text/html');return res.end('<!doctype html><title>Isolated web pane</title><p>Web pane fixture</p>');}
  if (url.pathname.startsWith('/fixture-tty/')) {
    frameLoads++;
    res.setHeader('Content-Type', 'text/html');
    return res.end('<!doctype html><body style="background:#151b24;color:#d9e2ef;font:14px monospace"><pre>Isolated terminal fixture\nNo live session or credentials loaded.</pre><textarea aria-label="Terminal input"></textarea></body>');
  }
  if (url.pathname.endsWith('/ssh-control')) {
    res.setHeader('Content-Type','application/json');
    if(req.method==='GET') return res.end(JSON.stringify({token:'fixture-foreground'}));
    let raw='';req.on('data',chunk=>raw+=chunk);req.on('end',()=>{
      assert.equal(JSON.parse(raw).token,'fixture-foreground');sshDisconnects++;
      res.end(JSON.stringify({ok:true,status:'disconnect_requested'}));
    });return;
  }
  if (url.pathname.endsWith('/switch-type')) {
    res.setHeader('Content-Type','application/json');
    let raw='';req.on('data',chunk=>raw+=chunk);req.on('end',()=>{
      switchRequests.push(JSON.parse(raw));pendingSwitch=res;
    });return;
  }
  if (url.pathname.startsWith('/api/plugins')) res.setHeader('Content-Type','application/json');
  if (url.pathname === '/api/plugins') return res.end(JSON.stringify({plugins:[{id:'spec-kit', enabled:specKitEnabled}]}));
  if (url.pathname.startsWith('/api/plugins/spec-kit/')) {
    let raw=''; req.on('data', part=>raw+=part); req.on('end',()=>{
      const body=JSON.parse(raw);
      if(url.pathname.endsWith('/configure')) {specKitEnabled=body.enabled;return res.end(JSON.stringify({enabled:specKitEnabled}));}
      if(!specKitEnabled) {res.writeHead(400);return res.end(JSON.stringify({detail:'Enable Spec Kit first'}));}
      if(url.pathname.endsWith('/prepare')) {
        if(!body.cwd.startsWith('/')) {res.writeHead(400);return res.end(JSON.stringify({detail:'Choose an absolute local project directory'}));}
        return res.end(JSON.stringify({preview_id:'fixture-preview', delegation:{prompt:'Fixture Spec Kit stage: '+body.stage+'\n'+body.request},project:{specify_cli:null,stages:{plan:'.agents/skills/speckit-plan/SKILL.md'}}}));
      }
      specKitLaunches.push(body);
      return res.end(JSON.stringify({run_id:'fixture-spec-kit'}));
    });return;
  }
  if (url.pathname.startsWith('/api/workflows')) {
    res.setHeader('Content-Type','application/json');
    if(req.method==='GET') return res.end(JSON.stringify({workflows:workflowFixtures}));
    assert.equal(req.headers['content-type'],'application/json');
    let text='';req.on('data',chunk=>text+=chunk);req.on('end',()=>{
      const body=JSON.parse(text || '{}');
      if(url.pathname.endsWith('/validate')) return res.end(JSON.stringify({ok:true,spec:body}));
      if(url.pathname==='/api/workflows') {
        workflowSubmissions.push(body);
        const run={id:'workflow-fixture',name:body.spec.name,status:'running',nodes:{approval:{spec:{depends_on:[]},status:'awaiting_approval',run_id:'',outputs:[]}}};
        workflowFixtures.push(run);return res.end(JSON.stringify(run));
      }
      const run=workflowFixtures[0];run.status='succeeded';run.nodes.approval.status='succeeded';res.end(JSON.stringify(run));
    });return;
  }
  if(url.pathname.includes('/artifacts/')) {
    let text='';req.on('data',chunk=>text+=chunk);req.on('end',()=>{
      const folder=linkedFixtures.get(url.pathname.split('/')[3])[0];
      folder.artifact.purpose=JSON.parse(text).purpose;
      res.setHeader('Content-Type','application/json');res.end(JSON.stringify({ok:true,artifact:folder.artifact}));
    });return;
  }
  if (url.pathname.endsWith('/file-context')) {
    const reply=()=>{res.setHeader('Content-Type','application/json');res.end(JSON.stringify({configured:true,current:{id:'fixture-context',host:'fixture-ssh',cwd:'/remote/work'},settings:{mode:'auto',auto_discover:true},contexts:[{id:'fixture-context',host:'fixture-ssh',cwd:'/remote/work'}]}));};
    if(req.method==='PUT') {req.resume();req.on('end',reply);} else reply();
    return;
  }
  if (url.pathname.startsWith('/api/sessions/') && url.pathname.includes('/secret-operations')) {
    const scope=url.pathname.split('/')[3];res.setHeader('Content-Type','application/json');
    if(req.method==='GET') {res.end(JSON.stringify({operations:brokerOperations.get(scope)||[]}));return;}
    if(req.method==='DELETE') {brokerOperations.set(scope,[]);res.end('{"ok":true}');return;}
    let body='';req.on('data',chunk=>body+=chunk);req.on('end',()=>{
      const input=JSON.parse(body);brokerRegistrations.push({scope,...input});
      if(brokerFailure) {res.writeHead(400);res.end(JSON.stringify({detail:input.value}));return;}
      const {value,...metadata}=input;metadata.expires_at=Date.now()/1000+input.ttl;
      brokerOperations.set(scope,[metadata]);res.end(JSON.stringify({operation:metadata}));
    });return;
  }
  if (url.pathname.endsWith('/fork')) {
    let body='';req.on('data',chunk=>body+=chunk);req.on('end',()=>{
      const input=JSON.parse(body);forkSubmissions.push(input);
      if(forkMode==='failure'){res.writeHead(503);res.end(JSON.stringify({detail:'Fixture retry'}));return;}
      const reply=()=>{
        if(!sessions.some(s=>s.run_id==='fixture-fork'))sessions.push({...sessions.find(s=>s.run_id==='fixture-1'),run_id:'fixture-fork',display_name:'Forked sample',resume_id:'independent-native-id'});
        res.setHeader('Content-Type','application/json');res.end(JSON.stringify({ok:true,run_id:'fixture-fork'}));
      };
      if(forkMode==='delay')forkReply=reply;else reply();
    });return;
  }
  if (url.pathname.endsWith('/secret-config')) {
    let body='';req.on('data',chunk=>body+=chunk);req.on('end',()=>{
      privateSubmissions.push({path:url.pathname,...JSON.parse(body)});
      const reply=()=>{
        res.setHeader('Content-Type','application/json');
        res.writeHead(privateMode==='unauthorized'?401:privateMode==='failure'?502:200);
        res.end(JSON.stringify(privateMode==='ok'||privateMode==='delay'?{ok:true}:{detail:body}));
      };
      if(privateMode==='delay') privateReply=reply;else reply();
    });return;
  }
  if (url.pathname.includes('/link-jobs')) {
    res.setHeader('Content-Type','application/json');
    const source=url.pathname.split('/')[3];
    if(url.pathname.endsWith('/cancel')) {const job=linkJobs.get(source);job.status='cancelled';res.end(JSON.stringify(job));return;}
    if(req.method==='GET') {
      const payload={jobs:linkJobs.has(source)?[linkJobs.get(source)]:[]};
      if(source===delayLinkRun) {delayLinkRun='';delayedLinkReply=()=>res.end(JSON.stringify(payload));return;}
      res.end(JSON.stringify(payload));return;
    }
    let body='';req.on('data',chunk=>body+=chunk);req.on('end',()=>{
      const input=JSON.parse(body);linkSubmissions.push({source,...input});
      const job={id:'fixture-job',run_id:source,status:'running',context:{host:'fixture-ssh',cwd:'/remote/work'},files:[],errors:[],error:''};
      linkJobs.set(source,job);res.end(JSON.stringify(job));
    });return;
  }
  if (url.pathname.endsWith('/discover-files')) {
    let body='';req.on('data',chunk=>body+=chunk);req.on('end',()=>{
      const data=JSON.parse(body);fileDiscoveries.push(data);assert.equal(data.context_id,'fixture-context');assert.equal(data.text,'reports/test.md');
      res.setHeader('Content-Type','application/json');res.end(JSON.stringify({files:[{source_path:'/remote/work/reports/test.md',folder:{path:'/fixture/report.md'}}],errors:[]}));
    });return;
  }
  if (url.pathname.endsWith('/folders') || url.pathname.endsWith('/ssh-file')) {
    const id = url.pathname.split('/')[3];
    res.setHeader('Content-Type','application/json');
    if (req.method === 'POST') {
      let body=''; req.on('data',chunk=>body+=chunk); req.on('end',()=>{
        const value=JSON.parse(body);
        if (url.pathname.endsWith("/ssh-file")) { assert.equal(value.host,"fixture-ssh"); assert.equal(value.path,"/remote/artifact.png"); value.path="/fixture/ssh-preview.png"; }
        const folder={path:value.path,label:value.label,type:'file',exists:true,allowed:true,
          entries:[{rel:'',name:'artifact.png',type:'file',previewable:true}],loaded_dirs:['']};
        linkedFixtures.set(id,[folder]);res.end(JSON.stringify({ok:true,folder}));
      });
      return;
    }
    return res.end(JSON.stringify({folders:linkedFixtures.get(id)||[]}));
  }
  if (url.pathname.endsWith('/folders/file/raw')) {
    if (url.searchParams.get('folder') === '/fixture/copy-source.html') {
      res.setHeader('Content-Type','text/html');
      return res.end('<!doctype html>\n<h1>Copy source</h1>\n');
    }
    if (url.searchParams.get('folder') === '/fixture/report.md') {
      res.setHeader('Content-Type','text/plain');
      return res.end(completeSource);
    }
    res.setHeader('Content-Type','image/png');
    return res.end(Buffer.from('iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAQAAAC1HAwCAAAAC0lEQVR42mP8/x8AAwMCAO+jRZkAAAAASUVORK5CYII=','base64'));
  }
  if (url.pathname.endsWith('/folders/file')) {
    artifactPreviewRequests.push(url.searchParams.get('folder'));
    if (process.env.UI_PREVIEW_COPY_ONLY === '1') {
      res.setHeader('Content-Type','application/json');
      return res.end(JSON.stringify({ok:true,kind:'text',name:'argocd-application-intelligent-pm.yaml',path:url.searchParams.get('folder'),content:'apiVersion: argoproj.io/v1alpha1\nkind: Application\nspec:\n  project: default\n',truncated:false}));
    }
    res.setHeader('Content-Type','application/json');
    return res.end(JSON.stringify({ok:true,kind:'markdown',name:'report.md',path:'/fixture/report.md',content:previewSource,truncated:truncatePreview}));
  }
  if (url.pathname.endsWith('/pane')) {
    if(url.pathname.includes('/fixture-plain-perf/')){plainReads++;res.setHeader('Content-Type','text/plain');if(plainFailure){res.writeHead(503);return res.end('fixture unavailable');}return res.end(plainText);}
    res.setHeader('Content-Type', 'text/plain');
    return res.end(Array.from({length: 300}, (_, i) => `history-${i} <literal>`).join('\n'));
  }
  if (url.pathname.startsWith('/api/')) {
    res.setHeader('Content-Type', 'application/json');
    if (url.pathname === '/api/version') {
      if (versionMode === 'timeout') return;
      if (versionMode === 'error') { res.writeHead(503); return res.end('{}'); }
      return res.end(JSON.stringify(versionMode === 'unknown'
        ? {version:'0.3.0+unknown',commit:null,dirty:null}
        : {version:'0.3.0+g'+versionCommit.slice(0,12),commit:versionCommit,dirty:false}));
    }
    if (url.pathname === '/api/browser/open') {
      let body='';req.on('data',chunk=>body+=chunk);req.on('end',()=>{
        assert.equal(req.headers['x-siling-browser-open'],'user-click');
        systemBrowserOpens.push(JSON.parse(body).url);
        if(failBrowserOpen) res.writeHead(503);
        res.end(JSON.stringify(failBrowserOpen?{detail:'Fixture system open failed'}:{ok:true}));
      });
      return;
    }
    if (url.pathname === '/api/pane-groups') {
      let body = '';
      req.on('data', chunk => { body += chunk; });
      req.on('end', () => {
        if (failGroupSave) { res.writeHead(503); res.end(JSON.stringify({detail:'Fixture save failed'})); return; }
        const edit = JSON.parse(body);
        if (edit.action === 'create') groupFixture.groups.push({id:'project-fixture', name:edit.name, color:edit.color, color2:edit.color2, ...(edit.color_style?{color_style:edit.color_style}:{}), ...(typeof edit.jira_enabled==='boolean'?{jira_enabled:edit.jira_enabled}:{})});
        if (edit.action === 'update') Object.assign(groupFixture.groups.find(g => g.id === edit.group_id), {name:edit.name, color:edit.color, color2:edit.color2, ...(edit.color_style?{color_style:edit.color_style}:{}), ...(typeof edit.jira_enabled==='boolean'?{jira_enabled:edit.jira_enabled}:{})});
        if (edit.action === 'reorder') {const moved=groupFixture.groups.find(g=>g.id===edit.group_id);groupFixture.groups=groupFixture.groups.filter(g=>g.id!==edit.group_id);const index=edit.before_id?groupFixture.groups.findIndex(g=>g.id===edit.before_id):groupFixture.groups.length;groupFixture.groups.splice(index,0,moved);}
        if (edit.action === 'assign') for (const id of edit.run_ids) groupFixture.members[id] = edit.group_id;
        if (edit.action === 'delete') {
          groupFixture.groups = groupFixture.groups.filter(g => g.id !== edit.group_id);
          for (const id of Object.keys(groupFixture.members)) if (groupFixture.members[id] === edit.group_id) groupFixture.members[id] = '';
        }
        res.end(JSON.stringify({ok:true}));
      });
      return;
    }
    if (url.pathname.endsWith('/send')) {
      let body='';req.on('data',chunk=>body+=chunk);req.on('end',()=>{
        sentPrompts.push({path:url.pathname,...JSON.parse(body)});res.end(JSON.stringify({ok:true}));
      });return;
    }
    if (bulkMode && url.pathname === '/api/resume') {
      let raw='';req.on('data',c=>raw+=c);req.on('end',()=>{
        const body=JSON.parse(raw);bulkBodies.push(body);
        const reply=()=>{
          if(body.run_id==='bulk-fail'){res.writeHead(503);res.end(JSON.stringify({detail:'Fixture resume failure'}));return;}
          const old=sessions.find(s=>s.run_id===body.run_id),id=body.run_id+'-resumed';
          sessions.push({...old,run_id:id,alive:true});res.end(JSON.stringify({ok:true,run_id:id}));
        };
        if(body.run_id==='bulk-first'){bulkHold=reply;return;}reply();
      });return;
    }
    if (url.pathname.endsWith('/sleep')) {
      sleepCalls++;
      if(sleepFailure){res.writeHead(409);res.end(JSON.stringify({detail:'Still working'}));return;}
      const row=sessions.find(s=>s.run_id===decodeURIComponent(url.pathname.split('/')[3]));
      Object.assign(row,{alive:false,status:'sleeping',busy:false});
      res.end(JSON.stringify({ok:true,status:'sleeping',resume:{id:row.resume_id}}));return;
    }
    if (url.pathname === '/api/resume') {
      let body='';req.on('data',c=>body+=c);req.on('end',()=>{resumeBody=JSON.parse(body);pendingResume=res;});return;
    }
    if (url.pathname === '/api/create') {let body='';req.on('data',c=>body+=c);req.on('end',()=>{creationRequests.push(JSON.parse(body));pendingCreation=res;});return;}
    if (url.pathname === '/api/models') {
      const payload={models:[{id:url.searchParams.get('agent')+'-live',label:'Live model <sample>'}],error:''};
      if(modelMode==='delay') {delayedModels=()=>res.end(JSON.stringify(payload));return;}
      if(modelMode==='fail') {res.writeHead(503);res.end(JSON.stringify({detail:'Fixture catalog failure'}));return;}
      res.end(JSON.stringify(payload));return;
    }
    if (url.pathname.endsWith('/restart')) {
      if (process.env.UI_RESTART_ALL_ONLY === '1') {
        const id=decodeURIComponent(url.pathname.split('/')[3]);bulkBodies.push({run_id:id});
        const reply=()=>{
          if(id==='bulk-fail'){res.end(JSON.stringify({ok:false,reason:'Fixture restart failure'}));return;}
          const old=sessions.find(s=>s.run_id===id);old.alive=false;
          const next={...old,run_id:id+'-restarted',alive:true};sessions.push(next);res.end(JSON.stringify({ok:true,run_id:next.run_id}));
        };
        if(id==='bulk-first'){bulkHold=reply;return;}reply();return;
      }
      pendingRestart = res; return;
    }
    let value = { ok: true };
    if (url.pathname === '/api/config') value = { projects_browser_url: '/fixture-tty/browser-default', remote_nodes: [], system_browser_available: systemBrowserAvailable, directory_picker_available:true };
    if (url.pathname === '/api/health') value = { ttyd: true };
    if (url.pathname === '/api/sessions') value = { sessions, snapshot: { ready: true }, pane_groups: groupFixture,
      session_archives:archiveMode==='metadata-error' ? {error:'fixture unavailable'} : archiveFixture };
    if (url.pathname === '/api/host') value = { best_url: 'https://dashboard.example/?token=fixture-secret' };
    if (url.pathname.endsWith('/tty')) value = { ok: true, selection_copy: url.pathname.includes('/fixture-1/') ? undefined : true, url: '/fixture-tty/' + url.pathname.split('/')[3] };
    if (url.pathname.endsWith('/tty') && delayTty) {delayedTtys.push(()=>res.end(JSON.stringify(value)));return;}
    return res.end(JSON.stringify(value));
  }
  const relative = url.pathname === '/' ? 'static/index.html' : url.pathname.slice(1);
  if (baseline && relative === 'static/index.html') {
    res.setHeader('Content-Type', 'text/html');
    return res.end(execFileSync('git', ['show', '5de0bdb:static/index.html'], { cwd: root }));
  }
  const target = path.resolve(root, relative);
  if (!target.startsWith(root + path.sep) || !fs.existsSync(target) || !fs.statSync(target).isFile()) {
    res.writeHead(404); return res.end();
  }
  res.setHeader('Content-Type', target.endsWith('.svg') ? 'image/svg+xml' : target.endsWith('.css') ? 'text/css' : target.endsWith('.js') ? 'text/javascript' : 'text/html');
  res.end(fs.readFileSync(target));
});
await new Promise(resolve => server.listen(0, '127.0.0.1', resolve));
let browser, ws;
const errors = [];
try {
  browser = spawn(executable, ['--headless=new', '--disable-gpu', '--no-first-run', '--disable-extensions', '--remote-debugging-port=0', `--user-data-dir=${profile}`, 'about:blank'], { stdio: 'ignore' });
  const activePort = path.join(profile, 'DevToolsActivePort');
  // Chrome can create the file before writing its port. Wait for the contents,
  // otherwise an empty port becomes localhost:80 on a busy test host.
  let debugPort = '';
  for (let i = 0; i < 100; i++) {
    debugPort = fs.existsSync(activePort) ? fs.readFileSync(activePort, 'utf8').split('\n')[0] : '';
    if (/^[1-9][0-9]*$/.test(debugPort)) break;
    await pause(100);
  }
  assert.match(debugPort, /^[1-9][0-9]*$/, 'Chrome exposes a debug port');
  const targets = await (await fetch(`http://127.0.0.1:${debugPort}/json`)).json();
  ws = new WebSocket(targets.find(t => t.type === 'page' && t.url === 'about:blank').webSocketDebuggerUrl);
  await new Promise(resolve => ws.addEventListener('open', resolve, { once: true }));
  const pending = new Map();
  let serial = 0;
  ws.addEventListener('message', event => {
    const message = JSON.parse(event.data);
    if (message.method === 'Runtime.exceptionThrown') errors.push(message.params.exceptionDetails);
    const item = pending.get(message.id);
    if (!item) return;
    pending.delete(message.id); clearTimeout(item.timeout);
    message.error ? item.reject(Error(JSON.stringify(message.error))) : item.resolve(message.result);
  });
  const cdp = (method, params = {}) => new Promise((resolve, reject) => {
    const id = ++serial;
    const timeout = setTimeout(() => { pending.delete(id); reject(Error(`CDP timed out: ${method} ${(params.expression || '').slice(0, 180)}`)); }, 12000);
    pending.set(id, { resolve, reject, timeout }); ws.send(JSON.stringify({ id, method, params }));
  });
  const evaluate = async expression => {
    const result = await cdp('Runtime.evaluate', { expression, returnByValue: true, awaitPromise: true, timeout: 8000 });
    if (result.exceptionDetails) throw Error(JSON.stringify(result.exceptionDetails));
    return result.result.value;
  };
  const viewport = async (width, height) => {
    await cdp('Emulation.setDeviceMetricsOverride', { width, height, deviceScaleFactor: 1, mobile: false });
    await pause(150);
  };
  const waitFor = async expression => {
    for (let i=0; i<100; i++) { if (await evaluate(expression)) return; await pause(100); }
    assert.fail('Timed out: ' + expression);
  };
  const screenshot = async name => {
    const shot = await cdp('Page.captureScreenshot', { format: 'png' });
    fs.writeFileSync(path.join(artifacts, name + '.png'), Buffer.from(shot.data, 'base64'));
  };
  const clickIcon = async selector => {
    const point = await evaluate(`(()=>{const r=document.querySelector(${JSON.stringify(selector)}+' svg').getBoundingClientRect();return {x:r.x+r.width/2,y:r.y+r.height/2}})()`);
    await cdp('Input.dispatchMouseEvent', { type: 'mousePressed', ...point, button: 'left', clickCount: 1 });
    await cdp('Input.dispatchMouseEvent', { type: 'mouseReleased', ...point, button: 'left', clickCount: 1 });
  };
  await cdp('Page.enable'); await cdp('Runtime.enable');
  await viewport(baseline ? 1280 : 390, 800);
  if (!baseline) sessions[0].panel_state='blocked';
  await cdp('Page.addScriptToEvaluateOnNewDocument', { source: `if(!localStorage.getItem('orch_layout')){localStorage.setItem('orch_layout','cols-2x2');localStorage.setItem('orch_slots',JSON.stringify(['fixture-0','fixture-1','fixture-2','fixture-3']));localStorage.setItem('siling_appearance_v1',JSON.stringify({language:'en',theme:'dark'}));}` });
  const startupCheck=()=>checkPaneStartup({evaluate,waitFor,cdp,viewport,pause,screenshot,
    url:`http://127.0.0.1:${server.address().port}/`, requests, frameLoads:()=>frameLoads,
    hold:()=>{heldBootRequests.length=0;holdBootRequests=true;bootRequestsFail=false;}, held:heldBootRequests,
    release:fail=>{holdBootRequests=false;bootRequestsFail=fail;heldBootRequests.splice(0).forEach(item=>item.release(fail));},
  });
  if (!baseline && !Object.entries(process.env).some(([key,value])=>/^UI_.*_ONLY$/.test(key)&&value==='1')) {
    await startupCheck();
    // The startup scenarios own their navigations and update verification.
    // Begin the general suite with its original clean mobile-boot fixture.
    requests.length=0;frameLoads=0;lastVerification=null;
    await viewport(390,800);
  }
  await cdp('Page.navigate', { url: `http://127.0.0.1:${server.address().port}/` });
  const renameCheck=()=>checkRename({evaluate,waitFor,viewport,screenshot,cdp,mode:value=>{renameMode=value;},submissions:renameSubmissions,release:()=>{renameReply();renameReply=null;},pending:()=>!!renameReply});
  const forkCheck=()=>{
    // The archive suite can permanently delete fixture-2. Fork owns a separate
    // filler so its full-grid precondition never depends on deleted history.
    if(!sessions.some(s=>s.run_id==='fork-filler'))sessions.push({run_id:'fork-filler',kind:'run',agent:'terminal',alive:true,display_name:'Fork filler'});
    return checkFork({evaluate,waitFor,cdp,viewport,screenshot,mode:value=>{forkMode=value;},submissions:forkSubmissions,release:()=>forkReply()});
  };
  const plainCheck=()=>checkPlainPolling({evaluate,waitFor,cdp,viewport,pause,
    configure:text=>{plainText=text;plainFailure=false;if(!sessions.some(s=>s.run_id==='fixture-plain-perf'))sessions.push({run_id:'fixture-plain-perf',kind:'task',agent:'terminal',display_name:'Large ended log',alive:false});},
    text:value=>{plainText=value;},failure:value=>{plainFailure=value;},reads:()=>plainReads});
  const placementCheck=()=>checkPanePlacement({evaluate,waitFor,cdp,viewport,pause,configure:rows=>{forkMode="ok";sessions.push(...rows);}});
  const proxyCheck=()=>checkProxyMode({evaluate,waitFor,cdp,viewport,screenshot,requests,delivery:state=>{const row=sessions.find(s=>s.run_id==='proxy-fixture');row.proxy_delivery_status=state;if(state==='sent')row.proxy_mode_applied=row.proxy_mode;},configure:()=>{sessions.push({run_id:'proxy-fixture',kind:'run',agent:'claude',alive:true,resume_id:'proxy-native',display_name:'Proxy fixture',cwd:'/fixture'});}});
  const cwdCheck=()=>checkWorkingDirectory({evaluate,waitFor,cdp,viewport,screenshot,submissions:cwdSubmissions,requests,
    picker:{requests:pickerRequests,mode:value=>{pickerMode=value;},release:()=>{pickerReply();pickerReply=null;}},
    mode:value=>{cwdMode=value;},configure:()=>{sessions.push({run_id:'cwd-agent',kind:'run',agent:'claude',alive:true,resume_id:'cwd-native',cwd:'/original',display_name:'Directory fixture'},{run_id:'cwd-terminal',kind:'run',agent:'terminal',alive:true,cwd:'/original',display_name:'Shell fixture'});}});
  const arrangeNamesCheck=()=>checkArrangeNames({evaluate,waitFor,cdp,viewport,screenshot,configure:rows=>{
    sessions.push(...rows);groupFixture.groups=[{id:'arr-b',name:'B',color:'blue'},{id:'arr-a',name:'A',color:'teal'}];
    groupFixture.members=Object.fromEntries(rows.filter(r=>r.group).map(r=>[r.run_id,r.group]));
  }});
  const sidebarMenuCheck=()=>checkSidebarMenu({evaluate,waitFor,cdp,viewport,screenshot,configure:()=>{
    sessions.push(...[0,1,2].map(i=>({run_id:'side-'+i,kind:'run',agent:'claude',resume_id:'side-native-'+i,alive:true,display_name:'Sidebar '+i,cwd:'/fixture'})));
  }});
  const missingConversationCheck=()=>checkMissingConversation({evaluate,waitFor,cdp,viewport,pause,requests,
    mode:value=>{missingConversationStatus=value;},
    configure:()=>{pendingResume=undefined;resumeBody=undefined;sessions.push({run_id:'missing-native',kind:'run',agent:'claude',alive:true,agent_exited:true,resume_id:'reserved-id',display_name:'Missing conversation'});},
    pending:()=>pendingResume ? resumeBody : null,
    finish:()=>{sessions.push({run_id:'new-native',kind:'run',agent:'claude',alive:true,resume_id:'fresh-id',display_name:'Missing conversation'});pendingResume.end(JSON.stringify({ok:true,run_id:'new-native',started_new_conversation:true}));pendingResume=undefined;}
  });
  const reviewsCheck=()=>checkReviews({evaluate,waitFor,cdp,viewport,screenshot,pause,requests,mode:value=>{reviewMode=value;},configure:()=>{
    systemBrowserAvailable=false;failBrowserOpen=false;reviewMode='ok';
    sessions.push({run_id:'reviews-agent',kind:'run',agent:'claude',alive:true,display_name:'Dashboard review'}, {run_id:'reviews-shell',kind:'run',agent:'terminal',alive:true,display_name:'Shell review'});
  }});
  const outlinesCheck=()=>checkGroupOutlines({evaluate,waitFor,cdp,viewport,screenshot,groups:groupFixture,configure:rows=>{
    sessions.push(...rows);groupFixture.groups=[{id:'outline-a',name:'Group A',color:'teal'},{id:'outline-b',name:'Group B',color:'purple'}];
    groupFixture.members=Object.fromEntries(rows.filter(r=>r.group).map(r=>[r.run_id,r.group]));
  }});
  const bulkCheck=()=>checkResumeAll({evaluate,waitFor,cdp,viewport,screenshot,pause,bodies:bulkBodies,
    configure:rows=>{bulkMode=true;archiveMode='ok';sessions.splice(0,sessions.length,...rows);archiveFixture.entries={'bulk-archived':{archived:true}};},
    ready:()=>!!bulkHold,release:()=>{bulkHold();bulkHold=null;},
    activate:id=>{sessions.find(s=>s.run_id===id).alive=true;}
  });
  const jiraCheck=()=>checkJira({evaluate,waitFor,cdp,viewport,screenshot,requests,pause,connections:jiraConnections,mode:value=>{jiraMode=value;},configure:()=>{
    systemBrowserAvailable=false;failBrowserOpen=false;archiveMode='ok';bulkMode=false;
    sessions.splice(0,sessions.length,...['jira-on','jira-off'].map(run_id=>({run_id,kind:'run',agent:'terminal',alive:true,display_name:run_id})));
    groupFixture.groups=[{id:'jira-group',name:'Jira group',color:'teal'},{id:'other-group',name:'Other',color:'blue'}];
    groupFixture.members={'jira-on':'jira-group','jira-off':'other-group'};
  }});
  if (process.env.UI_WORKSPACE_TRANSFER_ONLY === '1') {
    await checkWorkspaceTransfer({evaluate,waitFor,viewport,cdp,screenshot,submissions:transferSubmissions,mode:value=>{transferMode=value;}});
    assert.deepEqual(errors, [], 'No workspace transfer browser errors');
  } else if (process.env.UI_SESSION_SECRETS_ONLY === '1') {
    await checkSessionSecrets({evaluate,waitFor,viewport,cdp,screenshot,configure:rows=>{sessionSecretRequests=rows;},approvalReply:fn=>{secretApprovalReply=fn;},submissions:sessionSecretSubmissions,sentPrompts,frameCount:()=>frameLoads});
    assert.deepEqual(errors, [], 'No session secret browser errors');
  } else if (process.env.UI_SECRET_INLINE_ONLY === '1') {
    await checkInlineSecrets({evaluate,waitFor,viewport,cdp,screenshot,privateSubmissions,brokerRegistrations,sentPrompts,frameCount:()=>frameLoads});
    assert.deepEqual(errors, [], 'No inline secret browser errors');
  } else if (process.env.UI_PREVIEW_COPY_ONLY === '1') {
    await viewport(1000,800);
    await evaluate(`localStorage.setItem('orch_layout','1');localStorage.setItem('orch_slots',JSON.stringify(['fixture-0']))`);
    await cdp('Page.reload');
    await waitFor(`!!document.querySelector('[data-run-id="fixture-0"] .btn-folders')`);
    linkedFixtures.set('fixture-0', [{path:'/fixture/argocd-application-intelligent-pm.yaml',type:'file',exists:true,allowed:true,
      entries:[{rel:'',name:'argocd-application-intelligent-pm.yaml',type:'file',kind:'text',previewable:true}],loaded_dirs:['']}]);
    await evaluate(`document.querySelector('[data-run-id="fixture-0"] .btn-folders').click()`);
    await waitFor(`!document.querySelector('#folder-copy-all').disabled`);
    await screenshot('yaml-copy-wide');
    for (const width of [1000,800,640,390]) {
      await viewport(width,800);
      await screenshot('yaml-copy-'+width);
      const box=await evaluate(`(()=>{const b=document.querySelector('#folder-copy-all'),r=b.getBoundingClientRect();return {left:r.left,right:r.right,hit:document.elementFromPoint(r.x+r.width/2,r.y+r.height/2)?.closest('#folder-copy-all')===b};})()`);
      assert.ok(box.left>=0 && box.right<=width && box.hit, 'Copy all remains visible and clickable at '+width+': '+JSON.stringify(box));
    }
    await evaluate(`Object.defineProperty(navigator,'clipboard',{configurable:true,value:{write:async items=>{window.copiedFile=await(await items[0].getType('text/plain')).text()},writeText:async text=>{window.copiedFile=text}}});document.querySelector('#folder-copy-all').click()`);
    await waitFor(`window.copiedFile!==undefined`);
    assert.equal(await evaluate('window.copiedFile'),'apiVersion: argoproj.io/v1alpha1\nkind: Application\nspec:\n  project: default\n','YAML copy preserves indentation and complete source');
    await viewport(1000,800);
    await evaluate(`document.querySelector('#folder-modal-close').click()`);
    linkedFixtures.set('fixture-0', [{path:'/fixture/copy-source.html',type:'file',exists:true,allowed:true,
      entries:[{rel:'',name:'copy-source.html',type:'file',kind:'text',previewable:true}],loaded_dirs:['']}]);
    await evaluate(`document.querySelector('[data-run-id="fixture-0"] .btn-folders').click()`);
    await waitFor(`!!document.querySelector('#folder-modal-preview iframe') && !document.querySelector('#folder-copy-all').disabled`);
    await evaluate(`window.copiedFile=undefined;document.querySelector('#folder-copy-all').click()`);
    await waitFor(`window.copiedFile!==undefined`);
    assert.equal(await evaluate('window.copiedFile'),'<!doctype html>\n<h1>Copy source</h1>\n','HTML copies source rather than rendered text');
    assert.deepEqual(errors, [], 'No uncaught preview errors');
    console.log('PASS: Copy all stays visible at desktop and narrow widths, YAML indentation preserved, HTML source copied');
  } else if (process.env.UI_BOOT_ONLY === '1') {
    await startupCheck();
    assert.deepEqual(errors, [], 'No uncaught startup errors');
  } else if (process.env.UI_UPDATE_ONLY === '1') {
    await checkUpdateDiagnostics({evaluate,waitFor,cdp,viewport,screenshot,mode:value=>{updateMode=value;},applies:updateApplies});
  } else if (process.env.UI_PANE_BORDERS_ONLY === '1') {
    let revision=0;
    await checkPaneBorders({evaluate,waitFor,cdp,viewport,screenshot,configure:patch=>{
      const row=sessions[0];
      for(const key of ['native_activity','mission_control','status','panel_state','busy','background_active','activity_sustained_active','remote','agent_exited']) delete row[key];
      Object.assign(row,{alive:true,display_name:'Border fixture '+(++revision)},patch);
      return row.display_name;
    }});
    assert.deepEqual(errors, [], 'No uncaught pane border errors');
  } else if (process.env.UI_ACTIVITY_BAR_ONLY === '1') {
    await checkPaneActivityBar({evaluate,waitFor,cdp,viewport,screenshot,configure:(state,color)=>{
      groupFixture.groups=[{id:'activity-group',name:'Activity group',color,color2:'#a477ef',color_style:'split'}];
      groupFixture.members={'fixture-0':'activity-group','fixture-1':'activity-group'};
      sessions[0].native_activity={state,updated_at:Date.now()/1000};
    }});
    assert.deepEqual(errors, [], 'No uncaught activity bar errors');
  } else if (process.env.UI_SLEEP_ONLY === '1') {
    await checkSessionSleep({evaluate,waitFor,cdp,viewport,pause,screenshot,requests,
      configure:()=>{sessions[1].resume_id='sleep-native';},fail:value=>{sleepFailure=value;},count:()=>sleepCalls,
      pending:()=>pendingResume&&resumeBody,
      finish:()=>{sessions.push({...sessions[1],run_id:'sleep-resumed',alive:true,status:'running'});pendingResume.end(JSON.stringify({ok:true,run_id:'sleep-resumed'}));pendingResume=null;},
    });
    assert.deepEqual(errors, [], 'No uncaught sleep errors');
  } else if (process.env.UI_PANE_CACHE_ONLY === '1') {
    await checkPaneCache({evaluate,waitFor,cdp,viewport,pause});
    await checkTerminalFileResources({evaluate});
    assert.deepEqual(errors, [], 'No uncaught cache errors');
  } else if (process.env.UI_PANE_HEADER_ONLY === '1') {
    await checkPaneHeader({evaluate,waitFor,cdp,viewport,screenshot});
    assert.deepEqual(errors, [], 'No uncaught pane header errors');
  } else if (process.env.UI_JIRA_ONLY === '1') {
    await jiraCheck();assert.deepEqual(errors, [], 'No uncaught Jira errors');
  } else if (process.env.UI_RESTART_ALL_ONLY === '1') {
    await checkRestartAll({evaluate,waitFor,cdp,viewport,pause,bodies:bulkBodies,
      configure:rows=>{archiveMode='ok';sessions.splice(0,sessions.length,...rows);archiveFixture.entries={'bulk-archived':{archived:true}};},
      ready:()=>!!bulkHold,release:()=>{bulkHold();bulkHold=null;},
      stop:id=>{sessions.find(s=>s.run_id===id).alive=false;}});
    assert.deepEqual(errors, [], 'No uncaught bulk restart errors');
  } else if (process.env.UI_RESUME_ALL_ONLY === '1') {
    await bulkCheck();
    assert.deepEqual(errors, [], 'No uncaught bulk recovery errors');
  } else if (process.env.UI_GROUP_OUTLINES_ONLY === '1') {
    await outlinesCheck();
    assert.deepEqual(errors, [], 'No uncaught group outline errors');
  } else if (process.env.UI_REVIEWS_ONLY === '1') {
    await reviewsCheck();
    assert.deepEqual(errors, [], 'No uncaught review errors');
  } else if (process.env.UI_MISSING_CONVERSATION_ONLY === '1') {
    await missingConversationCheck();
    assert.deepEqual(errors, [], 'No uncaught recovery errors');
  } else if (process.env.UI_SIDEBAR_MENU_ONLY === '1') {
    await sidebarMenuCheck();
    assert.deepEqual(errors, [], 'No uncaught sidebar menu errors');
  } else if (process.env.UI_ARRANGE_NAMES_ONLY === '1') {
    await arrangeNamesCheck();
    assert.deepEqual(errors, [], 'No uncaught arrange errors');
  } else if (process.env.UI_PROXY_ONLY === '1') {
    await proxyCheck();
    assert.deepEqual(errors, [], 'No uncaught proxy mode errors');
  } else if (process.env.UI_CWD_ONLY === '1') {
    await cwdCheck();
    assert.deepEqual(errors, [], 'No uncaught directory errors');
  } else if (process.env.UI_PLACEMENT_ONLY === '1') {
    await placementCheck();
    assert.deepEqual(errors, [], 'No uncaught placement errors');
  } else if (process.env.UI_PLAIN_ONLY === '1') {
    await plainCheck();
    assert.deepEqual(errors, [], 'No uncaught plain log errors');
  } else if (process.env.UI_FORK_ONLY === '1') {
    await waitFor(`!!document.querySelector('#grid')`);
    await forkCheck();
    assert.deepEqual(errors, [], 'No uncaught fork errors');
  } else if (process.env.UI_PANE_MENU_ONLY === '1') {
    await viewport(1280,800);
    await waitFor(`document.querySelectorAll('.pane iframe').length===4`);
    await checkPaneMenu({evaluate,waitFor,cdp,viewport,screenshot});
    assert.deepEqual(errors, [], 'No uncaught pane menu errors');
  } else if (process.env.UI_RENAME_ONLY === '1') {
    await viewport(1280,800);
    await waitFor(`document.querySelectorAll('.pane iframe').length===4`);
    await renameCheck();
    assert.deepEqual(errors, [], 'No uncaught rename errors');
    console.log('PASS: rename-only browser checks');
  } else if (process.env.UI_SESSION_HELP_ONLY === '1') {
    await checkSessionHelp({evaluate,waitFor,viewport,cdp,screenshot,pause,requests});
    assert.deepEqual(errors, [], 'No uncaught session help errors');
    console.log(JSON.stringify({result:'PASS',suite:'session-help',screenshots:artifacts}));
  } else if (process.env.UI_SESSION_OPTIONS_ONLY === '1') {
    await checkSessionOptions({evaluate,waitFor,cdp,viewport,screenshot,pause,requests,groups:groupFixture,creations:creationRequests,mode:v=>{modelMode=v;},reply:()=>delayedModels,finish:()=>{pendingCreation.end(JSON.stringify({ok:true,run_id:'fixture-options-created'}));pendingCreation=undefined;}});
    assert.deepEqual(errors, [], 'No uncaught session options errors');
    console.log(JSON.stringify({result:'PASS',suite:'session-options',screenshots:artifacts}));
  } else if (process.env.UI_GROUP_ORDER_ONLY === '1') {
    await checkGroupOrder({evaluate,waitFor,cdp,viewport,screenshot,pause,requests,
      groups:groupFixture,frameLoads:()=>frameLoads,fail:value=>{failGroupSave=value;}});
    assert.deepEqual(errors, [], 'No uncaught group order browser errors');
    console.log(JSON.stringify({result:'PASS',suite:'group-order',screenshots:artifacts}));
  } else if (process.env.UI_MOBILE_COMPOSE_ONLY === '1') {
    await checkMobileCompose({evaluate,waitFor,viewport,screenshot,pause,cdp,requests,inputs:mobileInputs,sessions,
      mode:value=>{mobileInputMode=value;},delayed:()=>mobileInputReply,release:()=>{mobileInputReply?.();mobileInputReply=null;}});
    assert.deepEqual(errors, [], 'No uncaught mobile composer errors');
    console.log(JSON.stringify({result:'PASS',suite:'mobile-compose',screenshots:artifacts}));
  } else if (process.env.UI_ARCHIVES_ONLY === '1') {
    await waitFor(`!!document.querySelector('#btn-session-archives')`);
    await checkArchives({evaluate, waitFor, viewport, screenshot, pause, cdp, requests,
      mode:value=>{archiveMode=value;}, view:archiveFixture, submissions:archiveSubmissions, sessions, groups:groupFixture});
    assert.deepEqual(errors, [], 'No uncaught archive browser errors');
    console.log(JSON.stringify({result:'PASS',suite:'archives',screenshots:artifacts}));
  } else {
  if (!baseline) {
    await checkMobileReader({evaluate,viewport,waitFor,screenshot,requests,pause,
      mode:value=>{readerMode=value;}, delayed:()=>!!delayedRead, release:()=>{delayedRead?.();delayedRead=null;}});
    await checkMobileCompose({evaluate,waitFor,viewport,screenshot,pause,cdp,requests,inputs:mobileInputs,sessions,
      mode:value=>{mobileInputMode=value;},delayed:()=>mobileInputReply,release:()=>{mobileInputReply?.();mobileInputReply=null;}});
    sessions[0].panel_state='p0';
    await viewport(1280,800);
    await cdp('Page.reload');
  }
  for (let i = 0; i < 80; i++) {
    if (await evaluate(`document.querySelectorAll('.pane iframe').length === 4`)) break;
    await pause(100);
  }
  assert.equal(await evaluate(`document.querySelectorAll('.pane iframe').length`), 4, JSON.stringify(errors));
  assert.equal(await evaluate(`document.querySelectorAll('.new-browser-pane').length`), 0, 'Native browser panes are desktop-only');
  console.log('Dashboard booted with four isolated terminal frames');

  if (!baseline) assert.match(await evaluate(`document.querySelector('#conn-status').textContent`), /^Alive 5 · Ended 0 · Total 5 · /);
  if (!baseline) {
    const groupFrames = frameLoads;
    const oldSlots = await evaluate(`localStorage.getItem('orch_slots')`);
    await waitFor(`Array.from(document.querySelectorAll('.pane iframe')).every(f=>f.contentDocument?.querySelector('textarea'))`);
    const newlineResults = await evaluate(`(()=>{
      return ['fixture-0','fixture-1','fixture-2','fixture-3'].map(id=>{
        const frame=document.querySelector('[data-run-id="'+id+'"] iframe');
        const input=frame.contentDocument.querySelector('textarea');
        input.classList.add('xterm-helper-textarea');
        const sent=[];frame.contentWindow.term={input:(data,user)=>sent.push([data,user])};
        const press=extra=>input.dispatchEvent(new frame.contentWindow.KeyboardEvent('keydown',
          {key:'Enter',shiftKey:true,bubbles:true,cancelable:true,...extra}));
        const native=press({});
        const ordinary=press({shiftKey:false});
        const composing=press({isComposing:true});
        delete frame.contentWindow.term;
        return {id,sent,native,ordinary,composing};
      });
    })()`);
    assert.deepEqual(newlineResults, [
      {id:'fixture-0',sent:[['\n',true]],native:false,ordinary:true,composing:true},
      {id:'fixture-1',sent:[['\x1b[200~\n\x1b[201~',true]],native:false,ordinary:true,composing:true},
      {id:'fixture-2',sent:[],native:true,ordinary:true,composing:true},
      {id:'fixture-3',sent:[['\n',true]],native:false,ordinary:true,composing:true},
    ], 'Dashboard installs agent-specific newline routing inside each iframe');
    console.log('PASS: iframe Shift+Enter routing, native Enter, IME and plain Terminal behavior');
    const deviceUrl='https://example.invalid/device?state=unchanged&code=fixture';
    assert.equal(await evaluate(`(()=>{const original=window.open;const opened=[];window.open=url=>opened.push(url);try {
      silingOpenWebUrl(${JSON.stringify(deviceUrl)},document.querySelector('.pane iframe').contentWindow);
      return opened[0];
    }finally{window.open=original;}})()`),deviceUrl,'Remote capability opens on the viewing device');
    assert.equal(systemBrowserOpens.length,0,'Remote/phone view never calls host opener');
    await evaluate(`document.querySelector('[data-run-id="fixture-0"] .pane-input textarea').value='group draft';document.querySelector('#btn-pane-groups').click();document.querySelector('#group-name').value='Project <A>';document.querySelector('#group-name').dispatchEvent(new Event('input'))`);
    assert.equal(await evaluate(`document.querySelectorAll('#group-palette [data-color]').length`),12);
    await evaluate(`document.querySelector('#group-palette [data-color="#edb84d"]').click()`);
    assert.equal(await evaluate(`document.querySelector('#group-color').value`),'#edb84d');
    assert.equal(await evaluate(`document.querySelector('#group-palette [data-color="#edb84d"]').getAttribute('aria-pressed')`),'true');
    await evaluate(`document.querySelector('#group-color').value='#12abef';document.querySelector('#group-color').dispatchEvent(new Event('input'))`);
    assert.equal(await evaluate(`document.querySelector('#group-hex').value`),'#12abef');
    await evaluate(`document.querySelector('#group-hex').value='#GGGGGG';document.querySelector('#group-hex').dispatchEvent(new Event('input'));document.querySelector('#group-save').click()`);
    assert.equal(groupFixture.groups.length,0,'Invalid hex is blocked before any write');
    await evaluate(`document.querySelector('#group-hex').value='#12AbEf';document.querySelector('#group-hex').dispatchEvent(new Event('input'))`);
    assert.equal(await evaluate(`getComputedStyle(document.querySelector('#group-preview .group-dot')).backgroundColor`),'rgb(18, 171, 239)');
    assert.equal(await evaluate(`document.querySelector('#group-preview span').textContent`),'Project <A>','Preview escapes names');
    assert.equal(await evaluate(`document.querySelector('#group-duotone').checked`),false,'Existing single-color default');
    await evaluate(`document.querySelector('#group-duotone').click();document.querySelector('#group-hex2').value='#badbad!';document.querySelector('#group-hex2').dispatchEvent(new Event('input'));document.querySelector('#group-save').click()`);
    assert.equal(groupFixture.groups.length,0,'Invalid second color never writes');
    await evaluate(`document.querySelector('#group-color2').value='#ef645a';document.querySelector('#group-color2').dispatchEvent(new Event('input'))`);
    assert.equal(await evaluate(`document.querySelector('#group-hex2').value`),'#ef645a');
    assert.ok(await evaluate(`getComputedStyle(document.querySelector('#group-preview .group-dot')).backgroundImage.includes('239') && getComputedStyle(document.querySelector('#group-preview .group-dot')).backgroundImage.includes('100, 90')`),'Preview contains both colors');

    await screenshot('project-groups-color-preview');
    await evaluate(`document.querySelector('#group-save').click()`);
    await waitFor(`document.querySelector('[data-group-filter="project-fixture"]') !== null`);
    assert.equal(groupFixture.groups[0].color,'#12abef');
    assert.equal(groupFixture.groups[0].color2,'#ef645a');
    assert.ok(await evaluate(`getComputedStyle(document.querySelector('[data-group-filter="project-fixture"]')).backgroundImage.includes('100, 90')`),'Tab strip uses the second color');
    assert.equal(await evaluate(`getComputedStyle(document.querySelector('[data-edit-group="project-fixture"] .group-dot')).backgroundColor`),'rgb(18, 171, 239)');
    await evaluate(`document.querySelector('.group-assignment summary').focus()`);
    await cdp('Input.dispatchKeyEvent',{type:'keyDown',key:'Enter',code:'Enter',windowsVirtualKeyCode:13,text:'\r'});
    await cdp('Input.dispatchKeyEvent',{type:'keyUp',key:'Enter',code:'Enter',windowsVirtualKeyCode:13});
    assert.equal(await evaluate(`document.querySelector('.group-assignment').open`),true);
    await evaluate(`document.querySelector('#group-select-all').click()`);
    assert.equal(await evaluate(`document.querySelectorAll('#group-session-list input:checked').length`),sessions.filter(s=>s.alive).length);
    await evaluate(`document.querySelector('#group-select-none').click()`);
    assert.equal(await evaluate(`document.querySelector('#group-assign').disabled`),true);
    await evaluate(`document.querySelector('#group-session-list input[value="fixture-0"]').click();document.querySelector('#group-session-list input[value="fixture-1"]').click();document.querySelector('#group-target').value='project-fixture';document.querySelector('#group-target').dispatchEvent(new Event('change'));document.querySelector('#group-assign').click()`);
    await waitFor(`document.querySelector('[data-run-id="fixture-0"] .pane-group-badge').textContent==='Project <A>'`);
    await evaluate(`document.querySelector('#pane-groups-dialog').close();document.querySelector('[data-group-filter="project-fixture"]').click()`);
    assert.ok(await evaluate(`getComputedStyle(document.querySelector('[data-group-filter="project-fixture"]')).backgroundImage.includes('100, 90')`),'Selected tab retains both colors');
    assert.ok(await evaluate(`getComputedStyle(document.querySelector('[data-run-id="fixture-0"] .pane-group-badge')).borderImageSource.includes('100, 90')`),'Pane badge uses the second color');
    assert.equal(await evaluate(`document.querySelectorAll('#grid .pane-card.group-hidden').length`), 2);
    assert.equal(await evaluate(`document.querySelector('[data-run-id="fixture-2"]').inert`), true);
    assert.equal(await evaluate(`document.querySelector('[data-run-id="fixture-0"] .pane-input textarea').value`), 'group draft');
    assert.equal(await evaluate(`localStorage.getItem('orch_slots')`), oldSlots);
    assert.equal(frameLoads, groupFrames, 'Filtering never reloads a terminal iframe');
    assert.ok(await evaluate(`(()=>{const bar=document.querySelector('#pane-group-bar').getBoundingClientRect();const main=document.querySelector('.main').getBoundingClientRect();return bar.right<=main.right+1&&bar.left>=main.left&&bar.top>=document.querySelector('.topbar-global').getBoundingClientRect().bottom-1})()`), 'Group bar occupies its own row within the workbench');
    await screenshot('project-group-filter');
    await evaluate(`window.groupCard=document.querySelector('[data-run-id="fixture-0"]');window.groupFrame=groupCard.querySelector('iframe');document.querySelector('#group-auto-layout').checked=true;document.querySelector('#group-auto-layout').dispatchEvent(new Event('change'))`);
    assert.equal(await evaluate(`document.querySelector('#grid').style.getPropertyValue('--group-cols')`), '2');
    assert.equal(await evaluate(`document.querySelector('#grid').style.getPropertyValue('--group-rows')`), '1');
    assert.equal(await evaluate(`getComputedStyle(document.querySelector('#grid')).gridTemplateRows.split(' ').length`), 1, 'Group panes fill one row');
    await screenshot('group-auto-layout');
    assert.equal(await evaluate(`localStorage.getItem('orch_slots')`), oldSlots, 'Auto fit preserves global slots');
    assert.equal(await evaluate(`localStorage.getItem('siling_group_auto_layout')`), 'true');
    assert.ok(await evaluate(`groupCard===document.querySelector('[data-run-id="fixture-0"]') && groupFrame===groupCard.querySelector('iframe')`), 'Auto fit preserves terminal nodes');
    await evaluate(`document.querySelector('[data-group-filter="all"]').click()`);
    assert.equal(await evaluate(`document.querySelector('#grid').classList.contains('group-auto-layout')`), false, 'All restores manual layout');
    await evaluate(`document.querySelector('#group-auto-layout').checked=false;document.querySelector('#group-auto-layout').dispatchEvent(new Event('change'));document.querySelector('[data-group-filter="project-fixture"]').click()`);
    assert.equal(await evaluate(`document.querySelector('#grid').classList.contains('group-auto-layout')`), false, 'Disabled preference preserves manual grid');

    await evaluate(`document.querySelector('[data-group-filter="ungrouped"]').click();document.querySelector('[data-group-filter="all"]').click()`);
    assert.equal(await evaluate(`document.querySelectorAll('#grid .pane-card.group-hidden').length`), 0);
    await evaluate(`document.querySelector('[data-run-id="fixture-2"] .btn-pane-more').click();const gs=document.querySelector('[data-run-id="fixture-2"] .pane-group-select');gs.value='project-fixture';gs.dispatchEvent(new Event('change'))`);
    await waitFor(`document.querySelector('[data-run-id="fixture-2"] .pane-group-badge').textContent==='Project <A>'`);
    await evaluate(`document.querySelector('[data-run-id="fixture-2"] .pane-menu').close();document.querySelector('[data-run-id="fixture-3"] .btn-pane-more').click();const arrangeMove=document.querySelector('[data-run-id="fixture-3"] .pane-move-select');arrangeMove.value='2';arrangeMove.dispatchEvent(new Event('change'))`);
    assert.deepEqual(await evaluate(`JSON.parse(localStorage.getItem('orch_slots')).filter(Boolean)`), ['fixture-0','fixture-1','fixture-3','fixture-2']);
    await evaluate(`document.querySelector('#btn-arrange-groups').click()`);
    assert.deepEqual(await evaluate(`JSON.parse(localStorage.getItem('orch_slots')).filter(Boolean)`), ['fixture-0','fixture-1','fixture-2','fixture-3'], 'Groups stay contiguous with ungrouped panes last');
    assert.ok(await evaluate(`groupCard===document.querySelector('[data-run-id="fixture-0"]') && groupFrame===groupCard.querySelector('iframe')`), 'Arrange retains iframe nodes');
    assert.equal(frameLoads, groupFrames, 'Arrange does not reload terminal frames');

    await evaluate(`document.querySelector('[data-run-id="fixture-2"] .pane-menu').close();document.querySelector('#btn-pane-groups').click();document.querySelector('[data-edit-group="project-fixture"]').click();document.querySelector('#group-name').value='Renamed'`);
    assert.equal(await evaluate(`document.querySelector('#group-hex').value`),'#12abef','Saved custom color reopens accurately');
    assert.equal(await evaluate(`document.querySelector('#group-hex2').value`),'#ef645a','Saved second color reopens accurately');
    assert.equal(await evaluate(`document.querySelector('#group-duotone').checked`),true);
    failGroupSave = true;
    await evaluate(`document.querySelector('#group-save').click()`);
    await waitFor(`document.querySelector('#group-result').textContent.includes('not confirmed')`);
    assert.equal(groupFixture.groups[0].name, 'Project <A>');
    assert.equal(await evaluate(`document.querySelector('#group-name').value`),'Renamed','Failed save preserves the draft');
    assert.equal(await evaluate(`document.querySelector('#group-hex').value`),'#12abef');
    failGroupSave = false;
    await evaluate(`document.querySelector('#group-duotone').click();document.querySelector('#group-save').click()`);
    await waitFor(`document.querySelector('[data-run-id="fixture-0"] .pane-group-badge').textContent==='Renamed'`);
    assert.equal(groupFixture.groups[0].color2,null,'Turning off two colors saves a single color');
    assert.equal(await evaluate(`document.querySelector('#group-second-color').hidden`),true);
    await evaluate(`document.querySelector('.group-assignment').open=false`);
    await screenshot('project-groups-desktop');
    await evaluate(`document.documentElement.dataset.appTheme='light'`);
    assert.equal(await evaluate(`getComputedStyle(document.documentElement).getPropertyValue('--surface-rgb').trim()`),'255 255 255');
    await screenshot('project-groups-light');
    for(const hex of ['#ffffff','#000000','#12abef']) {
      await evaluate(`document.querySelector('#group-hex').value=${JSON.stringify(hex)};document.querySelector('#group-hex').dispatchEvent(new Event('input'))`);
      assert.equal(await evaluate(`document.querySelector('#group-preview').style.getPropertyValue('--group-color')`),hex);
    }
    await evaluate(`document.documentElement.dataset.appTheme='dark'`);
    await viewport(390, 844);
    await evaluate(`document.querySelector('#group-duotone').click()`);
    assert.ok(await evaluate(`document.documentElement.scrollWidth <= innerWidth && document.querySelector('#pane-groups-dialog').scrollWidth<=document.querySelector('#pane-groups-dialog').clientWidth`), 'Groups dialog fits mobile width');
    await screenshot('project-groups-mobile');
    await viewport(1280, 800);
    await evaluate(`document.querySelector('#pane-groups-dialog').close()`);
    // Simulate another browser changing metadata; normal session polling must reconcile it.
    groupFixture.groups[0].name = 'From another device';
    await waitFor(`document.querySelector('[data-run-id="fixture-0"] .pane-group-badge').textContent==='From another device'`);
    await evaluate(`document.querySelector('[data-group-filter="project-fixture"]').click();document.querySelector('#btn-pane-groups').click();document.querySelector('[data-edit-group="project-fixture"]').click();window.confirm=()=>true;document.querySelector('#group-delete').click()`);
    await waitFor(`document.querySelector('[data-group-filter="project-fixture"]') === null`);
    assert.equal(await evaluate(`document.querySelector('[data-group-filter="all"]').getAttribute('aria-pressed')`), 'true');
    assert.equal(await evaluate(`document.querySelectorAll('#grid .pane-card.group-hidden').length`), 0);
    assert.equal(frameLoads, groupFrames + 4, 'Only desktop return reconnects the four suspended displays');
    assert.equal(await evaluate(`document.querySelector('[data-run-id="fixture-0"] .pane-input textarea').value`),'group draft','Mobile resize preserves the desktop draft');
    assert.equal(requests.some(r => /\/(stop|terminate|restart)$/.test(r.path)), false);
    await evaluate(`document.querySelector('#pane-groups-dialog').close();document.querySelector('[data-run-id="fixture-0"] .pane-input textarea').value=''`);
  }
  if (!baseline) {
    assert.equal(await evaluate(`document.querySelector('[data-run-id="fixture-3"] iframe').dataset.inlineSelection`), 'true', 'Cursor uses cross-screen tmux selection');
    assert.equal(await evaluate(`document.querySelector('[data-run-id="fixture-2"] iframe').dataset.inlineSelection`), 'true', 'Shell uses inline selection when supported');
    assert.equal(await evaluate(`document.querySelector('[data-run-id="fixture-1"] iframe').dataset.inlineSelection`), 'false', 'Older nodes retain native selection');
  }

  if (!baseline) {
    const beforeLinks=frameLoads;
    await evaluate(`window.postMessage({type:'siling:open-local-path',path:'/fixture/spoof.png'},location.origin)`);
    await evaluate(`window.dispatchEvent(new MessageEvent('message',{origin:'https://untrusted.example',source:document.querySelector('.pane iframe').contentWindow,data:{type:'siling:open-local-path',path:'/fixture/spoof.png'}}))`);
    await pause(100);
    assert.equal(linkedFixtures.size,0,'Messages from outside terminal frames are ignored');
    await evaluate(`document.querySelectorAll('.pane iframe')[2].contentWindow.eval("parent.postMessage({type:'siling:open-local-path',path:'/fixture/artifact.png'},location.origin)")`);
    for(let i=0;i<80;i++) {
      if(await evaluate(`!!document.querySelector('#folder-modal-preview img')?.naturalWidth`)) break;
      await pause(100);
    }
    assert.equal(linkedFixtures.get('fixture-2')?.[0].path,'/fixture/artifact.png','Link attaches to its source terminal session');
    assert.ok(await evaluate(`document.querySelector('#folder-modal-preview img')?.naturalWidth > 0`),'Click message opens a rendered image');
    assert.equal(frameLoads,beforeLinks,'Opening a file preserves terminal frames');
    await screenshot('terminal-local-link');
    await evaluate(`document.querySelector('#folder-modal-close').click()`);
    await evaluate(`{const input=document.querySelector('[data-run-id="fixture-2"] .pane-ssh-host');input.value='fixture-ssh';input.dispatchEvent(new Event('change'));}`);
    await evaluate(`document.querySelectorAll('.pane iframe')[2].contentWindow.eval("parent.postMessage({type:'siling:open-local-path',path:'/remote/artifact.png'},location.origin)")`);
    for(let i=0;i<80;i++) {
      if(linkedFixtures.get('fixture-2')?.[0].path === '/fixture/ssh-preview.png' && await evaluate(`!!document.querySelector('#folder-modal-preview img')?.naturalWidth`)) break;
      await pause(100);
    }
    assert.equal(linkedFixtures.get('fixture-2')?.[0].path,'/fixture/ssh-preview.png','SSH pane previews returned snapshot');
    assert.equal(frameLoads,beforeLinks,'SSH file preview preserves terminal frames');
    await screenshot('terminal-ssh-link');
    await evaluate(`document.querySelector('#folder-modal-close').click();{const input=document.querySelector('[data-run-id="fixture-2"] .pane-ssh-host');input.value='';input.dispatchEvent(new Event('change'));}`);
    assert.equal(await evaluate(`localStorage.getItem('siling_ssh_host:fixture-2')`),null);

  }

  if (!baseline) {
    const beforePreviewFrames = frameLoads;
    linkedFixtures.set('fixture-0', [{path:'/fixture/report.md',label:'Report',type:'file',exists:true,allowed:true,
      entries:[{rel:'',name:'report.md',type:'file',kind:'markdown',previewable:true}],loaded_dirs:['']}]);
    // Stub only the CDN parser/sanitizer: exercise the actual Files opening and
    // rendering path with representative HTML, without external network access.
    const previewHtml = '<h1>Readable Markdown</h1><p>正文应该清晰可读。Theme-aware document preview.</p><blockquote>Quoted supporting text remains readable.</blockquote><p>Inline <code>example()</code> and <a href="https://example.invalid/">documentation link</a>.</p><pre><code>const ready = true;</code></pre><table><thead><tr><th>Check</th><th>Result</th></tr></thead><tbody><tr><td>Text contrast</td><td>Readable</td></tr></tbody></table>';
    await evaluate(`window.marked={parse:()=>${JSON.stringify(previewHtml)}};window.DOMPurify={sanitize:html=>html};document.querySelector('[data-run-id="fixture-0"] .btn-folders').click()`);
    for (let i=0;i<80;i++) {
      if(await evaluate(`!!document.querySelector('.markdown-body h1')`)) break;
      await pause(50);
    }
    assert.ok(await evaluate(`!!document.querySelector('.markdown-body h1')`),'Files renders the Markdown preview');
    await evaluate(`window.originalClipboard=navigator.clipboard;Object.defineProperty(navigator,'clipboard',{configurable:true,value:{write:async items=>{window.copiedFile=await(await items[0].getType('text/plain')).text()},writeText:async text=>{window.copiedFile=text}}});document.querySelector('#folder-copy-all').click()`);
    for(let i=0;i<80 && !(await evaluate(`window.copiedFile!==undefined`));i++) await pause(25);
    assert.equal(await evaluate(`window.copiedFile`),previewSource,'Copy all preserves raw Markdown source');
    truncatePreview=true;
    await evaluate(`document.querySelector('#folder-modal-refresh').click()`);
    for(let i=0;i<80 && !(await evaluate(`!document.querySelector('#folder-copy-all').disabled`));i++) await pause(25);
    await evaluate(`window.copiedFile=undefined;document.querySelector('#folder-copy-all').click()`);
    for(let i=0;i<80 && !(await evaluate(`window.copiedFile!==undefined`));i++) await pause(25);
    assert.equal(await evaluate(`window.copiedFile`),completeSource,'Copy all fetches the entire truncated file');
    await evaluate(`window.originalAlert=window.alert;window.alert=text=>{window.copyError=text};navigator.clipboard.write=async()=>{throw Error('clipboard denied')};document.querySelector('#folder-copy-all').click()`);
    for(let i=0;i<80 && !(await evaluate(`!!window.copyError`));i++) await pause(25);
    assert.match(await evaluate(`window.copyError`),/clipboard denied/);
    assert.equal(await evaluate(`document.querySelector('#folder-copy-all').disabled`),false,'Failed copying permits retry');
    await evaluate(`window.alert=window.originalAlert;Object.defineProperty(navigator,'clipboard',{configurable:true,value:window.originalClipboard})`);
    truncatePreview=false;
    console.log('PASS: Copy all preserves source, fetches complete truncated files, and permits retry after failure');
    assert.ok(await evaluate(`[...document.querySelectorAll('.folder-section-title')].every(el=>getComputedStyle(el).backgroundImage==='none')`),'Files headers must not keep a fixed light gradient behind theme-colored text');
    const previewContrast = async () => evaluate(`(()=>{
      const rgb = color => color.match(/[\\d.]+/g).map(Number);
      const luminance = color => rgb(color).slice(0,3).map(v=>v/255).map(v=>v<=.04045?v/12.92:((v+.055)/1.055)**2.4).reduce((s,v,i)=>s+v*[.2126,.7152,.0722][i],0);
      const over = (fg,bg) => {const a=fg[3]??1;return [0,1,2].map(i=>fg[i]*a+bg[i]*(1-a)).concat(1)};
      function background(el) {if(!el)return [255,255,255,1];const c=rgb(getComputedStyle(el).backgroundColor);return over(c,background(el.parentElement))}
      return [...document.querySelectorAll('.markdown-body h1,.markdown-body p,.markdown-body blockquote,.markdown-body code,.markdown-body a,.markdown-body th,.markdown-body td,.markdown-body .file-plain,.folder-section-title')].map(el=>{
        const bg=background(el);const fg=over(rgb(getComputedStyle(el).color),bg);
        const a=luminance('rgb('+fg.slice(0,3).join(',')+')'),b=luminance('rgb('+bg.slice(0,3).join(',')+')');
        return {tag:el.tagName,contrast:(Math.max(a,b)+.05)/(Math.min(a,b)+.05)};
      });
    })()`);
    for (const [theme,scheme] of [['dark','dark'],['dark','light'],['light','dark'],['light','light'],['system','dark'],['system','light']]) {
      await cdp('Emulation.setEmulatedMedia',{features:[{name:'prefers-color-scheme',value:scheme}]});
      await evaluate(`{const c=document.querySelector('[data-appearance="theme"]');c.value=${JSON.stringify(theme)};c.dispatchEvent(new Event('change'));}`);
      await screenshot(`markdown-${theme}-${scheme}`);
      assert.equal(await evaluate(`document.querySelector('meta[name="theme-color"]').content`), (theme === 'dark' || (theme === 'system' && scheme === 'dark')) ? '#0d1117' : '#f5f7fa', 'PWA title bar follows app and system theme');
      const contrast = await previewContrast();
      assert.ok(contrast.length>=10,'Measure all representative Markdown elements');
      assert.ok(contrast.every(item=>item.contrast>=4.5),`Markdown contrast in ${theme}/${scheme}: ${JSON.stringify(contrast)}`);
      console.log(`Markdown ${theme}/${scheme}: minimum contrast ${Math.min(...contrast.map(item=>item.contrast)).toFixed(2)}:1`);
    }
    await cdp('Emulation.setEmulatedMedia',{features:[{name:'prefers-color-scheme',value:'dark'}]});
    for (let i=0;i<40 && await evaluate(`document.querySelector('meta[name="theme-color"]').content !== '#0d1117'`);i++) await pause(50);
    assert.equal(await evaluate(`document.querySelector('meta[name="theme-color"]').content`), '#0d1117', 'System color changes update PWA chrome without a settings change');
    await evaluate(`window.marked.parse=()=>{throw Error('offline renderer fixture')};document.querySelector('#folder-modal-refresh').click()`);
    for(let i=0;i<80;i++) {
      if(await evaluate(`!!document.querySelector('.markdown-body .file-plain')`)) break;
      await pause(50);
    }
    assert.ok(await evaluate(`!!document.querySelector('.markdown-body .file-plain')`),'Unavailable parser uses the plaintext fallback');
    for(const theme of ['dark','light']) {
      await evaluate(`{const c=document.querySelector('[data-appearance="theme"]');c.value=${JSON.stringify(theme)};c.dispatchEvent(new Event('change'));}`);
      assert.ok((await previewContrast()).every(item=>item.contrast>=4.5),`Plaintext fallback stays readable in ${theme}`);
    }
    await evaluate(`document.querySelector('#folder-modal-close').click();{const c=document.querySelector('[data-appearance="theme"]');c.value='dark';c.dispatchEvent(new Event('change'));}`);
    assert.equal(frameLoads,beforePreviewFrames,'Preview and theme changes preserve terminal frames');
    console.log('PASS: Files Markdown contrast in dark, light and both system themes; plaintext fallback');
  }

  assert.ok(await evaluate(`document.querySelectorAll('.pane-drag-region .title').length > 0`));
  assert.ok(await evaluate(`Array.from(document.querySelectorAll('.pane-drag-region .title')).every(el => !el.textContent.includes('(resume)') && !el.title.includes('(resume)'))`));
  await screenshot('desktop-before-interaction');
  // Compare status accents without changing sessions or remounting terminal frames.
  await evaluate(`window.statusStyleFixture = Array.from(document.querySelectorAll('.pane-card')).slice(0,4).map(el => ({el, classes:el.className, state:el.dataset.paneState})); window.statusFixtureTheme=document.documentElement.getAttribute('data-app-theme');`);
  for (const theme of ['dark', 'light']) {
    // Polling can legitimately replace fixture classes between CDP calls.
    // Set and measure the synthetic status styles in one renderer task.
    const styles = await evaluate(`(()=>{document.documentElement.setAttribute('data-app-theme', ${JSON.stringify(theme)}); return window.statusStyleFixture.map(({el},i)=>{el.classList.remove('focused','busy','background-working','attention-ready','attention-reminder','attention-needs-input','attention-blocked');el.classList.add(['busy','attention-needs-input','attention-ready','attention-blocked'][i]);el.dataset.paneState=['working','needs-input','completed','error'][i];return {animation:getComputedStyle(el).animationName,shadow:getComputedStyle(el.querySelector('.pane-head')).boxShadow};});})()`);
    assert.ok(styles.every(style=>style.animation==='none'), 'Status borders do not pulse');
    assert.ok(styles.every(style=>style.shadow!=='none'), 'Status accent stays in header');
    await screenshot('pane-status-' + theme);
  }
  await evaluate(`window.statusStyleFixture[0].el.classList.add('focused');window.statusStyleFixture[0].el.dataset.paneState='working';`);
  assert.equal(await evaluate(`getComputedStyle(window.statusStyleFixture[0].el).borderTopColor`), await evaluate(`(()=>{const el=document.createElement('span');el.style.color='var(--ok)';document.body.append(el);const color=getComputedStyle(el).color;el.remove();return color;})()`), 'Focus preserves the operational border color');
  await evaluate(`window.statusStyleFixture.forEach(({el,classes,state})=>{el.className=classes;el.dataset.paneState=state;});document.documentElement.setAttribute('data-app-theme',window.statusFixtureTheme);delete window.statusStyleFixture;delete window.statusFixtureTheme;`);

  if (baseline) {
    await evaluate(`document.querySelector('#btn-settings').click()`);
    await screenshot('settings-baseline');
    console.log('Baseline screenshots captured');
  } else {
  assert.ok(await evaluate(`(()=>{const e=document.querySelector('.topbar-global');return e.scrollWidth<=e.clientWidth})()`), 'Toolbar must fit at 1280px');
  assert.equal(await evaluate(`document.querySelectorAll('#btn-toggle-tty').length`), 1);
  assert.equal(await evaluate(`document.querySelectorAll('.pane-drag-region .agent-badge').length`), 4);
  assert.ok(await evaluate(`document.querySelector('.brand-mark').naturalWidth > 0`), 'Bundled AI app icon loads');
  assert.equal(await evaluate(`document.querySelectorAll('.pane-drag-region .agent-glyph svg').length`), 4);
  assert.equal(await evaluate(`document.querySelectorAll('.si-agent .agent-glyph svg').length`), 5);
  await evaluate(`document.querySelector('#btn-new-primary').focus()`);
  await cdp('Input.dispatchKeyEvent', { type: 'keyDown', key: 'Tab', code: 'Tab', windowsVirtualKeyCode: 9 });
  await cdp('Input.dispatchKeyEvent', { type: 'keyUp', key: 'Tab', code: 'Tab', windowsVirtualKeyCode: 9 });
  assert.equal(await evaluate(`document.activeElement.id`),'btn-search-primary');
  assert.equal(await evaluate(`getComputedStyle(document.activeElement).outlineStyle`),'solid','Keyboard focus stays visible');
  await evaluate(`document.querySelector('#btn-organize').disabled=true`);
  assert.equal(await evaluate(`getComputedStyle(document.querySelector('#btn-organize')).cursor`),'not-allowed');
  await evaluate(`document.querySelector('#btn-organize').disabled=false`);
  // Exercise the actual notification handler with isolated permission states.
  await evaluate(`Object.defineProperty(Notification,'permission',{configurable:true,get:()=> 'granted'})`);
  await clickIcon('#btn-notif');
  assert.equal(await evaluate(`document.querySelector('#btn-notif').getAttribute('aria-pressed')`), 'true');
  assert.equal(await evaluate(`document.querySelector('#btn-notif path').getAttribute('d')`), await evaluate(`new DOMParser().parseFromString(SiLingUI.icon('bell'),'text/html').querySelector('path').getAttribute('d')`));
  await clickIcon('#btn-notif');
  await evaluate(`Object.defineProperty(Notification,'permission',{configurable:true,get:()=> 'denied'})`);
  await clickIcon('#btn-notif');
  assert.ok(await evaluate(`document.querySelector('#btn-notif').getAttribute('aria-label').includes('blocked')`));
  assert.equal(await evaluate(`document.querySelector('#btn-notif path').getAttribute('d')`), await evaluate(`new DOMParser().parseFromString(SiLingUI.icon('bellBlocked'),'text/html').querySelector('path').getAttribute('d')`));
  await clickIcon('#btn-notif');
  sessions[0].linked_folders = [{path:'/fixture/report.md',type:'file',label:'Report'}];
  await clickIcon('#btn-refresh');
  for(let i=0;i<50;i++) {
    if(await evaluate(`document.querySelector('[data-run-id="fixture-0"] .btn-folders').textContent==='files 1'`)) break;
    await pause(100);
  }
  assert.equal(await evaluate(`document.querySelector('[data-run-id="fixture-0"] .btn-folders').textContent`),'files 1');
  assert.equal(await evaluate(`document.querySelectorAll('.btn-folders svg').length`),4,'Polling keeps file icons');
  assert.equal(await evaluate(`document.querySelectorAll('#btn-mission-control svg').length`),1,'Polling keeps mission icon');
  let frames = frameLoads;
  await evaluate(`document.querySelector('#btn-search-primary').click();const search=document.querySelector('#sess-search-input');search.value='codex';search.dispatchEvent(new Event('input'));`);
  await waitFor(`document.querySelectorAll('.session-item').length===1`);
  assert.equal(await evaluate(`document.querySelectorAll('.session-item').length`), 1, 'Search filters live sessions by agent');
  await evaluate(`document.querySelector('#sess-search-clear').click()`);
  assert.equal(await evaluate(`document.querySelectorAll('.session-item').length`), 5);
  await evaluate(`document.querySelector('.pane-input textarea').value='preserved draft';document.querySelector('#btn-settings').click();`);
  assert.equal(await evaluate(`document.querySelector('#settings-modal').open`), true);
  await clickIcon('[data-settings-section="connections"]');
  assert.match(await evaluate(`document.querySelector('#dashboard-update-help').innerText`), /Dashboard service and web interface.*Electron desktop client/);
  await screenshot('settings-dashboard-update-en');
  await clickIcon('[data-settings-section="terminal"]');
  assert.equal(await evaluate(`document.querySelector('#settings-section-terminal').hidden`),false);
  await clickIcon('[data-settings-section="appearance"]');
  for (let i = 0; i < 18; i++) {
    await cdp('Input.dispatchKeyEvent', { type: 'keyDown', key: 'Tab', code: 'Tab', windowsVirtualKeyCode: 9 });
    await cdp('Input.dispatchKeyEvent', { type: 'keyUp', key: 'Tab', code: 'Tab', windowsVirtualKeyCode: 9 });
    assert.ok(await evaluate(`document.querySelector('#settings-modal').contains(document.activeElement)`), 'Settings traps keyboard focus');
  }
  await evaluate(`for(const [name,value] of Object.entries({theme:'light',density:'compact',fontSize:'16',motion:'reduce'})){const c=document.querySelector('[data-appearance="'+name+'"]');c.value=value;c.dispatchEvent(new Event('change'));}`);
  assert.equal(await evaluate(`getComputedStyle(document.body).backgroundColor`), 'rgb(245, 247, 250)');
  assert.equal(await evaluate(`JSON.parse(localStorage.getItem('siling_appearance_v1')).theme`), 'light');
  await evaluate(`window.realSetItem=Storage.prototype.setItem;Storage.prototype.setItem=function(){throw Error('full')};const c=document.querySelector('[data-appearance="fontSize"]');c.value='15';c.dispatchEvent(new Event('change'));`);
  assert.ok(await evaluate(`document.querySelector('#settings-save-status').classList.contains('error')`), 'Failed persistence is visible');
  assert.equal(await evaluate(`JSON.parse(localStorage.getItem('siling_appearance_v1')).fontSize`), 16, 'Failed save leaves persisted preference intact');
  await evaluate(`{Storage.prototype.setItem=window.realSetItem;const c=document.querySelector('[data-appearance="fontSize"]');c.value='16';c.dispatchEvent(new Event('change'));}`);
  await screenshot('settings-light');
  assert.equal(await evaluate(`document.querySelectorAll('.settings-nav svg').length`),7,'Applying appearance keeps navigation icons');
  await evaluate(`{const c=document.querySelector('[data-appearance="language"]');c.value='zh';c.dispatchEvent(new Event('change'));}`);
  assert.equal(await evaluate(`document.querySelector('[data-settings-section="appearance"] span').textContent`),'外观');
  await clickIcon('[data-settings-section="connections"]');
  assert.match(await evaluate(`document.querySelector('#dashboard-update-help').innerText`), /Dashboard 服务端和网页界面.*不会更新 Electron 桌面客户端/);
  await screenshot('settings-dashboard-update-zh');
  await clickIcon('[data-settings-section="appearance"]');
  assert.equal(await evaluate(`document.querySelectorAll('.settings-nav svg').length`),7,'Translation keeps icons');
  assert.equal(await evaluate(`document.querySelector('#settings-panel-opacity').closest('label').querySelector('.settings-row-title').textContent`),'面板不透明度');
  assert.equal(await evaluate(`document.querySelector('#btn-apply-global-theme').textContent`),'应用到已打开面板');
  assert.equal(await evaluate(`document.querySelector('.btn-progress').textContent`),'进度');
  assert.equal(await evaluate(`document.querySelector('.btn-monitor').textContent`),'监控');
  assert.ok(await evaluate(`document.querySelector('.pane-input textarea').placeholder.includes('换行')`));
  assert.equal(await evaluate(`document.querySelector('.pane-theme-select option[value="soft-dark"]').textContent`),'柔和深色');
  assert.equal(await evaluate(`document.querySelector('.pane-state-select option[value="blocked"]').textContent`),'受阻');
  assert.equal(await evaluate(`document.querySelector('#folder-modal-copy').textContent`),'复制路径');
  assert.equal(await evaluate(`document.querySelector('#new-cwd-field > label').textContent`),'工作目录');
  assert.equal(await evaluate(`document.querySelector('#new-kind option[value="resume"]').textContent`),'恢复');
  assert.equal(await evaluate(`document.querySelector('#new-kind option[value="resume"]').value`),'resume','Translation never changes API values');
  assert.ok(await evaluate(`document.querySelector('[data-priority-filter="all"]').textContent.startsWith('全部')`));
  assert.ok(await evaluate(`document.querySelector('.si-agent .ui-secondary').textContent.includes('会话')`));
  assert.ok(await evaluate(`document.querySelector('.btn-folders').textContent.startsWith('文件')`));
  assert.equal(await evaluate(`document.querySelector('.pane-input textarea').value`),'preserved draft');
  assert.equal(frameLoads,frames,'Language changes preserve terminal connections');
  // A filename or task called "Settings" is user content, not UI copy.
  await evaluate(`{const p=document.createElement('p');p.id='untranslated-user-data';p.textContent='Settings / 项目 / Close';document.body.append(p);}`);
  await pause(50);
  assert.equal(await evaluate(`document.querySelector('#untranslated-user-data').textContent`),'Settings / 项目 / Close');
  await screenshot('settings-zh');
  await evaluate(`document.querySelector('#settings-close').click();document.querySelector('#btn-new').click()`);
  await screenshot('new-session-zh');
  await evaluate(`document.querySelector('#new-close').click();document.querySelector('#btn-settings').click()`);
  await evaluate(`{const c=document.querySelector('[data-appearance="language"]');c.value='en';c.dispatchEvent(new Event('change'));}`);
  assert.equal(await evaluate(`document.querySelector('.btn-progress').textContent`),'Progress');
  assert.equal(await evaluate(`document.querySelector('.btn-monitor').textContent`),'Monitor');
  assert.equal(await evaluate(`document.querySelector('#new-cwd-field > label').textContent`),'Working dir');
  assert.equal(await evaluate(`document.querySelector('#btn-apply-global-theme').textContent`),'Apply to open panes');
  assert.ok(!/\p{Script=Han}/u.test(await evaluate(`document.querySelector('.pane-input textarea').placeholder`)));
  await evaluate(`document.querySelector('#untranslated-user-data').remove()`);
  await screenshot('settings-en');
  await clickIcon('[data-settings-section="about"]');
  await waitFor(`document.querySelector('#about-version').textContent==='0.3.0+gaaaaaaaaaaaa'`);
  assert.equal(await evaluate(`document.querySelector('#about-commit').textContent`), versionCommit);
  await screenshot('about-en-light');
  await evaluate(`{const c=document.querySelector('[data-appearance="language"]');c.value='zh';c.dispatchEvent(new Event('change'));const t=document.querySelector('[data-appearance="theme"]');t.value='dark';t.dispatchEvent(new Event('change'));}`);
  assert.equal(await evaluate(`document.querySelector('#settings-section-about h2').textContent`), '关于司令');
  assert.equal(await evaluate(`document.querySelector('#about-refresh').textContent`), '刷新版本');
  await viewport(390, 844);
  await evaluate(`{const s=document.querySelector('#settings-section-picker');s.value='appearance';s.dispatchEvent(new Event('change'));s.value='about';s.dispatchEvent(new Event('change'));}`);
  await waitFor(`document.querySelector('#about-commit').textContent==='${versionCommit}'`);
  assert.ok(await evaluate(`document.querySelector('.settings-content').scrollWidth<=document.querySelector('.settings-content').clientWidth`), 'Version and full commit fit mobile width');
  await screenshot('about-zh-mobile-dark');
  versionMode = 'error';
  await evaluate(`document.querySelector('#about-refresh').click()`);
  await waitFor(`document.querySelector('#about-status').textContent.includes('无法读取版本')`);
  assert.equal(await evaluate(`document.querySelector('#about-version').textContent`), '—', 'Failure never keeps an old version visible');
  assert.equal(await evaluate(`document.querySelector('#about-commit').textContent`), '—');
  versionMode = 'unknown';
  await evaluate(`document.querySelector('#about-refresh').click()`);
  await waitFor(`document.querySelector('#about-version').textContent==='0.3.0+unknown'`);
  assert.equal(await evaluate(`document.querySelector('#about-commit').textContent`), '构建信息不可用');
  versionMode = 'timeout';
  await evaluate(`document.querySelector('#about-refresh').click()`);
  await waitFor(`document.querySelector('#about-status').textContent.includes('无法读取版本')`);
  versionMode = 'ok';
  versionCommit = 'b'.repeat(40);
  await evaluate(`document.querySelector('#settings-close').click()`);
  await pause(50);
  await evaluate(`document.querySelector('#btn-settings').click()`);
  await waitFor(`document.querySelector('#about-version').textContent==='0.3.0+gbbbbbbbbbbbb'`);
  await evaluate(`{const c=document.querySelector('[data-appearance="language"]');c.value='en';c.dispatchEvent(new Event('change'));}`);
  assert.equal(await evaluate(`document.querySelector('#about-commit').textContent`), versionCommit, 'Language switch does not restore the unavailable placeholder');
  assert.equal(await evaluate(`document.querySelector('#about-status').textContent`), '');
  assert.equal(frameLoads, frames, 'About never reconnects terminal displays');
  assert.equal(await evaluate(`document.querySelector('.pane-input textarea').value`), 'preserved draft');
  assert.equal(requests.some(r=>r.path==='/api/version' && r.method!=='GET'),false);
  await viewport(1280,800);
  await waitFor(`document.querySelectorAll('.pane iframe').length===4`);
  await waitFor(`Array.from(document.querySelectorAll('.pane iframe')).every(f=>f.contentDocument?.querySelector('textarea'))`);
  frames = frameLoads;
  await clickIcon('[data-settings-section="appearance"]');
  console.log('PASS: About version, bilingual labels, mobile layout, failed/unknown/timeout responses and refresh after restart');
  console.log('PASS: English/Chinese labels, tooltips and placeholders switch without changing drafts, API values, user content or terminal frames');
  await evaluate(`{const c=document.querySelector('[data-appearance="theme"]');c.value='system';c.dispatchEvent(new Event('change'));}`);
  for(const [scheme,foreground] of [['dark','rgb(13, 17, 23)'],['light','rgb(255, 255, 255)']]) {
    await cdp('Emulation.setEmulatedMedia',{features:[{name:'prefers-color-scheme',value:scheme}]});
    assert.equal(await evaluate(`getComputedStyle(document.querySelector('#btn-new-primary')).color`),foreground,'System theme uses readable foreground on primary buttons');
  }
  await evaluate(`{const c=document.querySelector('[data-appearance="theme"]');c.value='light';c.dispatchEvent(new Event('change'));}`);
  await cdp('Input.dispatchKeyEvent', { type: 'keyDown', key: 'Escape', code: 'Escape', windowsVirtualKeyCode: 27 });
  await cdp('Input.dispatchKeyEvent', { type: 'keyUp', key: 'Escape', code: 'Escape', windowsVirtualKeyCode: 27 });
  assert.equal(await evaluate(`document.querySelector('#settings-modal').open`), false);
  // Native dialog queues its close event; wait for the registered focus restore.
  for(let i=0;i<50;i++) {
    if(await evaluate(`document.activeElement.id==='btn-settings'`)) break;
    await pause(20);
  }
  assert.equal(await evaluate(`document.activeElement.id`), 'btn-settings');
  assert.equal(await evaluate(`document.querySelector('.pane-input textarea').value`), 'preserved draft');
  assert.equal(frameLoads, frames, 'Appearance must not reload terminal frames');
  await screenshot('desktop-light');
  await evaluate(`document.querySelector('.btn-pane-more').click()`);
  assert.equal(await evaluate(`document.querySelector('.pane-menu').open`), true);
  await screenshot('pane-actions');
  await evaluate(`const move=document.querySelector('.pane-move-select');move.value='1';move.dispatchEvent(new Event('change'));`);
  assert.deepEqual(await evaluate(`JSON.parse(localStorage.getItem('orch_slots')).slice(0,2)`), ['fixture-1', 'fixture-0']);
  assert.equal(frameLoads, frames, 'Moving a pane must preserve terminal frames');
  await evaluate(`window.zoomDragStops=0;document.querySelector('.pane-card iframe').contentWindow.silingCancelTerminalDrag=()=>window.zoomDragStops++;document.querySelector('.btn-zoom').click()`);
  assert.equal(await evaluate('window.zoomDragStops'),1,'Opening zoom ends an existing drag');
  assert.equal(frameLoads, frames, 'Zoom must preserve terminal frames');
  await evaluate(`document.querySelector('.btn-zoom').click();document.querySelector('#btn-layout-menu').click()`);
  assert.equal(await evaluate('window.zoomDragStops'),2,'Closing zoom ends drag before resizing the terminal');
  assert.equal(await evaluate(`document.querySelectorAll('#layout-picker button').length`), 10);
  await screenshot('layout-chooser');
  await evaluate(`document.querySelector('#layout-menu').close()`);
  for (const [width, height] of [[1440,900],[768,1024],[390,844],[320,740]]) {
    await viewport(width, height);
    assert.ok(await evaluate(`document.documentElement.scrollWidth <= innerWidth`), `Page overflow at ${width}`);
    if (width >= 820) {
      await clickIcon('.btn-pane-more');
      assert.ok(await evaluate(`(()=>{const r=document.querySelector('.pane-menu[open]').getBoundingClientRect();return r.left>=0&&r.right<=innerWidth&&r.top>=0&&r.bottom<=innerHeight})()`), `Menu clipped at ${width}`);
      await screenshot(`pane-menu-${width}`);
      await clickIcon('.pane-menu[open] [data-dialog-close]');
      assert.equal(await evaluate(`!!document.querySelector('.pane-menu[open]')`),false,'Clicking close SVG dismisses dialog');
    } else {
      assert.equal(await evaluate(`document.querySelectorAll('#grid iframe').length`),0,'Narrow views suspend desktop transports');
    }
    await evaluate(`document.querySelector('#btn-settings').click()`);
    assert.ok(await evaluate(`(()=>{const r=document.querySelector('#settings-modal .modal').getBoundingClientRect();return r.left>=0&&r.right<=innerWidth&&r.top>=0&&r.bottom<=innerHeight})()`), `Settings clipped at ${width}`);
    await screenshot(`settings-${width}`);
    await evaluate(`document.querySelector('#settings-close-2').click()`);
  }
  await viewport(1280,800);
  await waitFor(`document.querySelectorAll('.pane iframe').length===4`);
  await evaluate(`document.querySelector('.btn-pane-more').click();document.querySelector('.pane-menu[open] .btn-unpin').click()`);
  assert.ok(await evaluate(`!JSON.parse(localStorage.getItem('orch_slots')).includes('fixture-0')`), 'Close pane only unpins');
  assert.equal(requests.filter(r => r.path === '/api/pane-groups' && r.method === 'POST').length, 6, 'Only explicit group edits write group metadata');
  assert.deepEqual(requests.filter(r => r.method !== 'GET' && r.path !== '/api/pane-groups'), [
    {method:'POST',path:'/api/self-update/fetch'},
    ...Array.from({length:7},()=>({method:'POST',path:'/api/sessions/fixture-0/input'})),
    {method:'POST',path:'/api/self-update/fetch'},
    ...Array.from({length:2},()=>({method:'POST',path:'/api/sessions/fixture-0/input'})),
    {method:'POST',path:'/api/self-update/fetch'},
    {method:'POST',path:'/api/sessions/fixture-2/folders'},
    {method:'POST',path:'/api/sessions/fixture-2/ssh-file'},
  ], 'Only three boots, nine explicit mobile inputs and clicked files may mutate other state');
  // Completion must remain visible after Settings closes, without automatic approval.
  updateMode='delay';
  await evaluate(`document.querySelector('#btn-settings').click();document.querySelector('#btn-self-update').click();document.querySelector('#btn-self-update').click();`);
  for(let i=0;i<100&&!updateReply;i++) await pause(50);
  assert.ok(updateReply,'Verification starts');
  await evaluate(`document.querySelector('#settings-close-2').click()`);
  updateReply(); updateMode='ok';
  await waitFor(`document.querySelector('#self-update-reminder').open`);
  assert.equal(requests.filter(r=>r.path==='/api/self-update/verify').length,1,'Repeated clicks do not duplicate verification');
  assert.ok(await evaluate(`document.querySelector('#self-update-reminder-candidate').textContent.includes('bbbbbbb')`));
  assert.equal(updateVerifications.at(-1).full,false);
  assert.ok(await evaluate(`document.querySelector('#self-update-reminder-checks').textContent.includes('Full CI passed')`));
  assert.equal(await evaluate(`document.activeElement.id`),'self-update-later','Completion focuses the safe dismissal');
  assert.equal(updateApplies.length,0,'Completion never auto-applies');
  await screenshot('update-reminder-desktop');
  await evaluate(`document.querySelector('#self-update-later').click()`);
  await pause(200);
  assert.equal(await evaluate(`document.querySelector('#self-update-reminder').open`),false,'Later dismisses the reminder');
  assert.ok(await evaluate(`document.querySelector('#btn-self-update').classList.contains('verified')`),'Later preserves approval in Settings');
  await evaluate(`document.querySelector('#self-update-full').checked=true;document.querySelector('#btn-self-update').click()`);
  await waitFor(`document.querySelector('#self-update-reminder').open`);
  assert.equal(updateVerifications.at(-1).full,true);
  assert.ok(await evaluate(`document.querySelector('#self-update-reminder-checks').textContent.includes('Full local test suite passed')`));
  updateHead='d'.repeat(40);
  await evaluate(`document.querySelector('#self-update-approve').click()`);
  await waitFor(`!document.querySelector('#self-update-reminder').open`);
  assert.equal(updateApplies.length,0,'A stale reminder cannot approve a changed commit');
  assert.equal(requests.filter(r=>r.path==='/api/self-update/verify').length,2,'Stale approval does not start new verification');
  updateMode='failed';
  await evaluate(`document.querySelector('#btn-self-update').click()`);
  await waitFor(`document.querySelector('#btn-self-update').classList.contains('failed')`);
  assert.equal(await evaluate(`document.querySelector('#self-update-reminder').open`),false,'Failed verification never offers approval');
  updateMode='ok';
  await viewport(320,740);
  await evaluate(`document.querySelector('#btn-self-update').click()`);
  await waitFor(`document.querySelector('#self-update-reminder').open`);
  assert.ok(await evaluate(`(()=>{const r=document.querySelector('#self-update-reminder').getBoundingClientRect();return r.x>=0&&r.right<=innerWidth&&r.top>=0&&r.bottom<=innerHeight;})()`),'Approval reminder fits a narrow viewport');
  await screenshot('update-reminder-mobile');
  await evaluate(`document.querySelector('#self-update-approve').click();document.querySelector('#self-update-approve').click()`);
  await waitFor(`!document.querySelector('#self-update-reminder').open`);
  for(let i=0;i<100&&!updateApplies.length;i++) await pause(50);
  assert.deepEqual(updateApplies,[{branch:'agent/self-improve-fixture',verification_token:'fixture-'+updateHead,confirmation:'APPROVE',restart:true}],'Explicit approval applies exactly once with the verified token');
  // Hold a real UI request open, fill its intended slot, then return the result.
  await viewport(1280, 800);
  await evaluate(`document.querySelector('[data-run-id="fixture-1"] .btn-pane-more').click();document.querySelector('[data-run-id="fixture-1"] .btn-unpin').click();`);
  await evaluate(`document.querySelector('.empty-slot[data-slot="0"]').dispatchEvent(new KeyboardEvent('keydown',{key:'Enter',bubbles:true,cancelable:true}));document.querySelector('#new-agent').value='terminal';document.querySelector('#new-agent').dispatchEvent(new Event('change'));document.querySelector('#new-submit-bg').click();`);
  for (let i=0;i<50&&!pendingCreation;i++) await pause(100);
  assert.ok(pendingCreation, 'Enter on an empty pane can create a session');
  await evaluate(`document.querySelector('#new-close').click();document.querySelector('.session-item[data-id="fixture-1"]').click();`);
  // Wait for the deferred single-click result, including background-tab timer throttling.
  await waitFor(`JSON.parse(localStorage.getItem('orch_slots'))[0] === 'fixture-1'`);
  assert.equal(await evaluate(`JSON.parse(localStorage.getItem('orch_slots'))[0]`), 'fixture-1');
  pendingCreation.end(JSON.stringify({ ok: true, run_id: 'fixture-created' }));
  await pause(200);
  assert.deepEqual(await evaluate(`JSON.parse(localStorage.getItem('orch_slots')).slice(0,2)`), ['fixture-1','fixture-created'], 'A delayed create uses another empty pane');
  assert.ok(await evaluate(`document.querySelector('.empty-slot[data-slot="1"]').getAttribute('aria-busy') === 'true'`), 'Reserved pane remains pending before inventory arrives');
  // Restart only the selected agent, preserving the draft and any moved slot.
  assert.equal(await evaluate(`document.querySelector('[data-run-id="fixture-2"] .btn-restart-session').hidden`),true,'Terminal is not an agent restart target');
  await evaluate(`window.restartPrompts=[];window.restartAlerts=[];window.confirm=text=>{restartPrompts.push(text);return false};window.alert=text=>restartAlerts.push(text);document.querySelector('[data-run-id="fixture-1"] .btn-pane-more').click();document.querySelector('[data-run-id="fixture-1"] .btn-restart-session').click()`);
  assert.equal(pendingRestart,undefined,'Cancel sends no restart request');
  assert.ok(await evaluate(`restartPrompts[0].includes('interrupts running work')`),'Confirmation explains interruption');
  await evaluate(`window.confirm=()=>true;document.querySelector('[data-run-id="fixture-1"] .pane-input textarea').value='restart draft';document.querySelector('[data-run-id="fixture-1"] .btn-pane-more').click();document.querySelector('[data-run-id="fixture-1"] .btn-restart-session').click()`);
  for(let i=0;i<50&&!pendingRestart;i++) await pause(50);
  assert.ok(pendingRestart);
  pendingRestart.end(JSON.stringify({ok:false,stage:'stop',reason:'fixture exit timeout'}));
  pendingRestart=undefined;
  for(let i=0;i<50;i++) {
    if(await evaluate(`restartAlerts.length===1 && !document.querySelector('[data-run-id="fixture-1"] .btn-restart-session').disabled`)) break;
    await pause(50);
  }
  assert.ok(await evaluate(`restartAlerts[0].includes('fixture exit timeout')`),'Failure is actionable');
  assert.equal(await evaluate(`document.querySelector('[data-run-id="fixture-1"] .pane-input textarea').value`),'restart draft');
  const beforeRestartFrames=frameLoads;
  await evaluate(`document.querySelector('[data-run-id="fixture-1"] .btn-pane-more').click();document.querySelector('[data-run-id="fixture-1"] .btn-restart-session').click()`);
  for(let i=0;i<50&&!pendingRestart;i++) await pause(50);
  assert.ok(pendingRestart);
  await evaluate(`document.querySelector('[data-run-id="fixture-1"] .btn-restart-session').dispatchEvent(new Event('click'))`);
  assert.equal(requests.filter(r=>r.path.endsWith('/restart')).length,2,'Duplicate click while pending sends no request');
  sessions[1].alive=false;
  await clickIcon('#btn-refresh'); await pause(250);
  assert.ok(await evaluate(`JSON.parse(localStorage.getItem('orch_slots')).includes('fixture-1')`),'Polling retains restarting pane');
  assert.ok(await evaluate(`document.querySelector('[data-run-id="fixture-1"] .pane').inert`),'Restart blocks terminal input');
  assert.ok(await evaluate(`document.querySelector('[data-run-id="fixture-1"] .pane-input textarea').disabled`));
  await screenshot('agent-restarting');
  await evaluate(`document.querySelector('[data-run-id="fixture-2"] .btn-pane-more').click();{const move=document.querySelector('[data-run-id="fixture-2"] .pane-move-select');move.value='0';move.dispatchEvent(new Event('change'));}`);
  sessions.push({...sessions[1],alive:true,run_id:'fixture-restarted',tmux_session:'fixture-restarted'});
  pendingRestart.end(JSON.stringify({ok:true,run_id:'fixture-restarted',restarted_from:'fixture-1'}));
  for(let i=0;i<80;i++) {
    if(await evaluate(`!!document.querySelector('[data-run-id="fixture-restarted"] iframe')`)) break;
    await pause(100);
  }
  assert.equal(await evaluate(`JSON.parse(localStorage.getItem('orch_slots'))[2]`),'fixture-restarted','Restart follows moved pane instead of overwriting another pane');
  assert.equal(await evaluate(`document.querySelector('[data-run-id="fixture-restarted"] .pane-input textarea').value`),'restart draft');
  assert.equal(frameLoads,beforeRestartFrames+1,'Only the restarted pane attaches a new iframe');
  pendingRestart=undefined;
  await evaluate(`document.querySelector('[data-run-id="fixture-restarted"] .btn-pane-more').click();document.querySelector('[data-run-id="fixture-restarted"] .btn-restart-session').click()`);
  for(let i=0;i<50&&!pendingRestart;i++) await pause(50);
  assert.ok(pendingRestart);
  sessions.at(-1).alive=false;
  pendingRestart.end(JSON.stringify({ok:false,stage:'resume',reason:'fixture spawn failure',hint:'Use Resume on the saved source'}));
  for(let i=0;i<50;i++) {
    if(await evaluate(`restartAlerts.length===2`)) break;
    await pause(50);
  }
  await clickIcon('#btn-refresh'); await pause(250);
  assert.equal(await evaluate(`JSON.parse(localStorage.getItem('orch_slots'))[2]`),'fixture-restarted','Stopped source remains available after failed restart');
  assert.equal(await evaluate(`document.querySelector('[data-run-id="fixture-restarted"] .pane-input textarea').value`),'restart draft','Failed launch preserves draft');
  assert.equal(requests.filter(r=>r.path.endsWith('/kill')).length,0,'UI never escalates restart to a force kill');
  systemBrowserAvailable=true;
  await evaluate(`localStorage.removeItem('siling_system_browser');localStorage.setItem('siling_open_links_internally','0')`);
  await cdp('Page.reload');
  for(let i=0;i<100;i++) {
    if(await evaluate(`document.querySelector('#settings-system-browser')?.disabled===false && !!document.querySelector('.pane iframe')?.contentDocument?.querySelector('textarea')`))break;
    await pause(100);
  }
  assert.equal(await evaluate(`document.querySelector('#settings-system-browser').checked`),true);
  // Reload preserves intentionally empty saved slots. Explicitly reopen the
  // source used by later Files/Link checks instead of relying on auto-fill.
  await evaluate(`document.querySelector('.session-item[data-id="fixture-0"]').click()`);
  await waitFor(`!!document.querySelector('#grid [data-run-id="fixture-0"] .btn-link-folder')`);
  await evaluate(`window.webOpens=[];window.webAlerts=[];window.open=url=>webOpens.push(url);window.alert=message=>webAlerts.push(message)`);
  const nativeUrl='https://example.invalid/native?redirect_uri=http%3A%2F%2Flocalhost%3A1234%2Fcallback&state=exact-value';
  await evaluate(`silingOpenWebUrl(${JSON.stringify(nativeUrl)},document.querySelector('.pane iframe').contentWindow)`);
  for(let i=0;i<50&&systemBrowserOpens.length<1;i++)await pause(50);
  assert.deepEqual(systemBrowserOpens,[nativeUrl]);
  assert.deepEqual(await evaluate('webOpens'),[],'Native opening does not also open a PWA tab');
  assert.equal(await evaluate(`silingOpenWebUrl(${JSON.stringify(nativeUrl)},window)`),false,'Unrecognized source cannot use terminal bridge');
  await evaluate(`(()=>{const a=document.createElement('a');a.dataset.openWebLink='';a.href=${JSON.stringify(nativeUrl)};document.body.append(a);a.click();a.remove();})()`);
  for(let i=0;i<50&&systemBrowserOpens.length<2;i++)await pause(50);
  assert.deepEqual(systemBrowserOpens,[nativeUrl,nativeUrl],'Markdown/Files anchors share native route');
  await evaluate(`{const s=document.querySelector('#settings-system-browser');s.checked=false;s.dispatchEvent(new Event('change'));}silingOpenWebUrl(${JSON.stringify(nativeUrl)},document.querySelector('.pane iframe').contentWindow)`);
  assert.deepEqual(await evaluate('webOpens'),[nativeUrl],'Opt-out uses browser window.open');
  assert.equal(await evaluate(`localStorage.getItem('siling_system_browser')`),'0');
  await evaluate(`{const s=document.querySelector('#settings-system-browser');s.checked=true;s.dispatchEvent(new Event('change'));const i=document.querySelector('#settings-open-links-internally');i.value='iframe';i.dispatchEvent(new Event('change'));}silingOpenWebUrl(location.origin+'/fixture-tty/web',document.querySelector('.pane iframe').contentWindow)`);
  assert.equal(await evaluate(`document.querySelector('#projects-browser-modal').hidden`),false,'Internal setting takes precedence');
  assert.equal(systemBrowserOpens.length,2);
  failBrowserOpen=true;
  await evaluate(`{const i=document.querySelector('#settings-open-links-internally');i.value='external';i.dispatchEvent(new Event('change'));}silingOpenWebUrl(${JSON.stringify(nativeUrl)},document.querySelector('.pane iframe').contentWindow)`);
  for(let i=0;i<50;i++){if(await evaluate('webAlerts.length>0'))break;await pause(50);}
  assert.equal(systemBrowserOpens.length,3,'One request, without automatic retries');
  assert.equal(await evaluate('webAlerts.length'),1,'System failure is visible');
  assert.deepEqual(await evaluate('webOpens'),[nativeUrl],'Failure never silently opens a duplicate in another profile');
  console.log('PASS: system browser routing, remote-device fallback, opt-out, internal precedence and failure handling');
  // The embedded web fixture also increments frameLoads. Finish its async
  // navigation before measuring whether the next dialog reloads a terminal.
  await waitFor(`Array.from(document.querySelectorAll('.pane iframe, #projects-browser-modal iframe')).every(f=>f.contentDocument?.querySelector('textarea'))`);
  for(let i=0;i<80;i++) {
    if(await evaluate(`Array.from(document.querySelectorAll('.pane-card:not(.ended-session):not(.empty-slot)')).every(card=>card.querySelector('.pane-node-badge.offline') || card.querySelector('iframe')?.contentDocument?.querySelector('textarea'))`))break;
    await pause(100);
  }
  const beforeFileContextFrames=frameLoads;
  await evaluate(`document.querySelector('[data-run-id="fixture-2"] .btn-pane-more').click();document.querySelector('[data-run-id="fixture-2"] .btn-terminal-files').click()`);
  for(let i=0;i<50;i++){if(await evaluate(`!!document.querySelector('dialog[open] [data-text]')`))break;await pause(50);}
  assert.ok(await evaluate(`!!document.querySelector('dialog[open] [data-context]')`),'Ordinary Terminal exposes file context and selected-text discovery');
  const discoveryRequests=()=>requests.filter(r=>r.path.endsWith('/discover-files')).length;
  const beforeInvalid=discoveryRequests();
  for(const invalid of ['', '   ', 'x'.repeat(16001)]) {
    await evaluate(`document.querySelector('dialog[open] [data-text]').value=${JSON.stringify(invalid)};document.querySelector('dialog[open] [data-model]').click()`);
    await pause(100);
    assert.equal(discoveryRequests(),beforeInvalid,'Invalid text must never be sent to Claude');
    assert.ok(await evaluate(`document.querySelector('dialog[open] [data-status]').textContent.length>0`));
  }
  await evaluate(`document.querySelector('dialog[open] [data-load]').click()`);
  for(let i=0;i<50;i++){if(await evaluate(`document.querySelector('dialog[open] [data-text]').value.includes('history-')`))break;await pause(50);}
  assert.ok(await evaluate(`document.querySelector('dialog[open] [data-text]').value.includes('history-')`),'Load terminal output without a selection');
  assert.equal(discoveryRequests(),beforeInvalid,'Reading output does not call Claude or discover files');
  await evaluate(`document.querySelector('dialog[open] [data-text]').value='reports/test.md';document.querySelector('dialog[open] [data-scan]').click()`);
  for(let i=0;i<50;i++){if(await evaluate(`document.querySelector('dialog[open] [data-results]')?.children.length===1`))break;await pause(50);}
  assert.equal(await evaluate(`document.querySelector('dialog[open] [data-results] button').textContent`),'/remote/work/reports/test.md');
  await evaluate(`document.querySelector('dialog[open] [data-model]').click()`);
  for(let i=0;i<50;i++){if(linkSubmissions.length)break;await pause(50);}
  assert.equal(linkSubmissions[0].text,'reports/test.md');
  assert.equal(linkSubmissions[0].source,'fixture-2');
  assert.equal(linkSubmissions[0].context_id,'fixture-context');
  assert.equal(frameLoads,beforeFileContextFrames,'File context dialog preserves terminal frames');
  linkJobs.get('fixture-2').status='failed';
  linkJobs.get('fixture-2').errors=[
    {path:'~/missing.html',error:'File not found; check the path and selected base directory'},
    {path:'<img src=x onerror=alert(1)>',error:'File could not be verified or linked'},
  ];
  await waitFor(`document.querySelector('dialog[open] [data-jobs]').textContent.includes('~/missing.html')`);
  assert.ok(await evaluate(`document.querySelector('dialog[open] [data-jobs]').textContent.includes('File not found')`),'Background failures expose a useful per-path reason');
  assert.equal(await evaluate(`document.querySelectorAll('dialog[open] [data-jobs] img').length`),0,'Path error text cannot inject HTML');
  linkJobs.get('fixture-2').status='running';linkJobs.get('fixture-2').errors=[];
  await waitFor(`!document.querySelector('dialog[open] [data-jobs]').textContent.includes('~/missing.html')`);
  await screenshot('terminal-file-context');
  await evaluate(`document.querySelector('dialog[open] [data-save]').click()`);await pause(150);
  await evaluate(`document.querySelector('dialog[open] [data-close]').click()`);
  await evaluate(`(async()=>{
    const controller=window.SilingTerminalFiles.create({
      api:async()=>({configured:true,current:{id:'viewport'},contexts:[{id:'viewport'}],settings:{}}),
      openViewer:()=>{},
    });
    const buffer={viewportY:10,getLine:y=>({translateToString:()=>y===10?'x'.repeat(16001):'wrong row'})};
    const term={getSelection:()=>'',rows:1,buffer:{active:buffer}};
    controller.states.set('viewport',{frame:{contentWindow:{term}}});
    await controller.configure('viewport','initial');
    document.querySelector('dialog[open] [data-load]').click();
  })()`);
  assert.equal(await evaluate(`document.querySelector('dialog[open] [data-text]').value`),'x'.repeat(16000),'Viewport text is bounded and does not read unrelated rows');
  assert.ok(await evaluate(`document.querySelector('dialog[open] [data-status]').textContent.includes('16000')`),'Truncation is explicit');
  await evaluate(`document.querySelector('dialog[open] [data-close]').click()`);
  console.log('PASS: ordinary Terminal file context, selected relative file discovery, persistence UI and frame preservation');
  const framesBeforePrivate=frameLoads;
  const privateCard='[data-run-id="fixture-2"]';
  const promptsBeforeConfig=sentPrompts.length;
  await evaluate(`document.querySelector('${privateCard} .pane-input textarea').value='config test preserved draft'`);
  const openPrivate=async(card=privateCard)=>{
    await evaluate(`document.querySelector('${card} .btn-pane-more').click();document.querySelector('${card} .btn-secret-input').click()`);
    await waitFor(`!!document.querySelector('.secret-config-dialog[open]')`);
  };
  const privateValue=()=>evaluate(`document.querySelector('.secret-config-dialog [data-value]').value`);
  const closeConfig=async()=>{await evaluate(`document.querySelector('.secret-config-dialog [data-close]').click()`);await waitFor(`!document.querySelector('.secret-config-dialog')`);};
  const fillConfig=async(value)=>evaluate(`{const d=document.querySelector('.secret-config-dialog');d.querySelector('[data-directory]').value='/fixture/config';d.querySelector('[data-name]').value='SLACK_BOT_TOKEN';d.querySelector('[data-value]').value=${JSON.stringify(value)};d.querySelector('[data-confirm]').checked=true;}`);
  for(const language of ['zh','en']) {
    await evaluate(`{const c=document.querySelector('[data-appearance="language"]');c.value=${JSON.stringify(language)};c.dispatchEvent(new Event('change'));}`);
    await openPrivate();
    assert.equal(await evaluate(`document.querySelector('.secret-config-dialog [data-value]').type`),'password');
    assert.equal(await evaluate(`document.querySelector('.secret-config-dialog [data-value]').autocomplete`),'new-password');
    assert.equal(await evaluate(`document.querySelector('.secret-config-dialog').textContent.includes(${JSON.stringify(language==='zh'?'明文':'plaintext')})`),true);
    await fillConfig('fixture-config-cancel');
    await cdp('Input.dispatchKeyEvent',{type:'keyDown',key:'Escape',code:'Escape',windowsVirtualKeyCode:27});
    await cdp('Input.dispatchKeyEvent',{type:'keyUp',key:'Escape',code:'Escape',windowsVirtualKeyCode:27});
    await waitFor(`!document.querySelector('.secret-config-dialog')`);
    assert.equal(privateSubmissions.length,0,'Cancel never submits a key');
  }
  await openPrivate('[data-run-id="fixture-0"]');
  assert.equal(await privateValue(),'');
  await evaluate(`document.querySelector('.secret-config-dialog [data-value]').value='fixture-config-hidden';Object.defineProperty(document,'hidden',{configurable:true,value:true});document.dispatchEvent(new Event('visibilitychange'));delete document.hidden`);
  assert.equal(await privateValue(),'','Hiding the tab clears the key');
  const storageBeforePrivate=await evaluate(`JSON.stringify(localStorage)`);
  privateMode='delay'; await fillConfig('fixture-config-中文');
  await evaluate(`document.querySelector('.secret-config-dialog [data-submit]').click();document.querySelector('.secret-config-dialog [data-submit]').click()`);
  await waitFor(`document.querySelector('.secret-config-dialog [data-submit]').disabled`);
  assert.equal(await privateValue(),'','Submitting immediately clears the key');
  for(let i=0;i<50&&!privateReply;i++) await pause(50);
  assert.equal(privateSubmissions.length,1,'Duplicate click writes once');
  assert.deepEqual(privateSubmissions[0],{path:'/api/sessions/fixture-0/secret-config',directory:'/fixture/config',host:'',name:'SLACK_BOT_TOKEN',value:'fixture-config-中文',confirm:true});
  privateReply();privateReply=null;
  await waitFor(`document.querySelector('.secret-config-dialog [data-status]').textContent.includes('Saved')`);
  await closeConfig();
  assert.equal(await evaluate(`JSON.stringify(localStorage)`),storageBeforePrivate,'No credential or configuration fields enter browser storage');
  for(const mode of ['failure','unauthorized']) {
    privateMode=mode;await openPrivate();await fillConfig('fixture-config-never-reflect');
    await evaluate(`document.querySelector('.secret-config-dialog [data-submit]').click()`);
    await waitFor(`!!document.querySelector('.secret-config-dialog [data-status]').textContent`);
    assert.equal(await privateValue(),'');
    assert.ok(await evaluate(`!document.querySelector('.secret-config-dialog').textContent.includes('fixture-config-never-reflect')`));
    assert.ok(await evaluate(`document.querySelector('.secret-config-dialog [data-status]').textContent.includes('Check the destination')`));
    await closeConfig();
  }
  assert.equal(privateSubmissions.length,3,'Failures never replay keys');
  assert.equal(sentPrompts.length,promptsBeforeConfig,'Config writes never use agent messaging');
  assert.equal(await evaluate(`document.querySelector('${privateCard} .pane-input textarea').value`),'config test preserved draft');
  assert.equal(frameLoads,framesBeforePrivate,'Configuration preserves terminal frames');
  assert.equal(requests.filter(r=>r.path.endsWith('/secret-input')).length,0,'Retired terminal input is never called');
  await cdp('Emulation.setDeviceMetricsOverride',{width:900,height:844,deviceScaleFactor:1,mobile:true});
  await openPrivate();
  await evaluate(`{const d=document.querySelector('.secret-config-dialog');d.querySelector('[data-destination]').value='ssh';d.querySelector('[data-destination]').dispatchEvent(new Event('change'));}`);
  assert.equal(await evaluate(`document.querySelector('.secret-config-dialog [data-host-label]').hidden`),false);
  await fillConfig('fixture-config-target-change');
  await evaluate(`{const d=document.querySelector('.secret-config-dialog');d.querySelector('[data-destination]').value='node';d.querySelector('[data-destination]').dispatchEvent(new Event('change'));}`);
  assert.equal(await privateValue(),'','Changing destination clears the secret and confirmation');
  assert.equal(await evaluate(`document.querySelector('.secret-config-dialog [data-confirm]').checked`),false);
  assert.ok(await evaluate(`(()=>{const r=document.querySelector('.secret-config-dialog').getBoundingClientRect();return r.x>=0&&r.right<=innerWidth&&r.height<=innerHeight;})()`),'Configuration fits a narrow screen');
  await screenshot('secret-config-narrow'); await closeConfig();
  await viewport(1280,800);
  console.log('PASS: bilingual secret configuration, masked values, cancellation, tab clearing, exact destination, no messages/storage/terminal input, failed-auth protection and narrow pane layout');
  const framesBeforeBroker=frameLoads;
  const promptsBeforeBroker=sentPrompts.length;
  const openBroker=async()=>{
    await evaluate(`document.querySelector('${privateCard} .btn-pane-more').click();document.querySelector('${privateCard} .btn-secret-operations').click()`);
    await waitFor(`!!document.querySelector('.secret-operations-dialog[open] [data-operations]')?.textContent`);
    assert.ok(await evaluate(`(()=>{const d=document.querySelector('.secret-operations-dialog');return d.querySelector('h2').getBoundingClientRect().top>=d.getBoundingClientRect().top;})()`),'Opening the dialog keeps its title and service choice in view');
  };
  const closeBroker=async()=>{await evaluate(`document.querySelector('.secret-operations-dialog [data-close]').click()`);await waitFor(`!document.querySelector('.secret-operations-dialog')`);};
  for(const language of ['zh','en']) {
    await evaluate(`{const c=document.querySelector('[data-appearance="language"]');c.value=${JSON.stringify(language)};c.dispatchEvent(new Event('change'));}`);
    await openBroker();
    assert.equal(await evaluate(`document.querySelector('.secret-operations-dialog [data-value]').type`),'password');
    await screenshot('secret-operations-'+language);
    await evaluate(`document.querySelector('.secret-operations-dialog [data-value]').value='fixture-broker-cancel'`);
    await closeBroker();
  }
  assert.equal(brokerRegistrations.length,0,'Cancel does not save or send a key');
  await openBroker();
  const storageBeforeBroker=await evaluate(`JSON.stringify(localStorage)`);
  assert.equal(await evaluate(`document.querySelector('.secret-operations-dialog [data-name]').value`),'slack_check');
  assert.equal(await evaluate(`document.querySelector('.secret-operations-dialog [data-advanced]').open`),false);
  assert.equal(await evaluate(`document.querySelector('.secret-operations-dialog [data-url-field]').hidden`),true);
  await evaluate(`{const d=document.querySelector('.secret-operations-dialog');d.querySelector('[data-value]').value='fixture-preset-change';const c=d.querySelector('[data-service]');c.value='custom';c.dispatchEvent(new Event('change'));}`);
  assert.equal(await evaluate(`document.querySelector('.secret-operations-dialog [data-value]').value`),'','Changing service clears the key');
  assert.equal(await evaluate(`document.querySelector('.secret-operations-dialog [data-url]').required`),true);
  assert.equal(await evaluate(`document.querySelector('.secret-operations-dialog [data-method]').value`),'GET');
  await evaluate(`{const c=document.querySelector('.secret-operations-dialog [data-service]');c.value='slack';c.dispatchEvent(new Event('change'));document.querySelector('.secret-operations-dialog [data-value]').value='fixture-slack-private-123456';document.querySelector('.secret-operations-dialog [data-submit]').click();}`);
  await waitFor(`document.querySelector('.secret-operation-row')?.textContent.includes('slack_check')`);
  assert.deepEqual(brokerRegistrations[0],{scope:'fixture-2',name:'slack_check',url:'https://slack.com/api/auth.test',method:'POST',auth:'bearer',body:'',value:'fixture-slack-private-123456',ttl:900},'Preset needs only the key, sends fixed settings and defaults to 15 minutes');
  assert.equal(await evaluate(`document.querySelector('.secret-operations-dialog [data-value]').value`),'');
  await evaluate(`document.querySelector('.secret-operation-row button:last-child').click()`);
  await waitFor(`!document.querySelector('.secret-operation-row')`);
  await evaluate(`{const d=document.querySelector('.secret-operations-dialog');const c=d.querySelector('[data-service]');c.value='custom';c.dispatchEvent(new Event('change'));d.querySelector('[data-advanced]').open=true;}`);

  await evaluate(`document.querySelector('.secret-operations-dialog [data-value]').value='fixture-broker-hidden';Object.defineProperty(document,'hidden',{configurable:true,value:true});document.dispatchEvent(new Event('visibilitychange'));delete document.hidden`);
  assert.equal(await evaluate(`document.querySelector('.secret-operations-dialog [data-value]').value`),'');
  await evaluate(`{const d=document.querySelector('.secret-operations-dialog');d.querySelector('[data-name]').value='deploy';d.querySelector('[data-url]').value='https://api.example.test/deploy';d.querySelector('[data-value]').value='fixture-broker-private-123456';d.querySelector('[data-method]').value='POST';d.querySelector('[data-method]').dispatchEvent(new Event('change'));d.querySelector('[data-body]').value='{"action":"deploy"}';d.querySelector('[data-submit]').click();d.querySelector('[data-submit]').click();}`);
  await waitFor(`document.querySelector('.secret-operation-row')?.textContent.includes('deploy')`);
  assert.equal(brokerRegistrations.length,2,'Double save creates one custom operation after the preset');
  assert.equal(brokerRegistrations[1].scope,'fixture-2');
  assert.equal(brokerRegistrations[1].body,'{"action":"deploy"}');
  assert.equal(await evaluate(`document.querySelector('.secret-operations-dialog [data-value]').value`),'');
  assert.ok(await evaluate(`!document.querySelector('.secret-operations-dialog').textContent.includes('fixture-broker-private-123456')`));
  assert.equal(await evaluate(`JSON.stringify(localStorage)`),storageBeforeBroker,'Credential management never writes browser storage');
  assert.equal(sentPrompts.length,promptsBeforeBroker,'Registering keys never injects agent messages');
  assert.equal(frameLoads,framesBeforeBroker,'Credential management never reloads terminal frames');
  await evaluate(`window.brokerCopies=[];Object.defineProperty(navigator.clipboard,'writeText',{configurable:true,value:async value=>brokerCopies.push(value)});document.querySelector('.secret-operation-row button').click()`);
  await waitFor(`brokerCopies.length===1`);
  assert.deepEqual(await evaluate('brokerCopies'),['siling secret call deploy'],'Only the reference reaches clipboard');
  await evaluate(`document.querySelector('.secret-operation-row button:last-child').click()`);
  await waitFor(`!document.querySelector('.secret-operation-row')`);
  brokerFailure=true;
  await evaluate(`{const d=document.querySelector('.secret-operations-dialog');d.querySelector('[data-value]').value='fixture-broker-never-reflect';d.querySelector('[data-submit]').click();}`);
  await waitFor(`document.querySelector('.secret-operations-dialog [data-status]').textContent.includes('Unable to save')`);
  assert.ok(await evaluate(`!document.querySelector('.secret-operations-dialog').textContent.includes('fixture-broker-never-reflect')`));
  assert.equal(await evaluate(`document.querySelector('.secret-operations-dialog [data-value]').value`),'');
  await closeBroker();brokerFailure=false;
  await cdp('Emulation.setDeviceMetricsOverride',{width:900,height:844,deviceScaleFactor:1,mobile:true});
  await openBroker();
  assert.ok(await evaluate(`(()=>{const r=document.querySelector('.secret-operations-dialog').getBoundingClientRect();return r.x>=0&&r.right<=innerWidth&&r.top>=0&&r.bottom<=innerHeight;})()`),'Secret operation dialog fits a narrow viewport');
  await screenshot('secret-operations-narrow');await closeBroker();
  await viewport(1280,800);
  console.log('PASS: Slack preset, custom API advanced settings, destination clearing, bilingual broker management, cleared credentials, no storage/agent messages, reference-only clipboard, revoke, literal errors and narrow pane layout');
  const promptsBeforeLink=sentPrompts.length;
  for(const language of ['zh','en']) {
    await evaluate(`{const c=document.querySelector('[data-appearance="language"]');c.value=${JSON.stringify(language)};c.dispatchEvent(new Event('change'));document.querySelector('[data-run-id="fixture-2"] .btn-link-folder').click();}`);
    await waitFor(`!!document.querySelector('dialog[open] [data-jobs] button')`);
    assert.equal(sentPrompts.length,promptsBeforeLink,'Link never sends input to the source agent');
    assert.ok(await evaluate(`document.querySelector('dialog[open] [data-jobs]').textContent.includes('/remote/work')`),'Reopened dialog recovers source-bound job');
    await screenshot('background-link-' + language);
    if(language==='en') {
      await evaluate(`document.querySelector('dialog[open] [data-jobs] button').click()`);
      await waitFor(`document.querySelector('dialog[open] [data-jobs]').textContent.includes('Cancelled')`);
    }
    await evaluate(`document.querySelector('dialog[open] [data-close]').click()`);
  }
  assert.equal(frameLoads,beforeFileContextFrames,'Background Link preserves terminal frames');
  console.log('PASS: background Link submission, source binding, reconnect, cancellation, bilingual UI and no terminal injection');
  await viewport(390,844);
  await evaluate(`document.querySelector('[data-run-id="fixture-2"] .btn-link-folder').click()`);
  await waitFor(`!!document.querySelector('dialog[open] [data-jobs] button')`);
  await screenshot('background-link-narrow');
  await cdp('Input.dispatchKeyEvent',{type:'keyDown',key:'Escape',code:'Escape',windowsVirtualKeyCode:27});
  await cdp('Input.dispatchKeyEvent',{type:'keyUp',key:'Escape',code:'Escape',windowsVirtualKeyCode:27});
  await waitFor(`!document.querySelector('dialog[open] [data-jobs]')`);
  delayLinkRun='fixture-2';
  await evaluate(`document.querySelector('[data-run-id="fixture-2"] .btn-link-folder').click()`);
  for(let i=0;i<40&&!delayedLinkReply;i++) await pause(25);
  assert.ok(delayedLinkReply);
  await evaluate(`document.querySelector('dialog[open] [data-close]').click();document.querySelector('[data-run-id="fixture-0"] .btn-link-folder').click()`);
  await waitFor(`!!document.querySelector('dialog[open] [data-jobs]')`);
  delayedLinkReply();await pause(150);
  assert.equal(await evaluate(`document.querySelector('dialog[open] [data-jobs]').children.length`),0,'Late response from closed source cannot populate a different pane dialog');
  await evaluate(`document.querySelector('dialog[open] [data-close]').click()`);
  await viewport(1280,800);
  console.log('PASS: narrow Link, keyboard dismissal and stale response isolation');
  await pause(1200); // Allow the two-at-a-time desktop attachment queue to settle.
  await waitFor(`Array.from(document.querySelectorAll('.pane iframe')).every(f=>f.contentDocument?.querySelector('textarea'))`);
  const workflowFrames = frameLoads;
  const workflowPaneCount = await evaluate(`document.querySelectorAll('.pane iframe').length`);
  // Resource IDs, editable roles, explicit workflows, and keyboard/narrow layouts.
  const artifact = linkedFixtures.get('fixture-0')[0];
  Object.assign(artifact, {artifact_id:'artifact-fixture',availability:'verified',snapshot:false,checked_at:'2026-01-01T00:00:00Z',
    artifact:{id:'artifact-fixture',purpose:'reference',host:'local',source_run_id:'original-attempt',description:'Fixture evidence'}});
  await evaluate(`document.querySelector('[data-run-id="fixture-0"] .btn-folders').click()`);
  await waitFor(`!!document.querySelector('.artifact-purpose')`);
  assert.ok(artifactPreviewRequests.includes('artifact-fixture'),'Preview requests use a resource ID');
  assert.ok(await evaluate(`document.querySelector('#folder-modal-list').textContent.includes('Verified file')`));
  await evaluate(`{const select=document.querySelector('.artifact-purpose');select.value='deliverable';select.dispatchEvent(new Event('change'));}`);
  await waitFor(`document.querySelector('.artifact-purpose').value==='deliverable'`);await pause(100);
  assert.equal(artifact.artifact.purpose,'deliverable');
  await screenshot('artifact-provenance');
  await evaluate(`document.querySelector('#folder-modal-close').click();document.querySelector('#btn-workflows').click()`);
  await waitFor(`document.querySelector('#workflow-list').textContent.includes('No workflows')`);
  assert.equal(await evaluate(`document.querySelector('#workflow-start').disabled`),true);
  await evaluate(`document.querySelector('#workflow-modal details').open=true;document.querySelector('#workflow-validate').click()`);
  await waitFor(`!document.querySelector('#workflow-start').disabled`);
  await evaluate(`document.querySelector('#workflow-spec').dispatchEvent(new Event('input'))`);
  assert.equal(await evaluate(`document.querySelector('#workflow-start').disabled`),true,'Editing invalidates reviewed graph');
  await evaluate(`document.querySelector('#workflow-validate').click()`);
  await waitFor(`!document.querySelector('#workflow-start').disabled`);
  await evaluate(`document.querySelector('#workflow-start').click();document.querySelector('#workflow-start').click()`);
  await waitFor(`!!document.querySelector('[data-workflow-action="approve"]')`);
  assert.equal(workflowSubmissions.length,1,'Double click cannot submit two workflow starts');
  assert.ok(workflowSubmissions[0].request_id);
  for (const language of ['zh','en']) {
    await viewport(390,844);
    await evaluate(`{const c=document.querySelector('[data-appearance="language"]');c.value=${JSON.stringify(language)};c.dispatchEvent(new Event('change'));}`);
    assert.equal(await evaluate(`document.querySelector('#workflow-title').textContent`),language==='zh'?'工作流':'Workflows');
    assert.equal(await evaluate(`document.querySelector('[data-workflow-action="approve"]').textContent`),language==='zh'?'批准':'Approve');
    await screenshot('workflow-narrow-'+language);
    assert.ok(await evaluate(`document.querySelector('#workflow-modal').getBoundingClientRect().width<=390`));
  }
  await evaluate(`document.querySelector('[data-workflow-action="approve"]').click()`);
  await waitFor(`document.querySelector('#workflow-list').textContent.includes('succeeded')`);
  await cdp('Input.dispatchKeyEvent',{type:'keyDown',key:'Escape',code:'Escape',windowsVirtualKeyCode:27});
  await cdp('Input.dispatchKeyEvent',{type:'keyUp',key:'Escape',code:'Escape',windowsVirtualKeyCode:27});
  await waitFor(`!document.querySelector('#workflow-modal').open`);
  assert.equal(await evaluate(`document.querySelector('#workflow-modal').open`),false,'Escape closes the keyboard-accessible workflow dialog');
  await viewport(1280,800);
  await waitFor(`document.querySelectorAll('.pane iframe').length===${workflowPaneCount} && Array.from(document.querySelectorAll('.pane iframe')).every(f=>f.contentDocument?.querySelector('textarea'))`);
  assert.equal(frameLoads,workflowFrames+workflowPaneCount,'Only desktop return reconnects suspended workflow displays');
  console.log('PASS: artifact resource IDs, role persistence, workflow review/start/approval, narrow bilingual UI and Escape');
  sessions[0].lifecycle={execution:'waiting_user',connection:'available',source:'claude-hook',observed_at:1735689600,
    logical_session_id:'session-fixture',execution_id:'fixture-0',previous_execution_id:'fixture-previous',native_resume_id:'native-fixture'};
  await evaluate(`document.querySelector('#btn-refresh').click()`);
  await waitFor(`document.querySelector('[data-run-id="fixture-0"] .dot').title.includes('session-fixture')`);
  const lifecycleTitle=await evaluate(`document.querySelector('[data-run-id="fixture-0"] .dot').title`);
  for(const fragment of ['Execution: waiting_user','Connection: available','claude-hook','fixture-previous','native-fixture']) assert.ok(lifecycleTitle.includes(fragment));
  assert.equal(await evaluate(`document.querySelector('[data-run-id="fixture-0"] .dot').tabIndex`),0);
  console.log('PASS: lifecycle source/time, connection/execution and attempt lineage are exposed to keyboard and assistive technology');


  await evaluate(`document.querySelector('#projects-browser-modal-close').click()`);
  const ended=sessions.find(s=>s.run_id==='fixture-2');
  ended.alive=false;ended.agent='codex';ended.resume_id='fixture-native-resume';
  await evaluate(`document.querySelector('#btn-refresh').click()`);await pause(250);
  await waitFor(`document.querySelector('#conn-status').textContent.startsWith('Alive 3 · Ended 3 · Total 6 · ')`);
  await evaluate(`{const c=document.querySelector('[data-appearance="language"]');c.value='zh';c.dispatchEvent(new Event('change'));}`);
  assert.match(await evaluate(`document.querySelector('#conn-status').textContent`), /^存活 3 · 已结束 3 · 总计 6 · /);
  await screenshot('session-counts-zh');
  await evaluate(`{const c=document.querySelector('[data-appearance="language"]');c.value='en';c.dispatchEvent(new Event('change'));}`);
  await screenshot('session-counts-en');
  const endedSlot=await evaluate(`JSON.parse(localStorage.getItem('orch_slots')).indexOf('fixture-2')`);
  assert.ok(endedSlot>=0,'Ended pane remains in its slot');
  assert.ok(await evaluate(`document.querySelector('[data-run-id="fixture-2"] .pane-ended-notice').textContent.includes('read-only')`));
  assert.equal(await evaluate(`document.querySelector('[data-run-id="fixture-2"] .btn-resume-ended').hidden`),false);
  assert.equal(await evaluate(`document.querySelector('[data-run-id="fixture-2"] .pane-input textarea').disabled`),true);
  assert.equal(await evaluate(`!!document.querySelector('[data-run-id="fixture-2"] iframe')`),false,'Ended terminal becomes a log view');
  await screenshot('ended-session-resume');
  ended.resume_id='';await evaluate(`document.querySelector('#btn-refresh').click()`);
  await waitFor(`document.querySelector('[data-run-id="fixture-2"] .btn-resume-ended')?.hidden===true`);
  assert.equal(await evaluate(`document.querySelector('[data-run-id="fixture-2"] .btn-resume-ended').hidden`),true,'Missing metadata does not advertise recovery');
  ended.resume_id='fixture-native-resume';await evaluate(`document.querySelector('#btn-refresh').click()`);
  await waitFor(`document.querySelector('.pane-card[data-run-id="fixture-2"] .btn-resume-ended')?.hidden===false`);
  const stoppedBefore=requests.filter(r=>/\/(stop|kill)$/.test(r.path)).length;
  await evaluate(`document.querySelector('[data-run-id="fixture-2"] .btn-resume-ended').click()`);
  for(let i=0;i<50&&!pendingResume;i++)await pause(50);
  assert.deepEqual(resumeBody,{run_id:'fixture-2',node_id:'local',mode:'background'});
  await evaluate(`document.querySelector('[data-run-id="fixture-2"] .btn-recover-session').dispatchEvent(new Event('click'))`);
  assert.equal(requests.filter(r=>r.path==='/api/resume').length,1,'Pending recovery cannot be duplicated from another button');
  pendingResume.writeHead(500);pendingResume.end(JSON.stringify({detail:'Fixture resume failure'}));pendingResume=undefined;
  await pause(300);
  assert.equal(await evaluate(`document.querySelector('[data-run-id="fixture-2"] .btn-resume-ended').disabled`),false,'Failed recovery can be retried');
  assert.equal(await evaluate(`JSON.parse(localStorage.getItem('orch_slots'))[${endedSlot}]`),'fixture-2');
  await evaluate(`document.querySelector('[data-run-id="fixture-2"] .btn-resume-ended').click()`);
  for(let i=0;i<50&&!pendingResume;i++)await pause(50);
  sessions.push({...ended,alive:true,run_id:'fixture-resumed',tmux_session:'fixture-resumed'});
  pendingResume.end(JSON.stringify({ok:true,run_id:'fixture-resumed'}));
  for(let i=0;i<80;i++){if(await evaluate(`!!document.querySelector('[data-run-id="fixture-resumed"] iframe')`))break;await pause(100);}
  assert.equal(await evaluate(`JSON.parse(localStorage.getItem('orch_slots'))[${endedSlot}]`),'fixture-resumed','Recovery replaces its original pane');
  assert.equal(requests.filter(r=>/\/(stop|kill)$/.test(r.path)).length,stoppedBefore,'Ended-session recovery never stops or kills another process');
  console.log('PASS: ended log notice, recovery eligibility, failure retry, duplicate prevention and same-slot recovery');
  const reopened=sessions.find(s=>s.run_id==='fixture-resumed');
  reopened.agent='terminal';reopened.alive=false;reopened.resume_id='';
  pendingResume=undefined;
  await evaluate(`document.querySelector('#btn-refresh').click()`);
  const reopenButton='[data-run-id="fixture-resumed"] .btn-resume-ended';
  await waitFor(`document.querySelector('${reopenButton}')?.textContent==='Reopen terminal' && !document.querySelector('${reopenButton}').hidden`);
  assert.equal(await evaluate(`document.querySelector('${reopenButton}').hidden`),false,'Ended shell can reopen without an agent id');
  assert.equal(await evaluate(`document.querySelector('${reopenButton}').textContent`),'Reopen terminal');
  await screenshot('ended-terminal-reopen');
  await evaluate(`document.querySelector('${reopenButton}').click()`);
  for(let i=0;i<50&&!pendingResume;i++)await pause(50);
  assert.deepEqual(resumeBody,{run_id:'fixture-resumed',node_id:'local',mode:'background'});
  assert.equal(await evaluate(`document.querySelector('${reopenButton}').disabled`),true);
  sessions.push({...reopened,alive:true,run_id:'fixture-reopened',tmux_session:'fixture-reopened'});
  pendingResume.end(JSON.stringify({ok:true,run_id:'fixture-reopened',reopened_terminal:true}));
  for(let i=0;i<80;i++){if(await evaluate(`!!document.querySelector('[data-run-id="fixture-reopened"] iframe')`))break;await pause(100);}
  assert.equal(await evaluate(`JSON.parse(localStorage.getItem('orch_slots'))[${endedSlot}]`),'fixture-reopened','New shell replaces the ended shell in the same pane');
  assert.equal(requests.filter(r=>/\/(stop|kill)$/.test(r.path)).length,stoppedBefore);
  console.log('PASS: ended Terminal reopens without native resume metadata in the original pane');

  await viewport(1280, 900);
  await evaluate(`document.querySelector('#btn-settings').click();document.querySelector('[data-settings-section="plugins"]').click()`);
  await waitFor(`!document.querySelector('#speckit-enabled').disabled`);
  assert.equal(await evaluate(`document.querySelector('#speckit-form').disabled`),true);
  await evaluate(`document.querySelector('#speckit-enabled').click()`);
  await waitFor(`!document.querySelector('#speckit-form').disabled`);
  await evaluate(`document.querySelector('#speckit-prepare').click()`);
  await waitFor(`document.querySelector('#speckit-status').textContent.includes('absolute')`);
  await evaluate(`document.querySelector('#speckit-cwd').value='/fixture/project';document.querySelector('#speckit-request').value='Add a search page';document.querySelector('#speckit-prepare').click()`);
  await waitFor(`!document.querySelector('#speckit-launch').disabled`);
  assert.ok(await evaluate(`document.querySelector('#speckit-preview').textContent.includes('Add a search page')`));
  assert.equal(await evaluate(`document.querySelector('#settings-save-status').hidden`),true,'Plugin settings do not claim browser-only persistence');
  await screenshot('spec-kit-plugin-en');
  await evaluate(`document.querySelector('#speckit-stage').value='plan';document.querySelector('#speckit-stage').dispatchEvent(new Event('change'))`);
  assert.equal(await evaluate(`document.querySelector('#speckit-launch').disabled`),true,'Changing stage invalidates reviewed prompt');
  await evaluate(`document.querySelector('#speckit-prepare').click()`);
  await waitFor(`!document.querySelector('#speckit-launch').disabled`);
  const framesBeforePlugin = frameLoads;
  await evaluate(`document.querySelector('#speckit-launch').click();document.querySelector('#speckit-launch').click()`);
  await waitFor(`document.querySelector('#speckit-status').textContent.includes('fixture-spec-kit')`);
  assert.equal(specKitLaunches.length,1,'Double click creates one stage');
  assert.equal(specKitLaunches[0].stage,'plan');
  assert.ok(specKitLaunches[0].idempotency_key);
  assert.equal(frameLoads,framesBeforePlugin,'Plugin launch preserves attached terminal frames');
  await evaluate(`{const c=document.querySelector('[data-appearance="language"]');c.value='zh';c.dispatchEvent(new Event('change'));}`);
  await viewport(390,844);
  assert.equal(await evaluate(`document.querySelector('#settings-section-picker').value`),'plugins');
  assert.equal(await evaluate(`document.querySelector('#settings-section-plugins h2').textContent`),'插件');
  await screenshot('spec-kit-plugin-zh-narrow');
  assert.ok(await evaluate(`document.querySelector('#settings-modal').scrollWidth <= document.querySelector('#settings-modal').clientWidth+1`),'Narrow settings does not overflow');
  await evaluate(`document.querySelector('#speckit-enabled').click()`);
  await waitFor(`document.querySelector('#speckit-form').disabled && !document.querySelector('#speckit-enabled').disabled`);
  assert.equal(specKitEnabled,false);
  await cdp('Input.dispatchKeyEvent',{type:'keyDown',key:'Escape',code:'Escape',windowsVirtualKeyCode:27});
  await cdp('Input.dispatchKeyEvent',{type:'keyUp',key:'Escape',code:'Escape',windowsVirtualKeyCode:27});
  await waitFor(`!document.querySelector('#settings-modal').open`);
  console.log('PASS: Spec Kit plugin enable, preview, validation, invalidation, launch, bilingual narrow layout and disable');

  await viewport(1280,900);
  await evaluate(`{const c=document.querySelector('[data-appearance="language"]');c.value='en';c.dispatchEvent(new Event('change'));}`);
  const shellId='fixture-reopened';
  const shellSelector=`[data-run-id="${shellId}"]`;
  const originalPaneSlot=await evaluate(`JSON.parse(localStorage.getItem('orch_slots')).indexOf('${shellId}')`);
  const existingStops=requests.filter(r=>/\/(stop|kill)$/.test(r.path)).length;
  await evaluate(`window.switchAlerts=[];window.alert=text=>switchAlerts.push(text);window.confirm=()=>false;document.querySelector('${shellSelector} .btn-pane-more').click();document.querySelector('${shellSelector} .btn-disconnect-ssh').click()`);
  await pause(200);
  assert.equal(sshDisconnects,0,'Cancelled SSH disconnect does not send a signal');
  // Session polling can replace this transient notice before the next CDP read.
  // Observe the actual DOM mutation so the UI assertion does not race that poll.
  await evaluate(`window.sshNotices=[];window.sshNoticeObserver=new MutationObserver(records=>{for(const record of records)for(const node of record.addedNodes)sshNotices.push(node.textContent)});sshNoticeObserver.observe(document.querySelector('#conn-status'),{childList:true})`);
  await evaluate(`window.confirm=()=>true;document.querySelector('${shellSelector} .btn-pane-more').click();document.querySelector('${shellSelector} .btn-disconnect-ssh').click()`);
  await waitFor(`sshNotices.some(text=>text.includes('SSH disconnect requested'))`);
  await evaluate(`sshNoticeObserver.disconnect()`);
  assert.equal(sshDisconnects,1);
  await evaluate(`document.querySelector('${shellSelector} .pane-input textarea').value='keep my shell draft';document.querySelector('${shellSelector} .btn-pane-more').click();document.querySelector('${shellSelector} .btn-switch-type').click()`);
  assert.equal(await evaluate(`document.querySelector('#new-agent').value`),'claude');
  assert.equal(await evaluate(`document.querySelector('#new-node').disabled`),true);
  assert.equal(await evaluate(`document.querySelector('#new-switch-help').hidden`),false);
  assert.equal(await evaluate(`document.querySelector('#new-switch-action').value`),'stop','Switch defaults to replacing the original session');
  assert.equal(await evaluate(`document.querySelector('#new-switch-context').checked`),true,'Switch defaults to injecting recent context');
  assert.equal(await evaluate(`document.querySelector('#new-switch-context-field').hidden`),false);
  assert.equal(await evaluate(`document.querySelector('#new-submit').hidden`),true);
  await screenshot('switch-pane-en');
  await evaluate(`document.querySelector('#new-switch-action').value='keep';document.querySelector('#new-cwd').value='/fixture/project';document.querySelector('#new-submit-bg').click();document.querySelector('#new-submit-bg').click()`);
  for(let i=0;i<60&&!pendingSwitch;i++) await pause(50);
  assert.ok(pendingSwitch);
  assert.equal(switchRequests.length,1);
  assert.equal(switchRequests[0].source_action,'keep');
  assert.equal(switchRequests[0].inherit_context,true);
  pendingSwitch.writeHead(500);pendingSwitch.end(JSON.stringify({detail:'Fixture launch failure'}));pendingSwitch=undefined;
  await waitFor(`!document.querySelector('#new-submit-bg').disabled`);
  assert.equal(await evaluate(`JSON.parse(localStorage.getItem('orch_slots'))[${originalPaneSlot}]`),shellId,'Failed switch retains original pane');
  await evaluate(`document.querySelector('#new-submit-bg').click()`);
  for(let i=0;i<60&&!pendingSwitch;i++) await pause(50);
  assert.equal(switchRequests[1].request_id,switchRequests[0].request_id,'Retry retains identity');
  sessions.push({...sessions.find(row=>row.run_id===shellId),run_id:'fixture-switched-agent',agent:'claude',tmux_session:'fixture-switched-agent',alive:true});
  sessions.find(row=>row.run_id===shellId).related_run_ids=['fixture-switched-agent'];
  sessions.find(row=>row.run_id==='fixture-switched-agent').related_run_ids=[shellId];
  pendingSwitch.end(JSON.stringify({run_id:'fixture-switched-agent',source_preserved:true}));pendingSwitch=undefined;
  await waitFor(`JSON.parse(localStorage.getItem('orch_slots'))[${originalPaneSlot}] === 'fixture-switched-agent'`);
  await waitFor(`!!document.querySelector('[data-run-id="fixture-switched-agent"] iframe')`);
  assert.equal(sessions.find(row=>row.run_id===shellId).alive,true);
  assert.equal(requests.filter(r=>/\/(stop|kill)$/.test(r.path)).length,existingStops,'Switch never stops the source');
  await waitFor(`document.querySelector('[data-run-id="fixture-switched-agent"] .btn-related-sessions').textContent === 'Background 1'`);
  await evaluate(`document.querySelector('[data-run-id="fixture-switched-agent"] .btn-related-sessions').click()`);
  assert.ok(await evaluate(`document.querySelector('[data-run-id="fixture-switched-agent"] .related-session-list').textContent.includes('Running in background')`));
  assert.equal(await evaluate(`getComputedStyle(document.querySelector('[data-run-id="fixture-0"] .btn-related-sessions')).display`),'none','Unrelated panes do not show a misleading zero badge');
  await screenshot('related-background-sessions');
  await evaluate(`document.querySelector('[data-run-id="fixture-switched-agent"] .related-session-row button').click()`);
  assert.equal(await evaluate(`JSON.parse(localStorage.getItem('orch_slots'))[${originalPaneSlot}]`),shellId);
  await evaluate(`document.querySelector('${shellSelector} .btn-related-sessions').click();document.querySelector('${shellSelector} .related-session-row button').click()`);
  assert.equal(await evaluate(`JSON.parse(localStorage.getItem('orch_slots'))[${originalPaneSlot}]`),'fixture-switched-agent');
  await evaluate(`document.querySelector('[data-run-id="fixture-switched-agent"] .btn-pane-more').click();document.querySelector('[data-run-id="fixture-switched-agent"] .btn-switch-type').click()`);
  assert.equal(await evaluate(`document.querySelector('#new-agent').value`),'terminal','Agent can switch to a shell');
  assert.equal(await evaluate(`document.querySelector('#new-model-field').hidden`),true);
  assert.equal(await evaluate(`document.querySelector('#new-switch-context-field').hidden`),true,'Terminal targets do not offer context injection');
  await evaluate(`{const c=document.querySelector('[data-appearance="language"]');c.value='zh';c.dispatchEvent(new Event('change'));}`);
  await viewport(390,844);
  assert.equal(await evaluate(`document.querySelector('#new-submit-bg').textContent`),'切换类型');
  assert.ok(await evaluate(`document.querySelector('#new-modal-title').textContent.startsWith('切换面板类型')`));
  assert.equal(await evaluate(`document.querySelector('#new-standard-help').hidden`),true);
  await screenshot('switch-pane-zh-narrow');
  await evaluate(`document.querySelector('#new-close').click()`);
  await viewport(1280,900);
  await evaluate(`document.querySelector('[data-run-id="fixture-switched-agent"] .btn-pane-more').click();document.querySelector('[data-run-id="fixture-switched-agent"] .btn-switch-type').click();document.querySelector('#new-switch-action').value='stop';document.querySelector('#new-submit-bg').click()`);
  for(let i=0;i<60&&!pendingSwitch;i++) await pause(50);
  assert.ok(pendingSwitch);
  assert.equal(switchRequests.at(-1).source_action,'stop');
  const movedSlot=(originalPaneSlot+1)%4;
  await evaluate(`document.querySelector('#new-close').click();document.querySelector('[data-run-id="fixture-switched-agent"] .btn-pane-more').click();const move=document.querySelector('[data-run-id="fixture-switched-agent"] .pane-move-select');move.value='${movedSlot}';move.dispatchEvent(new Event('change'))`);
  assert.equal(await evaluate(`JSON.parse(localStorage.getItem('orch_slots'))[${movedSlot}]`),'fixture-switched-agent');
  sessions.push({...sessions.find(row=>row.run_id===shellId),run_id:'fixture-switched-shell',agent:'terminal',tmux_session:'fixture-switched-shell',alive:true});
  sessions.find(row=>row.run_id==='fixture-switched-shell').related_run_ids=[shellId,'fixture-switched-agent'];
  pendingSwitch.end(JSON.stringify({run_id:'fixture-switched-shell',source_preserved:true,source_stop_status:'failed',source_stop_warning:'The original session could not be stopped. Manage it from Related sessions.'}));pendingSwitch=undefined;
  await waitFor(`JSON.parse(localStorage.getItem('orch_slots'))[${movedSlot}] === 'fixture-switched-shell'`);
  assert.equal(requests.filter(r=>/\/(stop|kill)$/.test(r.path)).length,existingStops);
  assert.ok(await evaluate(`switchAlerts.some(text=>text.includes('旧会话未能结束'))`));
  console.log('PASS: SSH inspect/confirmation, both pane type directions, failure preservation, idempotent retry and moved-pane replacement');

  await evaluate(`document.querySelector('#btn-settings').click();document.querySelector('[data-settings-section="browsing"]').click();const target=document.querySelector('#settings-open-links-internally');target.value='pane';target.dispatchEvent(new Event('change'));`);
  assert.equal(await evaluate(`localStorage.getItem('siling_web_link_target')`),'pane');
  await screenshot('web-link-destination-settings');
  await evaluate(`document.querySelector('#settings-close').click()`);
  const slotsBeforeWeb=await evaluate(`JSON.parse(localStorage.getItem('orch_slots'))`);
  // The type switch above starts a fresh terminal iframe asynchronously.
  // Wait for its initial document before measuring unrelated web-pane navigation.
  await waitFor(`Array.from(document.querySelectorAll('.pane iframe')).every(f=>f.contentDocument?.querySelector('textarea'))`);
  // A preceding type switch updates slots before its terminal has loaded.
  await waitFor(`!!document.querySelector('[data-run-id="fixture-switched-shell"] iframe')?.contentDocument?.querySelector('textarea')`);
  const loadsBeforeWeb=frameLoads;
  // localhost is a different origin from the Dashboard's 127.0.0.1 binding.
  const webUrl=`http://localhost:${server.address().port}/fixture-web-page`;
  await evaluate(`silingOpenWebUrl(${JSON.stringify(webUrl)},document.querySelector('.pane iframe').contentWindow)`);
  await waitFor(`!!document.querySelector('.browser-card iframe')`);
  const webPane=await evaluate(`document.querySelector('.browser-card').dataset.runId`);
  const slotsWithWeb=await evaluate(`JSON.parse(localStorage.getItem('orch_slots'))`);
  assert.ok(slotsBeforeWeb.filter(Boolean).every(id=>slotsWithWeb.includes(id)),'Opening a web pane preserves occupied slots');
  assert.equal(frameLoads,loadsBeforeWeb,'Opening a web pane does not reload terminal frames');
  assert.equal(await evaluate(`document.querySelector('.browser-card iframe').src`),webUrl);
  assert.ok(!(await evaluate(`document.querySelector('.browser-card iframe').sandbox.value`)).includes('allow-same-origin'));
  await evaluate(`window.keptWebFrame=document.querySelector('.browser-card iframe');const language=document.querySelector('[data-appearance="language"]');language.value='en';language.dispatchEvent(new Event('change'));`);
  assert.equal(await evaluate(`keptWebFrame===document.querySelector('.browser-card iframe')`),true,'Translation preserves the web page');
  await screenshot('web-pane-alongside-terminal');
  await cdp('Page.reload');
  await waitFor(`!!document.querySelector('.browser-card iframe')`);
  assert.equal(await evaluate(`document.querySelector('.browser-card iframe').src`),webUrl,'Web pane restores after refresh');
  await waitFor(`!!document.querySelector('.btn-related-sessions.has-background')`);
  assert.equal(await evaluate(`localStorage.getItem('siling_web_link_target')`),'pane');
  await evaluate(`document.querySelector('.browser-card [data-browser-action="close"]').click()`);
  assert.equal(await evaluate(`JSON.parse(localStorage.getItem('orch_slots')).includes('${webPane}')`),false);
  console.log('PASS: explicit old-session choice, visible background relations, navigation, failed-stop warning and new web-pane routing');

  // Short desktop panes preserve the grid boundary, terminal and drafts.
  // Exercise Cursor in the last row at both 4x3 and 4x4, without mouse dragging.
  await viewport(1280,800);
  for (const [name,count,slot,minHeight] of [['cols-4x3',12,9,160],['cols-4x4',16,13,110]]) {
    await evaluate(`localStorage.setItem('orch_layout','${name}');const dense=Array(${count}).fill(null);dense[0]='fixture-0';dense[${slot}]='fixture-3';localStorage.setItem('orch_slots',JSON.stringify(dense))`);
    await cdp('Page.reload');
    await waitFor(`!!document.querySelector('[data-run-id="fixture-3"] iframe')?.contentDocument?.querySelector('textarea')`);
    await waitFor(`document.querySelector('[data-run-id="fixture-3"]').classList.contains('compact-pane')`);
    await evaluate(`window.denseCard=document.querySelector('[data-run-id="fixture-3"]');window.denseFrame=denseCard.querySelector('iframe');denseCard.querySelector('.pane-input textarea').value='preserved draft';denseCard.querySelector('.pane-input textarea').style.height='100px'`);
    assert.ok(await evaluate(`denseFrame.getBoundingClientRect().height>=${minHeight}`),'Compact controls reserve terminal space');
    assert.ok(await evaluate(`Array.from(document.querySelectorAll('#grid > .pane-card')).every(c=>c.getBoundingClientRect().bottom<=innerHeight+1)`),'Every row fits the desktop viewport');
    assert.ok(await evaluate(`document.querySelector('#grid').scrollHeight<=document.querySelector('#grid').clientHeight+1`),'Desktop grid needs no vertical scrolling');
    await evaluate(`denseCard.querySelector('.btn-related-sessions').hidden=false;denseCard.querySelector('.btn-related-sessions').textContent='Background 123';denseCard.classList.add('busy')`);
    const stableHeights=[];
    for(let i=0;i<5;i++){stableHeights.push(await evaluate(`denseFrame.getBoundingClientRect().height`));await pause(100);}
    assert.equal(new Set(stableHeights).size,1,'Status changes do not cause resize oscillation');
    await evaluate(`window.densePriority=denseCard.querySelector('.pane-state-select');document.querySelector('#settings-show-pane-priority').checked=true;document.querySelector('#settings-show-pane-priority').dispatchEvent(new Event('change'))`);
    assert.ok(await evaluate(`denseCard.querySelector('.pane-actions .pane-state-select')===densePriority && densePriority.getBoundingClientRect().width>0`),'Preference exposes the same priority control in short panes');
    assert.equal(await evaluate(`localStorage.getItem('siling_show_pane_priority')`),'true');
    assert.equal(await evaluate(`denseFrame===denseCard.querySelector('iframe')`),true,'Priority preference preserves terminal identity');
    await screenshot('priority-visible-'+name);
    await evaluate(`document.querySelector('#settings-show-pane-priority').checked=false;document.querySelector('#settings-show-pane-priority').dispatchEvent(new Event('change'))`);
    assert.ok(await evaluate(`denseCard.querySelector('.compact-pane-tools .pane-state-select')===densePriority`),'Disabling restores priority to More');
    await screenshot('dense-cursor-'+name);
    await evaluate(`denseCard.querySelector('.btn-pane-more').click()`);
    assert.ok(await evaluate(`denseCard.querySelector('.compact-pane-tools .btn-folders')!==null`),'Files remains reachable in the compact menu');
    assert.ok(await evaluate(`denseCard.querySelector('.compact-pane-tools .btn-link-folder')!==null`),'Link remains reachable in the compact menu');
    await evaluate(`denseCard.querySelector('.btn-compact-compose').click()`);
    await waitFor(`denseCard.classList.contains('zoomed-pane')&&!denseCard.classList.contains('compact-pane')`);
    assert.equal(await evaluate(`denseCard.querySelector('.pane-input textarea').value`),'preserved draft');
    assert.equal(await evaluate(`document.activeElement===denseCard.querySelector('.pane-input textarea')`),true);
    assert.ok(await evaluate(`denseCard.querySelector('.pane-actions .btn-folders')!==null`),'Zoom restores the original controls');
    await evaluate(`denseCard.querySelector('.btn-zoom').click()`);
    await waitFor(`denseCard.classList.contains('compact-pane')`);
    assert.equal(await evaluate(`denseFrame===denseCard.querySelector('iframe')`),true,'Zoom preserves the terminal iframe');
    assert.ok(await evaluate(`denseFrame.getBoundingClientRect().height>=${minHeight}`),'Closing zoom preserves terminal space');
  }
  console.log('PASS: 4x3/4x4 fit the viewport, compact controls, preserved drafts and stable terminal geometry');

  await viewport(1280,800);
  await evaluate(`localStorage.setItem('orch_layout','cols-2x2');localStorage.setItem('orch_slots',JSON.stringify(['fixture-0','fixture-1','fixture-2','fixture-3']))`);
  delayTty = true;
  const ttyBefore = requests.filter(r=>r.path.endsWith('/tty')).length;
  await cdp('Page.reload');
  for(let i=0;i<100&&delayedTtys.length<2;i++) await pause(100);
  assert.equal(delayedTtys.length,2,'Only two desktop attachments start concurrently');
  await viewport(390,844);
  delayedTtys.splice(0).forEach(reply=>reply()); delayTty=false;
  await pause(1200);
  assert.equal(requests.filter(r=>r.path.endsWith('/tty')).length,ttyBefore+2,'Queued desktop attachments cancel on mobile resize');
  assert.equal(await evaluate(`document.querySelectorAll('#grid iframe').length`),0,'Late desktop replies cannot install frames');
  console.log('PASS: queued and late desktop terminal attachments are suppressed after mobile resize');
  // Resource clock/visibility fixtures use a fresh page and four live displays;
  // do not perturb earlier layout/group tests with synthetic wake events.
  sessions.slice(0,4).forEach(session=>{session.alive=true;});
  await evaluate(`localStorage.setItem('orch_slots',JSON.stringify(['fixture-0','fixture-1','fixture-2','fixture-3']))`);
  await viewport(1280,900);
  await cdp('Page.reload');
  await waitFor(`document.querySelectorAll('.pane iframe').length===4`);
  await waitFor(`[...document.querySelectorAll('.pane iframe')].every(f=>f.contentDocument?.querySelector('textarea'))`);
  await evaluate(`localStorage.setItem('orch_projects_browser_tabs_v1',JSON.stringify({tabs:[{url:'/fixture-tty/browser-saved',title:'Projects 1'},{url:'/fixture-tty/browser-custom',title:'Saved report'}],activeIndex:1}));{const c=document.querySelector('[data-appearance="language"]');c.value='en';c.dispatchEvent(new Event('change'));}`);
  await cdp('Page.reload');
  await waitFor(`document.querySelectorAll('.pane iframe').length===4`);
  if (!baseline) {
    assert.equal(await evaluate(`!!document.querySelector('.topbar-global #btn-open-projects-browser')`),false,'Browser no longer occupies the toolbar');
    assert.equal(await evaluate(`document.querySelector('#btn-workspace-menu').textContent.trim()`),'More');
    for(const [width,height] of [[1280,800],[320,740]]) {
      await viewport(width,height);
      await evaluate(`document.querySelector('#btn-workspace-menu').click()`);
      assert.ok(await evaluate(`document.querySelector('#workspace-menu #btn-open-projects-browser').getClientRects().length`),'Browser is reachable in More on desktop and mobile');
      await evaluate(`document.querySelector('#btn-open-projects-browser').click()`);
      assert.equal(await evaluate(`document.querySelector('#workspace-menu').open`),false,'Choosing Browser dismisses More');
      assert.equal(await evaluate(`document.querySelector('#projects-browser-modal').hidden`),false);
      assert.equal(await evaluate(`document.querySelector('#projects-browser-modal .modal-title').textContent.trim()`),'Browser');
      await waitFor(`!!document.querySelector('.projects-browser-frame').contentDocument?.querySelector('textarea')`);
      assert.deepEqual(await evaluate(`Array.from(document.querySelectorAll('.projects-browser-tab-main')).map(b=>b.textContent.trim())`),['Browser 1','Saved report'],'Existing tab URLs and custom names survive the rename');
      assert.ok(await evaluate(`document.querySelector('.projects-browser-frame:not([hidden])').src.endsWith('/fixture-tty/browser-custom')`),'The saved active tab remains active');
      await screenshot('browser-menu-'+width);
      await evaluate(`document.querySelector('#projects-browser-modal-close').click()`);
    }
    await viewport(1280,800);
    await waitFor(`document.querySelectorAll('.pane iframe').length===4`);
  }
  await evaluate(`{const c=document.querySelector('[data-appearance="language"]');c.value='zh';c.dispatchEvent(new Event('change'));document.querySelector('#btn-workspace-menu').click();}`);
  assert.equal(await evaluate(`document.querySelector('#workspace-menu-title').textContent`),'更多');
  assert.equal(await evaluate(`document.querySelector('#btn-open-projects-browser').textContent.trim()`),'浏览器');
  await screenshot('browser-more-zh');
  await evaluate(`document.querySelector('#btn-open-projects-browser').click()`);
  assert.equal(await evaluate(`document.querySelector('#projects-browser-modal .modal-title').textContent.trim()`),'浏览器');
  await evaluate(`document.querySelector('#projects-browser-modal-close').click()`);
  await cdp('Page.reload');
  await waitFor(`document.querySelectorAll('.pane iframe').length===4`);
  await waitFor(`[...document.querySelectorAll('.pane iframe')].every(f=>f.contentDocument?.querySelector('textarea'))`);
  await checkGroupOrder({evaluate,waitFor,cdp,viewport,screenshot,pause,requests,
    groups:groupFixture,frameLoads:()=>frameLoads,fail:value=>{failGroupSave=value;}});
  await checkSessionOptions({evaluate,waitFor,cdp,viewport,screenshot,pause,requests,groups:groupFixture,creations:creationRequests,mode:v=>{modelMode=v;},reply:()=>delayedModels,finish:()=>{pendingCreation.end(JSON.stringify({ok:true,run_id:'fixture-options-created'}));pendingCreation=undefined;}});
  await checkSessionHelp({evaluate,waitFor,viewport,cdp,screenshot,pause,requests});
  // Run rename after the grouping checks: its deliberate mobile round trip
  // changes accessibility state and suspends/reconnects desktop frames.
  await renameCheck();
  await checkPaneMenu({evaluate,waitFor,cdp,viewport,screenshot});
  await waitFor(`document.querySelectorAll('.pane iframe').length===4`);
  await waitFor(`[...document.querySelectorAll('.pane iframe')].every(f=>f.contentDocument?.querySelector('textarea'))`);
  await checkResources({evaluate, waitFor, viewport, screenshot, pause, cdp, requests,
    mode:value=>{resourceMode=value;}, delayed:()=>delayedResource, frameLoads:()=>frameLoads});
  readerMode='ok';
  await checkArchives({evaluate, waitFor, viewport, screenshot, pause, cdp, requests,
    mode:value=>{archiveMode=value;}, view:archiveFixture, submissions:archiveSubmissions, sessions, groups:groupFixture});
  await forkCheck();
  await plainCheck();
  await placementCheck();
  await cwdCheck();
  await proxyCheck();
  await arrangeNamesCheck();
  await sidebarMenuCheck();
  await missingConversationCheck();
  await reviewsCheck();
  await outlinesCheck();
  await bulkCheck();
  await jiraCheck();
  await checkPaneHeader({evaluate,waitFor,cdp,viewport,screenshot});
  assert.deepEqual(errors, [], 'No uncaught browser errors');
  console.log(JSON.stringify({ result: 'PASS', frameLoads, screenshots: artifacts }));
  }
  }
} finally {
  ws?.close(); browser?.kill(); server.closeAllConnections(); server.close();
}
