'use strict';
// MITRE ATT&CK Enterprise data (tactics in matrix order, techniques, in-column order).
const data = require('./data/attack-enterprise.json');

const tacticIndex = new Map(data.tactics.map((t, i) => [t.shortname, i]));
const techById = new Map(data.techniques.map(t => [t.id, t]));

function tacticOrder(shortname) {
  return tacticIndex.has(shortname) ? tacticIndex.get(shortname) : 999;
}

// Position of an ATT&CK technique inside a tactic column (top to bottom).
function columnOrder(tactic, attackId) {
  const col = data.order[tactic];
  if (!col || !attackId) return 1e6;
  const id = attackId.toUpperCase();
  if (id in col) return col[id];
  const parent = id.split('.')[0];
  return parent in col ? col[parent] + 0.5 : 1e6;
}

// Sort lab techniques the way the Enterprise matrix reads: left-to-right columns become top-down sections.
function sortByMatrix(techniques) {
  return [...techniques].sort((a, b) =>
    tacticOrder(a.tactic) - tacticOrder(b.tactic) ||
    columnOrder(a.tactic, a.attack_id) - columnOrder(b.tactic, b.attack_id) ||
    String(a.title).localeCompare(String(b.title)) ||
    a.id - b.id);
}

module.exports = { data, tacticIndex, techById, tacticOrder, columnOrder, sortByMatrix };
