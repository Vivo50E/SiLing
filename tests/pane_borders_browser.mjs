import assert from 'node:assert/strict';

export async function checkPaneBorders({evaluate,waitFor,cdp,viewport,screenshot,configure}) {
  await viewport(1280,900);
  configure({native_activity:{state:'working'}});
  await cdp('Page.reload');
  const card = `.pane-card[data-run-id="fixture-0"]`;
  await waitFor(`!!document.querySelector('${card} iframe')?.contentDocument?.querySelector('textarea')`);
  await evaluate(`window.borderFrame=document.querySelector('${card} iframe');document.querySelector('${card} .pane-input textarea').value='border draft'`);
  const measure=async (color,focus=true)=>evaluate(`(()=>{const c=document.querySelector('${card}');c.classList.toggle('focused',${focus});const p=document.createElement('span');p.style.color=${JSON.stringify(color.startsWith('--') ? `var(${color})` : color)};c.append(p);const expected=getComputedStyle(p).color;p.remove();return {actual:getComputedStyle(c).borderTopColor,expected,animation:getComputedStyle(c).animationName};})()`);
  const cases = [
    ['working', {native_activity:{state:'working'}}, '--ok'],
    ['working', {native_activity:{state:'background_working'}}, '--ok'],
    ['completed', {native_activity:{state:'waiting_user',event:'Stop'}}, '#9580ed'],
    ['needs-input', {native_activity:{state:'needs_input',event:'PermissionRequest'}}, '#d4ac38'],
    ['error', {native_activity:{state:'needs_input',event:'StopFailure'}}, '--err'],
    ['error', {status:'failed'}, '--err'],
    ['error', {native_activity:{state:'needs_input',event:'StopFailure'},activity_sustained_active:true}, '--err'],
    ['needs-input', {native_activity:{state:'needs_input'},activity_sustained_active:true}, '#d4ac38'],
    ['needs-input', {panel_state:'blocked'}, '#d4ac38'],
    ['needs-input', {native_activity:{state:'waiting_user',event:'turn_aborted'}}, '#d4ac38'],
    ['needs-input', {mission_control:{state:'needs_input'}}, '#d4ac38'],
    ['needs-input', {native_activity:{state:'waiting_user',age_s:600},panel_state:'p0'}, '#d4ac38'],
    ['completed', {status:'completed'}, '#9580ed'],
    ['completed', {panel_state:'done'}, '#9580ed'],
    ['working', {native_activity:{state:'working'},panel_state:'blocked',status:'failed'}, '--ok'],
    ['', {}, null],
  ];
  for (const theme of ['dark','light']) {
    await evaluate(`document.documentElement.setAttribute('data-app-theme','${theme}')`);
    const captured=new Set();
    for (const [state,patch,color] of cases) {
      const title=configure(patch);
      await evaluate(`document.querySelector('#btn-refresh').click()`);
      await waitFor(`document.querySelector('${card} .title')?.textContent===${JSON.stringify(title)}`);
      if (color) {
        const result=await measure(color);
        assert.equal(result.actual,result.expected,`${theme}: ${JSON.stringify(patch)} retains its state color while focused`);
        assert.equal(result.animation,'none','Whole pane never pulses');
        if (!captured.has(state)) {await screenshot('pane-border-'+state+'-'+theme);captured.add(state);}
      } else {
        const result=await measure('--border',false);
        assert.equal(result.actual,result.expected,'Unknown idle state keeps a neutral border');
      }
      assert.equal(await evaluate(`document.querySelector('${card} iframe')===borderFrame`),true,'State changes retain terminal iframe');
      assert.equal(await evaluate(`document.querySelector('${card} .pane-input textarea').value`),'border draft','State changes retain prompt draft');
    }
    const configureTitle=configure({native_activity:{state:'waiting_user',event:'Stop'}});
    await evaluate(`document.querySelector('#btn-refresh').click()`);
    await waitFor(`document.querySelector('${card} .title')?.textContent===${JSON.stringify(configureTitle)}`);
    const completedColor=await evaluate(`getComputedStyle(document.querySelector('${card}')).borderTopColor`);
    await evaluate(`document.querySelector('${card} .pane-input textarea').focus()`);
    assert.equal(await evaluate(`getComputedStyle(document.querySelector('${card}')).borderTopColor`),completedColor,'Reading/focusing a completed pane preserves completion color');
    await screenshot('pane-border-completed-'+theme);
  }
  for (const patch of [{remote:true,node_online:false,native_activity:{state:'waiting_user'}},{alive:false,status:'finished'}]) {
    const title=configure(patch);
    await evaluate(`document.querySelector('#btn-refresh').click()`);
    await waitFor(`document.querySelector('${card} .title')?.textContent===${JSON.stringify(title)}`);
    const result=await measure('--border',false);
    assert.equal(result.actual,result.expected,'Offline/ended without success evidence keeps a neutral border');
  }
  console.log('PASS: pane border state transitions, both themes, focus, error vs intervention, offline/unknown, stable terminal and draft');
}
