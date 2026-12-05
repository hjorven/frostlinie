// Gegner-KI: eine Aktion pro Aufruf, deterministisch, ohne den Zustand zu veraendern.
import { attackInfo, coverAt, distance, pathOf, reachable } from './rules.js';
import { occupiedSet } from './state.js';

function playersOf(state) {
  return state.units.filter((u) => u.alive && u.side === 'player');
}

function nearestPlayer(state, unit, players = playersOf(state)) {
  let best = null;
  let bestD = Infinity;
  for (const p of players) {
    const d = distance(unit, p);
    if (d < bestD || (d === bestD && best && p.id < best.id)) {
      best = p;
      bestD = d;
    }
  }
  return { player: best, distance: bestD };
}

function shotScore(state, unit, x, y, target) {
  const ghost = { ...unit, x, y };
  const info = attackInfo(ghost, target, state.map, { marked: target.markedUntil > state.round });
  if (info.chance <= 0) return 0;
  let score = info.chance * Math.min(info.damage, target.hp) * 3;
  if (info.damage >= target.hp) score += 1.5;
  if (state.objective.type === 'hold' && target.x === state.objective.tile.x && target.y === state.objective.tile.y) score += 1.2;
  return score;
}

function bestShot(state, unit, x, y) {
  let best = { score: 0, target: null, chance: 0 };
  for (const p of playersOf(state)) {
    const score = shotScore(state, unit, x, y, p);
    if (score > best.score + 1e-9 || (Math.abs(score - best.score) < 1e-9 && best.target && p.id < best.target.id)) {
      const info = attackInfo({ ...unit, x, y }, p, state.map, { marked: p.markedUntil > state.round });
      best = { score, target: p, chance: info.chance };
    }
  }
  return best;
}

function positionScore(state, unit, x, y, players = playersOf(state)) {
  if (!players.length) return 0;
  const ghost = { ...unit, x, y };
  const { player, distance: d } = nearestPlayer(state, ghost, players);
  const shot = bestShot(state, unit, x, y);
  let score = shot.score * 10;
  if (unit.range > 1) {
    if (d <= unit.range) score += 2 - Math.max(0, d - 2) * 0.2;
    else score -= (d - unit.range) * 1.2;
    if (d === 1) score -= 2.5;
  } else {
    score -= Math.abs(d - 1) * 2;
  }
  if (player) score += coverAt(state.map, { x, y }, player) * 4;
  if (state.objective.type === 'hold') {
    const t = state.objective.tile;
    const dt = Math.max(Math.abs(x - t.x), Math.abs(y - t.y));
    if (dt === 0) score += 7;
    else if (dt === 1) score += 2;
  }
  const close = players.filter((p) => distance({ x, y }, p) <= 2).length;
  if (close > 1 && unit.range > 1) score -= (close - 1) * 0.8;
  return score;
}

function attackScore(state, unit, target) {
  const info = attackInfo(unit, target, state.map, { marked: target.markedUntil > state.round });
  if (info.chance <= 0) return -Infinity;
  let score = info.chance * Math.min(info.damage, target.hp) * 3;
  if (info.damage >= target.hp) score += 1.5;
  if (state.objective.type === 'hold' && target.x === state.objective.tile.x && target.y === state.objective.tile.y) score += 1.2;
  return score;
}

export function chooseAction(state, unit) {
  if (!unit || !unit.alive || unit.ap <= 0) return null;
  const players = playersOf(state);
  if (!players.length) return null;

  // 1. Schießen, wenn ein lohnendes Ziel in Reichweite und Sicht ist.
  let bestTarget = null;
  let bestScore = -Infinity;
  for (const p of players) {
    const score = attackScore(state, unit, p);
    if (score > bestScore + 1e-9 || (Math.abs(score - bestScore) < 1e-9 && bestTarget && p.id < bestTarget.id)) {
      bestScore = score;
      bestTarget = p;
    }
  }
  if (bestTarget && bestScore > -Infinity) {
    return { type: 'attack', targetId: bestTarget.id };
  }

  // 2. Bewegen: erreichbare Felder bewerten, nur bei echtem Gewinn.
  const blocked = occupiedSet(state, unit.id);
  const nodes = reachable(state.map, unit, unit.move, blocked);
  const here = positionScore(state, unit, unit.x, unit.y, players);
  let best = null;
  for (const node of nodes.values()) {
    const score = positionScore(state, unit, node.x, node.y, players);
    if (!best || score > best.score + 1e-9 || (Math.abs(score - best.score) < 1e-9 && (node.y < best.y || (node.y === best.y && node.x < best.x)))) {
      best = { ...node, score };
    }
  }
  if (best && best.score > here + 0.25) {
    return { type: 'move', x: best.x, y: best.y, path: pathOf(nodes, best.x, best.y), score: best.score };
  }
  return { type: 'wait' };
}

// Fuer Tests und Simulationen: eine ganze Gegnerrunde als Aktionsliste.
export function planEnemyTurn(state, applyAction) {
  const actions = [];
  const ids = state.units.filter((u) => u.alive && u.side === 'enemy').map((u) => u.id);
  for (const id of ids) {
    const unit = state.units.find((u) => u.id === id);
    if (!unit || !unit.alive) continue;
    if (unit.stunned) {
      unit.stunned = false;
      unit.ap = 0;
      actions.push({ type: 'stunned', unitId: unit.id });
      continue;
    }
    let guard = 0;
    while (unit.alive && unit.ap > 0 && guard++ < 4) {
      const action = chooseAction(state, unit);
      if (!action || action.type === 'wait') break;
      actions.push({ ...action, unitId: unit.id });
      applyAction(unit, action);
    }
  }
  return actions;
}
