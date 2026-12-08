// Spielsteuerung: verbindet Regeln, KI, Animationen und Oberflaeche.
import { createRng } from './core/rng.js';
import { missionById } from './core/missions.js';
import {
  aliveUnits, canUseSpecial, checkOutcome, createGame, finishEnemyTurn, isMarked,
  log, occupiedSet, previewAttack, resolveAttack, resolveEmp, resolveMark,
  ref, setHunker, setOverwatch, spawnWave, startEnemyTurn, unitById,
} from './core/state.js';
import { chooseAction } from './core/ai.js';
import { attackInfo, key, pathOf, reachable } from './core/rules.js';
import { t } from './i18n.js';

const sleep = (ms) => new Promise((resolve) => setTimeout(resolve, ms));

export class Game {
  constructor(missionId, options = {}) {
    const mission = missionById(missionId);
    if (!mission) throw new Error('Unbekannte Mission: ' + missionId);
    this.mission = mission;
    this.options = options;
    this.speed = options.speed ?? 1;
    this.seed = options.seed ?? mission.seed;
    this.rng = createRng(this.seed);
    this.state = createGame(mission, { seed: this.seed });
    this.busy = false;
    this.ended = false;
    this.selectedId = null;
    this.targetId = null;
    this.mode = 'move';
    this.hover = null;
    this.reachable = new Map();
    this.attackPreviews = new Map();
    this.specialTargets = new Set();
    this.refresh();
  }

  emit(type, data = {}) {
    this.options.onEvent?.({ type, ...data });
  }

  changed() {
    this.refresh();
    this.options.onChange?.(this);
  }

  get phase() {
    return this.state.phase;
  }

  get round() {
    return this.state.round;
  }

  selectedUnit() {
    return this.selectedId ? unitById(this.state, this.selectedId) : null;
  }

  targetUnit() {
    return this.targetId ? unitById(this.state, this.targetId) : null;
  }

  select(id) {
    if (this.busy || this.phase !== 'player') return;
    const unit = unitById(this.state, id);
    if (!unit || !unit.alive || unit.side !== 'player') return;
    this.selectedId = id;
    this.targetId = null;
    this.mode = 'move';
    this.emit('select', { unitId: id });
    this.changed();
  }

  clearSelection() {
    if (this.busy) return;
    this.selectedId = null;
    this.targetId = null;
    this.mode = 'move';
    this.changed();
  }

  cycleUnit() {
    if (this.busy || this.phase !== 'player') return;
    const ready = aliveUnits(this.state, 'player').filter((u) => u.ap > 0);
    if (!ready.length) return;
    const i = ready.findIndex((u) => u.id === this.selectedId);
    this.select(ready[(i + 1) % ready.length].id);
  }

  setHover(cell) {
    this.hover = cell;
  }

  setTarget(id) {
    if (this.busy || this.phase !== 'player') return;
    if (id && !this.attackPreviews.has(id) && !this.specialTargets.has(id)) return;
    this.targetId = id;
    this.mode = id ? (this.attackPreviews.has(id) ? 'attack' : 'special') : 'move';
    this.changed();
  }

  refresh() {
    this.reachable = new Map();
    this.attackPreviews = new Map();
    this.specialTargets = new Set();
    const unit = this.selectedUnit();
    if (!unit || !unit.alive || this.phase !== 'player' || unit.ap <= 0) return;
    const blocked = occupiedSet(this.state, unit.id);
    this.reachable = reachable(this.state.map, unit, unit.move, blocked);
    for (const enemy of aliveUnits(this.state, 'enemy')) {
      const preview = previewAttack(this.state, unit, enemy);
      if (preview?.canFire) this.attackPreviews.set(enemy.id, preview);
      if (unit.special && canUseSpecial(this.state, unit, enemy)) this.specialTargets.add(enemy.id);
    }
  }

  pathForHover() {
    if (!this.hover || !this.selectedUnit()) return null;
    const k = key(this.hover.x, this.hover.y);
    if (!this.reachable.has(k)) return null;
    const path = pathOf(this.reachable, this.hover.x, this.hover.y);
    return path.length > 1 ? path : null;
  }

  terrainAt(x, y) {
    return this.state.map.tiles[y]?.[x] ?? 'wall';
  }

