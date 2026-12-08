// FROSTLINIE – Oberflaeche und Spielfluss.
import { Game } from './game.js';
import { MISSIONS, missionById, nextMission } from './core/missions.js';
import { unitType } from './core/units.js';
import { key } from './core/rules.js';
import { log, relabelUnits, unitById } from './core/state.js';
import {
  applyStatic, getLang, onLangChange, setLang, t, tn,
} from './i18n.js';
import { createRenderer } from './render.js';
import {
  bestOf, isUnlocked, loadProgress, recordCompletion, saveProgress, setSetting,
} from './storage.js';
import { play, setAudioEnabled, unlockAudio } from './audio.js';

const $ = (selector, root = document) => root.querySelector(selector);

const el = {
  body: document.body,
  screenMenu: $('#screen-menu'),
  screenGame: $('#screen-game'),
  topbarCenter: $('#topbar-center'),
  brandHome: $('#brand-home'),
  helpOpen: $('#help-open'),
  settingsOpen: $('#settings-open'),
  quickStart: $('#quick-start'),
  menuHelp: $('#menu-help'),
  missionList: $('#mission-list'),
  missionDetail: $('#mission-detail'),
  completionCount: $('#completion-count'),
  consoleProgress: $('#console-progress'),
  gameKicker: $('#game-kicker'),
  gameTitle: $('#game-title'),
  gameSector: $('#game-sector'),
  menuTitle: $('#menu-title'),
  roundValue: $('#round-value'),
  phaseChip: $('#phase-chip'),
  phaseValue: $('#phase-value'),
  abortMission: $('#abort-mission'),
  squadCount: $('#squad-count'),
  unitList: $('#unit-list'),
  squadNote: $('#squad-note'),
  board: $('#board'),
  boardSector: $('#board-sector'),
  boardHint: $('#board-hint'),
  btnAttack: $('#btn-attack'),
  attackNote: $('#attack-note'),
  btnSpecial: $('#btn-special'),
  specialLabel: $('#special-label'),
  specialNote: $('#special-note'),
  btnOverwatch: $('#btn-overwatch'),
  btnHunker: $('#btn-hunker'),
  btnEndTurn: $('#btn-end-turn'),
  objectiveState: $('#objective-state'),
  objectiveLabel: $('#objective-label'),
  objectiveFill: $('#objective-fill'),
  objectiveCount: $('#objective-count'),
  objectiveNote: $('#objective-note'),
  logList: $('#log-list'),
  toast: $('#toast'),
  overlayRoot: $('#overlay-root'),
};

const GLYPHS = {
  triangle: '<path d="M12 3 21 20H3Z"/>',
  square: '<rect x="4" y="4" width="16" height="16"/><circle cx="12" cy="12" r="2.4"/>',
  diamond: '<path d="M12 2 22 12 12 22 2 12Z"/>',
  circle: '<circle cx="12" cy="12" r="8"/><circle cx="12" cy="12" r="2"/>',
  chevron: '<path d="M4 7l8 5 8-5M4 13l8 5 8-5"/>',
  hex: '<path d="M12 2 21 7v10l-9 5-9-5V7Z"/>',
  oct: '<path d="M8 2h8l6 6v8l-6 6H8l-6-6V8Z"/>',
};

let progress = loadProgress();
let selectedMissionId = null;
let game = null;
let renderer = null;
let initialEnemies = 0;
let resultTimer = 0;
let toastTimer = 0;
let overlayReturnFocus = null;

function escapeHtml(value) {
  return String(value).replace(/[&<>"']/g, (ch) => ({
    '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;',
  }[ch]));
}

function glyphSvg(glyph) {
  return `<svg viewBox="0 0 24 24" aria-hidden="true">${GLYPHS[glyph] ?? GLYPHS.circle}</svg>`;
}

function pad(value) {
  return String(value).padStart(2, '0');
}

// Uebersetzte Einsatztexte; deutsche Missionsdaten bleiben Fallback.
function mText(mission, field) {
  const fallback = field === 'objective' ? mission.objective.label : mission[field];
  return t(`mission.${mission.id}.${field}`, {}, fallback);
}

function missionIndex(id) {
  return MISSIONS.findIndex((m) => m.id === id);
}

function missionIsUnlocked(mission) {
  return isUnlocked(missionIndex(mission.id), progress);
}

