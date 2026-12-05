// Reine Regeln: Sicht, Deckung, Trefferchance, Bewegung. Kein DOM, kein Zufall.
import { TILE } from './maps.js';

export const DIRS = [
  [1, 0], [-1, 0], [0, 1], [0, -1],
  [1, 1], [1, -1], [-1, 1], [-1, -1],
];

export function key(x, y) {
  return x + ',' + y;
}

export function parseKey(k) {
  const [x, y] = k.split(',').map(Number);
  return { x, y };
}

export function distance(a, b) {
  return Math.max(Math.abs(a.x - b.x), Math.abs(a.y - b.y));
}

export function inBounds(map, x, y) {
  return Number.isInteger(x) && Number.isInteger(y) && x >= 0 && y >= 0 && x < map.width && y < map.height;
}

export function tileAt(map, x, y) {
  if (!inBounds(map, x, y)) return TILE.wall;
  return TILE[map.tiles[y][x]] ?? TILE.wall;
}

export function isWalkable(map, x, y) {
  return tileAt(map, x, y).walk;
}

export function blocksSight(map, x, y) {
  return !tileAt(map, x, y).sight;
}

// Sichtlinie nach Bresenham. Diagonale Ecken blockieren nur, wenn beide Seitenwaende stehen.
export function lineOfSight(map, ax, ay, bx, by) {
  let x = ax, y = ay;
  const dx = Math.abs(bx - ax), dy = Math.abs(by - ay);
  const sx = Math.sign(bx - ax), sy = Math.sign(by - ay);
  let err = dx - dy;
  while (x !== bx || y !== by) {
    const e2 = 2 * err;
    let stepX = false, stepY = false;
    if (e2 > -dy) { err -= dy; x += sx; stepX = true; }
    if (e2 < dx) { err += dx; y += sy; stepY = true; }
    if (x === bx && y === by) return true;
    if (stepX && stepY && blocksSight(map, x - sx, y) && blocksSight(map, x, y - sy)) return false;
    if (blocksSight(map, x, y)) return false;
  }
  return true;
}

// Deckung gegen einen Angreifer: Kisten zwischen Ziel und Schuetze, Keramik am Datenkern, Stellung halten.
export function coverAt(map, target, attacker, hunkered = false) {
  let cover = tileAt(map, target.x, target.y).cover ?? 0;
  const dx = Math.sign(attacker.x - target.x);
  const dy = Math.sign(attacker.y - target.y);
  const checks = [];
  if (dx && dy) checks.push([target.x + dx, target.y], [target.x, target.y + dy], [target.x + dx, target.y + dy]);
  else if (dx) checks.push([target.x + dx, target.y]);
  else if (dy) checks.push([target.x, target.y + dy]);
  for (const [x, y] of checks) {
    if (tileAt(map, x, y).cover > cover) cover = tileAt(map, x, y).cover;
  }
  if (hunkered) cover += 0.15;
  return Math.min(0.5, cover);
}

export function clampChance(p) {
  return Math.max(0.1, Math.min(0.95, p));
}

export function hitChance(attacker, target, map, { marked = false } = {}) {
  const dist = distance(attacker, target);
  if (dist > attacker.range) return 0;
  if (!lineOfSight(map, attacker.x, attacker.y, target.x, target.y)) return 0;
  let p = attacker.accuracy;
  p -= Math.max(0, dist - 1) * 0.02;
  p -= coverAt(map, target, attacker, target.hunkered);
  if (marked) p += 0.2;
  if (attacker.stunned) p -= 0.15;
  return clampChance(p);
}

export function damageAgainst(attacker, target, { ignoreArmor = false } = {}) {
  if (ignoreArmor) return attacker.damage;
  return Math.max(1, attacker.damage - (target.armor ?? 0));
}

export function attackInfo(attacker, target, map, { marked = false } = {}) {
  const dist = distance(attacker, target);
  const los = lineOfSight(map, attacker.x, attacker.y, target.x, target.y);
  const chance = los && dist <= attacker.range ? hitChance(attacker, target, map, { marked }) : 0;
  return {
    chance,
    distance: dist,
    cover: coverAt(map, target, attacker, target.hunkered),
    los,
    inRange: dist <= attacker.range,
    damage: damageAgainst(attacker, target),
    lethal: damageAgainst(attacker, target) >= target.hp,
  };
}

export function canAttack(attacker, target, map, { marked = false } = {}) {
  if (!attacker || !target) return false;
  if (attacker.side === target.side || !attacker.alive || !target.alive) return false;
  if (attacker.ap <= 0) return false;
  const info = attackInfo(attacker, target, map, { marked });
  return info.chance > 0;
}

// Erreichbare Felder fuer eine Bewegung. Acht Richtungen, keine Ecken schneiden,
// besetzte Felder blockieren. Rueckgabe: Map von Feld-Schluessel auf Knoten mit Pfad.
export function reachable(map, unit, steps, blocked = new Set()) {
  const startKey = key(unit.x, unit.y);
  const nodes = new Map();
  nodes.set(startKey, { x: unit.x, y: unit.y, cost: 0, parent: null });
  let frontier = [startKey];
  while (frontier.length) {
    const next = [];
    for (const k of frontier) {
      const node = nodes.get(k);
      if (node.cost >= steps) continue;
      for (const [dx, dy] of DIRS) {
        const x = node.x + dx, y = node.y + dy;
        if (!isWalkable(map, x, y)) continue;
        if (dx && dy && (!isWalkable(map, node.x + dx, node.y) || !isWalkable(map, node.x, node.y + dy))) continue;
        const nk = key(x, y);
        if (blocked.has(nk) || nodes.has(nk)) continue;
        nodes.set(nk, { x, y, cost: node.cost + 1, parent: k });
        next.push(nk);
      }
    }
    frontier = next;
  }
  return nodes;
}

export function pathOf(nodes, x, y) {
  const path = [];
  let k = key(x, y);
  while (k && nodes.has(k)) {
    const node = nodes.get(k);
    path.push({ x: node.x, y: node.y });
    k = node.parent;
  }
  path.reverse();
  return path;
}

export function tilesInRange(map, unit, range, blocked = new Set()) {
  const out = [];
  for (let y = 0; y < map.height; y++) {
    for (let x = 0; x < map.width; x++) {
      if (!isWalkable(map, x, y)) continue;
      if (blocked.has(key(x, y))) continue;
      if (distance(unit, { x, y }) > range) continue;
      out.push({ x, y });
    }
  }
  return out;
}
