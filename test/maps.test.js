import test from 'node:test';
import assert from 'node:assert/strict';
import { MISSIONS } from '../js/core/missions.js';
import { tileAt } from '../js/core/rules.js';

test('alle Missionen sind vollständig und begehbar', () => {
  for (const m of MISSIONS) {
    assert.ok(m.map, m.id + ': Karte fehlt');
    assert.ok(m.players.length >= 3, m.id + ': zu wenige Spieler');
    assert.ok(m.enemies.length >= 1, m.id + ': keine Gegner');
    const seen = new Set();
    for (const p of [...m.players, ...m.enemies]) {
      const t = tileAt(m.map, p.x, p.y);
      assert.equal(t.walk, true, `${m.id}: ${p.type} steht auf ${t.id} (${p.x},${p.y})`);
      const k = p.x + ',' + p.y;
      assert.ok(!seen.has(k), `${m.id}: Feld ${k} doppelt belegt`);
      seen.add(k);
    }
    if (m.objective.type === 'hold') {
      const t = tileAt(m.map, m.objective.tile.x, m.objective.tile.y);
      assert.equal(t.id, 'terminal', m.id + ': Ziel ist kein Datenkern');
    }
    if (m.waves) {
      for (const s of m.waves.spawns) {
        assert.equal(tileAt(m.map, s.x, s.y).id, 'spawn', m.id + ': Wellen-Spawn fehlt');
      }
    }
  }
});

test('Karten sind rechteckig', () => {
  for (const m of MISSIONS) {
    for (const row of m.map.rows) assert.equal(row.length, m.map.width, m.id);
    assert.equal(m.map.rows.length, m.map.height, m.id);
  }
});