function renderTopbar(screen) {
  if (screen === 'game' && game) {
    el.topbarCenter.innerHTML = [
      `<span class="topbar-kicker">${escapeHtml(t('topbar.mission', { no: game.mission.number }))}</span>`,
      '<span class="topbar-rule"></span>',
      `<span class="topbar-status">${escapeHtml(mText(game.mission, 'sector'))}</span>`,
    ].join('');
    return;
  }
  el.topbarCenter.innerHTML = [
    '<span class="topbar-kicker">POLARIS 9</span>',
    '<span class="topbar-rule"></span>',
    `<span class="topbar-status">${escapeHtml(t('topbar.unstable'))}</span>`,
  ].join('');
}

function showScreen(name) {
  el.body.dataset.screen = name;
  el.screenMenu.hidden = name !== 'menu';
  el.screenGame.hidden = name !== 'game';
  renderTopbar(name);
}

function renderMenu() {
  const completed = MISSIONS.filter((m) => Boolean(bestOf(m.id, progress))).length;
  el.completionCount.textContent = `${pad(completed)} / ${pad(MISSIONS.length)}`;
  el.consoleProgress.setAttribute('aria-label', t('menu.progressAria', { done: completed, total: MISSIONS.length }));

  if (!selectedMissionId || !missionById(selectedMissionId) || !missionIsUnlocked(missionById(selectedMissionId))) {
    const firstOpen = MISSIONS.find((m) => missionIsUnlocked(m));
    selectedMissionId = (firstOpen ?? MISSIONS[0]).id;
  }

  el.missionList.innerHTML = MISSIONS.map((mission) => {
    const locked = !missionIsUnlocked(mission);
    const done = bestOf(mission.id, progress);
    const selected = mission.id === selectedMissionId;
    const state = done ? tn('menu.stateDone', done) : locked ? t('menu.stateLocked') : t('menu.stateReady');
    return `
      <button class="mission-card${selected ? ' is-selected' : ''}${locked ? ' is-locked' : ''}${done ? ' is-done' : ''}"
        type="button" data-mission="${escapeHtml(mission.id)}" aria-pressed="${selected}"
        aria-label="${escapeHtml(t('menu.cardAria', { no: mission.number, name: mText(mission, 'name'), state }))}">
        <span class="mission-no">${escapeHtml(mission.number)}</span>
        <span class="mission-card-main">
          <strong>${escapeHtml(mText(mission, 'name'))}</strong>
        </span>
        <span class="mission-card-state" aria-hidden="true"></span>
      </button>`;
  }).join('');

  renderMissionDetail();
  renderTopbar('menu');
  document.title = t('meta.title');
}

function renderMissionDetail() {
  const mission = missionById(selectedMissionId);
  if (!mission) {
    el.missionDetail.innerHTML = '';
    return;
  }
  const locked = !missionIsUnlocked(mission);
  const best = bestOf(mission.id, progress);
  const enemyCount = `${mission.enemies.length}${mission.waves ? '+' : ''}`;
  const buttonLabel = locked ? t('menu.btnLocked') : best ? t('menu.btnRestart') : t('menu.btnBegin');

  el.missionDetail.innerHTML = `
    <p class="detail-summary">
      <span class="detail-objective">${escapeHtml(mText(mission, 'objective'))}</span>
      <span class="detail-meta">${escapeHtml(t('menu.enemies', { n: enemyCount }))} · ${escapeHtml(t(`difficulty.${mission.difficulty}`))}</span>
    </p>
    <button class="btn btn-primary mission-start" id="mission-start" type="button" ${locked ? 'disabled' : ''}>
      ${buttonLabel}
    </button>`;
}

function startMission(id) {
  const mission = missionById(id);
  if (!mission) return;
  if (!missionIsUnlocked(mission)) {
    showToast(t('menu.locked'), 'warn');
    return;
  }

  clearTimeout(resultTimer);
  closeOverlay(false);
  unlockAudio();
  selectedMissionId = id;
  game = new Game(id, {
    onEvent: handleGameEvent,
    onChange: handleGameChange,
    onEnd: handleGameEnd,
    speed: 1,
  });
  initialEnemies = game.state.units.filter((unit) => unit.side === 'enemy').length;
  log(game.state, 'log.start', { objective: `#mission.${mission.id}.objective` });
  showScreen('game');
  renderer.setGame(game);
  renderGame();
  requestAnimationFrame(() => {
    renderer.resize();
    renderer.setGame(game);
    renderGame();
    el.gameTitle.focus({ preventScroll: true });
  });
}

