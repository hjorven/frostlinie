import test from 'node:test';
import assert from 'node:assert/strict';
import { parseMap } from '../js/core/maps.js';
import { MISSIONS, missionById } from '../js/core/missions.js';
import {
  aliveUnits, canUseSpecial, checkOutcome, createGame, finishEnemyTurn, isMarked,
  moveUnit, resolveAttack, resolveEmp, resolveMark, setHunker, setOverwatch,
  spawnWave, startEnemyTurn, unitAt,
} from '../js/core/state.js';
import { chooseAction } from '../js/core/ai.js';
import { createRng } from '../js/core/rng.js';

const OPEN = [
  '#####',
  '#...#',
  '#...#',
  '#...#',
  '#####',
];

function mission(rows = OPEN, players = [{ type: 'guard', x: 1, y: 1 }], enemies = [{ type: 'needle', x: 2, y: 1 }], extra = {}) {
  return {
    id: 'test', name: 'Test', map: parseMap(rows, 'test'),
    objective: { type: 'eliminate', label: 'Alle', short: 'Feinde:' },
    players, enemies, seed: 1, ...extra,
  };
}

test('Spiel wird mit allen Einheiten angelegt', () => {
  const state = createGame(mission());
  assert.equal(state.units.length, 2);
  assert.equal(state.round, 1);
  assert.equal(state.phase, 'player');
  assert.equal(state.units[0].ap, 2);
  assert.equal(state.objective.progress, 0);
});

test('Angriff trifft, tötet und zählt', () => {
  const state = createGame(mission());
  const attacker = state.units.find((u) => u.side === 'player');
  const target = state.units.find((u) => u.side === 'enemy');
  const res = resolveAttack(state, attacker, target, createRng(1));
  assert.equal(res.ok, true);
  assert.equal(res.hit, true);
  assert.equal(target.alive, false);
  assert.equal(state.stats.shots, 1);
  assert.equal(state.stats.kills, 1);
  assert.equal(attacker.ap, 1);
});

test('Angriff kann danebengehen', () => {
  const state = createGame(mission());
  const attacker = state.units.find((u) => u.side === 'player');
  const target = state.units.find((u) => u.side === 'enemy');
  const res = resolveAttack(state, attacker, target, () => 0.999);
  assert.equal(res.hit, false);
  assert.equal(target.alive, true);
  assert.equal(state.stats.hits, 0);
});

test('keine Sichtlinie heißt kein Schuss', () => {
  const rows = [
    '#####',
    '#.#.#',
    '#.#.#',
    '#...#',
    '#####',
  ];
  const state = createGame(mission(rows, [{ type: 'guard', x: 1, y: 1 }], [{ type: 'needle', x: 3, y: 1 }]));
  const attacker = state.units[0];
  const target = state.units[1];
  const res = resolveAttack(state, attacker, target, () => 0);
  assert.equal(res.ok, false);
  assert.match(res.reason, /Sichtlinie|line of sight/);
});

test('Störstoß ignoriert Panzerung und legt lahm', () => {
  const state = createGame(mission(OPEN, [{ type: 'tech', x: 1, y: 1 }], [{ type: 'boss', x: 2, y: 1 }]));
  const tech = state.units[0];
  const boss = state.units[1];
  const res = resolveEmp(state, tech, boss);
  assert.equal(res.ok, true);
  assert.equal(boss.hp, 8);
  assert.equal(boss.stunned, true);
  assert.equal(tech.ap, 1);
  assert.equal(canUseSpecial(state, tech, boss), false, 'Cooldown');
  state.round = 3;
  tech.ap = 2;
  assert.equal(canUseSpecial(state, tech, boss), true);
});

test('Zielmarke gilt zwei Runden', () => {
  const state = createGame(mission(OPEN, [{ type: 'scout', x: 1, y: 1 }], [{ type: 'drone', x: 3, y: 1 }]));
  const scout = state.units[0];
  const drone = state.units[1];
  const res = resolveMark(state, scout, drone);
  assert.equal(res.ok, true);
  assert.equal(isMarked(state, drone), true);
  state.round = 2;
  assert.equal(isMarked(state, drone), true);
  state.round = 3;
  assert.equal(isMarked(state, drone), false);
});

test('Deckungsfeuer und Stellung halten kosten den Zug', () => {
  const state = createGame(mission());
  const unit = state.units[0];
  assert.equal(setOverwatch(state, unit), true);
  assert.equal(unit.overwatch, true);
  assert.equal(unit.ap, 0);
  unit.ap = 2;
  assert.equal(setHunker(state, unit), true);
  assert.equal(unit.hunkered, true);
  assert.equal(unit.ap, 0);
});

