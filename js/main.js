// FROSTLINIE – Oberflaeche und Spielfluss.
import { Game } from './game.js';
import { DIFFICULTY, MISSIONS, missionById, nextMission } from './core/missions.js';
import { unitType } from './core/units.js';
import { key } from './core/rules.js';
import { log } from './core/state.js';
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
  footerStatus: $('#footer-status'),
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

function missionIndex(id) {
  return MISSIONS.findIndex((m) => m.id === id);
}

function missionIsUnlocked(mission) {
  return isUnlocked(missionIndex(mission.id), progress);
}

function renderTopbar(screen) {
  if (screen === 'game' && game) {
    el.topbarCenter.innerHTML = [
      `<span class="topbar-kicker">EINSATZ ${escapeHtml(game.mission.number)}</span>`,
      '<span class="topbar-rule"></span>',
      `<span class="topbar-status">${escapeHtml(game.mission.sector)}</span>`,
    ].join('');
    return;
  }
  el.topbarCenter.innerHTML = [
    '<span class="topbar-kicker">POLARIS 9</span>',
    '<span class="topbar-rule"></span>',
    '<span class="topbar-status">VERBINDUNG INSTABIL</span>',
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

  if (!selectedMissionId || !missionById(selectedMissionId) || !missionIsUnlocked(missionById(selectedMissionId))) {
    const firstOpen = MISSIONS.find((m) => missionIsUnlocked(m));
    selectedMissionId = (firstOpen ?? MISSIONS[0]).id;
  }

  el.missionList.innerHTML = MISSIONS.map((mission) => {
    const locked = !missionIsUnlocked(mission);
    const done = bestOf(mission.id, progress);
    const selected = mission.id === selectedMissionId;
    const difficulty = `${'◆'.repeat(mission.difficulty)}<span class="dim">${'◇'.repeat(3 - mission.difficulty)}</span>`;
    const status = done
      ? `<span class="open">GESICHERT</span><span>${pad(done)} RUNDEN</span>`
      : locked
        ? '<span class="lock">GESPERRT</span>'
        : '<span class="open">BEREIT</span>';
    return `
      <button class="mission-card${selected ? ' is-selected' : ''}${locked ? ' is-locked' : ''}${done ? ' is-done' : ''}"
        type="button" data-mission="${escapeHtml(mission.id)}" aria-pressed="${selected}">
        <span class="mission-no">${escapeHtml(mission.number)}</span>
        <span class="mission-card-main">
          <strong>${escapeHtml(mission.name)}</strong>
          <small>${escapeHtml(mission.sector)}</small>
        </span>
        <span class="mission-card-side">
          <span class="difficulty" aria-label="Schwierigkeit ${escapeHtml(DIFFICULTY[mission.difficulty])}">${difficulty}</span>
          ${status}
        </span>
      </button>`;
  }).join('');

  renderMissionDetail();
  renderTopbar('menu');
  el.footerStatus.textContent = completed === MISSIONS.length ? 'ALLE SEKTOREN GESICHERT' : 'SYSTEM BEREIT';
  document.title = 'FROSTLINIE – Taktisches Rundengefecht';
}

function renderMissionDetail() {
  const mission = missionById(selectedMissionId);
  if (!mission) {
    el.missionDetail.innerHTML = '';
    return;
  }
  const locked = !missionIsUnlocked(mission);
  const best = bestOf(mission.id, progress);
  const squad = mission.players.map((slot) => {
    const type = unitType(slot.type);
    return `<span class="squad-chip"><i></i>${escapeHtml(type.callsign)}</span>`;
  }).join('');
  const enemyCount = `${mission.enemies.length}${mission.waves ? '+' : ''}`;
  const buttonLabel = locked ? 'GESPERRT' : best ? 'ERNEUT STARTEN' : 'EINSATZ BEGINNEN';

  el.missionDetail.innerHTML = `
    <p class="detail-kicker">${escapeHtml(mission.number)} // ${escapeHtml(mission.sector)}</p>
    <h2>${escapeHtml(mission.name)}</h2>
    <p class="detail-brief">${escapeHtml(mission.brief)}</p>
    <div class="detail-grid">
      <div><span>ZIEL</span><strong>${escapeHtml(mission.objective.label)}</strong></div>
      <div><span>STUFE</span><strong>${escapeHtml(DIFFICULTY[mission.difficulty])}</strong></div>
      <div><span>GEGNER</span><strong>${escapeHtml(enemyCount)}</strong></div>
      <div><span>BESTZEIT</span><strong>${best ? `${pad(best)} RUNDEN` : '—'}</strong></div>
    </div>
    <div class="squad-preview" aria-label="Eigener Trupp">${squad}</div>
    <button class="btn btn-primary mission-start" id="mission-start" type="button" ${locked ? 'disabled' : ''}>
      ${buttonLabel}
    </button>`;
}

function startMission(id) {
  const mission = missionById(id);
  if (!mission) return;
  if (!missionIsUnlocked(mission)) {
    showToast('Dieser Einsatz ist noch gesperrt.', 'warn');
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
  log(game.state, `Einsatz beginnt: ${mission.objective.label}`);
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
  el.gameKicker.textContent = `EINSATZ ${mission.number}`;
  el.gameTitle.textContent = mission.name;
  el.gameSector.textContent = mission.sector;
  el.boardSector.textContent = mission.sector.toUpperCase();
  el.roundValue.textContent = pad(game.round);
  el.phaseValue.textContent = {
    player: 'EINSATZ',
    enemy: 'GEGENZUG',
    won: 'GESICHERT',
    lost: 'AUSGEFALLEN',
  }[game.phase] ?? 'EINSATZ';
  el.phaseChip.dataset.phase = game.phase;
  el.abortMission.disabled = game.busy || game.ended;
  document.title = `FROSTLINIE – ${mission.name}`;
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
      status = 'AUSGEFALLEN';
    } else if (unit.stunned) {
      status = 'STÖRUNG';
      statusClass = ' status-stun';
    } else if (unit.overwatch) {
      status = 'DECKUNGSFEUER';
    } else if (unit.hunkered) {
      status = 'STELLUNG';
    } else if (unit.markedUntil > game.state.round) {
      status = 'MARKIERT';
      statusClass = ' status-mark';
    } else if (selected) {
      status = 'GEWÄHLT';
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
          <span class="unit-role">${escapeHtml(type.role)}</span>
          <span class="unit-bars">
            <span class="pips" aria-label="${unit.hp} von ${unit.maxHp} Trefferpunkten">${hpPips}</span>
            <span class="pips" aria-label="${unit.ap} von ${unit.maxAp} Aktionen">${apPips}</span>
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
    count = `${current} / ${total} Runden`;
    note = 'Kern halten';
    done = current >= total;
  } else {
    const remaining = game.state.units.filter((unit) => unit.side === 'enemy' && unit.alive).length;
    current = Math.max(0, initialEnemies - remaining);
    total = Math.max(1, initialEnemies);
    count = `${remaining} ${remaining === 1 ? 'Ziel' : 'Ziele'}`;
    note = 'Sektor räumen';
    done = remaining === 0;
  }

  const won = game.phase === 'won' || (done && game.phase !== 'lost');
  const lost = game.phase === 'lost';
  const ratio = Math.min(1, Math.max(0, current / total));
  el.objectiveLabel.textContent = objective.label;
  el.objectiveCount.textContent = count;
  el.objectiveNote.textContent = note;
  el.objectiveFill.style.width = `${Math.round(ratio * 100)}%`;
  el.objectiveState.textContent = lost ? 'GESCHEITERT' : won ? 'ERFÜLLT' : 'OFFEN';
  el.objectiveState.classList.toggle('is-won', won && !lost);
  el.objectiveState.classList.toggle('is-lost', lost);
}

function renderLog() {
  const entries = game.state.log.slice(-12).reverse();
  if (!entries.length) {
    el.logList.innerHTML = '<li class="log-empty">Noch keine Meldungen.</li>';
    return;
  }
  el.logList.innerHTML = entries.map((entry) => `
    <li>
      <span class="log-round">R${pad(entry.round)}</span>
      <span>${escapeHtml(entry.text)}</span>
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
    el.attackNote.textContent = 'Einheit wählen';
  } else if (!target) {
    el.attackNote.textContent = 'Ziel wählen';
  } else if (!preview?.canFire) {
    el.attackNote.textContent = 'Kein Schuss';
  } else {
    const percent = Math.round(preview.chance * 100);
    el.attackNote.textContent = preview.lethal ? `${percent}% · TÖDLICH` : `${percent}% · ${preview.damage} SCHADEN`;
  }

  const specialName = selected?.specialName ?? 'Sonderaktion';
  el.specialLabel.textContent = specialName;
  const specialReady = Boolean(selected?.special) && Boolean(target) && game.specialTargets.has(target.id);
  el.btnSpecial.disabled = !canUseUnit || !specialReady;
  if (!selected?.special) {
    el.specialNote.textContent = 'Nicht verfügbar';
  } else if (game.state.round < selected.cooldownUntil) {
    el.specialNote.textContent = `Bereit ab R${selected.cooldownUntil}`;
  } else if (!game.specialTargets.size) {
    el.specialNote.textContent = 'Kein Ziel';
  } else if (!specialReady) {
    el.specialNote.textContent = 'Ziel wählen';
  } else {
    el.specialNote.textContent = 'Bereit';
  }

  el.btnOverwatch.disabled = !canUseUnit || selected.overwatch;
  el.btnHunker.disabled = !canUseUnit || selected.hunkered;
  el.btnEndTurn.disabled = !canAct;

  let hint = 'Einheit wählen';
  if (game.busy) hint = 'Gegenzug läuft';
  else if (game.ended) hint = 'Einsatz beendet';
  else if (selected && target && preview?.canFire) hint = `Ziel: ${target.label} · ${Math.round(preview.chance * 100)}%`;
  else if (selected && target && game.specialTargets.has(target.id)) hint = `Ziel: ${target.label} · Sonderaktion`;
  else if (selected?.ap <= 0) hint = 'Keine Aktionen übrig';
  else if (selected) hint = 'Bewegen oder Ziel wählen';
  el.boardHint.textContent = hint;

  if (!selected) {
    el.squadNote.textContent = 'Einheit wählen, dann ein Zielfeld antippen.';
  } else if (selected.ap <= 0) {
    el.squadNote.textContent = 'Diese Einheit hat keine Aktionen mehr. Andere Einheit wählen oder Zug beenden.';
  } else if (target) {
    el.squadNote.textContent = 'Angriff bestätigen, Sonderaktion einsetzen oder anderes Ziel wählen.';
  } else {
    el.squadNote.textContent = 'Blaue Felder = Bewegung. Gegner = Ziel. Kisten und Kern geben Deckung.';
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
      showToast('Verstärkung im Sektor.', 'warn');
      break;
    case 'phase':
      play('phase');
      if (event.phase === 'enemy') showToast('Gegenzug: Die Drohnen handeln.', 'warn');
      else if (game) showToast(`Runde ${pad(game.round)} beginnt.`, 'good');
      break;
    case 'stance':
      play('click');
      showToast(event.kind === 'overwatch' ? 'Deckungsfeuer aktiviert.' : 'Stellung gehalten.', 'good');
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
        ? `Nächster Einsatz freigeschaltet: ${next.name}.`
        : 'Einsatzakte aktualisiert.'
      : 'Alle Sektoren gesichert. Die Station ist wieder online.'
    : 'Der Trupp ist ausgefallen. Starte den Einsatz neu und sichere den Sektor.';
  const nextButton = won && next && nextOpen
    ? '<button class="btn btn-primary" type="button" data-result="next">Nächster Einsatz</button>'
    : '';
  const html = `
    <p class="overlay-kicker">EINSATZ ${escapeHtml(mission.number)} // ${won ? 'ABGESCHLOSSEN' : 'ABGEBROCHEN'}</p>
    <h2 class="result-title is-${won ? 'won' : 'lost'}">${won ? 'SEKTOR GESICHERT' : 'TRUPP AUSGEFALLEN'}</h2>
    <p class="result-sub">${escapeHtml(mission.name)} // ${escapeHtml(mission.sector)}</p>
    <div class="result-stats">
      <div class="result-stat"><span>RUNDEN</span><strong>${pad(endedGame.round)}</strong></div>
      <div class="result-stat"><span>SCHÜSSE</span><strong>${pad(stats.shots)}</strong></div>
      <div class="result-stat"><span>TREFFER</span><strong>${pad(stats.hits)}</strong></div>
      <div class="result-stat"><span>ABSCHÜSSE</span><strong>${pad(stats.kills)}</strong></div>
    </div>
    <p class="result-note is-${won ? 'won' : 'lost'}">${escapeHtml(note)}</p>
    <div class="overlay-actions">
      ${nextButton}
      <button class="btn ${won ? 'btn-quiet' : 'btn-primary'}" type="button" data-result="retry">${won ? 'Erneut spielen' : 'Erneut versuchen'}</button>
      <button class="btn btn-quiet" type="button" data-result="menu">Einsatzakte</button>
    </div>`;

  openOverlay(html, {
    label: won ? 'Einsatz abgeschlossen' : 'Einsatz gescheitert',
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
      showToast('Kein Ziel in Reichweite oder Sicht.', 'warn');
      return;
    }
    if (game.targetId === unit.id) {
      if (canAttack) game.attack(unit.id);
      else game.special(unit.id);
      return;
    }
    game.setTarget(unit.id);
    showToast(canAttack ? 'Ziel gewählt. Angriff bestätigen.' : 'Ziel gewählt. Sonderaktion bestätigen.', 'info');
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

function openOverlay(html, { label = 'Dialog', onMount } = {}) {
  closeOverlay(false);
  overlayReturnFocus = document.activeElement;
  el.overlayRoot.innerHTML = `
    <div class="overlay-backdrop" data-close></div>
    <section class="overlay-card" role="dialog" aria-modal="true" aria-label="${escapeHtml(label)}">
      <button class="overlay-close" type="button" data-close aria-label="Schließen">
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
  const html = `
    <p class="overlay-kicker">FELDHANDBUCH // KURZANLEITUNG</p>
    <h2>So wird gekämpft</h2>
    <p class="overlay-lead">Ein kleiner Trupp, zwei Aktionen pro Runde, kein Nachschub.</p>
    <div class="help-grid">
      <div class="help-block"><strong>Bewegen</strong><p>Einheit antippen. Blau markierte Felder sind erreichbar. Ein Feld antippen, um dorthin zu ziehen.</p></div>
      <div class="help-block"><strong>Angreifen</strong><p>Gegner antippen, um das Ziel zu wählen. Trefferchance, Deckung und Schaden stehen im Feld. Angriff bestätigen.</p></div>
      <div class="help-block"><strong>Deckung</strong><p>Kisten und der Datenkern senken die Trefferchance. Stellung halten erhöht die Deckung zusätzlich.</p></div>
      <div class="help-block"><strong>Sonderaktionen</strong><p>Die Späherin markiert Ziele. Der Techniker legt Drohnen mit einem Störstoß lahm. Beides kostet eine Aktion.</p></div>
    </div>
    <h3>Grundregeln</h3>
    <ul class="rule-list">
      <li><b>01</b><span>Jede Einheit hat zwei Aktionen pro Runde. Bewegung, Angriff und Sonderaktion kosten je eine Aktion.</span></li>
      <li><b>02</b><span>Deckungsfeuer und Stellung halten beenden alle Aktionen der Einheit für diese Runde.</span></li>
      <li><b>03</b><span>Zielmarke erhöht die Trefferchance auf das markierte Ziel. Der Störstoß ignoriert Panzerung und lässt den nächsten Gegenzug ausfallen.</span></li>
      <li><b>04</b><span>Eliminierungsziele sind erfüllt, wenn keine feindliche Einheit mehr aktiv ist. Beim Datenkern muss drei Runden lang eine eigene Einheit auf dem Kern stehen.</span></li>
      <li><b>05</b><span>Ein Einsatz endet, sobald der Trupp ausfällt oder das Ziel erfüllt ist. Abgeschlossene Sektoren bleiben gesichert.</span></li>
    </ul>
    <h3>Steuerung</h3>
    <div class="detail-grid">
      <div><span>Einheit</span><strong>1 – 3</strong></div>
      <div><span>Zug beenden</span><strong>Leertaste</strong></div>
      <div><span>Auswahl lösen</span><strong>Esc</strong></div>
      <div><span>Ziel bestätigen</span><strong>Gegner erneut antippen</strong></div>
    </div>
    <div class="overlay-actions">
      <button class="btn btn-primary" type="button" data-close>Verstanden</button>
    </div>`;
  openOverlay(html, { label: 'Anleitung' });
}

function openSettings() {
  const html = `
    <p class="overlay-kicker">SYSTEM // EINSTELLUNGEN</p>
    <h2>Einsatzparameter</h2>
    <p class="overlay-lead">Klang und Bewegung lassen sich jederzeit anpassen.</p>
    <div class="setting-row">
      <div class="setting-copy"><strong>Klang</strong><small>Prozedurale Effekte für Schüsse, Treffer und Statusänderungen.</small></div>
      <button class="toggle" type="button" data-setting="sound" aria-pressed="${progress.sound}">${progress.sound ? 'AN' : 'AUS'}</button>
    </div>
    <div class="setting-row">
      <div class="setting-copy"><strong>Bewegung</strong><small>Schnee, Pulsieren und Übergänge. Bei Aktivierung ruhiger.</small></div>
      <button class="toggle" type="button" data-setting="motion" aria-pressed="${progress.motion}">${progress.motion ? 'AN' : 'AUS'}</button>
    </div>
    <div class="setting-row">
      <div class="setting-copy"><strong>Fortschritt</strong><small>Gesicherte Sektoren und Bestzeiten zurücksetzen.</small></div>
      <button class="danger-link" type="button" data-reset>Fortschritt löschen</button>
    </div>
    <div class="overlay-actions">
      <button class="btn btn-primary" type="button" data-close>Schließen</button>
    </div>`;

  openOverlay(html, {
    label: 'Einstellungen',
    onMount(root) {
      root.querySelectorAll('[data-setting]').forEach((button) => {
        button.addEventListener('click', () => {
          const setting = button.dataset.setting;
          const value = button.getAttribute('aria-pressed') !== 'true';
          progress = setSetting(setting, value, progress);
          button.setAttribute('aria-pressed', String(value));
          button.textContent = value ? 'AN' : 'AUS';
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
        const confirmed = window.confirm('Fortschritt wirklich löschen? Alle gesicherten Sektoren und Bestzeiten werden entfernt.');
        if (!confirmed) return;
        progress = { completed: {}, sound: progress.sound, motion: progress.motion };
        saveProgress(progress);
        selectedMissionId = null;
        renderMenu();
        closeOverlay();
        showToast('Fortschritt gelöscht.', 'good');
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
    showToast('Der Gegenzug läuft noch. Bitte kurz abwarten.', 'warn');
    return;
  }
  if (game.ended) {
    showMenu();
    return;
  }
  const html = `
    <p class="overlay-kicker">EINSATZ ABBRECHEN</p>
    <h2>Zur Einsatzakte zurück?</h2>
    <p class="overlay-lead">Der aktuelle Einsatz wird nicht gewertet. Bereits gesicherte Sektoren bleiben erhalten.</p>
    <div class="overlay-actions">
      <button class="btn btn-primary" type="button" data-close>Weiterkämpfen</button>
      <button class="btn btn-quiet" type="button" data-abort>Einsatz abbrechen</button>
    </div>`;
  openOverlay(html, {
    label: 'Einsatz abbrechen',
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
      showToast('Dieser Einsatz ist noch gesperrt.', 'warn');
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

function init() {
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