function showMenu() {
  clearTimeout(resultTimer);
  closeOverlay(false);
  game = null;
  renderer.setGame(null);
  showScreen('menu');
  renderMenu();
  requestAnimationFrame(() => el.menuTitle.focus({ preventScroll: true }));
}

function renderGame() {
  if (!game) return;
  const mission = game.mission;
  el.gameKicker.textContent = t('game.kicker', { no: mission.number });
  el.gameTitle.textContent = mText(mission, 'name');
  el.gameSector.textContent = mText(mission, 'sector');
  el.boardSector.textContent = mText(mission, 'sector').toUpperCase();
  el.roundValue.textContent = pad(game.round);
  el.phaseValue.textContent = t(`phase.${game.phase}`, {}, t('phase.player'));
  el.phaseChip.dataset.phase = game.phase;
  el.abortMission.disabled = game.busy || game.ended;
  document.title = `FROSTLINIE – ${mText(mission, 'name')}`;
  renderRoster();
  renderObjective();
  renderLog();
  renderActions();
}

function renderRoster() {
  const players = game.state.units.filter((unit) => unit.side === 'player');
  const alive = players.filter((unit) => unit.alive).length;
  el.squadCount.textContent = `${alive} / ${players.length}`;

  el.unitList.innerHTML = players.map((unit) => {
    const type = unitType(unit.type);
    const selected = game.selectedId === unit.id;
    const dead = !unit.alive;
    let status = '';
    let statusClass = '';
    if (dead) {
      status = t('status.down');
    } else if (unit.stunned) {
      status = t('status.stun');
      statusClass = ' status-stun';
    } else if (unit.overwatch) {
      status = t('status.overwatch');
    } else if (unit.hunkered) {
      status = t('status.hunker');
    } else if (unit.markedUntil > game.state.round) {
      status = t('status.marked');
      statusClass = ' status-mark';
    } else if (selected) {
      status = t('status.selected');
    }

    const hpPips = Array.from({ length: unit.maxHp }, (_, index) =>
      `<span class="pip hp${index < unit.hp ? ' on' : ''}"></span>`).join('');
    const apPips = Array.from({ length: unit.maxAp }, (_, index) =>
      `<span class="pip ap${index < unit.ap ? ' on' : ''}"></span>`).join('');

    return `
      <button class="unit-card${selected ? ' is-selected' : ''}${dead ? ' is-dead' : ''}"
        type="button" data-unit="${escapeHtml(unit.id)}" aria-pressed="${selected}" ${dead ? 'disabled' : ''}>
        <span class="unit-glyph">${glyphSvg(unit.glyph)}</span>
        <span class="unit-main">
          <span class="unit-name">${escapeHtml(unit.label)}</span>
          <span class="unit-role">${escapeHtml(t(`unit.${type.id}.role`, {}, type.role))}</span>
          <span class="unit-bars">
            <span class="pips" aria-label="${escapeHtml(t('pips.hp', { n: unit.hp, max: unit.maxHp }))}">${hpPips}</span>
            <span class="pips" aria-label="${escapeHtml(t('pips.ap', { n: unit.ap, max: unit.maxAp }))}">${apPips}</span>
          </span>
        </span>
        ${status ? `<span class="unit-status${statusClass}">${status}</span>` : ''}
      </button>`;
  }).join('');
}

function renderObjective() {
  const objective = game.state.objective;
  let current = 0;
  let total = 1;
  let count = '';
  let note = '';
  let done = false;

  if (objective.type === 'hold') {
    current = objective.progress;
    total = objective.rounds;
    count = t('intel.rounds', { cur: current, total });
    note = t('intel.holdCore');
    done = current >= total;
  } else {
    const remaining = game.state.units.filter((unit) => unit.side === 'enemy' && unit.alive).length;
    current = Math.max(0, initialEnemies - remaining);
    total = Math.max(1, initialEnemies);
    count = tn('intel.targets', remaining);
    note = t('intel.clear');
    done = remaining === 0;
  }

  const won = game.phase === 'won' || (done && game.phase !== 'lost');
  const lost = game.phase === 'lost';
  const ratio = Math.min(1, Math.max(0, current / total));
  el.objectiveLabel.textContent = mText(game.mission, 'objective');
  el.objectiveCount.textContent = count;
  el.objectiveNote.textContent = note;
  el.objectiveFill.style.width = `${Math.round(ratio * 100)}%`;
  el.objectiveState.textContent = lost ? t('intel.failed') : won ? t('intel.done') : t('intel.open');
  el.objectiveState.classList.toggle('is-won', won && !lost);
  el.objectiveState.classList.toggle('is-lost', lost);
}

