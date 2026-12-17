// Builds src/data/attack-enterprise.json (compact) from MITRE's enterprise-attack STIX bundle.
// Usage: node scripts/build-attack-data.js /path/to/enterprise-attack.json
const fs = require('fs');
const path = require('path');
const src = process.argv[2];
if (!src) { console.error('usage: build-attack-data.js <enterprise-attack.json>'); process.exit(1); }
const bundle = JSON.parse(fs.readFileSync(src, 'utf8'));
const objs = bundle.objects;
const live = o => !o.revoked && !o.x_mitre_deprecated;
const extId = o => (o.external_references || []).find(r => r.source_name === 'mitre-attack');
const matrix = objs.find(o => o.type === 'x-mitre-matrix' && live(o));
const byId = new Map(objs.map(o => [o.id, o]));
const tactics = matrix.tactic_refs.map(ref => {
  const t = byId.get(ref);
  return { id: extId(t).external_id, shortname: t.x_mitre_shortname, name: t.name, desc: (t.description || '').split('\n')[0].replace(/\(Citation:[^)]*\)/g, '').trim() };
});
const version = (objs.find(o => o.type === 'x-mitre-collection') || {}).x_mitre_version || '';
const techs = objs.filter(o => o.type === 'attack-pattern' && live(o)).map(o => {
  const ref = extId(o);
  return {
    id: ref.external_id,
    name: o.name,
    sub: !!o.x_mitre_is_subtechnique,
    tactics: (o.kill_chain_phases || []).filter(k => k.kill_chain_name === 'mitre-attack').map(k => k.phase_name),
    platforms: o.x_mitre_platforms || [],
    url: ref.url,
    desc: (o.description || '').replace(/\(Citation:[^)]*\)/g, '').replace(/<[^>]+>/g, '').split('\n')[0].slice(0, 400)
  };
});
const parents = new Map(techs.filter(t => !t.sub).map(t => [t.id, t]));
for (const t of techs) if (t.sub) { const p = parents.get(t.id.split('.')[0]); t.parentName = p ? p.name : ''; }
// Matrix order: tactics left-to-right; within a tactic, parent techniques A-Z by name, each followed by its sub-techniques by ID.
const order = {};
tactics.forEach(tac => {
  const inTac = techs.filter(t => t.tactics.includes(tac.shortname));
  const ps = inTac.filter(t => !t.sub).sort((a, b) => a.name.localeCompare(b.name));
  let i = 0;
  const m = {};
  for (const p of ps) {
    m[p.id] = i++;
    inTac.filter(s => s.sub && s.id.startsWith(p.id + '.')).sort((a, b) => a.id.localeCompare(b.id, undefined, { numeric: true })).forEach(s => { m[s.id] = i++; });
  }
  inTac.filter(t => !(t.id in m)).forEach(t => { m[t.id] = i++; });
  order[tac.shortname] = m;
});
techs.sort((a, b) => a.id.localeCompare(b.id, undefined, { numeric: true }));
const out = { version, tactics, techniques: techs, order };
const dest = path.join(__dirname, '..', 'src', 'data', 'attack-enterprise.json');
fs.mkdirSync(path.dirname(dest), { recursive: true });
fs.writeFileSync(dest, JSON.stringify(out));
console.log(`ATT&CK v${version}: ${tactics.length} tactics, ${techs.length} techniques -> ${dest}`);