  async moveTo(x, y) {
    if (this.busy || this.phase !== 'player') return false;
    const unit = this.selectedUnit();
    if (!unit) return false;
    const k = key(x, y);
    const node = this.reachable.get(k);
    if (!node || (unit.x === x && unit.y === y)) return false;
    const path = pathOf(this.reachable, x, y);
    if (path.length < 2) return false;
    this.busy = true;
    this.targetId = null;
    this.emit('move-start', { unitId: unit.id });
    for (let i = 1; i < path.length; i++) {
      if (!unit.alive) break;
      unit.x = path[i].x;
      unit.y = path[i].y;
      this.emit('step', { unitId: unit.id, x: unit.x, y: unit.y });
      await sleep(70 / this.speed);
    }
    if (unit.alive) {
      unit.ap -= 1;
      unit.hunkered = false;
      log(this.state, 'log.move', { a: ref(unit) });
    }
    this.busy = false;
    this.afterAction();
    return true;
  }

  async attack(targetId) {
    if (this.busy || this.phase !== 'player') return false;
    const attacker = this.selectedUnit();
    const target = unitById(this.state, targetId);
    const preview = this.attackPreviews.get(targetId);
    if (!attacker || !target || !preview?.canFire) return false;
    this.busy = true;
    const res = resolveAttack(this.state, attacker, target, this.rng);
    if (!res.ok) {
      this.busy = false;
      this.emit('message', { text: res.reason, kind: 'warn' });
      this.changed();
      return false;
    }
    this.emit('shot', {
      from: { x: attacker.x, y: attacker.y },
      to: { x: target.x, y: target.y },
      hit: res.hit,
      damage: res.damage,
      killed: res.killed,
      side: attacker.side,
      chance: res.chance,
    });
    await sleep(420 / this.speed);
    this.targetId = null;
    this.mode = 'move';
    this.busy = false;
    this.afterAction();
    return true;
  }

  async special(targetId) {
    if (this.busy || this.phase !== 'player') return false;
    const unit = this.selectedUnit();
    const target = unitById(this.state, targetId);
    if (!unit || !target || !this.specialTargets.has(targetId)) return false;
    this.busy = true;
    let res;
    if (unit.special === 'mark') res = resolveMark(this.state, unit, target);
    else if (unit.special === 'emp') res = resolveEmp(this.state, unit, target);
    else res = { ok: false, reason: t('reason.noSpecial') };
    if (!res.ok) {
      this.busy = false;
      this.emit('message', { text: res.reason, kind: 'warn' });
      this.changed();
      return false;
    }
    this.emit('special', {
      kind: unit.special,
      from: { x: unit.x, y: unit.y },
      to: { x: target.x, y: target.y },
      hit: true,
      damage: res.damage ?? 0,
      killed: res.killed ?? false,
    });
    await sleep(500 / this.speed);
    this.targetId = null;
    this.mode = 'move';
    this.busy = false;
    this.afterAction();
    return true;
  }

  overwatch() {
    if (this.busy || this.phase !== 'player') return false;
    const unit = this.selectedUnit();
    if (!unit) return false;
    if (!setOverwatch(this.state, unit)) return false;
    this.targetId = null;
    this.mode = 'move';
    this.emit('stance', { kind: 'overwatch', unitId: unit.id });
    this.afterAction();
    return true;
  }

  hunker() {
    if (this.busy || this.phase !== 'player') return false;
    const unit = this.selectedUnit();
    if (!unit) return false;
    if (!setHunker(this.state, unit)) return false;
    this.targetId = null;
    this.mode = 'move';
    this.emit('stance', { kind: 'hunker', unitId: unit.id });
    this.afterAction();
    return true;
  }

  afterAction() {
    const outcome = checkOutcome(this.state);
    this.changed();
    if (outcome) this.finish(outcome);
  }

  finish(outcome) {
    if (this.ended) return;
    this.ended = true;
    this.busy = true;
    this.selectedId = null;
    this.targetId = null;
    this.options.onEnd?.({ outcome, game: this });
  }