// Logeintrag in der aktuellen Sprache: @id = Einheitenname, #key = uebersetzter Text.
function logText(entry) {
  if (!entry.key) return entry.text ?? '';
  const params = {};
  for (const [name, value] of Object.entries(entry.params ?? {})) {
    if (typeof value === 'string' && value.startsWith('@')) {
      params[name] = unitById(game.state, value.slice(1))?.label ?? value.slice(1);
    } else if (typeof value === 'string' && value.startsWith('#')) {
      params[name] = t(value.slice(1));
    } else {
      params[name] = value;
    }
  }
  return t(entry.key, params);
}

function renderLog() {
  const entries = game.state.log.slice(-12).reverse();
  if (!entries.length) {
    el.logList.innerHTML = `<li class="log-empty">${escapeHtml(t('intel.noLog'))}</li>`;
    return;
  }
  el.logList.innerHTML = entries.map((entry) => `
    <li>
      <span class="log-round">R${pad(entry.round)}</span>
      <span>${escapeHtml(logText(entry))}</span>
    </li>`).join('');
}

function renderActions() {
  const selected = game.selectedUnit();
  const target = game.targetUnit();
  const preview = target ? game.attackPreviews.get(target.id) : null;
  const canAct = game.phase === 'player' && !game.busy && !game.ended;
  const canUseUnit = canAct && Boolean(selected) && selected.ap > 0;

  el.btnAttack.disabled = !canUseUnit || !target || !preview?.canFire;
  if (!selected) {
    el.attackNote.textContent = t('note.selectUnit');
  } else if (!target) {
    el.attackNote.textContent = t('note.selectTarget');
  } else if (!preview?.canFire) {
    el.attackNote.textContent = t('note.noShot');
  } else {
    const percent = Math.round(preview.chance * 100);
    el.attackNote.textContent = preview.lethal ? t('note.lethal', { pct: percent }) : t('note.damage', { pct: percent, dmg: preview.damage });
  }

  const specialName = selected?.specialName ?? t('action.special');
  el.specialLabel.textContent = specialName;
  const specialReady = Boolean(selected?.special) && Boolean(target) && game.specialTargets.has(target.id);
  el.btnSpecial.disabled = !canUseUnit || !specialReady;
  if (!selected?.special) {
    el.specialNote.textContent = t('note.unavailable');
  } else if (game.state.round < selected.cooldownUntil) {
    el.specialNote.textContent = t('note.readyFrom', { round: selected.cooldownUntil });
  } else if (!game.specialTargets.size) {
    el.specialNote.textContent = t('note.noTarget');
  } else if (!specialReady) {
    el.specialNote.textContent = t('note.selectTarget');
  } else {
    el.specialNote.textContent = t('note.ready');
  }

  el.btnOverwatch.disabled = !canUseUnit || selected.overwatch;
  el.btnHunker.disabled = !canUseUnit || selected.hunkered;
  el.btnEndTurn.disabled = !canAct;

  let hint = t('board.selectUnit');
  if (game.busy) hint = t('board.enemyTurn');
  else if (game.ended) hint = t('board.ended');
  else if (selected && target && preview?.canFire) hint = t('board.targetPct', { name: target.label, pct: Math.round(preview.chance * 100) });
  else if (selected && target && game.specialTargets.has(target.id)) hint = t('board.targetSpecial', { name: target.label });
  else if (selected?.ap <= 0) hint = t('board.noAp');
  else if (selected) hint = t('board.moveOrTarget');
  el.boardHint.textContent = hint;

  if (!selected) {
    el.squadNote.textContent = t('squad.noteDefault');
  } else if (selected.ap <= 0) {
    el.squadNote.textContent = t('squad.noteNoAp');
  } else if (target) {
    el.squadNote.textContent = t('squad.noteTarget');
  } else {
    el.squadNote.textContent = t('squad.noteMove');
  }
}

function handleGameChange(changedGame) {
  if (changedGame !== game) return;
  renderGame();
}

