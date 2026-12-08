// Spielzustand und Zustandsuebergaenge. Reines JSON, keine DOM-Abhaengigkeiten.
import { unitType } from './units.js';
import { t } from '../i18n.js';
import {
  attackInfo, canAttack, isWalkable, key, lineOfSight, distance, coverAt, damageAgainst,
} from './rules.js';

export const STATE_VERSION = 1;

// Anzeigename einer Einheit in der aktuellen Sprache (Rufname bzw. Kurzname + Nummer).
export function unitLabel(typeId, labelNo = null) {
  const type = unitType(typeId);
  if (type.side === 'player') return t(`unit.${type.id}.callsign`, {}, type.callsign);
  const short = t(`unit.${type.id}.short`, {}, type.short);
  return labelNo ? `${short} ${labelNo}` : short;
}

// Nach einem Sprachwechsel alle Namen neu setzen.
export function relabelUnits(state) {
  for (const u of state.units) {
    u.label = unitLabel(u.type, u.labelNo);
    if (u.special) u.specialName = t(`unit.${u.type}.special`, {}, u.specialName);
  }
}

// Verweis auf eine Einheit in Logeintraegen, wird bei der Anzeige aufgeloest.
export function ref(unit) {
  return '@' + unit.id;
}

function makeUnit(typeId, side, x, y, id, labelNo = null) {
  const t0 = unitType(typeId);
  return {
    id,
    side,
    type: t0.id,
    label: unitLabel(typeId, labelNo),
    labelNo,
    x,
    y,
    hp: t0.hp,
    maxHp: t0.hp,
    ap: 2,
    maxAp: 2,
    move: t0.move,
    range: t0.range,
    damage: t0.damage,
    accuracy: t0.accuracy,
    armor: t0.armor,
    glyph: t0.glyph,
    special: t0.special,
    specialName: t0.special ? t(`unit.${t0.id}.special`, {}, t0.specialName) : null,
    specialRange: t0.specialRange,
    specialCooldown: t0.specialCooldown,
    alive: true,
    overwatch: false,
    hunkered: false,
    stunned: false,
    markedUntil: 0,
    cooldownUntil: 0,
  };
}

export function createGame(mission, { seed = mission.seed } = {}) {
  const counts = {};
  const units = [];
  mission.players.forEach((p, i) => {
    units.push(makeUnit(p.type, 'player', p.x, p.y, 'p' + (i + 1)));
  });
  let nextEnemyId = 1;
  mission.enemies.forEach((e) => {
    const type = unitType(e.type);
    counts[type.id] = (counts[type.id] ?? 0) + 1;
    const labelNo = type.id === 'boss' ? null : counts[type.id];
    units.push(makeUnit(e.type, 'enemy', e.x, e.y, 'e' + nextEnemyId, labelNo));
    nextEnemyId += 1;
  });
  return {
    version: STATE_VERSION,
    missionId: mission.id,
    missionName: mission.name,
    map: mission.map,
    round: 1,
    phase: 'player',
    units,
    nextEnemyId,
    enemyCounts: counts,
    objective: { ...mission.objective, progress: 0 },
    stats: { shots: 0, hits: 0, damage: 0, kills: 0 },
    log: [],
    seed,
  };
}

export function aliveUnits(state, side = null) {
  return state.units.filter((u) => u.alive && (side === null || u.side === side));
}

export function unitAt(state, x, y) {
  return state.units.find((u) => u.alive && u.x === x && u.y === y) ?? null;
}

export function unitById(state, id) {
  return state.units.find((u) => u.id === id) ?? null;
}

export function occupiedSet(state, exceptId = null) {
  const set = new Set();
  for (const u of state.units) {
    if (u.alive && u.id !== exceptId) set.add(key(u.x, u.y));
  }
  return set;
}

export function isMarked(state, target) {
  return target.markedUntil > state.round;
}