  async endTurn() {
    if (this.busy || this.phase !== 'player' || this.ended) return;
    this.busy = true;
    this.selectedId = null;
    this.targetId = null;
    this.changed();
    startEnemyTurn(this.state);
    this.emit('phase', { phase: 'enemy' });
    await sleep(520 / this.speed);

    const spawned = spawnWave(this.state, this.mission);
    for (const unit of spawned) {
      this.emit('spawn', { unitId: unit.id, x: unit.x, y: unit.y });
      await sleep(360 / this.speed);
    }

    const ids = aliveUnits(this.state, 'enemy').map((u) => u.id);
    for (const id of ids) {
      if (this.ended) break;
      const unit = unitById(this.state, id);
      if (!unit || !unit.alive) continue;
      if (unit.stunned) {
        unit.stunned = false;
        unit.ap = 0;
        log(this.state, 'log.stunned', { a: ref(unit) });
        this.emit('message', { text: t('toast.skips', { a: unit.label }), kind: 'info' });
        await sleep(380 / this.speed);
        continue;
      }
      let guard = 0;
      while (unit.alive && unit.ap > 0 && guard++ < 4 && !this.ended) {
        const action = chooseAction(this.state, unit);
        if (!action || action.type === 'wait') break;
        if (action.type === 'attack') {
          const target = unitById(this.state, action.targetId);
          if (!target || !target.alive) break;
          await this.enemyAttack(unit, target);
        } else if (action.type === 'move') {
          await this.enemyMove(unit, action.path);
        }
      }
    }

    if (!this.ended) {
      const outcome = finishEnemyTurn(this.state);
      if (outcome) {
        this.changed();
        this.finish(outcome);
        return;
      }
      this.emit('phase', { phase: 'player' });
      this.emit('round', { round: this.state.round });
      await sleep(280 / this.speed);
    }
    if (!this.ended) {
      this.busy = false;
      this.changed();
    }
  }

  async enemyMove(unit, path) {
    for (let i = 1; i < path.length; i++) {
      if (!unit.alive || this.ended) return;
      unit.x = path[i].x;
      unit.y = path[i].y;
      this.emit('step', { unitId: unit.id, x: unit.x, y: unit.y });
      await sleep(80 / this.speed);
      const fired = await this.checkOverwatch(unit);
      if (!unit.alive || this.ended) return;
      if (fired) {
        // Nach einem Deckungsfeuer kurz innehalten, dann weiter.
        await sleep(90 / this.speed);
      }
    }
    if (unit.alive) unit.ap -= 1;
  }

  async enemyAttack(unit, target) {
    const res = resolveAttack(this.state, unit, target, this.rng);
    if (!res.ok) return;
    this.emit('shot', {
      from: { x: unit.x, y: unit.y },
      to: { x: target.x, y: target.y },
      hit: res.hit,
      damage: res.damage,
      killed: res.killed,
      side: unit.side,
      chance: res.chance,
    });
    await sleep(440 / this.speed);
    const outcome = checkOutcome(this.state);
    if (outcome) this.finish(outcome);
  }

  async checkOverwatch(enemy) {
    if (!enemy.alive) return false;
    const candidates = [];
    for (const p of aliveUnits(this.state, 'player')) {
      if (!p.overwatch) continue;
      const info = attackInfo(p, enemy, this.state.map, { marked: isMarked(this.state, enemy) });
      if (info.chance > 0) candidates.push({ unit: p, chance: info.chance });
    }
    if (!candidates.length) return false;
    candidates.sort((a, b) => b.chance - a.chance || (a.unit.id < b.unit.id ? -1 : 1));
    const shooter = candidates[0].unit;
    shooter.overwatch = false;
    const res = resolveAttack(this.state, shooter, enemy, this.rng, { free: true });
    if (!res.ok) return false;
    this.emit('shot', {
      from: { x: shooter.x, y: shooter.y },
      to: { x: enemy.x, y: enemy.y },
      hit: res.hit,
      damage: res.damage,
      killed: res.killed,
      side: shooter.side,
      chance: res.chance,
      overwatch: true,
    });
    await sleep(360 / this.speed);
    const outcome = checkOutcome(this.state);
    if (outcome) this.finish(outcome);
    return true;
  }

  // Anzeigehelfer
  objectiveProgress() {
    const o = this.state.objective;
    if (o.type === 'hold') return { current: o.progress, total: o.rounds };
    return { current: aliveUnits(this.state, 'enemy').length, total: null };
  }

  statusLine() {
    if (this.phase === 'enemy') return t('status.line.enemy');
    if (this.phase === 'won') return t('status.line.won');
    if (this.phase === 'lost') return t('status.line.lost');
    const unit = this.selectedUnit();
    if (!unit) return t('board.selectUnit');
    if (unit.ap <= 0) return t('board.noAp');
    return t('status.line.ap', { a: unit.label, n: unit.ap });
  }
}