function handleGameEvent(event) {
  if (!event) return;
  switch (event.type) {
    case 'select':
      play('select');
      break;
    case 'move-start':
      break;
    case 'step':
      renderer.effect({ ...event, kind: 'step' });
      play('step');
      break;
    case 'shot':
      renderer.effect({ ...event, kind: 'shot' });
      play('shot');
      if (event.hit) play('hit');
      else play('miss');
      if (event.killed) play('death');
      break;
    case 'special':
      renderer.effect({ ...event, kind: 'special', specialKind: event.kind });
      play(event.kind === 'emp' ? 'emp' : 'mark');
      break;
    case 'spawn':
      renderer.effect({ ...event, kind: 'spawn' });
      play('spawn');
      showToast(t('toast.reinforcements'), 'warn');
      break;
    case 'phase':
      play('phase');
      if (event.phase === 'enemy') showToast(t('toast.enemyTurn'), 'warn');
      else if (game) showToast(t('toast.roundStarts', { round: pad(game.round) }), 'good');
      break;
    case 'stance':
      play('click');
      showToast(event.kind === 'overwatch' ? t('toast.overwatch') : t('toast.hunker'), 'good');
      break;
    case 'message':
      showToast(event.text, event.kind);
      break;
    default:
      break;
  }
}

function handleGameEnd({ outcome, game: endedGame }) {
  if (endedGame !== game) return;
  const mission = game.mission;
  if (outcome === 'won') {
    progress = recordCompletion(mission.id, game.round, progress);
    play('win');
  } else {
    play('lose');
  }
  renderGame();
  const next = nextMission(mission.id);
  const nextOpen = next ? missionIsUnlocked(next) : false;
  clearTimeout(resultTimer);
  resultTimer = setTimeout(() => openResult(outcome, game, next, nextOpen), 650);
}

function openResult(outcome, endedGame, next, nextOpen) {
  if (endedGame !== game) return;
  const mission = endedGame.mission;
  const won = outcome === 'won';
  const stats = endedGame.state.stats;
  const note = won
    ? next
      ? nextOpen
        ? t('result.nextUnlocked', { name: mText(next, 'name') })
        : t('result.fileUpdated')
      : t('result.allSecured')
    : t('result.squadLost');
  const nextButton = won && next && nextOpen
    ? `<button class="btn btn-primary" type="button" data-result="next">${escapeHtml(t('result.next'))}</button>`
    : '';
  const html = `
    <p class="overlay-kicker">${escapeHtml(t('game.kicker', { no: mission.number }))} // ${won ? t('result.complete') : t('result.aborted')}</p>
    <h2 class="result-title is-${won ? 'won' : 'lost'}">${won ? t('result.won') : t('result.lost')}</h2>
    <p class="result-sub">${escapeHtml(mText(mission, 'name'))} // ${escapeHtml(mText(mission, 'sector'))}</p>
    <div class="result-stats">
      <div class="result-stat"><span>${t('result.rounds')}</span><strong>${pad(endedGame.round)}</strong></div>
      <div class="result-stat"><span>${t('result.shots')}</span><strong>${pad(stats.shots)}</strong></div>
      <div class="result-stat"><span>${t('result.hits')}</span><strong>${pad(stats.hits)}</strong></div>
      <div class="result-stat"><span>${t('result.kills')}</span><strong>${pad(stats.kills)}</strong></div>
    </div>
    <p class="result-note is-${won ? 'won' : 'lost'}">${escapeHtml(note)}</p>
    <div class="overlay-actions">
      ${nextButton}
      <button class="btn ${won ? 'btn-quiet' : 'btn-primary'}" type="button" data-result="retry">${won ? t('result.playAgain') : t('result.retry')}</button>
      <button class="btn btn-quiet" type="button" data-result="menu">${t('result.file')}</button>
    </div>`;

  openOverlay(html, {
    label: won ? t('result.ariaWon') : t('result.ariaLost'),
    onMount(root) {
      root.querySelector('[data-result="next"]')?.addEventListener('click', () => {
        if (next) startMission(next.id);
      });
      root.querySelector('[data-result="retry"]')?.addEventListener('click', () => startMission(mission.id));
      root.querySelector('[data-result="menu"]')?.addEventListener('click', showMenu);
    },
  });
}

function handleCell(cell) {
  if (!game || game.busy || game.phase !== 'player' || game.ended) return;
  const unit = game.state.units.find((candidate) =>
    candidate.alive && candidate.x === cell.x && candidate.y === cell.y);

  if (unit) {
    if (unit.side === 'player') {
      if (game.selectedId !== unit.id) {
        game.select(unit.id);
      } else if (game.targetId) {
        game.setTarget(null);
      }
      return;
    }

    const canAttack = game.attackPreviews.has(unit.id);
    const canSpecial = game.specialTargets.has(unit.id);
    if (!canAttack && !canSpecial) {
      showToast(t('toast.noTarget'), 'warn');
      return;
    }
    if (game.targetId === unit.id) {
      if (canAttack) game.attack(unit.id);
      else game.special(unit.id);
      return;
    }
    game.setTarget(unit.id);
    showToast(canAttack ? t('toast.targetAttack') : t('toast.targetSpecial'), 'info');
    return;
  }

  const selected = game.selectedUnit();
  if (selected && game.reachable.has(key(cell.x, cell.y))) {
    game.moveTo(cell.x, cell.y);
    return;
  }
  if (game.targetId) {
    game.setTarget(null);
    return;
  }
  if (game.selectedId) game.clearSelection();
}

