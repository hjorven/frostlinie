import test from 'node:test';
import assert from 'node:assert/strict';
import { parseMap } from '../js/core/maps.js';
import {
  coverAt, distance, hitChance, key, lineOfSight, pathOf, reachable,
} from '../js/core/rules.js';

const map = parseMap([
  '#####',
  '#...#',
  '#.#.#',
  '#...#',
  '#####',
], 'test');

test('Sichtlinie wird von Wänden blockiert', () => {
  assert.equal(lineOfSight(map, 1, 1, 3, 1), true);
  assert.equal(lineOfSight(map, 1, 1, 3, 3), false);
  assert.equal(lineOfSight(map, 1, 3, 3, 3), true);
});

test('Kisten blockieren die Sicht nicht, geben aber Deckung', () => {
  const crates = parseMap([
    '#####',
    '#.o.#',
    '#...#',
    '#...#',
    '#####',
  ], 'crates');
  assert.equal(lineOfSight(crates, 1, 1, 3, 1), true);
  assert.equal(coverAt(crates, { x: 1, y: 1 }, { x: 3, y: 1 }), 0.3);
  assert.equal(coverAt(crates, { x: 1, y: 1 }, { x: 1, y: 3 }), 0);
});

test('Trefferchance sinkt mit Distanz und Deckung', () => {
  const shooter = { x: 1, y: 1, range: 4, accuracy: 0.9, damage: 1, armor: 0 };
  const target = { x: 2, y: 1, hunkered: false, armor: 0 };
  const near = hitChance(shooter, target, map);
  const far = hitChance({ ...shooter, x: 1, y: 3 }, target, map);
  assert.ok(near > far, `${near} sollte größer als ${far} sein`);
  assert.ok(near <= 0.95 && far >= 0.1);
});

test('Bewegung meidet Wände, Ecken und besetzte Felder', () => {
  const unit = { x: 1, y: 1 };
  const nodes = reachable(map, unit, 2);
  assert.ok(nodes.has(key(2, 1)));
  assert.ok(nodes.has(key(1, 2)));
  assert.ok(!nodes.has(key(2, 2)), 'Wand');
  assert.ok(!nodes.has(key(3, 3)), 'zu weit');
  const blocked = reachable(map, unit, 2, new Set([key(2, 1)]));
  assert.ok(!blocked.has(key(2, 1)), 'besetzt');
  assert.ok(blocked.has(key(1, 2)));
});

test('Pfad führt vom Start zum Ziel', () => {
  const unit = { x: 1, y: 1 };
  const nodes = reachable(map, unit, 3);
  const path = pathOf(nodes, 3, 1);
  assert.deepEqual(path, [{ x: 1, y: 1 }, { x: 2, y: 1 }, { x: 3, y: 1 }]);
});

test('Distanz ist Chebyshev', () => {
  assert.equal(distance({ x: 1, y: 1 }, { x: 4, y: 3 }), 3);
  assert.equal(distance({ x: 1, y: 1 }, { x: 1, y: 1 }), 0);
});