export function canUseSpecial(state, unit, target = null) {
  if (!unit || !unit.alive || unit.ap <= 0) return false;
  if (!unit.special || state.round < unit.cooldownUntil) return false;
  if (!target) return true;
  if (!target.alive || target.side === unit.side) return false;
  if (distance(unit, target) > unit.specialRange) return false;
  return lineOfSight(state.map, unit.x, unit.y, target.x, target.y);
}

// Logeintraege speichern Schluessel + Parameter, damit sie nach einem Sprachwechsel neu uebersetzt werden.
export function log(state, key, params = {}) {
  state.log.push({ round: state.round, key, params, text: t(key, params) });
  if (state.log.length > 60) state.log.shift();
}

export function moveUnit(state, unit, x, y) {
  if (!unit.alive || unit.ap <= 0) return false;
  if (!isWalkable(state.map, x, y)) return false;
  if (unitAt(state, x, y)) return false;
  unit.x = x;
  unit.y = y;
  unit.ap -= 1;
  unit.hunkered = false;
  return true;
}

export function setOverwatch(state, unit) {
  if (!unit.alive || unit.ap <= 0) return false;
  unit.overwatch = true;
  unit.hunkered = false;
  unit.ap = 0;
  log(state, 'log.overwatch', { a: ref(unit) });
  return true;
}

export function setHunker(state, unit) {
  if (!unit.alive || unit.ap <= 0) return false;
  unit.hunkered = true;
  unit.overwatch = false;
  unit.ap = 0;
  log(state, 'log.hunker', { a: ref(unit) });
  return true;
}

export function resolveAttack(state, attacker, target, rng, { free = false } = {}) {
  if (!attacker || !target || !attacker.alive || !target.alive) return { ok: false, reason: t('reason.noTarget') };
  if (attacker.side === target.side) return { ok: false, reason: t('reason.friendly') };
  if (!free && attacker.ap <= 0) return { ok: false, reason: t('reason.noAp') };
  const marked = isMarked(state, target);
  const info = attackInfo(attacker, target, state.map, { marked });
  if (!info.los) return { ok: false, reason: t('reason.noLos') };
  if (!info.inRange) return { ok: false, reason: t('reason.range') };
  if (info.chance <= 0) return { ok: false, reason: t('reason.noShot') };

  if (!free) attacker.ap -= 1;
  state.stats.shots += 1;
  const roll = rng();
  const hit = roll < info.chance;
  let damage = 0;
  let killed = false;
  if (hit) {
    damage = info.damage;
    target.hp -= damage;
    state.stats.hits += 1;
    state.stats.damage += damage;
    if (target.hp <= 0) {
      target.hp = 0;
      target.alive = false;
      target.ap = 0;
      target.overwatch = false;
      killed = true;
      state.stats.kills += 1;
      log(state, 'log.kill', { a: ref(attacker), b: ref(target) });
    } else {
      log(state, 'log.hit', { a: ref(attacker), b: ref(target), dmg: damage });
    }
  } else {
    log(state, 'log.miss', { a: ref(attacker), b: ref(target) });
  }
  return { ok: true, hit, damage, killed, chance: info.chance, roll, targetId: target.id, attackerId: attacker.id };
}

export function resolveMark(state, unit, target) {
  if (!canUseSpecial(state, unit, target) || unit.special !== 'mark') return { ok: false, reason: t('reason.mark') };
  unit.ap -= 1;
  unit.cooldownUntil = state.round + unit.specialCooldown;
  target.markedUntil = state.round + 2;
  log(state, 'log.mark', { a: ref(unit), b: ref(target) });
  return { ok: true, targetId: target.id, attackerId: unit.id };
}

export function resolveEmp(state, unit, target) {
  if (!canUseSpecial(state, unit, target) || unit.special !== 'emp') return { ok: false, reason: t('reason.emp') };
  unit.ap -= 1;
  unit.cooldownUntil = state.round + unit.specialCooldown;
  const damage = damageAgainst(unit, target, { ignoreArmor: true });
  target.hp -= damage;
  state.stats.damage += damage;
  let killed = false;
  if (target.hp <= 0) {
    target.hp = 0;
    target.alive = false;
    target.ap = 0;
    target.overwatch = false;
    killed = true;
    state.stats.kills += 1;
    log(state, 'log.empKill', { a: ref(unit), b: ref(target) });
  } else {
    target.stunned = true;
    log(state, 'log.empStun', { a: ref(unit), b: ref(target) });
  }
  return { ok: true, hit: true, damage, killed, targetId: target.id, attackerId: unit.id };
}

