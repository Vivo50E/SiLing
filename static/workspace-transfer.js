/* Portable workspace history. No imported panes or agents are auto-started. */
(() => {
  'use strict';
  window.SilingWorkspaceTransfer = {create({api, ui, trigger, workspace, refresh}) {
    const t=(message,values)=>ui.message(message,values);
    const dialog=document.createElement('dialog');
    dialog.className='ui-dialog';dialog.id='workspace-transfer';
    dialog.style.cssText='width:min(680px,94vw);max-height:88vh;overflow:auto';
    dialog.setAttribute('aria-labelledby','workspace-transfer-title');
    dialog.innerHTML=`<div class="modal-head"><h2 id="workspace-transfer-title"></h2><button type="button" data-close>×</button></div>
      <div class="modal-body" style="display:grid;gap:12px">
        <p data-description></p><button type="button" data-export></button>
        <label><span data-file-label></span><input type="file" data-file accept=".zip,application/zip" style="display:block;max-width:100%"></label>
        <div data-options hidden>
          <label style="display:block"><input type="checkbox" data-snapshot checked> <span data-snapshot-label></span></label>
          <details style="margin-top:12px"><summary data-mapping-label></summary><textarea data-mappings rows="3" style="width:100%;box-sizing:border-box" spellcheck="false" placeholder="/old/project => /new/project"></textarea></details>
        </div>
        <pre data-preview style="white-space:pre-wrap;overflow-wrap:anywhere;max-height:35vh;overflow:auto" aria-live="polite"></pre>
        <p data-status role="status" style="overflow-wrap:anywhere"></p>
      </div>
      <div class="modal-foot"><button type="button" data-review hidden></button><button type="button" data-apply hidden></button><button type="button" data-cancel></button></div>`;
    document.body.append(dialog);
    const $=selector=>dialog.querySelector(selector);
    const headers={'X-Siling-User-Intent':'workspace-transfer'};
    let token='',busy=false,reviewed='',epoch=0;
    const status=message=>{$('[data-status]').textContent=message;};
    function labels() {
      for (const [selector,message] of Object.entries({
        '#workspace-transfer-title':'Export / import workspace',
        '[data-description]':'Includes local sessions, archives, groups, saved layout and native history in default CLI directories. Contains conversation and terminal text; the ZIP is not encrypted. Project code, login configuration, saved secrets, running processes and browser drafts are excluded.',
        '[data-export]':'Export workspace ZIP', '[data-file-label]':'Import workspace ZIP',
        '[data-snapshot-label]':'Use the imported saved workspace (backs up the current saved workspace; does not open panes)',
        '[data-mapping-label]':'Optional project path mappings — one old directory => new directory per line',
        '[data-review]':'Preview import', '[data-apply]':'Import reviewed workspace', '[data-cancel]':'Close',
      })) $(selector).textContent=t(message);
      $('[data-close]').setAttribute('aria-label',t('Close'));
      $('[data-file]').setAttribute('aria-label',t('Import workspace ZIP'));
      $('[data-mappings]').setAttribute('aria-label',t('Project path mappings'));
    }
    function setBusy(value) {
      busy=value;
      for(const selector of ['[data-export]','[data-file]','[data-review]','[data-close]','[data-cancel]','[data-snapshot]','[data-mappings]']) $(selector).disabled=value;
      $('[data-apply]').disabled=value || !reviewed;
    }
    function options() {
      const mappings=$('[data-mappings]').value.split('\n').map(line=>line.trim()).filter(Boolean).map(line=>{
        const pair=line.split('=>').map(value=>value.trim());
        if(pair.length!==2 || !pair.every(value=>value.startsWith('/'))) throw Error(t('Use absolute directories separated by =>'));
        return {from:pair[0],to:pair[1]};
      });
      return {mappings,use_snapshot:$('[data-snapshot]').checked};
    }
    function showPreview(data) {
      const lines=[t('Sessions: {sessions} · archived: {archived} · deleted markers: {deleted}',data),
        t('Native history files: {native_files} · new files: {new_files} · conflicts: {conflict_count}',data),
        t('Home directory mapping')+': '+data.source_home+' → '+data.target_home,
        t('SiLing data directory mapping')+': '+data.source_outputs+' → '+data.target_outputs];
      if(data.missing_directories?.length) lines.push('\n'+t('Copy these project directories separately before resuming:')+'\n'+data.missing_directories.join('\n'));
      if(data.conflicts?.length) lines.push('\n'+t('Conflicting files will not be overwritten:')+'\n'+data.conflicts.join('\n'));
      if(data.warnings?.length) lines.push('\n'+data.warnings.map(warning=>t(warning)).join('\n'));
      if(data.saved_sessions) lines.push('\n'+t('Saved sessions: {count}',{count:data.saved_sessions}));
      $('[data-preview]').textContent=lines.join('\n');
      $('[data-options]').hidden=false;$('[data-review]').hidden=false;$('[data-apply]').hidden=false;
      reviewed=data.conflict_count ? '' : JSON.stringify(options());
    }
    async function review() {
      const selected=options();
      const result=await api(`/api/workspace-transfer/${encodeURIComponent(token)}/preview`,{method:'POST',headers,body:selected});
      showPreview(result.preview);
      status(result.preview.conflict_count ? t('Resolve conflicts before importing. Existing history is preserved.') : t('Ready to import. No sessions will be started.'));
    }
    function invalidate() {reviewed='';$('[data-apply]').disabled=true;}
    $('[data-mappings]').addEventListener('input',invalidate);
    $('[data-snapshot]').addEventListener('change',invalidate);
    $('[data-file]').addEventListener('change',async()=>{
      const file=$('[data-file]').files[0];if(!file)return;
      const version=++epoch;invalidate();setBusy(true);status(t('Uploading and checking workspace…'));
      try {
        if(token) await api(`/api/workspace-transfer/${encodeURIComponent(token)}/cancel`,{method:'POST',headers});
        token='';
        const result=await api('/api/workspace-transfer/preview',{method:'POST',headers,body:file});
        if(version!==epoch)return;
        token=result.token;
        await review();
      } catch(error) {status(t('Workspace transfer failed: ')+error.message);}
      finally {setBusy(false);}
    });
    $('[data-review]').onclick=async()=>{
      setBusy(true);invalidate();
      try {await review();} catch(error) {status(t('Workspace transfer failed: ')+error.message);}
      finally {setBusy(false);}
    };
    $('[data-apply]').onclick=async()=>{
      if(busy || !reviewed || reviewed!==JSON.stringify(options()))return;
      setBusy(true);status(t('Importing workspace…'));
      try {
        await api(`/api/workspace-transfer/${encodeURIComponent(token)}/apply`,{method:'POST',headers,body:{...options(),confirmation:'IMPORT'}});
        token='';invalidate();$('[data-apply]').hidden=true;$('[data-review]').hidden=true;
        status(t('Imported. Archives remain archived. Use Restore saved sessions or Resume when ready.'));
        await refresh();
      } catch(error) {status(t('Workspace transfer failed: ')+error.message);}
      finally {setBusy(false);}
    };
    $('[data-export]').onclick=async()=>{
      if(busy)return;setBusy(true);status(t('Preparing workspace ZIP…'));
      try {
        const blob=await api('/api/workspace-transfer/export',{method:'POST',headers,responseType:'blob',body:{...workspace(),confirmation:'EXPORT'}});
        const url=URL.createObjectURL(blob),link=document.createElement('a');
        link.href=url;link.download='workspace.siling.zip';link.click();setTimeout(()=>URL.revokeObjectURL(url),60000);
        status(t('Workspace ZIP downloaded. Transfer it privately to the other machine.'));
      } catch(error) {status(t('Workspace transfer failed: ')+error.message);}
      finally {setBusy(false);}
    };
    function close() {if(!busy)dialog.close();}
    $('[data-close]').onclick=close;$('[data-cancel]').onclick=close;
    dialog.addEventListener('cancel',event=>{if(busy)event.preventDefault();});
    dialog.addEventListener('close',()=>{
      ++epoch;
      if(token)void api(`/api/workspace-transfer/${encodeURIComponent(token)}/cancel`,{method:'POST',headers}).catch(()=>{});
      token='';trigger.focus();
    });
    trigger.onclick=()=>{
      labels();invalidate();$('[data-file]').value='';$('[data-mappings]').value='';
      $('[data-options]').hidden=true;$('[data-apply]').hidden=true;$('[data-review]').hidden=true;
      $('[data-preview]').textContent='';status('');setBusy(false);dialog.showModal();
    };
    labels();return {dialog};
  }};
})();
