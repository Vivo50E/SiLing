import assert from 'node:assert/strict';
export async function checkSessionSecrets({evaluate,waitFor,viewport,cdp,screenshot,configure,submissions,sentPrompts,frameCount}) {
  await viewport(1280,900);
  configure([]);
  await evaluate(`localStorage.setItem('orch_layout','cols-2');localStorage.setItem('orch_slots',JSON.stringify(['fixture-0','fixture-1']))`);
  await cdp('Page.reload');
  const card='[data-run-id="fixture-0"]';
  await waitFor(`!!document.querySelector('${card} iframe')`);
  const frames=frameCount(), prompts=sentPrompts.length;
  const sample = id => ({id, run_id:'fixture-0',name:'API_TOKEN',cwd:'/fixture/project',argv:['/usr/bin/python3','check_api.py'],reason:'Check API access <literal>',timeout:60,state:'pending',exit_code:null,session_value_available:false,keychain_supported:true});
  await evaluate(`document.querySelector('[data-run-id="fixture-1"] .pane-input textarea').focus()`);
  configure([sample('a'.repeat(32))]);
  await waitFor(`!!document.querySelector('${card} .session-secrets-dialog[open]')`,10000);
  assert.equal(await evaluate(`document.activeElement.closest('.pane-card').dataset.runId`),'fixture-1','Automatic requests preserve typing focus');
  assert.equal(await evaluate(`document.querySelector('${card} .session-secrets-dialog').matches(':modal')`),false);
  assert.equal(await evaluate(`document.querySelector('${card} [data-value]').type`),'password');
  const noOverlap = async () => assert.ok(await evaluate(`(()=>{
    const c=document.querySelector('${card}');
    const terminal=c.querySelector('.pane').getBoundingClientRect();
    const request=c.querySelector('.session-secrets-dialog').getBoundingClientRect();
    const input=c.querySelector('.pane-input').getBoundingClientRect();
    return terminal.height>0 && terminal.bottom<=request.top+1 && request.bottom<=input.top+1;
  })()`), 'Inline request never covers terminal text or composer');
  assert.equal(await evaluate(`document.querySelector('${card} .session-secrets-dialog').tagName`),'SECTION');
  await noOverlap();
  await evaluate(`{
    const f=document.querySelector('${card} iframe');window.retainedFrame=f;
    f.contentDocument.querySelector('textarea').value='terminal draft';
    f.contentDocument.querySelector('textarea').setSelectionRange(2,7);
  }`);
  const beforeCollapse=await evaluate(`document.querySelector('${card} .pane').getBoundingClientRect().height`);
  await evaluate(`window.inlineField=document.querySelector('${card} [data-value]');inlineField.value='fixture-collapse';document.querySelector('${card} [data-collapse]').click()`);
  assert.equal(await evaluate('inlineField.value'),'');
  assert.ok(await evaluate(`document.querySelector('${card} .pane').getBoundingClientRect().height`)>beforeCollapse);
  await noOverlap();
  assert.equal(await evaluate(`document.querySelector('${card} iframe')===retainedFrame`),true);
  assert.equal(await evaluate(`retainedFrame.contentDocument.querySelector('textarea').value`),'terminal draft');
  assert.equal(await evaluate(`retainedFrame.contentDocument.querySelector('textarea').selectionStart`),2);
  await evaluate(`document.querySelector('${card} [data-collapse]').click()`);
  await noOverlap();

  assert.equal(await evaluate(`document.querySelector('${card} [data-save]').checked`),false);
  assert.equal(await evaluate(`document.querySelector('${card} [data-reason]').textContent`),'Check API access <literal>');
  await evaluate(`document.querySelector('${card} .pane-input textarea').value='ordinary draft';document.querySelector('[data-run-id="fixture-1"] .pane-input textarea').focus()`);
  assert.equal(await evaluate(`document.activeElement.closest('.pane-card').dataset.runId`),'fixture-1');
  await evaluate(`document.querySelector('${card} [data-value]').value='fixture-only-private';document.querySelector('${card} [data-approve]').click();document.querySelector('${card} [data-approve]').click()`);
  await waitFor(`document.querySelector('${card} [data-status]').textContent.includes('running')`);
  assert.equal(submissions.length,1);
  assert.equal(submissions[0].body.value,'fixture-only-private');
  assert.equal(submissions[0].intent,'approve-secret');
  assert.equal(submissions[0].body.save,false);
  assert.equal(await evaluate(`document.querySelector('${card} [data-value]').value`),'');
  assert.equal(await evaluate(`JSON.stringify(localStorage).includes('fixture-only-private')`),false);
  assert.equal(sentPrompts.length,prompts);
  assert.equal(frameCount(),frames);
  assert.equal(await evaluate(`document.querySelector('${card} .pane-input textarea').value`),'ordinary draft');
  configure([{...sample('a'.repeat(32)),state:'completed',exit_code:0,session_value_available:true}]);
  await waitFor(`document.querySelector('${card} [data-status]').textContent.includes('exit 0')`,10000);
  assert.equal(await evaluate(`document.querySelector('${card} [data-collapse]').getAttribute('aria-expanded')`),'false');
  await noOverlap();
  await screenshot('session-secret-completed');
  await evaluate(`document.querySelector('${card} [data-close]').click()`);
  configure([sample('b'.repeat(32))]);
  await waitFor(`!!document.querySelector('${card} .session-secrets-dialog[open]')`,10000);
  await screenshot('session-secret-approval');
  // Review stays available; secondary controls no longer crowd the decision.
  assert.equal(await evaluate(`document.querySelector('${card} .secret-card-command').open`),false);
  assert.equal(await evaluate(`document.querySelector('${card} .secret-card-options').open`),false);
  assert.equal(await evaluate(`document.querySelector('${card} [data-executable]').textContent`),'python3');
  assert.equal(await evaluate(`document.querySelector('${card} [data-source]').checkVisibility()`),false);
  assert.equal(await evaluate(`document.querySelector('${card} [data-save]').checkVisibility()`),false);
  assert.equal(await evaluate(`document.querySelector('${card} [data-value]').checkVisibility()`),true);
  await evaluate(`document.querySelector('${card} .secret-card-command summary').click()`);
  assert.equal(await evaluate(`document.querySelector('${card} [data-command]').checkVisibility()`),true);
  assert.deepEqual(JSON.parse(await evaluate(`document.querySelector('${card} [data-command]').textContent`)),sample('').argv);
  await evaluate(`document.querySelector('${card} .secret-card-command summary').click()`);
  const decisionInView = async () => {
    await evaluate(`document.querySelector('${card} [data-approve]').scrollIntoView({block:'nearest'})`);
    assert.ok(await evaluate(`(()=>{
    const d=document.querySelector('${card} .session-secrets-dialog').getBoundingClientRect();
    const a=document.querySelector('${card} [data-approve]').getBoundingClientRect();
    return a.width>0 && a.left>=d.left && a.right<=d.right && a.top>=d.top && a.bottom<=d.bottom;
  })()`), 'Approval is reachable within the inline card without covering output');
    await noOverlap();
  };
  await decisionInView();
  await evaluate(`document.querySelector('${card} .secret-card-options').open=true;document.querySelector('${card} .secret-card-content').scrollTop=10000`);
  await decisionInView();
  assert.equal(await evaluate(`document.querySelector('${card} [data-source]').checkVisibility()`),true);
  assert.equal(await evaluate(`document.querySelector('${card} [data-save]').checkVisibility()`),true);
  await evaluate(`document.querySelector('${card} .secret-card-options').open=false;document.querySelector('${card} .session-secrets-dialog').scrollTop=0`);
  for (const theme of ['light','dark']) {
    await evaluate(`document.documentElement.setAttribute('data-app-theme','${theme}')`);
    await screenshot('session-secret-approval-'+theme);
  }

  await evaluate(`window.secretField=document.querySelector('${card} [data-value]');secretField.value='fixture-hidden';document.querySelector('${card}').style.display='none'`);
  await waitFor(`!document.querySelector('${card} .session-secrets-dialog')`);
  assert.equal(await evaluate('secretField.value'),'');
  await evaluate(`document.querySelector('${card}').style.display='';document.querySelector('${card} .btn-pane-more').click();document.querySelector('${card} .btn-session-secrets').click()`);
  await waitFor(`!!document.querySelector('${card} .session-secrets-dialog[open]')`);
  await evaluate(`document.querySelector('${card} [data-source]').value='keychain';document.querySelector('${card} [data-source]').dispatchEvent(new Event('change'))`);
  assert.equal(await evaluate(`document.querySelector('${card} [data-value]').disabled`),true);
  assert.equal(await evaluate(`document.querySelector('${card} [data-value]').hidden`),true);
  assert.ok(await evaluate(`document.querySelector('${card} [data-name]').getBoundingClientRect().height>0`),'Variable identity remains visible when reusing a saved secret');
  await evaluate(`document.querySelector('${card} [data-approve]').click()`);
  await waitFor(`document.querySelector('${card} [data-status]').textContent.includes('running')`);
  assert.equal(submissions.at(-1).body.source,'keychain');
  assert.equal(submissions.at(-1).body.value,'');
  await evaluate(`document.querySelector('${card} [data-cancel]').click()`);
  await waitFor(`document.querySelector('${card} [data-status]').textContent.includes('cancelled')`);
  await evaluate(`document.querySelector('${card} [data-close]').click()`);
  configure([sample('c'.repeat(32))]);
  await viewport(900,844);
  await waitFor(`!!document.querySelector('${card} .session-secrets-dialog[open]')`,10000);
  assert.ok(await evaluate(`(()=>{const c=document.querySelector('${card}').getBoundingClientRect(),d=document.querySelector('${card} .session-secrets-dialog').getBoundingClientRect();return d.left>=c.left&&d.right<=c.right&&d.top>=c.top&&d.bottom<=c.bottom;})()`));
  await noOverlap();
  await screenshot('session-secret-narrow');
  await evaluate(`{const c=document.querySelector('[data-appearance="language"]');c.value='zh';c.dispatchEvent(new Event('change'));}`);
  await waitFor(`document.querySelector('${card} [data-approve]').textContent==='批准并执行一次'`);
  await waitFor(`document.querySelector('${card} [data-status]').textContent.includes('等待')`);
  await screenshot('session-secret-narrow-zh');

  await decisionInView();
  // Constrain the desktop pane itself: a 600px viewport switches to the
  // separate mobile reader, which intentionally unmounts terminal cards.
  await evaluate(`document.querySelector('${card}').style.height='320px'`);
  await decisionInView();
  assert.ok(await evaluate(`(()=>{const e=document.querySelector('${card} .secret-card-content');return e.scrollWidth<=e.clientWidth+1;})()`),'No horizontal overflow on a narrow pane');
  await noOverlap();
  await screenshot('session-secret-small');
  await evaluate(`document.querySelector('${card}').style.height='';document.querySelector('${card} .btn-zoom').click()`);
  await waitFor(`document.querySelector('${card}').classList.contains('zoomed-pane')`);
  await noOverlap();


  await evaluate(`window.secretField=document.querySelector('${card} [data-value]');secretField.value='fixture-private-escape';secretField.focus()`);
  await cdp('Input.dispatchKeyEvent',{type:'keyDown',key:'Escape',code:'Escape',windowsVirtualKeyCode:27});
  await waitFor(`!document.querySelector('${card} .session-secrets-dialog')`);
  assert.equal(await evaluate('secretField.value'),'');
  assert.equal(await evaluate(`document.querySelector('${card}').classList.contains('zoomed-pane')`),true,'Escape closes secret form before zoom');
  assert.equal(frameCount(),frames,'Inline layout never reloads terminal frames');
  configure([]);
  console.log('PASS: automatic session approval card, exact command, masked input, default no persistence, single approval, safe reuse, cancellation, no chat/storage/iframe mutation and hidden-pane cleanup');
}
