import assert from 'node:assert/strict';

export async function checkWorkspaceTransfer({evaluate,waitFor,viewport,cdp,screenshot,submissions,mode}) {
  await viewport(1280,900);
  await waitFor(`!!document.querySelector('[data-run-id="fixture-0"] iframe')`);
  await evaluate(`window.transferFrame=document.querySelector('[data-run-id="fixture-0"] iframe');document.querySelector('[data-run-id="fixture-0"] .pane-input textarea').value='transfer draft';window.transferDownloads=[];const oldClick=HTMLAnchorElement.prototype.click;HTMLAnchorElement.prototype.click=function(){if(this.download)transferDownloads.push(this.download);else oldClick.call(this);}`);
  await evaluate(`document.querySelector('#btn-workspace-menu').click();document.querySelector('#btn-workspace-transfer').click()`);
  await waitFor(`document.querySelector('#workspace-transfer').open`);
  await evaluate(`document.querySelector('#workspace-transfer [data-export]').click()`);
  await waitFor(`window.transferDownloads.length===1`);
  assert.equal(await evaluate(`transferDownloads[0]`),'workspace.siling.zip');
  const exported=submissions.find(s=>s.path.endsWith('/export')).body;
  assert.equal(exported.confirmation,'EXPORT');assert.ok(Array.isArray(exported.slots));
  async function upload() {
    await evaluate(`{const transfer=new DataTransfer();transfer.items.add(new File(['fixture zip'],'workspace.zip',{type:'application/zip'}));const el=document.querySelector('#workspace-transfer [data-file]');el.files=transfer.files;el.dispatchEvent(new Event('change'));}`);
    await waitFor(`!document.querySelector('#workspace-transfer [data-file]').disabled`);
    await waitFor(`!document.querySelector('#workspace-transfer [data-apply]').hidden`);
  }
  await upload();
  assert.match(await evaluate(`document.querySelector('#workspace-transfer [data-preview]').textContent`),/archived: 3/);
  assert.equal(await evaluate(`document.querySelector('#workspace-transfer [data-apply]').disabled`),false);
  await evaluate(`{const e=document.querySelector('#workspace-transfer [data-mappings]');e.value='/old/project => /new/project';e.dispatchEvent(new Event('input'));}`);
  assert.equal(await evaluate(`document.querySelector('#workspace-transfer [data-apply]').disabled`),true,'Changed mappings must be reviewed again');
  await evaluate(`document.querySelector('#workspace-transfer [data-review]').click()`);
  await waitFor(`!document.querySelector('#workspace-transfer [data-apply]').disabled`);
  await screenshot('workspace-import-preview');
  mode('failure');
  await evaluate(`document.querySelector('#workspace-transfer [data-apply]').click();document.querySelector('#workspace-transfer [data-apply]').click()`);
  await waitFor(`document.querySelector('#workspace-transfer [data-status]').textContent.includes('fixture import failed')`);
  assert.equal(submissions.filter(s=>s.path.endsWith('/apply')).length,1,'Duplicate clicks do not repeat import');
  mode('ok');
  await evaluate(`document.querySelector('#workspace-transfer [data-apply]').click()`);
  await waitFor(`document.querySelector('#workspace-transfer [data-status]').textContent.includes('Imported.')`);
  const applied=submissions.filter(s=>s.path.endsWith('/apply')).at(-1).body;
  assert.deepEqual(applied.mappings,[{from:'/old/project',to:'/new/project'}]);
  assert.equal(applied.use_snapshot,true);assert.equal(applied.confirmation,'IMPORT');
  assert.equal(await evaluate(`document.querySelector('[data-run-id="fixture-0"] iframe')===transferFrame`),true);
  assert.equal(await evaluate(`document.querySelector('[data-run-id="fixture-0"] .pane-input textarea').value`),'transfer draft');
  await evaluate(`document.querySelector('#workspace-transfer [data-cancel]').click();document.querySelector('#btn-workspace-menu').click();document.querySelector('#btn-workspace-transfer').click()`);
  mode('conflict');await upload();
  assert.equal(await evaluate(`document.querySelector('#workspace-transfer [data-apply]').disabled`),true,'Conflicting files cannot be imported');
  await cdp('Input.dispatchKeyEvent',{type:'keyDown',key:'Escape',code:'Escape',windowsVirtualKeyCode:27});
  await cdp('Input.dispatchKeyEvent',{type:'keyUp',key:'Escape',code:'Escape',windowsVirtualKeyCode:27});
  await waitFor(`!document.querySelector('#workspace-transfer').open`);
  assert.ok(submissions.some(s=>s.path.endsWith('/cancel')),'Closing discards the staged bundle');
  await evaluate(`document.querySelector('#btn-settings').click();{const e=document.querySelector('[data-appearance="language"]');e.value='zh';e.dispatchEvent(new Event('change'));}document.querySelector('#settings-close').click()`);
  await viewport(390,844);
  await evaluate(`document.querySelector('#btn-workspace-menu').click();document.querySelector('#btn-workspace-transfer').click()`);
  assert.equal(await evaluate(`document.querySelector('#workspace-transfer-title').textContent`),'导出／导入工作区');
  const bounds=await evaluate(`(()=>{const e=document.querySelector('#workspace-transfer'),r=e.getBoundingClientRect();return {left:r.left,right:r.right,scroll:e.scrollWidth,width:e.clientWidth};})()`);
  assert.ok(bounds.left>=0&&bounds.right<=390&&bounds.scroll<=bounds.width,'Narrow transfer dialog fits the viewport');
  await screenshot('workspace-import-mobile-zh');
  console.log('PASS: workspace ZIP download, archive preview, path mapping review, explicit import, conflict blocking, failure/retry, duplicate guard, cancellation, bilingual mobile and stable terminal/draft');
}