test('Bewegung kostet eine Aktion und blockiert Felder', () => {
  const state = createGame(mission());
  const unit = state.units[0];
  assert.equal(moveUnit(state, unit, 2, 1), false, 'besetzt');
  assert.equal(moveUnit(state, unit, 1, 2), true);
  assert.equal(unit.ap, 1);
  assert.equal(unitAt(state, 1, 2), unit);
});

test('Sieg und Niederlage werden erkannt', () => {
  const state = createGame(mission());
  const enemy = state.units.find((u) => u.side === 'enemy');
  enemy.alive = false;
  assert.equal(checkOutcome(state), 'won');

  const state2 = createGame(mission());
  for (const u of aliveUnits(state2, 'player')) u.alive = false;
  assert.equal(checkOutcome(state2), 'lost');
});

test('Datenkern wird drei Runden gehalten', () => {
  const m = missionById('funkstille');
  const state = createGame(m);
  const tile = m.objective.tile;
  state.units.find((u) => u.side === 'player').x = tile.x;
  state.units.find((u) => u.side === 'player').y = tile.y;
  state.round = 1;
  assert.equal(finishEnemyTurn(state), null);
  assert.equal(state.objective.progress, 1);
  state.units.find((u) => u.side === 'player').x = tile.x;
  state.units.find((u) => u.side === 'player').y = tile.y;
  assert.equal(finishEnemyTurn(state), null);
  assert.equal(state.objective.progress, 2);
  state.units.find((u) => u.side === 'player').x = tile.x;
  state.units.find((u) => u.side === 'player').y = tile.y;
  assert.equal(finishEnemyTurn(state), 'won');
});

test('Wellen rücken nur in den vorgesehenen Runden nach', () => {
  const state = createGame(missionById('funkstille'));
  state.round = 1;
  assert.equal(spawnWave(state, missionById('funkstille')).length, 0);
  state.round = 2;
  assert.equal(spawnWave(state, missionById('funkstille')).length, 1);
  state.round = 3;
  assert.equal(spawnWave(state, missionById('funkstille')).length, 1);
  state.round = 4;
  assert.equal(spawnWave(state, missionById('funkstille')).length, 1);
  state.round = 5;
  assert.equal(spawnWave(state, missionById('funkstille')).length, 0);
  const labels = state.units.filter((u) => u.side === 'enemy').map((u) => u.label);
  assert.equal(new Set(labels).size, labels.length, 'Namen doppelt: ' + labels.join(', '));
});

test('KI greift an, wenn ein Ziel in Reichweite ist', () => {
  const state = createGame(mission());
  const enemy = state.units.find((u) => u.side === 'enemy');
  const action = chooseAction(state, enemy);
  assert.equal(action.type, 'attack');
});

test('KI bewegt sich auf einen entfernten Spieler zu', () => {
  const state = createGame(mission(OPEN, [{ type: 'guard', x: 1, y: 1 }], [{ type: 'drone', x: 3, y: 3 }]));
  const enemy = state.units.find((u) => u.side === 'enemy');
  const before = Math.max(Math.abs(enemy.x - 1), Math.abs(enemy.y - 1));
  const action = chooseAction(state, enemy);
  assert.equal(action.type, 'move');
  assert.ok(action.path.length > 1);
  const dest = action.path[action.path.length - 1];
  assert.ok(Math.max(Math.abs(dest.x - 1), Math.abs(dest.y - 1)) < before);
});

test('Gegnerrunde läuft ohne Endlosschleife', () => {
  const state = createGame(MISSIONS[0]);
  const rng = createRng(7);
  for (let r = 0; r < 20; r++) {
    if (state.phase !== 'player') break;
    startEnemyTurn(state);
    const ids = state.units.filter((u) => u.alive && u.side === 'enemy').map((u) => u.id);
    for (const id of ids) {
      const unit = state.units.find((u) => u.id === id);
      if (!unit || !unit.alive) continue;
      if (unit.stunned) { unit.stunned = false; unit.ap = 0; continue; }
      let guard = 0;
      while (unit.alive && unit.ap > 0 && guard++ < 4) {
        const action = chooseAction(state, unit);
        if (!action || action.type === 'wait') break;
        if (action.type === 'attack') {
          const target = state.units.find((u) => u.id === action.targetId);
          resolveAttack(state, unit, target, rng);
        } else if (action.type === 'move') {
          moveUnit(state, unit, action.x, action.y);
        }
      }
    }
    const outcome = checkOutcome(state);
    if (outcome) break;
    finishEnemyTurn(state);
  }
  assert.ok(state.phase === 'won' || state.phase === 'lost', 'Partie muss enden, Phase: ' + state.phase);
});
