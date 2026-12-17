/* Lab Playbook front end: a small hash-routed single page app with no build step. */
(function () {
  'use strict';
  const esc = LabMarkdown.escape;
  const md = s => LabMarkdown.render(s);
  const $ = (sel, el) => (el || document).querySelector(sel);
  const $$ = (sel, el) => Array.from((el || document).querySelectorAll(sel));
  const app = $('#app');

  const S = { me: null, meta: null, techniques: [], attack: null, filters: { q: '', platforms: [], tactics: [], mine: false } };
  const DRAFT_KEY = 'lpb:draft';

  // ---------- API ----------
  async function api(method, url, body, raw) {
    const res = await fetch(url, {
      method, credentials: 'same-origin',
      headers: Object.assign({ 'X-Requested-With': 'LabPlaybook' }, body ? { 'Content-Type': 'application/json' } : {}),
      body: body ? JSON.stringify(body) : undefined
    });
    if (res.status === 401 && url !== '/api/auth/login') { S.me = null; go('#/login'); throw new Error('Please sign in'); }
    if (!res.ok) {
      let msg = res.statusText;
      try { msg = (await res.json()).error || msg; } catch (e) { /* ignore */ }
      throw new Error(msg);
    }
    return raw ? res.text() : res.json();
  }

  // ---------- playbook draft (kept in this browser, like the reference tool) ----------
  function blankDraft() {
    return { meta: { title: '', course: '', author: S.me ? (S.me.name || '') : '', organization: '', version: '1.0', date: new Date().toISOString().slice(0, 10), label: 'Lab Playbook', intro: '', environment: '', rules: '', options: { detection: true, cleanup: true, references: true, notes: true } }, ids: [], updated: Date.now() };
  }
  function getDraft() {
    try { const d = JSON.parse(localStorage.getItem(DRAFT_KEY)); if (d && Array.isArray(d.ids)) return d; } catch (e) { /* ignore */ }
    return null;
  }
  function draft() { return getDraft() || blankDraft(); }
  function saveDraft(d) { d.updated = Date.now(); localStorage.setItem(DRAFT_KEY, JSON.stringify(d)); updateCartBadge(); }
  function inCart(id) { return draft().ids.includes(id); }
  function toggleCart(id, on) {
    const d = draft();
    const has = d.ids.includes(id);
    if (on === undefined) on = !has;
    if (on && !has) d.ids.push(id);
    if (!on && has) d.ids = d.ids.filter(x => x !== id);
    saveDraft(d);
  }
  function updateCartBadge() {
    const b = $('#cartBadge'); if (!b) return;
    const d = getDraft(); const n = d ? d.ids.filter(id => techById(id)).length : 0;
    b.textContent = n; b.hidden = !n;
  }

  // ---------- helpers ----------
  const can = {
    write: () => S.me && (S.me.role === 'admin' || S.me.role === 'editor'),
    admin: () => S.me && S.me.role === 'admin',
    edit: t => S.me && (S.me.role === 'admin' || (S.me.role === 'editor' && (t.created_by === S.me.id || t.is_sample)))
  };
  const techById = id => S.techniques.find(t => t.id === id);
  const tacticName = sn => { const t = S.meta.tactics.find(x => x.shortname === sn); return t ? t.name : sn; };
  const tacticIdx = sn => S.meta.tactics.findIndex(x => x.shortname === sn);
  function sortMatrix(list) {
    return list.slice().sort((a, b) => a.tactic_order - b.tactic_order || a.column_order - b.column_order || a.title.localeCompare(b.title) || a.id - b.id);
  }
  function groupByTactic(list) {
    const out = [];
    sortMatrix(list).forEach(t => {
      let g = out[out.length - 1];
      if (!g || g.tactic !== t.tactic) { g = { tactic: t.tactic, items: [] }; out.push(g); }
      g.items.push(t);
    });
    return out;
  }
  function toast(msg, kind) {
    const t = $('#toast'); t.textContent = msg; t.className = 'show ' + (kind || '');
    clearTimeout(toast._t); toast._t = setTimeout(() => { t.className = ''; }, 3200);
  }
  function go(hash) { if (location.hash === hash) route(); else location.hash = hash; }
  function chips(t) {
    return `${t.attack_id ? `<span class="chip chip-attack">${esc(t.attack_id)}</span>` : ''}` +
      t.platforms.map(p => `<span class="chip chip-plat">${esc(p)}</span>`).join('') +
      `<span class="chip lvl-${esc(t.difficulty.toLowerCase())}">${esc(t.difficulty)}</span>` +
      (t.est_minutes ? `<span class="chip">${t.est_minutes} min</span>` : '') +
      (t.is_sample ? '<span class="chip chip-sample" title="Example entry shipped with the app">SAMPLE</span>' : '');
  }
  function download(name, content, type) {
    const a = document.createElement('a');
    a.href = URL.createObjectURL(new Blob([content], { type }));
    a.download = name; document.body.appendChild(a); a.click();
    setTimeout(() => { URL.revokeObjectURL(a.href); a.remove(); }, 500);
  }
  const slug = s => (s || 'playbook').toLowerCase().replace(/[^a-z0-9]+/g, '-').replace(/^-|-$/g, '').slice(0, 60) || 'playbook';

  // ---------- modal ----------
  function modal(title, bodyHtml, { wide, footer, onMount } = {}) {
    const root = $('#modal-root');
    root.innerHTML = `<div class="modal-back" data-close><div class="modal ${wide ? 'wide' : ''}" role="dialog" aria-modal="true" aria-label="${esc(title)}">
      <div class="modal-head"><h2>${esc(title)}</h2><button class="icon" data-close aria-label="Close">&times;</button></div>
      <div class="modal-body">${bodyHtml}</div>${footer ? `<div class="modal-foot">${footer}</div>` : ''}</div></div>`;
    const back = $('.modal-back', root);
    back.addEventListener('click', e => { if (e.target.hasAttribute('data-close')) closeModal(); });
    document.addEventListener('keydown', escClose);
    if (onMount) onMount($('.modal', root));
    const f = $('input,button,textarea,select', $('.modal-body', root)); if (f) f.focus();
  }
  function escClose(e) { if (e.key === 'Escape') closeModal(); }
  function closeModal() { $('#modal-root').innerHTML = ''; document.removeEventListener('keydown', escClose); }

  function techDetailHtml(t) {
    const steps = t.steps.map((s, i) => `<li><b>${esc(s.title || `Step ${i + 1}`)}</b>${s.body ? md(s.body) : ''}${s.command ? `<pre class="cmd">${esc(s.command)}</pre>` : ''}</li>`).join('');
    const sec = (h, v) => v && v.trim() ? `<h4>${h}</h4>${md(v)}` : '';
    const att = t.attack_id && S.attack ? S.attack.find(a => a.id === t.attack_id) : null;
    return `<div class="detail">
      <div class="chips">${chips(t)}</div>
      <p class="muted small">Tactic: <b>${esc(tacticName(t.tactic))}</b>${att ? ` &middot; ATT&CK: <a href="${esc(att.url)}" target="_blank" rel="noopener">${esc(att.id)} ${esc(att.sub ? att.parentName + ': ' : '')}${esc(att.name)}</a>` : ''}${t.author ? ` &middot; by ${esc(t.author)}` : ''}</p>
      ${t.summary ? `<p class="lead">${esc(t.summary)}</p>` : ''}
      ${sec('Objective', t.objective)}${sec('Before you start', t.prerequisites)}
      ${steps ? `<h4>Procedure</h4><ol class="detail-steps">${steps}</ol>` : ''}
      ${sec('Expected result', t.verification)}${sec('Defender’s view', t.detection)}${sec('Clean up', t.cleanup)}
      ${t.references.length ? `<h4>References</h4><ul>${t.references.map(r => `<li>${LabMarkdown.inline(r)}</li>`).join('')}</ul>` : ''}
    </div>`;
  }
  async function showTech(id) {
    const t = techById(id); if (!t) return;
    await loadAttack();
    const on = inCart(id);
    modal(t.title, techDetailHtml(t), {
      wide: true,
      footer: `${can.edit(t) ? `<a class="btn ghost" href="#/techniques/${t.id}/edit">Edit</a>` : ''}<span class="grow"></span>
        <button class="btn ${on ? 'ghost' : 'primary'}" id="mToggle">${on ? 'Remove from playbook' : 'Add to playbook'}</button>`,
      onMount: m => {
        $('#mToggle', m).onclick = () => { toggleCart(id); closeModal(); route(); };
        $$('a[href^="#/"]', m).forEach(a => a.addEventListener('click', closeModal));
      }
    });
  }

  // ---------- shell ----------
  function shell(active, inner) {
    const me = S.me;
    const nav = [
      ['home', '#/', 'Home'], ['build', '#/build', 'Build playbook'], ['review', '#/review', 'Review & export'],
      ['library', '#/techniques', 'Technique library']
    ];
    if (can.admin()) nav.push(['users', '#/users', 'Users'], ['backup', '#/backup', 'Backup']);
    app.innerHTML = `<header class="nav">
      <a class="brand" href="#/"><span class="logo" aria-hidden="true"></span>${esc(S.meta ? S.meta.appName : 'Lab Playbook')}</a>
      <nav>${nav.map(([k, h, l]) => `<a href="${h}" class="${active === k ? 'on' : ''}">${l}${k === 'build' ? ' <span id="cartBadge" class="badge" hidden></span>' : ''}</a>`).join('')}</nav>
      <div class="me">
        <span class="role role-${me.role}">${me.role}</span>
        <a href="#/account" class="who" title="Account">${esc(me.name || me.email)}</a>
        <button class="btn small ghost" id="logout">Sign out</button>
      </div>
    </header><main class="page">${inner}</main>`;
    $('#logout').onclick = async () => { await api('POST', '/api/auth/logout'); S.me = null; go('#/login'); };
    updateCartBadge();
  }

  // ---------- views ----------
  async function authOptions() {
    if (!S.opts) S.opts = await api('GET', '/api/auth/options').catch(() => ({ selfService: false, signupDomains: [] }));
    return S.opts;
  }
  const domainsText = o => o.signupDomains.map(d => '@' + d).join(' or ');
  const authCard = inner => `<div class="auth"><form class="auth-card" id="f">
      <div class="brand big"><span class="logo"></span>${esc((S.opts && S.opts.appName) || 'Lab Playbook')}</div>${inner}</form></div>`;

  async function viewLogin() {
    const o = await authOptions();
    app.innerHTML = authCard(`
      <p class="muted">Sign in to build lab playbooks from the shared technique library.</p>
      <label>Email<input name="email" type="email" autocomplete="username" required></label>
      <label>Password<input name="password" type="password" autocomplete="current-password" required></label>
      <div class="err" id="err"></div>
      <button class="btn primary block">Sign in</button>
      ${o.selfService
        ? `<p class="auth-links"><a href="#/forgot">Forgot your password?</a><a href="#/register">Create an account</a></p>
           <p class="muted small">Anyone with an ${esc(domainsText(o))} address can create a viewer account. Others: ask the administrator to add you.</p>`
        : '<p class="muted small">No account? Ask the administrator to add you.</p>'}`);
    $('#f').onsubmit = async e => {
      e.preventDefault();
      const fd = new FormData(e.target);
      try {
        const r = await api('POST', '/api/auth/login', { email: fd.get('email'), password: fd.get('password') });
        S.me = r.user; await boot(); go(S.me.must_change_password ? '#/account' : '#/');
      } catch (err) { $('#err').textContent = err.message; }
    };
  }

  // Sign up (viewer) and forgotten password share one form: enter the email, get a one-time link.
  async function viewEmailLink(kind) {
    const o = await authOptions();
    if (!o.selfService) { go('#/login'); return; }
    const signup = kind === 'register';
    app.innerHTML = authCard(`
      <h2 class="auth-title">${signup ? 'Create an account' : 'Reset your password'}</h2>
      <p class="muted">${signup
        ? `For ${esc(domainsText(o))} addresses. You get a <b>viewer</b> account: browse the library, build and download playbooks.`
        : 'Enter your email address and we will send you a link to choose a new password.'}</p>
      <label>Work email<input name="email" type="email" autocomplete="username" placeholder="you@${esc(o.signupDomains[0] || 'example.com')}" required></label>
      ${signup ? '<label>Your name <span class="muted small">(optional)</span><input name="name" maxlength="120" autocomplete="name"></label>' : ''}
      <div class="err" id="err"></div>
      <button class="btn primary block">${signup ? 'Email me a sign-up link' : 'Email me a reset link'}</button>
      <p class="auth-links"><a href="#/login">&larr; Back to sign in</a></p>`);
    $('#f').onsubmit = async e => {
      e.preventDefault();
      const fd = new FormData(e.target), btn = $('button', e.target);
      btn.disabled = true; $('#err').textContent = '';
      try {
        const r = await api('POST', signup ? '/api/auth/register' : '/api/auth/forgot', { email: fd.get('email'), name: fd.get('name') || '' });
        app.innerHTML = authCard(`<h2 class="auth-title">Check your inbox</h2><p>${esc(r.message)}</p>
          <p class="muted small">Nothing arrived? Look in the junk folder, or try again in a few minutes.</p>
          <p class="auth-links"><a href="#/login">&larr; Back to sign in</a></p>`);
      } catch (err) { $('#err').textContent = err.message; btn.disabled = false; }
    };
  }

  // Opened from the emailed link: choose a password, then you are signed in.
  async function viewSetPassword(token) {
    await authOptions();
    let info;
    try { info = await api('POST', '/api/auth/link', { token }); }
    catch (err) {
      app.innerHTML = authCard(`<h2 class="auth-title">This link cannot be used</h2><p>${esc(err.message)}</p>
        <p class="auth-links"><a href="#/forgot">Send a new reset link</a><a href="#/login">Back to sign in</a></p>`);
      return;
    }
    const signup = info.purpose === 'signup';
    app.innerHTML = authCard(`
      <h2 class="auth-title">${signup ? 'Finish creating your account' : 'Choose a new password'}</h2>
      <p class="muted">${esc(info.email)}${signup ? ' &middot; viewer' : ''}</p>
      ${signup ? `<label>Your name<input name="name" maxlength="120" autocomplete="name" value="${esc(info.name || '')}"></label>` : ''}
      <label>${signup ? 'Password' : 'New password'} <span class="muted small">(at least 10 characters)</span><input type="password" name="next" minlength="10" autocomplete="new-password" required></label>
      <label>Repeat password<input type="password" name="again" minlength="10" autocomplete="new-password" required></label>
      <div class="err" id="err"></div>
      <button class="btn primary block">${signup ? 'Create account' : 'Save password'}</button>`);
    $('#f').onsubmit = async e => {
      e.preventDefault(); const fd = new FormData(e.target);
      if (fd.get('next') !== fd.get('again')) { $('#err').textContent = 'The passwords do not match'; return; }
      try {
        const body = { token, password: fd.get('next') };
        if (signup) body.name = fd.get('name') || '';
        const r = await api('POST', '/api/auth/complete', body);
        S.me = r.user; await boot();
        toast(signup ? 'Account created. Welcome!' : 'Password updated', 'ok'); go('#/');
      } catch (err) { $('#err').textContent = err.message; }
    };
  }

  function viewAccount() {
    shell('', `<div class="narrow">
      <h1>Your account</h1>
      ${S.me.must_change_password ? '<div class="note warn">You are using a temporary password. Choose a new one to continue.</div>' : ''}
      <dl class="kv"><dt>Email</dt><dd>${esc(S.me.email)}</dd><dt>Role</dt><dd><span class="role role-${S.me.role}">${S.me.role}</span></dd></dl>
      <form class="card" id="pw"><h3>Change password</h3>
        <label>Current password<input type="password" name="current" autocomplete="current-password" required></label>
        <label>New password <span class="muted small">(at least 10 characters)</span><input type="password" name="next" minlength="10" autocomplete="new-password" required></label>
        <label>Repeat new password<input type="password" name="again" minlength="10" autocomplete="new-password" required></label>
        <div class="err" id="err"></div><button class="btn primary">Update password</button></form></div>`);
    $('#pw').onsubmit = async e => {
      e.preventDefault(); const fd = new FormData(e.target);
      if (fd.get('next') !== fd.get('again')) { $('#err').textContent = 'The new passwords do not match'; return; }
      try {
        await api('POST', '/api/auth/password', { current: fd.get('current'), next: fd.get('next') });
        S.me.must_change_password = false; toast('Password updated', 'ok'); go('#/');
      } catch (err) { $('#err').textContent = err.message; }
    };
  }

  async function viewHome() {
    const d = getDraft();
    const n = d ? d.ids.filter(techById).length : 0;
    let templates = [];
    try { templates = await api('GET', '/api/templates'); } catch (e) { /* ignore */ }
    shell('home', `
      <section class="hero"><div>
        <h1>Build a lab playbook in minutes</h1>
        <p>Pick techniques from the shared library. The playbook puts them in MITRE ATT&CK Enterprise order, tactic by tactic, and gives students a ready-to-use HTML guide.</p>
      </div>
      <div class="hero-stats"><div><b>${S.techniques.length}</b><span>techniques in library</span></div><div><b>${new Set(S.techniques.map(t => t.tactic)).size}</b><span>tactics covered</span></div><div><b>${templates.length}</b><span>templates</span></div></div></section>
      ${n ? `<div class="resume card"><div><b>Continue your playbook</b><div class="muted">${esc(d.meta.title || 'Untitled playbook')} &middot; ${n} technique${n === 1 ? '' : 's'}</div></div><a class="btn primary" href="#/build">Continue</a></div>` : ''}
      <div class="start-grid">
        <div class="card start"><div class="start-ico i1"></div><h3>Start a new playbook</h3><p>Begin with an empty playbook and add techniques from the library${can.write() ? ', or write new ones as you go' : ''}.</p><button class="btn primary" id="new">Start from scratch</button></div>
        <div class="card start"><div class="start-ico i2"></div><h3>Create from a template</h3><p>Start from a saved set of techniques, then add or remove what you need.</p><button class="btn" id="tpl" ${templates.length ? '' : 'disabled'}>${templates.length ? 'Choose a template' : 'No templates yet'}</button></div>
        <div class="card start"><div class="start-ico i3"></div><h3>Import a playbook</h3><p>Open a playbook file (.json) exported from this tool to keep working on it.</p><label class="btn">Import file<input type="file" accept=".json,application/json" id="imp" hidden></label></div>
      </div>
      <h2 class="h2">How it works</h2>
      <ol class="flow"><li><b>Select</b> techniques by searching or filtering by platform and tactic.</li><li><b>Review</b> them grouped by ATT&CK tactic and fill in the course details.</li><li><b>Export</b> a polished HTML playbook for students, or a .json file to continue later.</li></ol>`);
    $('#new').onclick = () => {
      if (n && !confirm('Start a new playbook? The current one in this browser will be cleared. Export it first if you want to keep it.')) return;
      saveDraft(blankDraft()); go('#/build');
    };
    $('#tpl').onclick = () => {
      modal('Create from a template', templates.map(t => `<div class="tpl-row"><div><b>${esc(t.name)}</b><div class="muted small">${t.technique_ids.filter(techById).length} techniques${t.author ? ` &middot; by ${esc(t.author)}` : ''}</div>${t.description ? `<p class="small">${esc(t.description)}</p>` : ''}</div>
        <div class="row-actions">${can.admin() || (S.me.id === t.created_by && can.write()) ? `<button class="btn small ghost danger" data-del="${t.id}">Delete</button>` : ''}<button class="btn small primary" data-use="${t.id}">Use</button></div></div>`).join(''), {
        wide: true,
        onMount: m => {
          $$('[data-use]', m).forEach(b => b.onclick = () => {
            const t = templates.find(x => x.id === +b.dataset.use);
            if (n && !confirm('Replace the playbook currently in this browser?')) return;
            const dd = blankDraft(); Object.assign(dd.meta, t.meta || {}); dd.ids = t.technique_ids.filter(techById);
            if (!dd.meta.title) dd.meta.title = t.name;
            saveDraft(dd); closeModal(); go('#/review');
          });
          $$('[data-del]', m).forEach(b => b.onclick = async () => {
            if (!confirm('Delete this template for everyone?')) return;
            await api('DELETE', '/api/templates/' + b.dataset.del); closeModal(); toast('Template deleted'); route();
          });
        }
      });
    };
    $('#imp').onchange = e => importFile(e.target.files[0], n);
  }

  function importFile(file, hasDraft) {
    if (!file) return;
    const r = new FileReader();
    r.onload = () => {
      let data;
      try { data = JSON.parse(r.result); } catch (e) { toast('That file is not valid JSON', 'bad'); return; }
      if (!data || data.format !== 'lab-playbook' || !Array.isArray(data.techniques)) { toast('That file is not a Lab Playbook export', 'bad'); return; }
      const found = [], missing = [];
      data.techniques.forEach(x => {
        let t = techById(x.id);
        if (!t || t.title !== x.title) t = S.techniques.find(y => y.title === x.title && (y.attack_id || '') === (x.attack_id || '')) || t;
        if (t && !found.includes(t.id)) found.push(t.id); else if (!t) missing.push(x);
      });
      modal('Import playbook', `<p><b>${esc((data.meta && data.meta.title) || 'Untitled playbook')}</b></p>
        <p>${found.length} of ${data.techniques.length} techniques match the library.</p>
        ${missing.length ? `<div class="note warn">These are not in this library and will be left out:<ul>${missing.map(m => `<li>${esc(m.title)}${m.attack_id ? ` (${esc(m.attack_id)})` : ''}</li>`).join('')}</ul></div>` : ''}
        ${hasDraft ? '<p class="muted small">This replaces the playbook currently open in this browser.</p>' : ''}`, {
        footer: '<span class="grow"></span><button class="btn ghost" data-close>Cancel</button><button class="btn primary" id="doImp">Import</button>',
        onMount: m => {
          $('#doImp', m).onclick = () => {
            const d = blankDraft(); Object.assign(d.meta, data.meta || {}); d.meta.options = Object.assign(blankDraft().meta.options, (data.meta || {}).options || {});
            d.ids = found; saveDraft(d); closeModal(); toast('Playbook imported', 'ok'); go('#/review');
          };
        }
      });
    };
    r.readAsText(file);
  }

  function filterTechs() {
    const f = S.filters;
    const q = f.q.trim().toLowerCase();
    return S.techniques.filter(t =>
      (!f.platforms.length || t.platforms.some(p => f.platforms.includes(p))) &&
      (!f.tactics.length || f.tactics.includes(t.tactic)) &&
      (!f.mine || t.created_by === S.me.id) &&
      (!q || [t.title, t.attack_id, t.summary, tacticName(t.tactic), t.platforms.join(' ')].join(' ').toLowerCase().includes(q)));
  }

  function filtersHtml() {
    const f = S.filters;
    const countP = p => S.techniques.filter(t => t.platforms.includes(p)).length;
    const countT = sn => S.techniques.filter(t => t.tactic === sn).length;
    return `<div class="filters">
      <input type="search" id="q" placeholder="Search title, ATT&CK ID (e.g. T1059), keyword" value="${esc(f.q)}">
      <details ${f.platforms.length ? 'open' : ''}><summary>Platform ${f.platforms.length ? `<span class="badge">${f.platforms.length}</span>` : ''}</summary>
        ${S.meta.platforms.map(p => `<label class="check"><input type="checkbox" data-fp="${esc(p)}" ${f.platforms.includes(p) ? 'checked' : ''}> ${esc(p)} <span class="muted">${countP(p)}</span></label>`).join('')}</details>
      <details ${f.tactics.length ? 'open' : ''}><summary>Tactic ${f.tactics.length ? `<span class="badge">${f.tactics.length}</span>` : ''}</summary>
        ${S.meta.tactics.map((t, i) => `<label class="check ${countT(t.shortname) ? '' : 'dim'}"><input type="checkbox" data-ft="${t.shortname}" ${f.tactics.includes(t.shortname) ? 'checked' : ''}> <span class="tnum">${i + 1}</span> ${esc(t.name)} <span class="muted">${countT(t.shortname)}</span></label>`).join('')}</details>
      ${can.write() ? `<label class="check"><input type="checkbox" id="fmine" ${f.mine ? 'checked' : ''}> Only techniques I wrote</label>` : ''}
      ${f.q || f.platforms.length || f.tactics.length || f.mine ? '<button class="link" id="fclear">Clear all filters</button>' : ''}
    </div>`;
  }
  function bindFilters(rerender) {
    const f = S.filters;
    const q = $('#q');
    q.oninput = () => { f.q = q.value; rerender(true); };
    $$('[data-fp]').forEach(c => c.onchange = () => { f.platforms = c.checked ? f.platforms.concat(c.dataset.fp) : f.platforms.filter(x => x !== c.dataset.fp); rerender(); });
    $$('[data-ft]').forEach(c => c.onchange = () => { f.tactics = c.checked ? f.tactics.concat(c.dataset.ft) : f.tactics.filter(x => x !== c.dataset.ft); rerender(); });
    if ($('#fmine')) $('#fmine').onchange = e => { f.mine = e.target.checked; rerender(); };
    if ($('#fclear')) $('#fclear').onclick = () => { S.filters = { q: '', platforms: [], tactics: [], mine: false }; rerender(); };
  }

  function viewBuild() {
    if (!getDraft()) saveDraft(blankDraft());
    shell('build', `<div class="page-head"><div><h1>Build playbook</h1><p class="muted">Add techniques to your playbook. They are ordered by the ATT&CK Enterprise matrix automatically.</p></div>
      <div class="actions"><button class="btn ghost" id="extract">Add from text</button>${can.write() ? '<a class="btn" href="#/techniques/new?return=build">+ New technique</a>' : ''}</div></div>
      <div class="build"><aside id="fl"></aside><section id="results"></section><aside id="cart" class="cart"></aside></div>`);
    const render = keepFocus => {
      const pos = keepFocus && $('#q') ? $('#q').selectionStart : null;
      $('#fl').innerHTML = filtersHtml();
      bindFilters(render);
      if (keepFocus) { const q = $('#q'); q.focus(); q.setSelectionRange(pos, pos); }
      renderResults(); renderCart();
    };
    const renderResults = () => {
      const list = filterTechs();
      const groups = groupByTactic(list);
      $('#results').innerHTML = !S.techniques.length
        ? `<div class="empty"><h3>The technique library is empty</h3><p>${can.write() ? 'Write the first technique to get started.' : 'Ask an editor to add techniques.'}</p>${can.write() ? '<a class="btn primary" href="#/techniques/new?return=build">+ New technique</a>' : ''}</div>`
        : `<div class="muted small res-count">${list.length} of ${S.techniques.length} techniques</div>` + (groups.length ? groups.map(g => `<div class="group"><h3 class="group-h"><span class="tnum">${tacticIdx(g.tactic) + 1}</span>${esc(tacticName(g.tactic))}</h3>
          ${g.items.map(t => { const on = inCart(t.id); return `<div class="tcard ${on ? 'on' : ''}">
            <div class="tcard-main"><button class="tlink" data-info="${t.id}">${esc(t.title)}</button><div class="chips">${chips(t)}</div>${t.summary ? `<p class="small muted clamp">${esc(t.summary)}</p>` : ''}</div>
            <div class="tcard-act"><button class="btn small ${on ? 'ghost' : 'primary'}" data-toggle="${t.id}">${on ? '&#10003; Added' : 'Add'}</button><button class="btn small ghost" data-info="${t.id}">More info</button></div></div>`; }).join('')}</div>`).join('') : '<div class="empty"><p>No techniques match these filters.</p></div>');
      $$('[data-toggle]').forEach(b => b.onclick = () => { toggleCart(+b.dataset.toggle); renderResults(); renderCart(); });
      $$('[data-info]').forEach(b => b.onclick = () => showTech(+b.dataset.info));
    };
    const renderCart = () => {
      const d = draft();
      const items = d.ids.map(techById).filter(Boolean);
      const groups = groupByTactic(items);
      $('#cart').innerHTML = `<div class="cart-head"><h3>Your playbook</h3><span class="badge">${items.length}</span></div>
        <div class="muted small cart-title">${esc(d.meta.title || 'Untitled playbook')}</div>
        ${items.length ? groups.map(g => `<div class="cart-g"><div class="cart-gh">${tacticIdx(g.tactic) + 1}. ${esc(tacticName(g.tactic))}</div>
          ${g.items.map(t => `<div class="cart-i"><button class="tlink small" data-info="${t.id}">${esc(t.title)}</button><button class="icon" title="Remove" aria-label="Remove ${esc(t.title)}" data-rm="${t.id}">&times;</button></div>`).join('')}</div>`).join('')
          : '<p class="muted small">Nothing selected yet. Click <b>Add</b> on a technique.</p>'}
        <a class="btn primary block ${items.length ? '' : 'disabled'}" href="#/review">Review &amp; export &rarr;</a>`;
      $$('[data-rm]', $('#cart')).forEach(b => b.onclick = () => { toggleCart(+b.dataset.rm, false); renderResults(); renderCart(); });
      $$('[data-info]', $('#cart')).forEach(b => b.onclick = () => showTech(+b.dataset.info));
    };
    render();
    $('#extract').onclick = () => {
      modal('Add techniques from text', `<p class="muted small">Paste a report, a lab outline or a list. ATT&CK IDs such as T1059.001 are found and matched to techniques in the library.</p>
        <textarea id="xt" rows="7" placeholder="e.g. The actor used T1059.001 and T1087 before moving laterally..."></textarea><div id="xr"></div>`, {
        wide: true,
        footer: '<span class="grow"></span><button class="btn ghost" data-close>Close</button><button class="btn primary" id="xadd" disabled>Add selected</button>',
        onMount: m => {
          const xt = $('#xt', m);
          xt.oninput = () => {
            const ids = [...new Set((xt.value.toUpperCase().match(/T\d{4}(?:\.\d{3})?/g) || []))];
            const rows = ids.map(id => ({ id, list: S.techniques.filter(t => t.attack_id === id || (id.length === 5 && (t.attack_id || '').split('.')[0] === id)) }));
            $('#xr', m).innerHTML = ids.length ? `<div class="x-head"><b>${ids.length} ID${ids.length === 1 ? '' : 's'} found</b> <button class="link" id="xall">Select all</button> <button class="link" id="xnone">Select none</button></div>` + rows.map(r => r.list.length
              ? r.list.map(t => `<label class="check"><input type="checkbox" data-x="${t.id}" ${inCart(t.id) ? 'disabled checked' : 'checked'}> <code>${esc(r.id)}</code> ${esc(t.title)} ${inCart(t.id) ? '<span class="muted small">(already added)</span>' : ''}</label>`).join('')
              : `<div class="muted small x-miss"><code>${esc(r.id)}</code> no technique in the library yet</div>`).join('') : '';
            const sync = () => { $('#xadd', m).disabled = !$$('[data-x]:checked:not(:disabled)', m).length; };
            $$('[data-x]', m).forEach(c => c.onchange = sync);
            if ($('#xall', m)) { $('#xall', m).onclick = () => { $$('[data-x]:not(:disabled)', m).forEach(c => { c.checked = true; }); sync(); }; $('#xnone', m).onclick = () => { $$('[data-x]:not(:disabled)', m).forEach(c => { c.checked = false; }); sync(); }; }
            sync();
          };
          $('#xadd', m).onclick = () => {
            const sel = $$('[data-x]:checked:not(:disabled)', m).map(c => +c.dataset.x);
            sel.forEach(id => toggleCart(id, true)); closeModal(); toast(`Added ${sel.length} technique${sel.length === 1 ? '' : 's'}`, 'ok'); render();
          };
        }
      });
    };
  }

  function viewReview() {
    const d = draft();
    const items = d.ids.map(techById).filter(Boolean);
    const groups = groupByTactic(items);
    const m = d.meta; const o = m.options || {};
    shell('review', `<div class="page-head"><div><h1>Review &amp; export</h1><p class="muted">Check the order, add course details, then preview and download.</p></div>
      <div class="actions"><button class="btn ghost danger" id="clear">Clear playbook</button><button class="btn ghost" id="json">Export .json</button>${can.write() ? '<button class="btn ghost" id="tpl">Save as template</button>' : ''}<button class="btn" id="preview" ${items.length ? '' : 'disabled'}>Preview</button><button class="btn primary" id="dl" ${items.length ? '' : 'disabled'}>Download HTML</button></div></div>
      <div class="review">
        <form class="card" id="meta">
          <h3>Playbook details</h3>
          <label>Title<input name="title" value="${esc(m.title)}" placeholder="e.g. Adversary Emulation Lab 1"></label>
          <label>Course / lab<input name="course" value="${esc(m.course)}" placeholder="e.g. CYB-301 Week 4"></label>
          <div class="grid2"><label>Prepared by<input name="author" value="${esc(m.author)}"></label><label>Organization<input name="organization" value="${esc(m.organization)}"></label></div>
          <div class="grid3"><label>Version<input name="version" value="${esc(m.version)}"></label><label>Date<input type="date" name="date" value="${esc(m.date)}"></label><label>Cover label<input name="label" value="${esc(m.label)}"></label></div>
          <label>Introduction <span class="muted small">Markdown allowed</span><textarea name="intro" rows="3" placeholder="What students will learn in this lab">${esc(m.intro)}</textarea></label>
          <label>Lab environment <span class="muted small">hosts, accounts, network</span><textarea name="environment" rows="3" placeholder="- Windows 11 VM: WIN-LAB01 (10.0.0.10)&#10;- Kali VM: 10.0.0.5">${esc(m.environment)}</textarea></label>
          <label>Rules of engagement <span class="muted small">leave empty for the standard text</span><textarea name="rules" rows="2">${esc(m.rules)}</textarea></label>
          <fieldset><legend>Include in each technique</legend>
            <label class="check"><input type="checkbox" name="o_detection" ${o.detection !== false ? 'checked' : ''}> Defender's view (detection)</label>
            <label class="check"><input type="checkbox" name="o_cleanup" ${o.cleanup !== false ? 'checked' : ''}> Clean up</label>
            <label class="check"><input type="checkbox" name="o_references" ${o.references !== false ? 'checked' : ''}> References</label>
            <label class="check"><input type="checkbox" name="o_notes" ${o.notes !== false ? 'checked' : ''}> Student notes area</label>
          </fieldset>
        </form>
        <div class="card order">
          <div class="cart-head"><h3>Order in the playbook</h3><span class="badge">${items.length}</span></div>
          <p class="muted small">Phases follow the ATT&CK Enterprise matrix left to right; techniques follow each column top to bottom.</p>
          ${items.length ? groups.map((g, gi) => `<div class="ord-g"><div class="ord-h"><span class="tnum big">${String(gi + 1).padStart(2, '0')}</span>${esc(tacticName(g.tactic))}</div>
            ${g.items.map((t, ti) => `<div class="ord-i"><span class="muted">${gi + 1}.${ti + 1}</span><button class="tlink" data-info="${t.id}">${esc(t.title)}</button><span class="chips">${t.attack_id ? `<span class="chip chip-attack">${esc(t.attack_id)}</span>` : ''}</span><button class="icon" data-rm="${t.id}" aria-label="Remove">&times;</button></div>`).join('')}</div>`).join('')
            : '<div class="empty small"><p>No techniques yet.</p><a class="btn primary" href="#/build">Add techniques</a></div>'}
          ${items.length ? '<a class="link" href="#/build">+ Add more techniques</a>' : ''}
        </div>
      </div>`);
    const form = $('#meta');
    const readMeta = () => {
      const fd = new FormData(form); const dd = draft();
      ['title', 'course', 'author', 'organization', 'version', 'date', 'label', 'intro', 'environment', 'rules'].forEach(k => { dd.meta[k] = fd.get(k) || ''; });
      dd.meta.options = { detection: !!fd.get('o_detection'), cleanup: !!fd.get('o_cleanup'), references: !!fd.get('o_references'), notes: !!fd.get('o_notes') };
      saveDraft(dd); return dd;
    };
    form.oninput = readMeta; form.onchange = readMeta;
    $$('[data-rm]').forEach(b => b.onclick = () => { toggleCart(+b.dataset.rm, false); viewReview(); });
    $$('[data-info]').forEach(b => b.onclick = () => showTech(+b.dataset.info));
    const render = () => { const dd = readMeta(); return api('POST', '/api/playbook/render', { meta: dd.meta, techniqueIds: dd.ids.filter(techById) }, true); };
    $('#preview').onclick = async () => {
      try {
        const html = await render();
        modal('Preview', '<iframe class="preview" title="Playbook preview" sandbox="allow-scripts allow-modals allow-popups"></iframe>', {
          wide: true, footer: '<span class="muted small grow">This is exactly what students will see.</span><button class="btn primary" id="pdl">Download HTML</button>',
          onMount: mm => { $('iframe', mm).srcdoc = html; $('#pdl', mm).onclick = () => download(slug(draft().meta.title) + '.html', html, 'text/html'); }
        });
        $('.modal').classList.add('xl');
      } catch (e) { toast(e.message, 'bad'); }
    };
    $('#dl').onclick = async () => {
      try { download(slug(draft().meta.title) + '.html', await render(), 'text/html'); toast('Playbook downloaded', 'ok'); } catch (e) { toast(e.message, 'bad'); }
    };
    $('#json').onclick = () => {
      const dd = readMeta();
      const out = { format: 'lab-playbook', version: 1, exported: new Date().toISOString(), meta: dd.meta,
        techniques: dd.ids.map(techById).filter(Boolean).map(t => ({ id: t.id, title: t.title, attack_id: t.attack_id, tactic: t.tactic })) };
      download(slug(dd.meta.title) + '.json', JSON.stringify(out, null, 2), 'application/json');
    };
    $('#clear').onclick = () => { if (confirm('Clear this playbook? Anything not exported will be lost.')) { saveDraft(blankDraft()); viewReview(); } };
    if ($('#tpl')) $('#tpl').onclick = () => {
      const dd = readMeta();
      modal('Save as template', `<p class="muted small">Everyone can start a new playbook from a template.</p>
        <label>Template name<input id="tn" value="${esc(dd.meta.title)}"></label><label>Description<textarea id="tdsc" rows="3"></textarea></label>`, {
        footer: '<span class="grow"></span><button class="btn ghost" data-close>Cancel</button><button class="btn primary" id="tsave">Save template</button>',
        onMount: mm => {
          $('#tsave', mm).onclick = async () => {
            try {
              const meta = Object.assign({}, dd.meta); delete meta.date;
              await api('POST', '/api/templates', { name: $('#tn', mm).value, description: $('#tdsc', mm).value, meta, technique_ids: dd.ids });
              closeModal(); toast('Template saved', 'ok');
            } catch (e) { toast(e.message, 'bad'); }
          };
        }
      });
    };
  }

  function viewLibrary() {
    shell('library', `<div class="page-head"><div><h1>Technique library</h1><p class="muted">${S.techniques.length} techniques shared with everyone.${can.write() ? '' : ' Your role can view and use them.'}</p></div>
      <div class="actions">${can.write() ? '<a class="btn primary" href="#/techniques/new">+ New technique</a>' : ''}</div></div>
      <div class="lib"><aside id="fl"></aside><section id="tbl"></section></div>`);
    const render = keepFocus => {
      const pos = keepFocus && $('#q') ? $('#q').selectionStart : null;
      $('#fl').innerHTML = filtersHtml(); bindFilters(render);
      if (keepFocus) { const q = $('#q'); q.focus(); q.setSelectionRange(pos, pos); }
      const list = sortMatrix(filterTechs());
      $('#tbl').innerHTML = list.length ? `<table class="table"><thead><tr><th>Tactic</th><th>Technique</th><th>ATT&CK</th><th>Platforms</th><th>Author</th><th></th></tr></thead><tbody>
        ${list.map(t => `<tr><td class="nowrap"><span class="tnum">${tacticIdx(t.tactic) + 1}</span> ${esc(tacticName(t.tactic))}</td>
          <td><button class="tlink" data-info="${t.id}">${esc(t.title)}</button>${t.is_sample ? ' <span class="chip chip-sample">SAMPLE</span>' : ''}</td>
          <td><code>${esc(t.attack_id || '')}</code></td><td class="small">${esc(t.platforms.join(', '))}</td><td class="small muted">${esc(t.author || '')}</td>
          <td class="row-actions">${can.edit(t) ? `<a class="btn small ghost" href="#/techniques/${t.id}/edit">Edit</a><button class="btn small ghost danger" data-del="${t.id}">Delete</button>` : ''}</td></tr>`).join('')}
        </tbody></table>` : `<div class="empty"><h3>${S.techniques.length ? 'No techniques match these filters' : 'The library is empty'}</h3>${!S.techniques.length && can.write() ? '<a class="btn primary" href="#/techniques/new">+ New technique</a>' : ''}</div>`;
      $$('[data-info]').forEach(b => b.onclick = () => showTech(+b.dataset.info));
      $$('[data-del]').forEach(b => b.onclick = async () => {
        const t = techById(+b.dataset.del);
        if (!confirm(`Delete "${t.title}" for everyone? Playbooks that include it will no longer show it.`)) return;
        try { await api('DELETE', '/api/techniques/' + t.id); await loadTechniques(); toast('Technique deleted'); render(); } catch (e) { toast(e.message, 'bad'); }
      });
    };
    render();
  }

  async function loadAttack() {
    if (!S.attack) S.attack = await api('GET', '/api/attack/techniques');
    return S.attack;
  }

  async function viewEditor(id, ret) {
    if (!can.write()) { go('#/techniques'); return; }
    await loadAttack();
    const t = id ? techById(id) : null;
    if (id && (!t || !can.edit(t))) { toast('You cannot edit this technique', 'bad'); go('#/techniques'); return; }
    const v = t || { title: '', attack_id: '', tactic: '', platforms: [], difficulty: 'Beginner', est_minutes: '', summary: '', objective: '', prerequisites: '', steps: [{ title: '', body: '', command: '' }], verification: '', detection: '', cleanup: '', references: [] };
    shell('library', `<div class="page-head"><div><h1>${t ? 'Edit technique' : 'New technique'}</h1><p class="muted">Everyone can see and use techniques in the library. Text fields accept simple Markdown: **bold**, \`code\`, lists and \`\`\` code blocks.</p></div></div>
      <form id="ed" class="editor">
        <div class="card"><h3>1. Classification</h3>
          <label>Title <span class="req">*</span><input name="title" required maxlength="200" value="${esc(v.title)}" placeholder="e.g. Dump credentials from LSASS with ProcDump"></label>
          <label>MITRE ATT&CK technique <span class="muted small">optional, sets its position inside the tactic</span>
            <div class="ac"><input id="attq" autocomplete="off" placeholder="Search by ID or name, e.g. T1003 or credential dumping" value=""><div class="ac-list" id="acl" hidden></div></div></label>
          <div id="attSel" class="att-sel"></div>
          <input type="hidden" name="attack_id" value="${esc(v.attack_id || '')}">
          <div class="grid2">
            <label>Tactic (ATT&CK Enterprise) <span class="req">*</span><select name="tactic" required><option value="">Choose a tactic</option>${S.meta.tactics.map((x, i) => `<option value="${x.shortname}" ${v.tactic === x.shortname ? 'selected' : ''}>${i + 1}. ${esc(x.name)} (${x.id})</option>`).join('')}</select></label>
            <div class="grid2"><label>Difficulty<select name="difficulty">${S.meta.difficulties.map(dd => `<option ${v.difficulty === dd ? 'selected' : ''}>${dd}</option>`).join('')}</select></label>
            <label>Time (minutes)<input name="est_minutes" type="number" min="0" max="10000" value="${esc(v.est_minutes == null ? '' : v.est_minutes)}"></label></div>
          </div>
          <fieldset><legend>Platforms <span class="req">*</span></legend><div class="plats">${S.meta.platforms.map(p => `<label class="pill"><input type="checkbox" name="platforms" value="${esc(p)}" ${v.platforms.includes(p) ? 'checked' : ''}><span>${esc(p)}</span></label>`).join('')}</div></fieldset>
        </div>
        <div class="card"><h3>2. Overview</h3>
          <label>Summary <span class="muted small">one or two sentences shown in the library and under the title</span><textarea name="summary" rows="2">${esc(v.summary)}</textarea></label>
          <div class="grid2"><label>Objective<textarea name="objective" rows="4" placeholder="What the student should understand afterwards">${esc(v.objective)}</textarea></label>
          <label>Before you start <span class="muted small">prerequisites</span><textarea name="prerequisites" rows="4" placeholder="- Lab VM&#10;- Tools to install">${esc(v.prerequisites)}</textarea></label></div>
        </div>
        <div class="card"><h3>3. Procedure</h3><p class="muted small">Each step gets a checkbox in the playbook. Put anything to type or paste in the command box: it gets a Copy button.</p>
          <div id="steps"></div><button type="button" class="btn ghost" id="addStep">+ Add step</button></div>
        <div class="card"><h3>4. Results and follow-up</h3>
          <label>Expected result<textarea name="verification" rows="3" placeholder="How the student knows it worked">${esc(v.verification)}</textarea></label>
          <label>Defender's view <span class="muted small">how to detect it, log sources, event IDs</span><textarea name="detection" rows="3">${esc(v.detection)}</textarea></label>
          <label>Clean up<textarea name="cleanup" rows="3">${esc(v.cleanup)}</textarea></label>
          <label>References <span class="muted small">one per line</span><textarea name="references" rows="3" placeholder="https://attack.mitre.org/techniques/T1003/001/">${esc(v.references.join('\n'))}</textarea></label>
        </div>
        <div class="sticky-actions"><div class="err" id="err"></div><a class="btn ghost" href="${ret === 'build' ? '#/build' : '#/techniques'}">Cancel</a><button class="btn primary">${t ? 'Save changes' : (ret === 'build' ? 'Save and add to playbook' : 'Save technique')}</button></div>
      </form>`);
    const form = $('#ed');
    let steps = v.steps.length ? v.steps.map(s => Object.assign({}, s)) : [{ title: '', body: '', command: '' }];
    const drawSteps = () => {
      $('#steps').innerHTML = steps.map((s, i) => `<div class="step-ed" data-i="${i}"><div class="step-ed-h"><b>Step ${i + 1}</b><span class="grow"></span>
        <button type="button" class="icon" data-mv="-1" ${i ? '' : 'disabled'} aria-label="Move up">&uarr;</button><button type="button" class="icon" data-mv="1" ${i < steps.length - 1 ? '' : 'disabled'} aria-label="Move down">&darr;</button><button type="button" class="icon danger" data-rmstep aria-label="Remove step">&times;</button></div>
        <input data-f="title" placeholder="Step title, e.g. Open an elevated PowerShell window" value="${esc(s.title)}">
        <textarea data-f="body" rows="2" placeholder="Instructions">${esc(s.body)}</textarea>
        <textarea data-f="command" rows="2" class="mono" placeholder="Command(s) to run (optional)">${esc(s.command)}</textarea></div>`).join('');
      $$('.step-ed').forEach(el => {
        const i = +el.dataset.i;
        $$('[data-f]', el).forEach(inp => inp.oninput = () => { steps[i][inp.dataset.f] = inp.value; });
        $$('[data-mv]', el).forEach(b => b.onclick = () => { const j = i + +b.dataset.mv; [steps[i], steps[j]] = [steps[j], steps[i]]; drawSteps(); });
        $('[data-rmstep]', el).onclick = () => { steps.splice(i, 1); if (!steps.length) steps.push({ title: '', body: '', command: '' }); drawSteps(); };
      });
    };
    drawSteps();
    $('#addStep').onclick = () => { steps.push({ title: '', body: '', command: '' }); drawSteps(); $$('.step-ed input').pop().focus(); };

    // ATT&CK picker: choosing a technique limits the tactic list to that technique's tactics.
    const hid = form.elements.attack_id, tac = form.elements.tactic, q = $('#attq'), list = $('#acl');
    const showSel = () => {
      const a = S.attack.find(x => x.id === hid.value);
      $('#attSel').innerHTML = a ? `<div class="att-card"><div><code>${esc(a.id)}</code> <b>${esc(a.sub ? a.parentName + ': ' : '')}${esc(a.name)}</b>
        <div class="small muted">Tactics: ${a.tactics.map(tacticName).map(esc).join(', ')} &middot; <a href="${esc(a.url)}" target="_blank" rel="noopener">View on ATT&CK</a></div></div><button type="button" class="icon" id="attClear" aria-label="Clear">&times;</button></div>` : '';
      $$('option', tac).forEach(o => { o.disabled = !!a && !!o.value && !a.tactics.includes(o.value); });
      if (a && !a.tactics.includes(tac.value)) tac.value = a.tactics.length === 1 ? a.tactics[0] : (a.tactics.slice().sort((x, y) => tacticIdx(x) - tacticIdx(y))[0]);
      if ($('#attClear')) $('#attClear').onclick = () => { hid.value = ''; showSel(); };
    };
    showSel();
    q.oninput = () => {
      const s = q.value.trim().toLowerCase();
      if (s.length < 2) { list.hidden = true; return; }
      const hits = S.attack.filter(a => a.id.toLowerCase().startsWith(s) || (a.parentName ? a.parentName + ': ' + a.name : a.name).toLowerCase().includes(s)).slice(0, 30);
      list.innerHTML = hits.length ? hits.map(a => `<button type="button" data-a="${a.id}"><code>${a.id}</code> ${esc(a.sub ? a.parentName + ': ' : '')}${esc(a.name)}<span class="muted small"> &middot; ${a.tactics.map(tacticName).map(esc).join(', ')}</span></button>`).join('') : '<div class="muted small pad">No match</div>';
      list.hidden = false;
      $$('[data-a]', list).forEach(b => b.onclick = () => { hid.value = b.dataset.a; q.value = ''; list.hidden = true; showSel(); });
    };
    q.onblur = () => setTimeout(() => { list.hidden = true; }, 200);
    q.onkeydown = e => { if (e.key === 'Enter') { e.preventDefault(); const b = $('[data-a]', list); if (b) b.click(); } };

    form.onsubmit = async e => {
      e.preventDefault();
      const fd = new FormData(form);
      const body = {
        title: fd.get('title'), attack_id: fd.get('attack_id'), tactic: fd.get('tactic'), platforms: fd.getAll('platforms'),
        difficulty: fd.get('difficulty'), est_minutes: fd.get('est_minutes'), summary: fd.get('summary'), objective: fd.get('objective'),
        prerequisites: fd.get('prerequisites'), steps, verification: fd.get('verification'), detection: fd.get('detection'),
        cleanup: fd.get('cleanup'), references: fd.get('references')
      };
      if (!body.platforms.length) { $('#err').textContent = 'Choose at least one platform'; return; }
      try {
        const saved = await api(t ? 'PUT' : 'POST', t ? '/api/techniques/' + t.id : '/api/techniques', body);
        await loadTechniques();
        if (ret === 'build' && !t) { toggleCart(saved.id, true); toast('Technique saved and added to your playbook', 'ok'); go('#/build'); }
        else { toast('Technique saved', 'ok'); go('#/techniques'); }
      } catch (err) { $('#err').textContent = err.message; }
    };
  }

  async function viewUsers() {
    if (!can.admin()) { go('#/'); return; }
    const users = await api('GET', '/api/users');
    shell('users', `<div class="page-head"><div><h1>Users</h1><p class="muted">You are the only admin. Add people as <b>editors</b> (can add techniques) or <b>viewers</b> (can only build and download playbooks).${S.meta.selfService ? ` People with an ${esc(S.meta.signupDomains.map(d => '@' + d).join(' or '))} address can also create a viewer account themselves and reset their own password by email.` : ''}</p></div></div>
      <form class="card inline-form" id="add"><h3>Add a user</h3><div class="grid4">
        <label>Email<input name="email" type="email" required></label><label>Name<input name="name"></label>
        <label>Role<select name="role"><option value="viewer">Viewer</option><option value="editor">Editor</option></select></label>
        <div class="end"><button class="btn primary">Add user</button></div></div><div class="err" id="err"></div>
        <p class="muted small">A temporary password is created. Send it to the person; they must change it when they first sign in.</p></form>
      <table class="table"><thead><tr><th>User</th><th>Role</th><th>Status</th><th>Last sign-in</th><th></th></tr></thead><tbody>
      ${users.map(u => `<tr><td><b>${esc(u.name || '')}</b><div class="small muted">${esc(u.email)}</div></td>
        <td>${u.role === 'admin' ? '<span class="role role-admin">admin</span>' : `<select data-role="${u.id}"><option value="editor" ${u.role === 'editor' ? 'selected' : ''}>Editor</option><option value="viewer" ${u.role === 'viewer' ? 'selected' : ''}>Viewer</option></select>`}</td>
        <td>${u.active ? (u.must_change_password ? '<span class="chip">Temporary password</span>' : '<span class="chip ok">Active</span>') : '<span class="chip bad">Disabled</span>'}</td>
        <td class="small muted">${u.last_login_at ? esc(new Date(u.last_login_at).toLocaleString()) : 'Never'}</td>
        <td class="row-actions">${u.role === 'admin' ? '' : `<button class="btn small ghost" data-reset="${u.id}">Reset password</button><button class="btn small ghost" data-act="${u.id}" data-on="${u.active ? 0 : 1}">${u.active ? 'Disable' : 'Enable'}</button><button class="btn small ghost danger" data-deluser="${u.id}">Delete</button>`}</td></tr>`).join('')}
      </tbody></table>`);
    const showPw = (email, pw) => modal('Temporary password', `<p>Give this password to <b>${esc(email)}</b>. It is shown only once.</p><div class="pw"><code id="tpw">${esc(pw)}</code><button class="btn small" id="cpw">Copy</button></div>`, {
      onMount: m => { $('#cpw', m).onclick = () => { navigator.clipboard && navigator.clipboard.writeText(pw); toast('Copied'); }; }
    });
    $('#add').onsubmit = async e => {
      e.preventDefault(); const fd = new FormData(e.target);
      try {
        const r = await api('POST', '/api/users', { email: fd.get('email'), name: fd.get('name'), role: fd.get('role') });
        await viewUsers(); showPw(r.user.email, r.temporaryPassword);
      } catch (err) { $('#err').textContent = err.message; }
    };
    $$('[data-role]').forEach(s => s.onchange = async () => { try { await api('PATCH', '/api/users/' + s.dataset.role, { role: s.value }); toast('Role updated', 'ok'); } catch (e) { toast(e.message, 'bad'); viewUsers(); } });
    $$('[data-act]').forEach(b => b.onclick = async () => { await api('PATCH', '/api/users/' + b.dataset.act, { active: b.dataset.on === '1' }); viewUsers(); });
    $$('[data-reset]').forEach(b => b.onclick = async () => {
      const u = users.find(x => x.id === +b.dataset.reset);
      if (!confirm(`Reset the password for ${u.email}? They will be signed out.`)) return;
      const r = await api('POST', `/api/users/${u.id}/reset-password`); await viewUsers(); showPw(u.email, r.temporaryPassword);
    });
    $$('[data-deluser]').forEach(b => b.onclick = async () => {
      const u = users.find(x => x.id === +b.dataset.deluser);
      if (!confirm(`Delete ${u.email}? Their techniques stay in the library and move to you.`)) return;
      await api('DELETE', '/api/users/' + u.id); await loadTechniques(); viewUsers();
    });
  }

  // ---------- database backup (admin) ----------
  async function viewBackup() {
    if (!can.admin()) { go('#/'); return; }
    const st = await api('GET', '/api/admin/database/status');
    const when = d => d ? esc(new Date(d).toLocaleString()) : 'Not yet';
    const kb = n => n == null ? '' : ` (${n < 1048576 ? Math.max(1, Math.round(n / 1024)) + ' KB' : (n / 1048576).toFixed(1) + ' MB'})`;
    const r2 = st.r2;
    shell('backup', `<div class="page-head"><div><h1>Backup</h1><p class="muted">Keep a copy of the database outside the server, and bring one back when you need to.</p></div></div>
      ${st.sqlite ? '' : '<div class="note warn">This server uses PostgreSQL. Export, import and R2 backup apply to the SQLite database only; back up PostgreSQL with your database provider.</div>'}
      <div class="card backup-card"><h3>Cloudflare R2 ${r2.enabled ? (r2.lastError ? '<span class="chip bad">Needs attention</span>' : '<span class="chip ok">On</span>') : '<span class="chip">Off</span>'}</h3>
        ${r2.enabled ? `<p>The database is uploaded to <code>${esc(r2.bucket)}/${esc(r2.key)}</code> a few seconds after every change, and brought back from there when the container starts.</p>
          <dl class="kv wide"><dt>At start-up</dt><dd>${esc(r2.restore || 'Nothing to restore')}</dd>
            <dt>Last upload</dt><dd>${when(r2.lastUploadAt)}${kb(r2.lastUploadBytes)}${r2.pending ? ' &middot; a newer upload is waiting' : ''}</dd>
            ${r2.lastError ? `<dt>Last error</dt><dd class="bad-text">${esc(r2.lastError)} <span class="muted small">(${when(r2.lastErrorAt)})</span></dd>` : ''}</dl>
          <button class="btn" id="sync">Upload to R2 now</button>`
        : '<p class="muted">Not configured. Set <code>R2_ACCOUNT_ID</code>, <code>R2_BUCKET</code>, <code>R2_ACCESS_KEY_ID</code> and <code>R2_SECRET_ACCESS_KEY</code> on the server to turn it on (see the README).</p>'}
      </div>
      <div class="card backup-card"><h3>Email test</h3>
        <p>Send one test email now and see the mail provider's answer. Use this when sign-up or reset emails do not arrive.</p>
        <div class="grid4"><label>Send to<input id="mailTo" type="email" value="${esc(S.me.email)}"></label><div class="end"><button class="btn" id="mailTest">Send test email</button></div></div>
        <pre class="mail-out" id="mailOut" hidden></pre></div>
      <div class="card backup-card"><h3>Export</h3>
        <p>Download the whole database (users, techniques, templates) as one <code>.sqlite</code> file. It contains password hashes, so store it somewhere private.</p>
        <button class="btn primary" id="exp" ${st.sqlite ? '' : 'disabled'}>Download database</button></div>
      <div class="card backup-card"><h3>Import</h3>
        <p>Replace <b>everything</b> on this server with a <code>.sqlite</code> file exported from Lab Playbook. The current database is kept on the server as <code>labplaybook.sqlite.before-import</code>. Everyone is signed out afterwards, and passwords are the ones stored in the file.</p>
        <input type="file" id="impFile" accept=".sqlite,.db,application/vnd.sqlite3,application/octet-stream" ${st.sqlite ? '' : 'disabled'}>
        <div class="err" id="err"></div>
        <button class="btn danger" id="imp" disabled>Import and replace</button></div>`);
    $('#mailTest').onclick = async () => {
      const b = $('#mailTest'), out = $('#mailOut'); b.disabled = true; out.hidden = false; out.textContent = 'Sending…';
      try {
        const res = await fetch('/api/admin/mail/test', { method: 'POST', credentials: 'same-origin',
          headers: { 'X-Requested-With': 'LabPlaybook', 'Content-Type': 'application/json' }, body: JSON.stringify({ to: $('#mailTo').value }) });
        const r = await res.json().catch(() => ({}));
        out.textContent = (res.ok ? 'Accepted by the provider. If it does not arrive, check junk/quarantine and the provider\'s logs.\n\n' : 'FAILED: ' + (r.error || res.statusText) + '\n\n') + JSON.stringify(r, null, 2);
      } catch (e) { out.textContent = 'FAILED: ' + e.message; }
      b.disabled = false;
    };
    const sync = $('#sync');
    if (sync) sync.onclick = async () => {
      sync.disabled = true; sync.textContent = 'Uploading…';
      try { await api('POST', '/api/admin/database/sync'); toast('Uploaded to R2', 'ok'); } catch (e) { toast(e.message, 'bad'); }
      if (S.me) viewBackup();
    };
    $('#exp').onclick = async () => {
      const b = $('#exp'); b.disabled = true;
      try {
        const res = await fetch('/api/admin/database/export', { credentials: 'same-origin' });
        if (!res.ok) { let m = res.statusText; try { m = (await res.json()).error || m; } catch (e) { /* ignore */ } throw new Error(m); }
        const name = (/filename="([^"]+)"/.exec(res.headers.get('Content-Disposition') || '') || [])[1] || 'labplaybook.sqlite';
        download(name, await res.blob(), 'application/vnd.sqlite3');
      } catch (e) { toast(e.message, 'bad'); }
      b.disabled = false;
    };
    const file = $('#impFile'), imp = $('#imp');
    file.onchange = () => { imp.disabled = !file.files.length; $('#err').textContent = ''; };
    imp.onclick = async () => {
      const f = file.files[0]; if (!f) return;
      if (!confirm(`Replace ALL data on this server with "${f.name}"?\n\nUsers, techniques and templates are replaced. Download an export first if you may need the current data.`)) return;
      imp.disabled = true; imp.textContent = 'Importing…';
      try {
        const res = await fetch('/api/admin/database/import', {
          method: 'POST', credentials: 'same-origin',
          headers: { 'X-Requested-With': 'LabPlaybook', 'Content-Type': 'application/octet-stream' }, body: f
        });
        const r = await res.json().catch(() => ({}));
        if (!res.ok) throw new Error(r.error || res.statusText);
        alert(`Database imported: ${r.users} users, ${r.techniques} techniques, ${r.templates} templates.` +
          (r.r2 === 'uploaded' ? '\nThe copy in R2 was updated too.' : r.r2 === 'failed' ? '\nThe upload to R2 failed and will be retried; check the Backup page.' : '') +
          '\n\nSign in again to continue.');
        S.me = null; S.meta = null; go('#/login');
      } catch (e) { $('#err').textContent = e.message; imp.disabled = false; imp.textContent = 'Import and replace'; }
    };
  }

  // ---------- router ----------
  async function loadTechniques() { S.techniques = await api('GET', '/api/techniques'); }
  async function boot() {
    const [meta] = await Promise.all([api('GET', '/api/meta'), loadTechniques()]);
    S.meta = meta; document.title = meta.appName;
  }

  async function route() {
    closeModal();
    const [path, qs] = (location.hash.slice(1) || '/').split('?');
    const params = new URLSearchParams(qs || '');
    let m0;
    if ((m0 = path.match(/^\/set-password\/([A-Za-z0-9_-]{20,200})$/))) {
      // An emailed link signs the visitor in as the account it was sent to once the password is saved.
      await viewSetPassword(m0[1]); return;
    }
    if (!S.me) {
      const r = await api('GET', '/api/auth/me').catch(() => ({}));
      S.me = r.user || null;
      if (S.me) await boot();
    }
    if (!S.me) {
      if (path === '/register' || path === '/forgot') await viewEmailLink(path.slice(1)); else await viewLogin();
      return;
    }
    if (S.me.must_change_password && path !== '/account') { viewAccount(); return; }
    window.scrollTo(0, 0);
    try {
      let m;
      if (path === '/' || path === '') await viewHome();
      else if (path === '/build') viewBuild();
      else if (path === '/review') viewReview();
      else if (path === '/techniques') viewLibrary();
      else if (path === '/techniques/new') await viewEditor(null, params.get('return'));
      else if ((m = path.match(/^\/techniques\/(\d+)\/edit$/))) await viewEditor(+m[1], params.get('return'));
      else if (path === '/users') await viewUsers();
      else if (path === '/backup') await viewBackup();
      else if (path === '/account') viewAccount();
      else if (path === '/login' || path === '/register' || path === '/forgot') go('#/');
      else go('#/');
    } catch (e) { if (S.me) toast(e.message, 'bad'); }
  }
  window.addEventListener('hashchange', route);
  route();
})();