function onCanvasPress(event) {
  if (!game || game.busy || game.phase !== 'player' || game.ended) return;
  event.preventDefault();
  unlockAudio();
  const cell = renderer.pointerToCell(event.clientX, event.clientY);
  if (!cell) return;
  handleCell(cell);
}

function onCanvasMove(event) {
  if (!game) return;
  const cell = renderer.pointerToCell(event.clientX, event.clientY);
  game.setHover(cell);
  if (!cell) {
    el.board.style.cursor = 'crosshair';
    return;
  }
  const unit = game.state.units.find((candidate) =>
    candidate.alive && candidate.x === cell.x && candidate.y === cell.y);
  const targetable = Boolean(unit) && (
    unit.side === 'player'
    || game.attackPreviews.has(unit.id)
    || game.specialTargets.has(unit.id)
  );
  el.board.style.cursor = targetable ? 'pointer' : 'crosshair';
}

function onCanvasLeave() {
  if (game) game.setHover(null);
  el.board.style.cursor = 'crosshair';
}

function showToast(message, kind = 'info') {
  clearTimeout(toastTimer);
  el.toast.textContent = message;
  el.toast.className = `toast is-visible${kind === 'warn' ? ' is-warn' : kind === 'good' ? ' is-good' : ''}`;
  toastTimer = setTimeout(() => {
    el.toast.className = 'toast';
  }, 2800);
}

function openOverlay(html, { label = t('dialog'), onMount } = {}) {
  closeOverlay(false);
  overlayReturnFocus = document.activeElement;
  el.overlayRoot.innerHTML = `
    <div class="overlay-backdrop" data-close></div>
    <section class="overlay-card" role="dialog" aria-modal="true" aria-label="${escapeHtml(label)}">
      <button class="overlay-close" type="button" data-close aria-label="${escapeHtml(t('close'))}">
        <svg viewBox="0 0 24 24" aria-hidden="true"><path d="M6 6l12 12M18 6 6 18"/></svg>
      </button>
      ${html}
    </section>`;
  el.overlayRoot.hidden = false;
  el.body.classList.add('overlay-open');
  el.overlayRoot.querySelectorAll('[data-close]').forEach((button) => {
    button.addEventListener('click', () => closeOverlay());
  });
  onMount?.(el.overlayRoot);
  requestAnimationFrame(() => {
    const focusTarget = el.overlayRoot.querySelector('.overlay-card .btn, .overlay-card .toggle, .overlay-card .overlay-close');
    focusTarget?.focus();
  });
}

function closeOverlay(restoreFocus = true) {
  if (el.overlayRoot.hidden) return;
  el.overlayRoot.hidden = true;
  el.overlayRoot.innerHTML = '';
  el.body.classList.remove('overlay-open');
  if (restoreFocus && overlayReturnFocus instanceof HTMLElement) {
    overlayReturnFocus.focus();
  }
  overlayReturnFocus = null;
}

function openHelp() {
  const block = (h, p) => `<div class="help-block"><strong>${escapeHtml(t(h))}</strong><p>${escapeHtml(t(p))}</p></div>`;
  const rule = (no, k) => `<li><b>${no}</b><span>${escapeHtml(t(k))}</span></li>`;
  const html = `
    <p class="overlay-kicker">${escapeHtml(t('help.kicker'))}</p>
    <h2>${escapeHtml(t('help.h'))}</h2>
    <p class="overlay-lead">${escapeHtml(t('help.lead'))}</p>
    <div class="help-grid">
      ${block('help.moveH', 'help.move')}
      ${block('help.attackH', 'help.attack')}
      ${block('help.coverH', 'help.cover')}
      ${block('help.specialH', 'help.special')}
    </div>
    <h3>${escapeHtml(t('help.rulesH'))}</h3>
    <ul class="rule-list">
      ${rule('01', 'help.r1')}
      ${rule('02', 'help.r2')}
      ${rule('03', 'help.r3')}
      ${rule('04', 'help.r4')}
      ${rule('05', 'help.r5')}
    </ul>
    <h3>${escapeHtml(t('help.controlsH'))}</h3>
    <div class="detail-grid">
      <div><span>${escapeHtml(t('keys.unit'))}</span><strong>1 – 3</strong></div>
      <div><span>${escapeHtml(t('keys.endTurn'))}</span><strong>${escapeHtml(t('keys.space'))}</strong></div>
      <div><span>${escapeHtml(t('keys.deselect'))}</span><strong>Esc</strong></div>
      <div><span>${escapeHtml(t('keys.confirm'))}</span><strong>${escapeHtml(t('keys.confirmHow'))}</strong></div>
    </div>
    <div class="overlay-actions">
      <button class="btn btn-primary" type="button" data-close>${escapeHtml(t('help.ok'))}</button>
    </div>`;
  openOverlay(html, { label: t('help.title') });
}