export function startPlayerTurn(state) {
  state.phase = 'player';
  for (const u of aliveUnits(state, 'player')) {
    u.ap = u.maxAp;
    u.overwatch = false;
    u.hunkered = false;
  }
}

export function startEnemyTurn(state) {
  state.phase = 'enemy';
  for (const u of aliveUnits(state, 'enemy')) {
    u.ap = u.maxAp;
    u.overwatch = false;
    u.hunkered = false;
  }
}

export function checkOutcome(state) {
  if (state.phase === 'won' || state.phase === 'lost') return state.phase;
  if (!aliveUnits(state, 'player').length) {
    state.phase = 'lost';
    return 'lost';
  }
  if (state.objective.type === 'eliminate' && !aliveUnits(state, 'enemy').length) {
    state.phase = 'won';
    return 'won';
  }
  return null;
}

export function finishEnemyTurn(state) {
  const players = aliveUnits(state, 'player');
  if (!players.length) {
    state.phase = 'lost';
    return 'lost';
  }
  if (state.objective.type === 'hold') {
    const tile = state.objective.tile;
    if (players.some((u) => u.x === tile.x && u.y === tile.y)) {
      state.objective.progress += 1;
      log(state, 'log.coreHeld', { n: state.objective.progress, total: state.objective.rounds });
    } else {
      log(state, 'log.coreEmpty');
    }
    if (state.objective.progress >= state.objective.rounds) {
      state.phase = 'won';
      return 'won';
    }
  }
  const outcome = checkOutcome(state);
  if (outcome) return outcome;
  state.round += 1;
  startPlayerTurn(state);
  return null;
}

function freeSpotNear(state, origin) {
  const seen = new Set();
  for (let r = 0; r <= 4; r++) {
    for (let y = origin.y - r; y <= origin.y + r; y++) {
      for (let x = origin.x - r; x <= origin.x + r; x++) {
        if (Math.max(Math.abs(x - origin.x), Math.abs(y - origin.y)) !== r) continue;
        const k = key(x, y);
        if (seen.has(k)) continue;
        seen.add(k);
        if (!isWalkable(state.map, x, y)) continue;
        if (unitAt(state, x, y)) continue;
        return { x, y };
      }
    }
  }
  return null;
}

export function spawnWave(state, mission) {
  const w = mission.waves;
  if (!w) return [];
  if (state.round < w.startRound || state.round > w.endRound) return [];
  if (aliveUnits(state, 'enemy').length >= w.cap) return [];
  const index = state.round - w.startRound;
  const type = w.types[index % w.types.length];
  const spawn = w.spawns[index % w.spawns.length];
  const spot = freeSpotNear(state, spawn);
  if (!spot) return [];
  state.enemyCounts[type] = (state.enemyCounts[type] ?? 0) + 1;
  const unit = makeUnit(type, 'enemy', spot.x, spot.y, 'e' + state.nextEnemyId, state.enemyCounts[type]);
  state.nextEnemyId += 1;
  state.units.push(unit);
  log(state, 'log.spawn', { a: ref(unit), cell: `${String.fromCharCode(65 + spot.x)}${spot.y + 1}` });
  return [unit];
}

// Nur fuer die Anzeige: Vorschau, ohne Zustand zu veraendern.
export function previewAttack(state, attacker, target) {
  if (!attacker || !target) return null;
  const marked = isMarked(state, target);
  const info = attackInfo(attacker, target, state.map, { marked });
  return {
    ...info,
    cover: coverAt(state.map, target, attacker, target.hunkered),
    marked,
    canFire: canAttack(attacker, target, state.map, { marked }),
  };
}
