/* Command approval cards. Values never enter ordinary drafts or browser storage. */
(() => {
  function create({api, ui}) {
    let rows = [], busy = false;
    const dismissed = new Set();
    const stateLabel = state => ui.message(state === 'pending' ? 'Awaiting secret approval' : state);
    const cards = () => [...document.querySelectorAll('.pane-card[data-run-id]')];
    const endpoint = row => `/api/sessions/${encodeURIComponent(row.run_id)}/secret-requests/${row.id}`;
    async function open(card, runId, selected) {
      if (!window.isSecureContext || !card.getClientRects().length) return;
      if (!selected) {
        try { rows = (await api('/api/secret-requests', {promptForToken:false, cache:'no-store'})).requests; }
        catch (_) { return; }
      }
      const own = rows.filter(row => row.run_id === runId);
      let row = selected || own.find(r => r.state === 'pending') || own.at(-1);
      const dialog = document.createElement('section');
      dialog.className = 'session-secrets-dialog';
      dialog.setAttribute('aria-label', ui.message('Session secrets'));
      dialog.innerHTML = `<div class="modal-head secret-card-head">
        <span class="secret-card-icon" aria-hidden="true"><svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.7"><rect x="5" y="10" width="14" height="11" rx="3"/><path d="M8 10V7a4 4 0 0 1 8 0v3M12 14v3"/></svg></span>
        <div class="secret-card-heading"><h2 data-ui-message="Session secrets">Session secrets</h2><p data-status role="status" aria-live="polite"></p></div>
        <button type="button" class="secret-card-close" data-collapse aria-expanded="true" aria-label="Collapse request" data-ui-label="Collapse request">⌄</button>
        <button type="button" class="secret-card-close" data-close aria-label="Close" data-ui-title="Close" data-ui-label="Close">×</button></div>
        <form class="modal-body" autocomplete="off">
        <div class="secret-card-content">
        <label><span data-ui-message="Request">Request</span><select data-requests></select></label>
        <p class="secret-card-reason" data-reason></p>
        <details class="secret-card-command"><summary><span data-ui-message="Command to approve">Command to approve</span><code data-executable></code></summary>
          <p data-location></p><pre data-command></pre>
        </details>
        <div class="secret-card-fields">
          <label class="secret-card-value" data-value-label><span data-name></span><input data-value type="password" required autocomplete="new-password" autocapitalize="off" autocorrect="off" spellcheck="false" maxlength="16384"></label>
        </div>
        <p class="secret-card-note" data-ui-message="Memory only by default · expires in 1 hour">Memory only by default · expires in 1 hour</p>
        <label class="session-secret-save"><input type="checkbox" data-remember><span data-ui-message="Remember this exact command for this session">Remember this exact command for this session</span></label>
        <p class="secret-card-note" data-remember-note hidden data-ui-message="Same directory, secret, arguments and timeout only. Expires with the session secret; restart clears authorization.">Same directory, secret, arguments and timeout only. Expires with the session secret; restart clears authorization.</p>
        <details class="secret-card-options"><summary data-ui-message="More options">More options</summary>
          <label><span data-ui-message="Secret source">Secret source</span><select data-source><option value="input" data-ui-message="Enter a secret">Enter a secret</option><option value="session" data-ui-message="Reuse this session's secret">Reuse this session's secret</option><option value="keychain" data-ui-message="Use directory Keychain secret">Use directory Keychain secret</option><option value="shared_keychain" data-ui-message="Use shared Keychain secret">Use shared Keychain secret</option></select></label>
          <label class="session-secret-save"><input type="checkbox" data-save><span><span data-ui-message="Remember in macOS Keychain">Remember in macOS Keychain</span></span></label>
          <label data-save-scope-label hidden><span data-ui-message="Save scope">Save scope</span><select data-save-scope><option value="directory" data-ui-message="This directory only">This directory only</option><option value="shared" data-ui-message="Share across directories and panes">Share across directories and panes</option></select></label>
          <p data-shared-note hidden data-ui-message="Shared by variable name on this Mac. Saved secrets do not grant authorization.">Shared by variable name on this Mac. Saved secrets do not grant authorization.</p>
          <p data-ui-message="Only approve commands you trust. The command can read the secret and access files and network as the Dashboard user.">Only approve commands you trust. The command can read the secret and access files and network as the Dashboard user.</p>
          <p data-ui-message="Default: memory only, one hour, this session. Approval is required unless you remembered this exact command. Command output is withheld; only exit status returns to the agent.">Default: memory only, one hour, this session. Approval is required unless you remembered this exact command. Command output is withheld; only exit status returns to the agent.</p>
          <div class="secret-card-management"><button type="button" data-revoke-approval data-ui-message="Revoke remembered authorization">Revoke remembered authorization</button><button type="button" data-forget data-ui-message="Forget session secret">Forget session secret</button>
          <button type="button" data-delete data-ui-message="Delete directory Keychain secret">Delete directory Keychain secret</button>
          <button type="button" data-delete-shared data-ui-message="Delete shared Keychain secret">Delete shared Keychain secret</button>
          <button type="button" data-instructions data-ui-message="Copy instructions for agent">Copy instructions for agent</button></div>
        </details>
        </div>
        <div class="secret-card-actions">
          <button type="button" data-cancel data-ui-message="Reject / stop command">Reject / stop command</button>
          <button type="submit" class="primary" data-approve data-ui-message="Approve and run once">Approve and run once</button>
        </div>
        </form>`;
      const show = window.SilingSecretInline.mount(dialog, card, runId, {flow:true});
      ui.translate(dialog);
      const el = name => dialog.querySelector(`[data-${name}]`);
      const clear = () => { el('value').value = ''; };
      const collapse = collapsed => {
        if (collapsed) clear();
        dialog.classList.toggle('collapsed', collapsed);
        dialog.querySelector('form').hidden = collapsed;
        el('collapse').setAttribute('aria-expanded', String(!collapsed));
        el('collapse').textContent = collapsed ? '⌃' : '⌄';
        el('collapse').dataset.uiLabel = collapsed ? 'Expand request' : 'Collapse request';
        el('collapse').setAttribute('aria-label', ui.message(el('collapse').dataset.uiLabel));
      };
      el('collapse').onclick = () => collapse(!dialog.classList.contains('collapsed'));
      const hide = () => { if (document.hidden) clear(); };
      for (const item of own) {
        const option = document.createElement('option'); option.value = item.id;
        option.textContent = `${item.name} · ${stateLabel(item.state)} · ${item.id.slice(0,6)}`;
        el('requests').append(option);
      }
      if (row) el('requests').value = row.id;
      el('requests').parentElement.hidden = own.length < 2;
      const update = () => {
        const pending = row?.state === 'pending';
        dialog.dataset.secretState = row?.state || 'empty';
        el('approve').disabled = !pending;
        el('remember').disabled = !pending;
        el('remember').parentElement.hidden = !pending;
        el('remember-note').hidden = !pending || !el('remember').checked;
        el('revoke-approval').hidden = !row?.approval_remembered;
        const approveLabel = el('remember').checked ? 'Approve and remember' : 'Approve and run once';
        el('approve').dataset.uiMessage = approveLabel;
        el('approve').textContent = ui.message(approveLabel);
        el('cancel').disabled = !row || !['pending','running'].includes(row.state);
        el('source').disabled = !pending;
        el('source').querySelector('[value="session"]').disabled = !row?.session_value_available;
        el('source').querySelector('[value="keychain"]').disabled = !row?.keychain_supported;
        el('save').disabled = !pending || !row?.keychain_supported;
        el('source').querySelector('[value="shared_keychain"]').disabled = !row?.shared_keychain_supported;
        el('save-scope').querySelector('[value="shared"]').disabled = !row?.shared_keychain_supported;
        el('save-scope').disabled = el('save').disabled || !el('save').checked;
        el('save-scope-label').hidden = !el('save').checked;
        el('shared-note').hidden = el('source').value !== 'shared_keychain' && !(el('save').checked && el('save-scope').value === 'shared');
        el('delete-shared').disabled = !row?.shared_keychain_supported;
        el('forget').disabled = !row?.session_value_available;
        el('delete').disabled = !row?.keychain_supported;
        el('value').disabled = !pending || el('source').value !== 'input';
        el('value').hidden = !pending || el('source').value !== 'input';
        el('status').textContent = row ? `${stateLabel(row.state)}${row.exit_code == null ? '' : ` · exit ${row.exit_code}`}` : ui.message('No command requests. Ask the agent to use siling secret request.');
        if (!pending) clear();
      };
      const display = () => {
        clear(); el('remember').checked = false; el('save').checked = false; el('source').value = 'input'; el('save-scope').value = 'directory';
        el('name').textContent = row?.name || '';
        el('reason').textContent = row?.reason || '';
        el('location').textContent = row ? `${ui.message('Dashboard host')} · ${row.cwd} · ${row.timeout}s` : '';
        // JSON argv makes argument boundaries explicit without shell interpolation.
        el('command').textContent = row ? JSON.stringify(row.argv) : '';
        el('executable').textContent = row?.argv?.[0]?.split('/').pop() || '';
        dialog.querySelector('.secret-card-command').open = false;
        dialog.querySelector('.secret-card-options').open = false;
        update();
      };
      dialog.refreshRequest = list => {
        const latest = list.find(r => r.id === row?.id);
        if (latest) {
          const finished = latest.state !== row.state && ['completed','failed','cancelled','timed_out'].includes(latest.state);
          row = latest; update();
          if (finished) collapse(true);
        }
        else if (row) {row = {...row, state:'expired'}; update();}
      };
      el('requests').onchange = () => {row = own.find(r => r.id === el('requests').value); display();};
      el('source').onchange = () => {clear(); update();};
      el('save').onchange = update;
      el('remember').onchange = update;
      el('save-scope').onchange = update;
      el('close').onclick = () => dialog.close();
      el('instructions').onclick = async () => {
        try {
          await navigator.clipboard.writeText('When you need a credential, do not ask me to paste it into chat or a file. Run siling secret request --name ENV_VAR --cwd /absolute/project --reason "Why it is needed" -- /absolute/executable args. Never put the credential in this command. SiLing will ask me to enter it and approve the exact command in a pane card. Check siling secret requests for status. Execution is on the Dashboard host, not inside the existing terminal or SSH shell. Output is withheld; only exit status is returned. Each use requires approval unless I explicitly remembered this exact command for this session. Do not request arbitrary commands that print, persist or export credentials.');
          el('status').textContent = ui.message('Copied');
        } catch (_) { el('status').textContent = ui.message('Copy failed'); }
      };
      document.addEventListener('visibilitychange', hide); window.addEventListener('pagehide', clear);
      dialog.addEventListener('close', () => {
        clear(); if (row) dismissed.add(row.id);
        document.removeEventListener('visibilitychange', hide); window.removeEventListener('pagehide', clear);
        dialog.remove();
      }, {once:true});
      let submitting = false;
      const act = async (action, body) => {
        if (submitting || !row || !card.isConnected || card.dataset.runId !== runId || !dialog.open) {clear(); return;}
        submitting = true;
        try {
          const data = await api(`${endpoint(row)}/${action}`, {method:'POST', body, promptForToken:false, cache:'no-store', headers:{'X-Siling-User-Intent':'approve-secret'}});
          if (data.request) row = data.request;
          else row = {...row, session_value_available:false, approval_remembered:false};
          if (dialog.isConnected) {
            update();
            if (action === 'approve' && ['running','completed'].includes(row.state)) dialog.close();
            else if (['completed','failed','cancelled','timed_out'].includes(row.state)) collapse(true);
          }
        } catch (_) {
          if (dialog.isConnected) el('status').textContent = ui.message('Unable to complete action. Check request state or unlock Keychain. No plaintext fallback.');
        } finally {body.value = ''; clear(); submitting = false;}
      };
      dialog.querySelector('form').onsubmit = event => {
        event.preventDefault();
        const body = {source:el('source').value, value:el('value').value, save:el('save').checked};
        if (body.save && el('save-scope').value === 'shared') body.save_scope = 'shared';
        if (el('remember').checked) body.remember_approval = true;
        clear(); void act('approve', body);
      };
      el('cancel').onclick = () => {clear(); void act('cancel', {});};
      el('revoke-approval').onclick = () => {clear(); void act('revoke-approval', {});};
      el('forget').onclick = () => {clear(); void act('forget', {});};
      el('delete').onclick = () => {clear(); void act('forget', {saved:true});};
      el('delete-shared').onclick = () => {clear(); void act('forget', {saved:true, scope:'shared'});};
      display(); show({preserveFocus:!!selected});
    }
    async function poll() {
      if (busy || document.hidden) return;
      busy = true;
      try {
        rows = (await api('/api/secret-requests', {promptForToken:false, cache:'no-store'})).requests;
        for (const card of cards()) {
          const existing = card.querySelector('.session-secrets-dialog[open]');
          if (existing) {existing.refreshRequest(rows); continue;}
          if (!card.getClientRects().length || card.querySelector('.pane-secret-card[open]')) continue;
          const row = rows.find(r => r.run_id === card.dataset.runId && r.state === 'pending' && !dismissed.has(r.id));
          if (row) void open(card, row.run_id, row);
        }
        const ids = new Set(rows.map(r => r.id));
        for (const id of dismissed) if (!ids.has(id)) dismissed.delete(id);
      } catch (_) { /* Old/offline Dashboards do not affect terminal input. */ }
      finally {busy = false;}
    }
    return {open, poll};
  }
  window.SilingSessionSecrets = {create};
})();