function openSettings() {
  const lang = getLang();
  const html = `
    <p class="overlay-kicker">${escapeHtml(t('settings.kicker'))}</p>
    <h2>${escapeHtml(t('settings.h'))}</h2>
    <p class="overlay-lead">${escapeHtml(t('settings.lead'))}</p>
    <div class="setting-row">
      <div class="setting-copy"><strong>${escapeHtml(t('settings.lang'))}</strong><small>${escapeHtml(t('settings.langNote'))}</small></div>
      <button class="toggle" type="button" data-lang aria-pressed="${lang === 'de'}" aria-label="${escapeHtml(t('settings.lang'))}: ${lang === 'de' ? 'Deutsch' : 'English'}">${lang === 'de' ? 'DE' : 'EN'}</button>
    </div>
    <div class="setting-row">
      <div class="setting-copy"><strong>${escapeHtml(t('settings.sound'))}</strong><small>${escapeHtml(t('settings.soundNote'))}</small></div>
      <button class="toggle" type="button" data-setting="sound" aria-pressed="${progress.sound}">${progress.sound ? t('on') : t('off')}</button>
    </div>
    <div class="setting-row">
      <div class="setting-copy"><strong>${escapeHtml(t('settings.motion'))}</strong><small>${escapeHtml(t('settings.motionNote'))}</small></div>
      <button class="toggle" type="button" data-setting="motion" aria-pressed="${progress.motion}">${progress.motion ? t('on') : t('off')}</button>
    </div>
    <div class="setting-row">
      <div class="setting-copy"><strong>${escapeHtml(t('settings.progress'))}</strong><small>${escapeHtml(t('settings.progressNote'))}</small></div>
      <button class="danger-link" type="button" data-reset>${escapeHtml(t('settings.reset'))}</button>
    </div>
    <div class="overlay-actions">
      <button class="btn btn-primary" type="button" data-close>${escapeHtml(t('close'))}</button>
    </div>`;

  openOverlay(html, {
    label: t('settings.title'),
    onMount(root) {
      root.querySelector('[data-lang]')?.addEventListener('click', () => {
        setLang(getLang() === 'de' ? 'en' : 'de');
        openSettings();
        requestAnimationFrame(() => el.overlayRoot.querySelector('[data-lang]')?.focus());
      });

      root.querySelectorAll('[data-setting]').forEach((button) => {
        button.addEventListener('click', () => {
          const setting = button.dataset.setting;
          const value = button.getAttribute('aria-pressed') !== 'true';
          progress = setSetting(setting, value, progress);
          button.setAttribute('aria-pressed', String(value));
          button.textContent = value ? t('on') : t('off');
          if (setting === 'sound') {
            setAudioEnabled(value);
            if (value) {
              unlockAudio();
              play('click');
            }
          } else {
            el.body.classList.toggle('reduce-motion', !value);
            renderer.setReducedMotion(!value);
          }
        });
      });

      root.querySelector('[data-reset]')?.addEventListener('click', () => {
        const confirmed = window.confirm(t('settings.resetConfirm'));
        if (!confirmed) return;
        progress = { completed: {}, sound: progress.sound, motion: progress.motion };
        saveProgress(progress);
        selectedMissionId = null;
        renderMenu();
        closeOverlay();
        showToast(t('toast.progressCleared'), 'good');
      });
    },
  });
}

