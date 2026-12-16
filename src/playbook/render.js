'use strict';
// Builds the downloadable, self-contained HTML playbook.
// No external assets: fonts, styles and scripts are all inline so the file works offline and prints well.
const crypto = require('crypto');
const md = require('../../public/js/markdown.js');
const attack = require('../attack');

const esc = md.escape;

function codeBlock(code, label) {
  return `<div class="code"><div class="code-bar"><span>${esc(label || 'Command')}</span>` +
    `<button type="button" class="copy no-print" aria-label="Copy to clipboard">Copy</button></div>` +
    `<pre><code>${esc(code)}</code></pre></div>`;
}
const rich = text => md.render(text, { codeBlock: c => codeBlock(c, 'Code') });
const pad2 = n => String(n).padStart(2, '0');

function fmtMinutes(min) {
  if (!min) return '';
  const h = Math.floor(min / 60), m = min % 60;
  return h ? `${h} h${m ? ` ${m} min` : ''}` : `${m} min`;
}

function fmtDate(d) {
  try {
    return new Date(d).toLocaleDateString('en-GB', { day: 'numeric', month: 'long', year: 'numeric' });
  } catch { return String(d); }
}

function refLink(ref) {
  const r = String(ref).trim();
  if (/^https?:\/\//i.test(r)) return `<a href="${esc(r)}" target="_blank" rel="noopener">${esc(r)}</a>`;
  return md.inline(r);
}

// Group techniques (already in matrix order) into tactic sections.
function buildSections(techniques) {
  const sections = [];
  for (const t of attack.sortByMatrix(techniques)) {
    let s = sections[sections.length - 1];
    if (!s || s.tactic.shortname !== t.tactic) {
      const tactic = attack.data.tactics.find(x => x.shortname === t.tactic) ||
        { shortname: t.tactic, name: t.tactic, id: '', desc: '' };
      s = { tactic, items: [] };
      sections.push(s);
    }
    s.items.push(t);
  }
  sections.forEach((s, i) => {
    s.num = i + 1;
    s.items.forEach((t, j) => { t._num = `${i + 1}.${j + 1}`; t._anchor = `t-${i + 1}-${j + 1}`; });
  });
  return sections;
}

function renderTechnique(t, opts) {
  const ref = t.attack_id ? attack.techById.get(t.attack_id.toUpperCase()) : null;
  const attackName = ref ? (ref.sub && ref.parentName ? `${ref.parentName}: ${ref.name}` : ref.name) : '';
  const steps = Array.isArray(t.steps) ? t.steps : [];
  const meta = [];
  if (t.attack_id) {
    meta.push(`<a class="chip chip-attack" href="${esc(ref ? ref.url : `https://attack.mitre.org/techniques/${t.attack_id.replace('.', '/')}/`)}" target="_blank" rel="noopener" title="Open in MITRE ATT&CK">` +
      `<b>${esc(t.attack_id)}</b>${attackName ? ` ${esc(attackName)}` : ''}</a>`);
  }
  (t.platforms || []).forEach(p => meta.push(`<span class="chip chip-platform">${esc(p)}</span>`));
  if (t.difficulty) meta.push(`<span class="chip chip-level lvl-${esc(String(t.difficulty).toLowerCase())}">${esc(t.difficulty)}</span>`);
  if (t.est_minutes) meta.push(`<span class="chip chip-time">&#9201; ${esc(fmtMinutes(t.est_minutes))}</span>`);

  const stepHtml = steps.map((s, i) => {
    const id = `${t._anchor}-s${i + 1}`;
    return `<li class="step" data-step="${id}">
  <label class="step-check"><input type="checkbox" class="chk" data-key="${id}"><span class="box" aria-hidden="true"></span><span class="step-no">Step ${i + 1}</span></label>
  <div class="step-body">
    ${s.title ? `<h4>${esc(s.title)}</h4>` : ''}
    ${s.body ? rich(s.body) : ''}
    ${s.command ? codeBlock(s.command, 'Command') : ''}
  </div>
</li>`;
  }).join('\n');

  const callout = (cls, icon, title, body) => body && String(body).trim()
    ? `<div class="callout ${cls}"><div class="callout-title"><span class="ico" aria-hidden="true">${icon}</span>${title}</div>${rich(body)}</div>` : '';

  const refs = (t.references || []).filter(r => String(r).trim());

  return `<article class="tech" id="${t._anchor}" data-tech="${t._anchor}">
  <header class="tech-head">
    <div class="tech-num">${esc(t._num)}</div>
    <div class="tech-title">
      <h3>${esc(t.title)}</h3>
      <div class="chips">${meta.join('')}</div>
    </div>
    <div class="tech-status no-print" aria-live="polite"><span class="tech-count">0/${steps.length}</span></div>
  </header>
  ${t.summary ? `<div class="summary">${rich(t.summary)}</div>` : ''}
  ${(t.objective || t.prerequisites) ? `<div class="two-col">
    ${t.objective ? `<div class="panel"><div class="panel-title">Objective</div>${rich(t.objective)}</div>` : ''}
    ${t.prerequisites ? `<div class="panel"><div class="panel-title">Before you start</div>${rich(t.prerequisites)}</div>` : ''}
  </div>` : ''}
  ${steps.length ? `<h4 class="sub-h">Procedure</h4><ol class="steps">${stepHtml}</ol>` : ''}
  ${callout('c-success', '&#10003;', 'Expected result', t.verification)}
  ${opts.detection ? callout('c-info', '&#9673;', 'Defender’s view: how to detect this', t.detection) : ''}
  ${opts.cleanup ? callout('c-warn', '&#8634;', 'Clean up', t.cleanup) : ''}
  ${opts.references && refs.length ? `<div class="refs"><div class="panel-title">References</div><ul>${refs.map(r => `<li>${refLink(r)}</li>`).join('')}</ul></div>` : ''}
  ${opts.notes ? `<div class="notes"><div class="panel-title">Your notes &amp; evidence</div>
    <textarea class="note no-print-field" data-key="${t._anchor}-notes" rows="3" placeholder="Record what you observed, screenshots taken, flags found..."></textarea>
    <div class="note-print" aria-hidden="true"></div></div>` : ''}
</article>`;
}

function renderPlaybook({ meta = {}, techniques = [], generatedBy = '', appName = 'Lab Playbook' }) {
  const opts = Object.assign({ detection: true, cleanup: true, references: true, notes: true }, meta.options || {});
  const title = (meta.title || '').trim() || 'Untitled Playbook';
  const sections = buildSections(techniques);
  const all = sections.flatMap(s => s.items);
  const totalSteps = all.reduce((n, t) => n + (Array.isArray(t.steps) ? t.steps.length : 0), 0);
  const totalMin = all.reduce((n, t) => n + (Number(t.est_minutes) || 0), 0);
  const platforms = [...new Set(all.flatMap(t => t.platforms || []))];
  const date = meta.date || new Date().toISOString().slice(0, 10);
  // Stable id so progress saved in the browser survives re-opening the same file.
  const uid = crypto.createHash('sha256').update(JSON.stringify([title, date, all.map(t => [t.id, t.updated_at])])).digest('hex').slice(0, 16);
  const used = new Map(sections.map(s => [s.tactic.shortname, s]));

  const matrix = attack.data.tactics.map((tac, i) => {
    const s = used.get(tac.shortname);
    return s
      ? `<a class="mx on" href="#sec-${s.num}"><span class="mx-i">${pad2(i + 1)}</span><span class="mx-n">${esc(tac.name)}</span><span class="mx-c">${s.items.length}</span></a>`
      : `<div class="mx"><span class="mx-i">${pad2(i + 1)}</span><span class="mx-n">${esc(tac.name)}</span><span class="mx-c">&ndash;</span></div>`;
  }).join('');

  const toc = sections.map(s => `<li><a href="#sec-${s.num}" class="toc-sec"><span class="toc-n">${s.num}</span>${esc(s.tactic.name)}</a>
    <ul>${s.items.map(t => `<li><a href="#${t._anchor}" data-toc="${t._anchor}"><span class="toc-n">${t._num}</span><span class="toc-t">${esc(t.title)}</span><span class="toc-done" aria-hidden="true">&#10003;</span></a></li>`).join('')}</ul></li>`).join('');

  const body = sections.map(s => `<section class="tactic" id="sec-${s.num}">
  <header class="tactic-head">
    <div class="tactic-num">${pad2(s.num)}</div>
    <div>
      <div class="eyebrow">Phase ${s.num} of ${sections.length}${s.tactic.id ? ` &middot; ATT&amp;CK tactic ${esc(s.tactic.id)}` : ''}</div>
      <h2>${esc(s.tactic.name)}</h2>
      ${s.tactic.desc ? `<p class="tactic-desc">${esc(s.tactic.desc)}</p>` : ''}
    </div>
  </header>
  ${s.items.map(t => renderTechnique(t, opts)).join('\n')}
</section>`).join('\n');

  const summaryRows = all.map(t => `<tr><td>${esc(t._num)}</td><td><a href="#${t._anchor}">${esc(t.title)}</a></td><td>${esc(t.attack_id || '')}</td>` +
    `<td>${esc((attack.data.tactics.find(x => x.shortname === t.tactic) || {}).name || t.tactic)}</td><td>${esc((t.platforms || []).join(', '))}</td>` +
    `<td class="c-done"><span class="tick" data-tick="${t._anchor}"></span></td></tr>`).join('');

  const facts = [
    ['Techniques', all.length], ['Phases', sections.length], ['Steps', totalSteps],
    ...(totalMin ? [['Est. time', fmtMinutes(totalMin)]] : [])
  ].map(([k, v]) => `<div class="fact"><div class="fact-v">${esc(v)}</div><div class="fact-k">${esc(k)}</div></div>`).join('');

  const details = [
    meta.course && ['Course / lab', meta.course],
    meta.author && ['Prepared by', meta.author],
    meta.organization && ['Organization', meta.organization],
    ['Date', fmtDate(date)],
    meta.version && ['Version', meta.version],
    platforms.length && ['Platforms', platforms.join(', ')],
    ['ATT&CK', `Enterprise v${attack.data.version}`]
  ].filter(Boolean).map(([k, v]) => `<div><dt>${esc(k)}</dt><dd>${esc(v)}</dd></div>`).join('');

  return `<!DOCTYPE html>
<html lang="en">
<head>
<meta charset="utf-8">
<meta name="viewport" content="width=device-width, initial-scale=1">
<meta name="generator" content="${esc(appName)}">
<title>${esc(title)}</title>
<style>${CSS}</style>
</head>
<body data-pb="${uid}">
<a class="skip no-print" href="#main">Skip to content</a>
<header class="topbar no-print">
  <button type="button" class="icon-btn" id="tocToggle" aria-label="Contents" aria-expanded="false">&#9776;</button>
  <div class="tb-title">${esc(title)}</div>
  <div class="tb-progress" title="Steps completed"><div class="bar"><span id="barFill"></span></div><span id="pct">0%</span></div>
  <button type="button" class="btn" onclick="window.print()">Print / PDF</button>
</header>
<div class="layout">
<nav class="toc no-print" id="toc" aria-label="Contents">
  <div class="toc-head">Contents</div>
  <ol>
    <li><a href="#cover" class="toc-sec"><span class="toc-n">&#9656;</span>Overview</a></li>
    ${toc}
    <li><a href="#summary" class="toc-sec"><span class="toc-n">&#9656;</span>Completion record</a></li>
  </ol>
  <button type="button" class="link-btn" id="resetBtn">Reset my progress</button>
</nav>
<main id="main">
<section class="cover" id="cover">
  <div class="cover-band">
    <div class="eyebrow light">${esc(meta.label || 'Lab Playbook')}</div>
    <h1>${esc(title)}</h1>
    ${meta.course ? `<p class="cover-sub">${esc(meta.course)}</p>` : ''}
    <div class="facts">${facts}</div>
  </div>
  <dl class="details">${details}</dl>
  ${meta.intro ? `<div class="intro">${rich(meta.intro)}</div>` : ''}
</section>

<section class="block">
  <h2 class="block-h">How to use this playbook</h2>
  <div class="howto">
    <div><span class="howto-i">1</span><p>Work through the phases <b>in order, top to bottom</b>. They follow the MITRE ATT&amp;CK Enterprise matrix from left to right, the way an intrusion unfolds.</p></div>
    <div><span class="howto-i">2</span><p>Read <b>Objective</b> and <b>Before you start</b> first. Then do each step and <b>tick its box</b>. Your progress is saved in this browser.</p></div>
    <div><span class="howto-i">3</span><p>Copy commands with the <b>Copy</b> button. Replace values in <code>&lt;angle brackets&gt;</code> with your own before running them.</p></div>
    <div><span class="howto-i">4</span><p>Check your work against <b>Expected result</b>, write what you saw in <b>Your notes</b>, and run <b>Clean up</b> before moving on.</p></div>
  </div>
  ${meta.environment ? `<div class="callout c-neutral"><div class="callout-title"><span class="ico" aria-hidden="true">&#9638;</span>Lab environment</div>${rich(meta.environment)}</div>` : ''}
  <div class="callout c-danger"><div class="callout-title"><span class="ico" aria-hidden="true">!</span>Rules of engagement</div>
    ${meta.rules ? rich(meta.rules) : '<p>Run these techniques <b>only</b> on lab systems you are authorized to use. Never run them against production, personal or third-party systems. Stop and tell your instructor if anything behaves unexpectedly.</p>'}
  </div>
</section>

<section class="block">
  <h2 class="block-h">Attack path at a glance</h2>
  <p class="muted">The ATT&amp;CK Enterprise tactics, left to right. Highlighted phases are covered in this playbook; the number is how many techniques each one has.</p>
  <div class="matrix">${matrix}</div>
</section>

${all.length ? body : '<section class="block"><p class="muted">This playbook has no techniques yet.</p></section>'}

<section class="block summary" id="summary">
  <h2 class="block-h">Completion record</h2>
  <table class="sum-table">
    <thead><tr><th>#</th><th>Technique</th><th>ATT&amp;CK</th><th>Tactic</th><th>Platforms</th><th>Done</th></tr></thead>
    <tbody>${summaryRows}</tbody>
  </table>
  <div class="signoff">
    <div><span>Student name</span></div>
    <div><span>Date completed</span></div>
    <div><span>Instructor sign-off</span></div>
  </div>
</section>
<footer class="foot">
  <span>${esc(title)}${meta.version ? ` &middot; v${esc(meta.version)}` : ''}</span>
  <span>Generated ${esc(fmtDate(new Date()))}${generatedBy ? ` by ${esc(generatedBy)}` : ''} with ${esc(appName)} &middot; MITRE ATT&amp;CK&reg; is a registered trademark of The MITRE Corporation.</span>
</footer>
</main>
</div>
<script>${JS}</script>
</body>
</html>`;
}

const CSS = `
:root{--ink:#14202e;--ink-2:#44546a;--ink-3:#6b7a8f;--line:#dfe5ec;--bg:#f4f6f9;--card:#fff;--brand:#0f2d52;--brand-2:#1b4b84;--accent:#0b7a75;--accent-soft:#e3f3f2;
--ok:#1e7b46;--ok-bg:#e8f5ee;--info:#1f5fa8;--info-bg:#e9f1fb;--warn:#9a5b00;--warn-bg:#fdf3e1;--bad:#b3261e;--bad-bg:#fcebea;--code:#0d1b2a;--radius:10px;
--sans:-apple-system,BlinkMacSystemFont,"Segoe UI",Roboto,"Helvetica Neue",Arial,sans-serif;--mono:ui-monospace,"SFMono-Regular","Cascadia Code",Consolas,"Liberation Mono",monospace}
*{box-sizing:border-box}html{scroll-behavior:smooth;scroll-padding-top:72px}
body{margin:0;font:15.5px/1.6 var(--sans);color:var(--ink);background:var(--bg);-webkit-font-smoothing:antialiased}
a{color:var(--brand-2)}code{font:0.88em var(--mono);background:#eef1f5;border:1px solid #e1e6ec;padding:.05em .35em;border-radius:4px}
p{margin:.45em 0}ul,ol{margin:.4em 0;padding-left:1.35em}h1,h2,h3,h4{line-height:1.25;margin:0}
.skip{position:absolute;left:-999px}.skip:focus{left:12px;top:12px;z-index:99;background:#fff;padding:6px 10px}
.topbar{position:sticky;top:0;z-index:20;display:flex;align-items:center;gap:14px;height:56px;padding:0 18px;background:var(--brand);color:#fff;box-shadow:0 1px 0 rgba(0,0,0,.2)}
.tb-title{font-weight:600;flex:1;min-width:0;white-space:nowrap;overflow:hidden;text-overflow:ellipsis}
.tb-progress{display:flex;align-items:center;gap:8px;font-size:13px;font-variant-numeric:tabular-nums}
.bar{width:160px;height:8px;border-radius:99px;background:rgba(255,255,255,.2);overflow:hidden}.bar span{display:block;height:100%;width:0;background:#5fd3c4;transition:width .3s}
.btn{font:inherit;font-size:13px;font-weight:600;padding:7px 12px;border-radius:7px;border:1px solid rgba(255,255,255,.35);background:transparent;color:#fff;cursor:pointer}.btn:hover{background:rgba(255,255,255,.1)}
.icon-btn{display:none;font-size:20px;background:none;border:0;color:#fff;cursor:pointer}
.layout{display:grid;grid-template-columns:290px minmax(0,1fr);max-width:1320px;margin:0 auto}
.toc{position:sticky;top:56px;align-self:start;height:calc(100vh - 56px);overflow:auto;padding:22px 14px 30px 20px;border-right:1px solid var(--line);font-size:13.5px}
.toc-head{font-size:11px;letter-spacing:.12em;text-transform:uppercase;color:var(--ink-3);font-weight:700;margin:0 0 10px 6px}
.toc ol,.toc ul{list-style:none;margin:0;padding:0}.toc ul{margin:2px 0 8px}
.toc a{display:flex;gap:8px;align-items:baseline;padding:5px 8px;border-radius:6px;color:var(--ink-2);text-decoration:none}
.toc a:hover{background:#e8edf3}.toc a.active{background:var(--accent-soft);color:var(--accent);font-weight:600}
.toc-sec{font-weight:650;color:var(--ink)!important;margin-top:6px}.toc ul a{padding-left:14px}
.toc-n{color:var(--ink-3);font-variant-numeric:tabular-nums;min-width:26px;font-size:12px}.toc-t{flex:1}
.toc-done{visibility:hidden;color:var(--ok);font-weight:700}.toc a.done .toc-done{visibility:visible}.toc a.done .toc-t{color:var(--ink-3)}
.link-btn{margin:16px 0 0 8px;background:none;border:0;padding:0;color:var(--ink-3);font-size:12px;text-decoration:underline;cursor:pointer}
main{padding:28px 36px 60px;min-width:0}
.cover{background:var(--card);border:1px solid var(--line);border-radius:14px;overflow:hidden;margin-bottom:24px}
.cover-band{background:linear-gradient(135deg,#0f2d52 0%,#16437a 60%,#0b7a75 140%);color:#fff;padding:40px 40px 30px}
.cover h1{font-size:34px;letter-spacing:-.01em;margin:8px 0 6px}.cover-sub{font-size:17px;opacity:.85;margin:0}
.eyebrow{font-size:11.5px;letter-spacing:.14em;text-transform:uppercase;font-weight:700;color:var(--accent)}.eyebrow.light{color:#9fe3da}
.facts{display:flex;flex-wrap:wrap;gap:12px;margin-top:26px}.fact{background:rgba(255,255,255,.1);border:1px solid rgba(255,255,255,.18);border-radius:9px;padding:10px 16px;min-width:110px}
.fact-v{font-size:22px;font-weight:700;font-variant-numeric:tabular-nums}.fact-k{font-size:12px;opacity:.8;text-transform:uppercase;letter-spacing:.08em}
.details{display:flex;flex-wrap:wrap;margin:0;border-bottom:1px solid var(--line)}
.details>div{flex:1 1 150px;padding:14px 24px;border-right:1px solid var(--line);border-bottom:1px solid var(--line);margin-bottom:-1px}.details dt{font-size:11px;text-transform:uppercase;letter-spacing:.1em;color:var(--ink-3);font-weight:700}.details dd{margin:2px 0 0;font-weight:550}
.intro{padding:20px 40px 24px;font-size:16px;color:var(--ink-2)}
.block{background:var(--card);border:1px solid var(--line);border-radius:14px;padding:26px 30px;margin-bottom:24px}
.block-h{font-size:20px;margin-bottom:12px}.muted{color:var(--ink-3)}
.howto{display:grid;grid-template-columns:repeat(4,1fr);gap:14px;margin:10px 0 18px}
.howto>div{display:flex;gap:12px;background:var(--bg);border-radius:var(--radius);padding:14px}.howto p{margin:0;font-size:14.5px}
.howto-i{flex:none;width:28px;height:28px;border-radius:50%;background:var(--brand);color:#fff;display:grid;place-items:center;font-weight:700;font-size:13px}
.matrix{display:grid;grid-template-columns:repeat(5,1fr);gap:8px;margin-top:12px}
.mx{display:flex;flex-direction:column;gap:2px;padding:10px;border-radius:8px;border:1px dashed var(--line);color:var(--ink-3);min-height:88px;text-decoration:none;position:relative}
.mx.on{border:1px solid var(--brand-2);background:#eef4fb;color:var(--brand)}.mx.on:hover{background:#e2ecf8}
.mx-i{font-size:11px;font-weight:700;opacity:.7}.mx-n{font-size:13px;font-weight:650;line-height:1.25}.mx-c{margin-top:auto;font-size:20px;font-weight:750;font-variant-numeric:tabular-nums}
.tactic{margin:38px 0 24px}
.tactic-head{display:flex;gap:18px;align-items:flex-start;padding:0 4px 14px;border-bottom:3px solid var(--brand);margin-bottom:18px}
.tactic-num{font-size:44px;font-weight:800;line-height:1;color:var(--brand);font-variant-numeric:tabular-nums;letter-spacing:-.02em}
.tactic-head h2{font-size:26px;margin:2px 0}.tactic-desc{color:var(--ink-2);margin:4px 0 0}
.tech{background:var(--card);border:1px solid var(--line);border-radius:14px;padding:22px 26px 18px;margin-bottom:18px;border-left:5px solid var(--brand-2)}
.tech.complete{border-left-color:var(--ok)}
.tech-head{display:flex;gap:14px;align-items:flex-start}
.tech-num{flex:none;font-weight:750;font-size:14px;color:#fff;background:var(--brand-2);border-radius:7px;padding:4px 9px;font-variant-numeric:tabular-nums;margin-top:2px}
.tech.complete .tech-num{background:var(--ok)}
.tech-title{flex:1;min-width:0}.tech-title h3{font-size:20px}
.tech-status{font-size:12.5px;font-weight:700;color:var(--ink-3);white-space:nowrap;padding-top:4px;font-variant-numeric:tabular-nums}.tech.complete .tech-status{color:var(--ok)}
.chips{display:flex;flex-wrap:wrap;gap:6px;margin-top:8px}
.chip{display:inline-flex;align-items:center;gap:4px;font-size:12px;font-weight:550;padding:2px 9px;border-radius:99px;background:#eef1f5;color:var(--ink-2);border:1px solid #e1e6ec;text-decoration:none;white-space:nowrap}
.chip-attack{background:#fff;border-color:#c9d6e6;color:var(--brand)}.chip-attack b{font-family:var(--mono);font-size:11.5px}
.chip-platform{background:var(--accent-soft);border-color:#c6e6e3;color:#075955}
.lvl-beginner{background:var(--ok-bg);color:var(--ok);border-color:#c8e6d4}.lvl-intermediate{background:var(--warn-bg);color:var(--warn);border-color:#f1dbb0}.lvl-advanced{background:var(--bad-bg);color:var(--bad);border-color:#f2c9c6}
.summary{font-size:16px;color:var(--ink-2);margin:12px 0 4px}
.two-col{display:grid;grid-template-columns:repeat(auto-fit,minmax(250px,1fr));gap:12px;margin:14px 0}
.panel{background:var(--bg);border-radius:var(--radius);padding:12px 16px;font-size:14.5px}
.panel-title{font-size:11.5px;text-transform:uppercase;letter-spacing:.11em;font-weight:750;color:var(--ink-3);margin-bottom:4px}
.sub-h{font-size:11.5px;text-transform:uppercase;letter-spacing:.11em;color:var(--ink-3);margin:18px 0 8px}
.steps{list-style:none;padding:0;margin:0;counter-reset:none}
.step{display:grid;grid-template-columns:108px minmax(0,1fr);gap:12px;padding:12px 0;border-top:1px solid var(--line)}
.step:first-child{border-top:0}
.step-check{display:flex;align-items:flex-start;gap:8px;cursor:pointer;font-size:13px;font-weight:700;color:var(--ink-3);padding-top:1px;user-select:none}
.step-check input{position:absolute;opacity:0;width:1px;height:1px}
.box{flex:none;width:20px;height:20px;border:2px solid #9fb0c3;border-radius:5px;background:#fff;display:grid;place-items:center;transition:all .15s}
.step-check input:focus-visible+.box{outline:3px solid #9cc3f5;outline-offset:1px}
.step-check input:checked+.box{background:var(--ok);border-color:var(--ok)}.step-check input:checked+.box::after{content:"";width:5px;height:10px;border:solid #fff;border-width:0 2.5px 2.5px 0;transform:rotate(45deg) translate(-1px,-1px)}
.step.done .step-no{color:var(--ok)}.step.done .step-body h4,.step.done .step-body>p{color:var(--ink-3)}
.step-body h4{font-size:15.5px;margin:0 0 2px}.step-body p{margin:.25em 0}
.code{margin:8px 0 4px;border-radius:9px;overflow:hidden;background:var(--code);border:1px solid #0a1520}
.code-bar{display:flex;justify-content:space-between;align-items:center;padding:5px 10px 5px 14px;background:#132840;color:#9fb3c8;font-size:11px;text-transform:uppercase;letter-spacing:.1em;font-weight:700}
.copy{font:inherit;font-size:11px;letter-spacing:.06em;color:#d9e6f3;background:rgba(255,255,255,.08);border:1px solid rgba(255,255,255,.18);border-radius:5px;padding:2px 9px;cursor:pointer}.copy:hover{background:rgba(255,255,255,.16)}.copy.ok{color:#7ee2b8;border-color:#7ee2b8}
.code pre{margin:0;padding:12px 14px;overflow:auto;color:#e6edf3;font:13px/1.55 var(--mono);white-space:pre}
.code code{background:none;border:0;padding:0;font:inherit;color:inherit}
.callout{border-radius:var(--radius);padding:12px 16px;margin:12px 0;border:1px solid;font-size:14.5px}
.callout-title{display:flex;align-items:center;gap:8px;font-weight:750;font-size:13.5px;margin-bottom:2px}
.ico{width:20px;height:20px;border-radius:50%;display:grid;place-items:center;font-size:12px;color:#fff;flex:none}
.c-success{background:var(--ok-bg);border-color:#c8e6d4}.c-success .callout-title{color:var(--ok)}.c-success .ico{background:var(--ok)}
.c-info{background:var(--info-bg);border-color:#cfe0f5}.c-info .callout-title{color:var(--info)}.c-info .ico{background:var(--info)}
.c-warn{background:var(--warn-bg);border-color:#f1dbb0}.c-warn .callout-title{color:var(--warn)}.c-warn .ico{background:var(--warn)}
.c-danger{background:var(--bad-bg);border-color:#f2c9c6}.c-danger .callout-title{color:var(--bad)}.c-danger .ico{background:var(--bad)}
.c-neutral{background:var(--bg);border-color:var(--line)}.c-neutral .callout-title{color:var(--ink)}.c-neutral .ico{background:var(--ink-2)}
.refs{margin-top:12px;font-size:13.5px}.refs ul{margin:2px 0}.refs a{word-break:break-all}
.notes{margin-top:14px}
.note{width:100%;font:14px/1.5 var(--sans);border:1px solid var(--line);border-radius:8px;padding:9px 12px;background:#fbfcfd;resize:vertical;color:var(--ink)}
.note:focus{outline:2px solid #9cc3f5;border-color:#9cc3f5}.note-print{display:none}
.sum-table{width:100%;border-collapse:collapse;font-size:14px}
.sum-table th{text-align:left;font-size:11.5px;text-transform:uppercase;letter-spacing:.08em;color:var(--ink-3);border-bottom:2px solid var(--line);padding:8px}
.sum-table td{border-bottom:1px solid var(--line);padding:8px;vertical-align:top}.sum-table td:first-child{font-variant-numeric:tabular-nums;color:var(--ink-3);white-space:nowrap}
.c-done{text-align:center}.tick{display:inline-block;width:18px;height:18px;border:2px solid #9fb0c3;border-radius:4px;vertical-align:middle}.tick.on{background:var(--ok);border-color:var(--ok);position:relative}
.tick.on::after{content:"";position:absolute;left:4.5px;top:1px;width:5px;height:10px;border:solid #fff;border-width:0 2.5px 2.5px 0;transform:rotate(45deg)}
.signoff{display:grid;grid-template-columns:repeat(3,1fr);gap:24px;margin-top:34px}.signoff div{border-top:1.5px solid var(--ink-2);padding-top:6px;font-size:12px;color:var(--ink-3);text-transform:uppercase;letter-spacing:.08em}
.foot{display:flex;flex-direction:column;gap:2px;font-size:12px;color:var(--ink-3);padding:10px 4px}
@media (max-width:1200px){.howto{grid-template-columns:repeat(2,1fr)}}
@media (max-width:960px){.matrix{grid-template-columns:repeat(3,1fr)}.layout{grid-template-columns:1fr}.icon-btn{display:block}.toc{position:fixed;left:0;top:56px;width:300px;z-index:30;background:#fff;transform:translateX(-105%);transition:transform .2s;box-shadow:4px 0 20px rgba(0,0,0,.15)}
.toc.open{transform:none}main{padding:18px 14px 40px}.howto{grid-template-columns:1fr}.bar{width:80px}.cover-band{padding:28px 22px}.intro{padding:16px 22px}.block{padding:20px}.tech{padding:18px 16px}.step{grid-template-columns:1fr;gap:4px}.signoff{grid-template-columns:1fr}.tactic-num{font-size:34px}}
@page{size:A4;margin:16mm 14mm 18mm}
@media print{
  body{background:#fff;font-size:10.5pt;-webkit-print-color-adjust:exact;print-color-adjust:exact}
  .no-print,.topbar,.toc,.copy{display:none!important}
  .layout{display:block;max-width:none}main{padding:0}
  .cover,.block,.tech{border-radius:6px;box-shadow:none}
  .cover{break-after:page;border:0}.cover-band{padding:60px 36px 40px}
  .tactic{break-before:page;margin-top:0}.tactic-head{break-after:avoid}
  .tech{break-inside:auto;border-left-width:4px}.tech-head,.two-col,.callout,.step,.code{break-inside:avoid}
  .code pre{white-space:pre-wrap;word-break:break-all}
  .note{display:none}.note-print{display:block;height:68px;background:repeating-linear-gradient(#fff 0 21px,#c9d2dc 21px 22px)}
  a{text-decoration:none;color:inherit}.chip-attack{color:var(--brand)}
  .summary-table{break-inside:avoid}.summary{break-before:auto}#summary{break-before:page}
  html{scroll-padding-top:0}
}
`;

const JS = `(function(){
var KEY='labpb:'+document.body.getAttribute('data-pb');
var state={};try{state=JSON.parse(localStorage.getItem(KEY)||'{}')}catch(e){}
function save(){try{localStorage.setItem(KEY,JSON.stringify(state))}catch(e){}}
var chks=[].slice.call(document.querySelectorAll('.chk'));
var notes=[].slice.call(document.querySelectorAll('.note'));
chks.forEach(function(c){c.checked=!!state[c.dataset.key];c.addEventListener('change',function(){state[c.dataset.key]=c.checked;if(!c.checked)delete state[c.dataset.key];save();update()})});
notes.forEach(function(n){n.value=state[n.dataset.key]||'';n.addEventListener('input',function(){state[n.dataset.key]=n.value;save()})});
function update(){
  var done=0;chks.forEach(function(c){c.closest('.step').classList.toggle('done',c.checked);if(c.checked)done++});
  var pct=chks.length?Math.round(done*100/chks.length):0;
  var f=document.getElementById('barFill');if(f)f.style.width=pct+'%';var p=document.getElementById('pct');if(p)p.textContent=pct+'%';
  [].forEach.call(document.querySelectorAll('.tech'),function(t){
    var cs=t.querySelectorAll('.chk'),d=0;[].forEach.call(cs,function(c){if(c.checked)d++});
    var all=cs.length>0&&d===cs.length;t.classList.toggle('complete',all);
    var cnt=t.querySelector('.tech-count');if(cnt)cnt.textContent=all?'\\u2713 Complete':d+'/'+cs.length+' steps';
    var a=document.querySelector('[data-toc="'+t.id+'"]');if(a)a.classList.toggle('done',all);
    var k=document.querySelector('[data-tick="'+t.id+'"]');if(k)k.classList.toggle('on',all);
  });
}
update();
document.addEventListener('click',function(e){
  var b=e.target.closest('.copy');if(!b)return;
  var code=b.closest('.code').querySelector('code').innerText;
  function ok(){b.textContent='Copied';b.classList.add('ok');setTimeout(function(){b.textContent='Copy';b.classList.remove('ok')},1500)}
  if(navigator.clipboard&&window.isSecureContext){navigator.clipboard.writeText(code).then(ok,fallback)}else fallback();
  function fallback(){var t=document.createElement('textarea');t.value=code;t.style.position='fixed';t.style.opacity='0';document.body.appendChild(t);t.select();try{document.execCommand('copy');ok()}catch(x){}document.body.removeChild(t)}
});
var rb=document.getElementById('resetBtn');if(rb)rb.addEventListener('click',function(){if(confirm('Clear all ticks and notes for this playbook in this browser?')){state={};save();chks.forEach(function(c){c.checked=false});notes.forEach(function(n){n.value=''});update()}});
var toc=document.getElementById('toc'),tg=document.getElementById('tocToggle');
if(tg)tg.addEventListener('click',function(){var o=toc.classList.toggle('open');tg.setAttribute('aria-expanded',o)});
if(toc)toc.addEventListener('click',function(e){if(e.target.closest('a'))toc.classList.remove('open')});
if('IntersectionObserver' in window){
  var links={};[].forEach.call(document.querySelectorAll('[data-toc]'),function(a){links[a.dataset.toc]=a});
  var io=new IntersectionObserver(function(es){es.forEach(function(en){if(en.isIntersecting){for(var k in links)links[k].classList.remove('active');var a=links[en.target.id];if(a){a.classList.add('active');if(a.scrollIntoView&&toc.scrollHeight>toc.clientHeight){var r=a.getBoundingClientRect(),tr=toc.getBoundingClientRect();if(r.top<tr.top||r.bottom>tr.bottom)toc.scrollTop+=r.top-tr.top-120}}}})},{rootMargin:'-70px 0px -65% 0px'});
  [].forEach.call(document.querySelectorAll('.tech'),function(t){io.observe(t)});
}
})();`;

module.exports = { renderPlaybook };