function confirmAbort() {
  if (!game) {
    showMenu();
    return;
  }
  if (game.busy) {
    showToast(t('toast.waitEnemy'), 'warn');
    return;
  }
  if (game.ended) {
    showMenu();
    return;
  }
  const html = `
    <p class="overlay-kicker">${escapeHtml(t('abort.kicker'))}</p>
    <h2>${escapeHtml(t('abort.h'))}</h2>
    <p class="overlay-lead">${escapeHtml(t('abort.lead'))}</p>
    <div class="overlay-actions">
      <button class="btn btn-primary" type="button" data-close>${escapeHtml(t('abort.continue'))}</button>
      <button class="btn btn-quiet" type="button" data-abort>${escapeHtml(t('game.abort'))}</button>
    </div>`;
  openOverlay(html, {
    label: t('game.abort'),
    onMount(root) {
      root.querySelector('[data-abort]')?.addEventListener('click', () => {
        closeOverlay(false);
        showMenu();
      });
    },
  });
}

function bindEvents() {
  el.brandHome.addEventListener('click', () => {
    if (game && !game.ended) confirmAbort();
    else showMenu();
  });

  el.helpOpen.addEventListener('click', openHelp);
  el.menuHelp.addEventListener('click', openHelp);
  el.settingsOpen.addEventListener('click', openSettings);
  el.quickStart.addEventListener('click', () => startMission(selectedMissionId));
  el.abortMission.addEventListener('click', confirmAbort);

  el.missionList.addEventListener('click', (event) => {
    const button = event.target.closest('[data-mission]');
    if (!button) return;
    const mission = missionById(button.dataset.mission);
    if (!mission) return;
    if (!missionIsUnlocked(mission)) {
      showToast(t('menu.locked'), 'warn');
      return;
    }
    selectedMissionId = mission.id;
    renderMenu();
  });

  el.missionDetail.addEventListener('click', (event) => {
    if (event.target.closest('#mission-start')) startMission(selectedMissionId);
  });

  el.unitList.addEventListener('click', (event) => {
    const button = event.target.closest('[data-unit]');
    if (!button || !game || game.busy || game.phase !== 'player' || game.ended) return;
    const unit = game.state.units.find((candidate) => candidate.id === button.dataset.unit);
    if (!unit || !unit.alive) return;
    game.select(unit.id);
  });

  el.btnAttack.addEventListener('click', () => {
    if (!game) return;
    const target = game.targetUnit();
    if (target) game.attack(target.id);
  });

  el.btnSpecial.addEventListener('click', () => {
    if (!game) return;
    const target = game.targetUnit();
    if (target) game.special(target.id);
  });

  el.btnOverwatch.addEventListener('click', () => {
    if (game) game.overwatch();
  });

  el.btnHunker.addEventListener('click', () => {
    if (game) game.hunker();
  });

  el.btnEndTurn.addEventListener('click', () => {
    if (game) game.endTurn();
  });

  el.board.addEventListener('pointerdown', onCanvasPress);
  el.board.addEventListener('pointermove', onCanvasMove);
  el.board.addEventListener('pointerleave', onCanvasLeave);

  document.addEventListener('keydown', (event) => {
    if (!el.overlayRoot.hidden) {
      if (event.key === 'Escape') {
        event.preventDefault();
        closeOverlay();
      }
      return;
    }
    if (!game || el.screenGame.hidden) return;
    if (event.key === 'Escape') {
      if (game.busy || game.ended) return;
      if (game.targetId) game.setTarget(null);
      else if (game.selectedId) game.clearSelection();
      return;
    }
    if (event.code === 'Space' && game.phase === 'player' && !game.busy && !game.ended) {
      if (['BUTTON', 'INPUT', 'TEXTAREA', 'SELECT'].includes(document.activeElement?.tagName)) return;
      event.preventDefault();
      game.endTurn();
      return;
    }
    if (['1', '2', '3'].includes(event.key)) {
      const players = game.state.units.filter((unit) => unit.side === 'player' && unit.alive);
      const unit = players[Number(event.key) - 1];
      if (unit && game.phase === 'player' && !game.busy && !game.ended) game.select(unit.id);
    }
  });
}

function applyLanguage() {
  applyStatic(document);
  if (game) {
    relabelUnits(game.state);
    renderTopbar('game');
    renderGame();
  } else {
    renderMenu();
  }
}

function init() {
  applyStatic(document);
  onLangChange(applyLanguage);
  setAudioEnabled(progress.sound);
  el.body.classList.toggle('reduce-motion', !progress.motion);
  renderer = createRenderer(el.board);
  renderer.setReducedMotion(!progress.motion);
  renderer.start();
  bindEvents();
  renderMenu();
  showScreen('menu');
}

init();
