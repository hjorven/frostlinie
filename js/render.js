// Canvas-Darstellung: Karte, Einheiten, Reichweiten, Effekte, Schnee.
import { MAPS } from './core/maps.js';
import { t as tr } from './i18n.js';

const C = {
  bg: '#030b11',
  board: '#06161f',
  floorA: '#091e29',
  floorB: '#0b2430',
  ice: '#0d3442',
  iceLine: 'rgba(174,235,255,0.2)',
  wall: '#1b3441',
  wallTop: '#36586a',
  wallSide: '#02090e',
  crate: '#55462c',
  crateTop: '#7d643b',
  crateLine: '#291f12',
  terminal: '#0a2c37',
  cyan: '#9fe8ff',
  cyanDim: '#3d8da4',
  amber: '#ffc46b',
  red: '#ff6b7a',
  redDim: '#8a3340',
  ink: '#eefaff',
  muted: '#8aa7b8',
  green: '#82f0c4',
  white: '#ffffff',
};

const PLAYER = { fill: '#0f6b7d', stroke: '#b6f4ff', glyph: '#eefaff' };
const ENEMY = { fill: '#782631', stroke: '#ff9aa5', glyph: '#ffeef0' };
const BOSS = { fill: '#8a4a1f', stroke: '#ffc46b', glyph: '#fff4dd' };

function rr(g, x, y, w, h, r) {
  const rad = Math.min(r, w / 2, h / 2);
  g.beginPath();
  g.moveTo(x + rad, y);
  g.arcTo(x + w, y, x + w, y + h, rad);
  g.arcTo(x + w, y + h, x, y + h, rad);
  g.arcTo(x, y + h, x, y, rad);
  g.arcTo(x, y, x + w, y, rad);
  g.closePath();
}

function hash2(x, y) {
  let h = Math.imul(x + 1, 374761393) ^ Math.imul(y + 1, 668265263);
  h = Math.imul(h ^ (h >>> 13), 1274126177);
  return ((h ^ (h >>> 16)) >>> 0) / 4294967296;
}

export function createRenderer(canvas) {
  const ctx = canvas.getContext('2d');
  let game = null;
  let w = 0, h = 0, dpr = 1;
  let layout = { tile: 32, ox: 0, oy: 0, boardW: 0, boardH: 0, mobile: false };
  let mapCache = null;
  let vignette = null;
  let effects = [];
  let flakes = [];
  let last = performance.now();
  let time = 0;
  let shake = 0;
  let reducedMotion = false;
  let ambientTime = 0;

  function resize() {
    const rect = canvas.getBoundingClientRect();
    w = Math.max(1, Math.round(rect.width));
    h = Math.max(1, Math.round(rect.height));
    dpr = Math.min(2, window.devicePixelRatio || 1);
    canvas.width = Math.round(w * dpr);
    canvas.height = Math.round(h * dpr);
    ctx.setTransform(dpr, 0, 0, dpr, 0, 0);
    buildLayout();
    buildMapCache();
    buildVignette();
    buildSnow();
  }

  function buildLayout() {
    if (!game) {
      layout = { tile: 40, ox: 0, oy: 0, boardW: 0, boardH: 0, mobile: w < 700 };
      return;
    }
    const mobile = w < 700;
    const padX = mobile ? 18 : Math.min(46, w * 0.045);
    const padTop = mobile ? 32 : 36;
    const padBottom = mobile ? 30 : 36;
    const availW = Math.max(80, w - padX * 2);
    const availH = Math.max(80, h - padTop - padBottom);
    const map = game.state.map;
    const tile = Math.max(16, Math.floor(Math.min(availW / map.width, availH / map.height)));
    const boardW = tile * map.width;
    const boardH = tile * map.height;
    const ox = Math.round((w - boardW) / 2);
    const oy = Math.round(padTop + (availH - boardH) / 2);
    layout = { tile, ox, oy, boardW, boardH, mobile };
  }

  function buildVignette() {
    const g = ctx.createRadialGradient(w / 2, h * 0.46, Math.min(w, h) * 0.18, w / 2, h * 0.5, Math.max(w, h) * 0.78);
    g.addColorStop(0, 'rgba(0,0,0,0)');
    g.addColorStop(0.65, 'rgba(0,0,0,0.18)');
    g.addColorStop(1, 'rgba(0,0,0,0.62)');
    vignette = g;
  }

  function buildSnow() {
    const count = reducedMotion ? 40 : (w < 700 ? 46 : 78);
    flakes = Array.from({ length: count }, () => ({
      x: Math.random() * w,
      y: Math.random() * h,
      r: 0.6 + Math.random() * 1.5,
      v: 7 + Math.random() * 16,
      p: Math.random() * Math.PI * 2,
      a: 0.08 + Math.random() * 0.22,
    }));
  }

  function buildMapCache() {
    if (!game) { mapCache = null; return; }
    const { tile, boardW, boardH } = layout;
    if (boardW <= 0 || boardH <= 0) { mapCache = null; return; }
    const c = document.createElement('canvas');
    c.width = Math.max(1, Math.round(boardW * dpr));
    c.height = Math.max(1, Math.round(boardH * dpr));
    const g = c.getContext('2d');
    g.setTransform(dpr, 0, 0, dpr, 0, 0);
    g.fillStyle = C.board;
    g.fillRect(0, 0, boardW, boardH);
    const map = game.state.map;
    for (let y = 0; y < map.height; y++) {
      for (let x = 0; x < map.width; x++) {
        drawTile(g, map.tiles[y][x], x * tile, y * tile, tile, x, y);
      }
    }
    g.strokeStyle = 'rgba(170,215,235,0.055)';
    g.lineWidth = 1;
    for (let x = 0; x <= map.width; x++) {
      g.beginPath();
      g.moveTo(Math.round(x * tile) + 0.5, 0);
      g.lineTo(Math.round(x * tile) + 0.5, boardH);
      g.stroke();
    }
    for (let y = 0; y <= map.height; y++) {
      g.beginPath();
      g.moveTo(0, Math.round(y * tile) + 0.5);
      g.lineTo(boardW, Math.round(y * tile) + 0.5);
      g.stroke();
    }
    g.strokeStyle = 'rgba(127,216,232,0.3)';
    g.lineWidth = 1;
    g.strokeRect(0.5, 0.5, boardW - 1, boardH - 1);
    g.strokeStyle = 'rgba(127,216,232,0.7)';
    g.lineWidth = 1.5;
    const b = Math.min(12, tile * 0.4);
    const corners = [[0, 0, 1, 1], [boardW, 0, -1, 1], [0, boardH, 1, -1], [boardW, boardH, -1, -1]];
    for (const [x, y, sx, sy] of corners) {
      g.beginPath();
      g.moveTo(x + sx * b, y);
      g.lineTo(x, y);
      g.lineTo(x, y + sy * b);
      g.stroke();
    }
    mapCache = c;
  }

  function drawTile(g, id, x, y, t, gx, gy) {
    const seed = hash2(gx, gy);
    if (id === 'wall') {
      g.fillStyle = C.wallSide;
      g.fillRect(x, y, t, t);
      g.fillStyle = C.wall;
      g.fillRect(x + 1, y + 1, t - 2, t - 2);
      g.fillStyle = C.wallTop;
      g.fillRect(x + 2, y + 2, t - 4, Math.max(2, t * 0.09));
      g.fillStyle = 'rgba(255,255,255,0.06)';
      g.fillRect(x + 2, y + 2, t - 4, 1);
      g.fillStyle = 'rgba(0,0,0,0.22)';
      g.fillRect(x + 2, y + t - 4, t - 4, 2);
      return;
    }
    if (id === 'ice') {
      g.fillStyle = C.ice;
      g.fillRect(x, y, t, t);
      g.strokeStyle = C.iceLine;
      g.lineWidth = 1;
      g.beginPath();
      g.moveTo(x + t * (0.15 + seed * 0.2), y + t * 0.2);
      g.lineTo(x + t * (0.55 + seed * 0.2), y + t * 0.8);
      g.moveTo(x + t * 0.7, y + t * 0.1);
      g.lineTo(x + t * 0.45, y + t * 0.55);
      g.stroke();
      g.fillStyle = 'rgba(220,245,255,0.08)';
      g.fillRect(x + t * 0.2, y + t * 0.15, t * 0.25, t * 0.08);
      return;
    }
    if (id === 'crate') {
      g.fillStyle = C.floorB;
      g.fillRect(x, y, t, t);
      const inset = Math.max(2, t * 0.12);
      g.fillStyle = C.crate;
      rr(g, x + inset, y + inset, t - inset * 2, t - inset * 2, Math.max(1, t * 0.06));
      g.fill();
      g.strokeStyle = C.crateTop;
      g.lineWidth = Math.max(1, t * 0.035);
      g.stroke();
      g.strokeStyle = C.crateLine;
      g.lineWidth = Math.max(1, t * 0.035);
      g.beginPath();
      g.moveTo(x + inset + 2, y + inset + 2);
      g.lineTo(x + t - inset - 2, y + t - inset - 2);
      g.moveTo(x + t - inset - 2, y + inset + 2);
      g.lineTo(x + inset + 2, y + t - inset - 2);
      g.stroke();
      g.fillStyle = 'rgba(255,255,255,0.10)';
      g.fillRect(x + inset + 2, y + inset + 2, t - inset * 2 - 4, 1);
      return;
    }
    if (id === 'terminal') {
      g.fillStyle = C.terminal;
      g.fillRect(x, y, t, t);
      g.strokeStyle = 'rgba(127,216,232,0.55)';
      g.lineWidth = Math.max(1, t * 0.04);
      g.beginPath();
      g.arc(x + t / 2, y + t / 2, t * 0.27, 0, Math.PI * 2);
      g.stroke();
      g.fillStyle = 'rgba(127,216,232,0.18)';
      g.beginPath();
      g.arc(x + t / 2, y + t / 2, t * 0.18, 0, Math.PI * 2);
      g.fill();
      g.fillStyle = C.cyan;
      g.beginPath();
      g.arc(x + t / 2, y + t / 2, Math.max(1.5, t * 0.045), 0, Math.PI * 2);
      g.fill();
      g.strokeStyle = 'rgba(127,216,232,0.35)';
      g.lineWidth = 1;
      for (let i = 0; i < 4; i++) {
        const a = i * Math.PI / 2;
        g.beginPath();
        g.moveTo(x + t / 2 + Math.cos(a) * t * 0.33, y + t / 2 + Math.sin(a) * t * 0.33);
        g.lineTo(x + t / 2 + Math.cos(a) * t * 0.42, y + t / 2 + Math.sin(a) * t * 0.42);
        g.stroke();
      }
      return;
    }
    // Boden
    g.fillStyle = (gx + gy) % 2 ? C.floorA : C.floorB;
    g.fillRect(x, y, t, t);
    g.fillStyle = 'rgba(255,255,255,0.025)';
    const n = 2 + Math.floor(seed * 3);
    for (let i = 0; i < n; i++) {
      const sx = x + 3 + hash2(gx * 7 + i, gy * 11 + 2) * (t - 6);
      const sy = y + 3 + hash2(gx * 13 + 4, gy * 5 + i) * (t - 6);
      g.fillRect(sx, sy, Math.max(1, t * 0.035), Math.max(1, t * 0.02));
    }
    if (seed > 0.82) {
      g.strokeStyle = 'rgba(0,0,0,0.18)';
      g.lineWidth = 1;
      g.beginPath();
      g.moveTo(x + t * 0.2, y + t * 0.7);
      g.lineTo(x + t * 0.45, y + t * 0.62);
      g.lineTo(x + t * 0.55, y + t * 0.75);
      g.stroke();
    }
    if (id === 'spawn') {
      g.strokeStyle = 'rgba(226,91,79,0.55)';
      g.lineWidth = Math.max(1.5, t * 0.05);
      g.beginPath();
      g.moveTo(x + t * 0.28, y + t * 0.32);
      g.lineTo(x + t * 0.5, y + t * 0.52);
      g.lineTo(x + t * 0.72, y + t * 0.32);
      g.moveTo(x + t * 0.28, y + t * 0.52);
      g.lineTo(x + t * 0.5, y + t * 0.72);
      g.lineTo(x + t * 0.72, y + t * 0.52);
      g.stroke();
    }
  }

  function cellCenter(x, y) {
    return {
      x: layout.ox + (x + 0.5) * layout.tile,
      y: layout.oy + (y + 0.5) * layout.tile,
    };
  }

  function pointerToCell(clientX, clientY) {
    if (!game) return null;
    const rect = canvas.getBoundingClientRect();
    const px = clientX - rect.left - layout.ox;
    const py = clientY - rect.top - layout.oy;
    if (px < 0 || py < 0) return null;
    const x = Math.floor(px / layout.tile);
    const y = Math.floor(py / layout.tile);
    if (x < 0 || y < 0 || x >= game.state.map.width || y >= game.state.map.height) return null;
    return { x, y };
  }

  function drawCoordinates() {
    if (layout.tile < 30) return;
    const { ox, oy, tile } = layout;
    const map = game.state.map;
    ctx.save();
    ctx.font = '500 9px "IBM Plex Mono", monospace';
    ctx.fillStyle = 'rgba(142,164,180,0.65)';
    ctx.textAlign = 'center';
    ctx.textBaseline = 'bottom';
    for (let x = 0; x < map.width; x++) {
      ctx.fillText(String.fromCharCode(65 + x), ox + (x + 0.5) * tile, oy - 5);
    }
    ctx.textAlign = 'right';
    ctx.textBaseline = 'middle';
    for (let y = 0; y < map.height; y++) {
      ctx.fillText(String(y + 1), ox - 6, oy + (y + 0.5) * tile);
    }
    ctx.restore();
  }

  function drawGame() {
    const { ox, oy, boardW, boardH, tile } = layout;
    ctx.save();
    if (shake > 0.2 && !reducedMotion) {
      ctx.translate(Math.sin(time * 0.07) * shake, Math.cos(time * 0.09) * shake * 0.6);
    }
    if (mapCache) ctx.drawImage(mapCache, ox, oy, boardW, boardH);
    drawCoordinates();

    const selected = game.selectedUnit();
    const reach = game.reachable;

    if (selected && game.phase === 'player' && selected.ap > 0) {
      drawRange(reach, selected);
      const path = game.pathForHover();
      if (path) drawPath(path, selected);
    }

    // Angriffs- und Sonderziele
    for (const [id] of game.attackPreviews) {
      const u = game.state.units.find((v) => v.id === id);
      if (u?.alive) drawBrackets(u.x, u.y, C.red, id === game.targetId ? 0.95 : 0.42);
    }
    for (const id of game.specialTargets) {
      const u = game.state.units.find((v) => v.id === id);
      if (u?.alive && !game.attackPreviews.has(id)) drawBrackets(u.x, u.y, C.amber, 0.55);
    }

    // Zielvorschau
    const target = game.targetUnit();
    if (selected && target && game.targetId) {
      const preview = game.attackPreviews.get(target.id);
      if (preview) drawAttackPreview(selected, target, preview);
    }

    // Feld unter dem Finger
    if (game.hover) {
      const { x, y } = game.hover;
      const t = layout.tile;
      ctx.strokeStyle = 'rgba(232,239,244,0.55)';
      ctx.lineWidth = 1;
      ctx.strokeRect(ox + x * t + 0.5, oy + y * t + 0.5, t - 1, t - 1);
    }

    // Datenkern pulsieren
    if (game.state.objective.type === 'hold') {
      const p = 0.5 + 0.5 * Math.sin(time * 0.003);
      const c = cellCenter(game.state.objective.tile.x, game.state.objective.tile.y);
      ctx.strokeStyle = `rgba(127,216,232,${0.25 + p * 0.3})`;
      ctx.lineWidth = 1.5;
      ctx.beginPath();
      ctx.arc(c.x, c.y, tile * (0.34 + p * 0.05), 0, Math.PI * 2);
      ctx.stroke();
    }

    // Einheiten nach Tiefe sortiert
    const units = game.state.units.filter((u) => u.alive).sort((a, b) => a.y - b.y || a.x - b.x);
    for (const u of units) drawUnit(u, selected, target);

    drawEffects();
    ctx.restore();
  }

  function drawRange(nodes, selected) {
    const set = new Set(nodes.keys());
    const t = layout.tile;
    for (const node of nodes.values()) {
      if (node.cost === 0) continue;
      const x = layout.ox + node.x * t;
      const y = layout.oy + node.y * t;
      ctx.fillStyle = 'rgba(127,216,232,0.09)';
      ctx.fillRect(x + 1, y + 1, t - 2, t - 2);
    }
    ctx.strokeStyle = 'rgba(127,216,232,0.38)';
    ctx.lineWidth = 1.5;
    ctx.beginPath();
    for (const node of nodes.values()) {
      if (node.cost === 0) continue;
      const x = layout.ox + node.x * t;
      const y = layout.oy + node.y * t;
      if (!set.has((node.x + 1) + ',' + node.y)) { ctx.moveTo(x + t, y); ctx.lineTo(x + t, y + t); }
      if (!set.has((node.x - 1) + ',' + node.y)) { ctx.moveTo(x, y); ctx.lineTo(x, y + t); }
      if (!set.has(node.x + ',' + (node.y + 1))) { ctx.moveTo(x, y + t); ctx.lineTo(x + t, y + t); }
      if (!set.has(node.x + ',' + (node.y - 1))) { ctx.moveTo(x, y); ctx.lineTo(x + t, y); }
    }
    ctx.stroke();
    // Startfeld bleibt sichtbar
    const c = cellCenter(selected.x, selected.y);
    ctx.strokeStyle = 'rgba(127,216,232,0.5)';
    ctx.beginPath();
    ctx.arc(c.x, c.y, t * 0.34, 0, Math.PI * 2);
    ctx.stroke();
  }

  function drawPath(path, selected) {
    const t = layout.tile;
    ctx.save();
    ctx.strokeStyle = 'rgba(240,181,74,0.85)';
    ctx.fillStyle = 'rgba(240,181,74,0.85)';
    ctx.lineWidth = 1.5;
    ctx.setLineDash([3, 4]);
    ctx.beginPath();
    for (let i = 1; i < path.length; i++) {
      const c = cellCenter(path[i].x, path[i].y);
      if (i === 1) ctx.moveTo(c.x, c.y);
      else ctx.lineTo(c.x, c.y);
    }
    ctx.stroke();
    ctx.setLineDash([]);
    for (let i = 1; i < path.length; i++) {
      const c = cellCenter(path[i].x, path[i].y);
      ctx.beginPath();
      ctx.arc(c.x, c.y, Math.max(1.5, t * 0.055), 0, Math.PI * 2);
      ctx.fill();
    }
    const end = path[path.length - 1];
    const c = cellCenter(end.x, end.y);
    ctx.strokeStyle = C.amber;
    ctx.lineWidth = 2;
    ctx.beginPath();
    ctx.arc(c.x, c.y, t * 0.24, 0, Math.PI * 2);
    ctx.stroke();
    ctx.restore();
  }

  function drawBrackets(gx, gy, color, alpha) {
    const t = layout.tile;
    const x = layout.ox + gx * t;
    const y = layout.oy + gy * t;
    const b = Math.max(4, t * 0.18);
    ctx.save();
    ctx.globalAlpha = alpha;
    ctx.strokeStyle = color;
    ctx.lineWidth = Math.max(1.5, t * 0.045);
    ctx.beginPath();
    ctx.moveTo(x + 2, y + b); ctx.lineTo(x + 2, y + 2); ctx.lineTo(x + b, y + 2);
    ctx.moveTo(x + t - b, y + 2); ctx.lineTo(x + t - 2, y + 2); ctx.lineTo(x + t - 2, y + b);
    ctx.moveTo(x + 2, y + t - b); ctx.lineTo(x + 2, y + t - 2); ctx.lineTo(x + b, y + t - 2);
    ctx.moveTo(x + t - b, y + t - 2); ctx.lineTo(x + t - 2, y + t - 2); ctx.lineTo(x + t - 2, y + t - b);
    ctx.stroke();
    ctx.restore();
  }

  function drawAttackPreview(attacker, target, preview) {
    const a = cellCenter(attacker.x, attacker.y);
    const b = cellCenter(target.x, target.y);
    const t = layout.tile;
    ctx.save();
    ctx.strokeStyle = 'rgba(226,91,79,0.55)';
    ctx.lineWidth = 1.5;
    ctx.setLineDash([4, 5]);
    ctx.beginPath();
    ctx.moveTo(a.x, a.y);
    ctx.lineTo(b.x, b.y);
    ctx.stroke();
    ctx.setLineDash([]);
    drawBrackets(target.x, target.y, C.red, 1);

    const pct = Math.round(preview.chance * 100);
    const label = preview.lethal ? tr('canvas.lethal', { pct }) : tr('canvas.damage', { pct, dmg: preview.damage });
    ctx.font = '600 10px "IBM Plex Mono", monospace';
    const tw = ctx.measureText(label).width;
    const bw = tw + 12;
    const bh = 20;
    let lx = b.x - bw / 2;
    let ly = layout.oy + target.y * t - bh - 8;
    if (ly < layout.oy) ly = layout.oy + (target.y + 1) * t + 8;
    lx = Math.max(layout.ox, Math.min(layout.ox + layout.boardW - bw, lx));
    ctx.fillStyle = 'rgba(7,11,16,0.92)';
    rr(ctx, lx, ly, bw, bh, 3);
    ctx.fill();
    ctx.strokeStyle = preview.lethal ? C.amber : 'rgba(226,91,79,0.7)';
    ctx.lineWidth = 1;
    ctx.stroke();
    ctx.fillStyle = preview.lethal ? C.amber : C.ink;
    ctx.textAlign = 'center';
    ctx.textBaseline = 'middle';
    ctx.fillText(label, lx + bw / 2, ly + bh / 2 + 0.5);
    ctx.restore();
  }

  function drawUnit(u, selected, target) {
    const t = layout.tile;
    const c = cellCenter(u.x, u.y);
    const boss = u.type === 'boss';
    const r = t * (boss ? 0.34 : 0.29);
    const col = u.side === 'player' ? PLAYER : boss ? BOSS : ENEMY;
    const isSel = selected && selected.id === u.id;
    const isTarget = target && target.id === u.id;
    const hovered = game.hover && game.hover.x === u.x && game.hover.y === u.y;

    ctx.save();
    // Schatten
    ctx.fillStyle = 'rgba(0,0,0,0.38)';
    ctx.beginPath();
    ctx.ellipse(c.x, c.y + r * 0.82, r * 0.82, r * 0.28, 0, 0, Math.PI * 2);
    ctx.fill();

    // Auswahlring
    if (isSel) {
      ctx.strokeStyle = 'rgba(127,216,232,0.9)';
      ctx.lineWidth = 1.5;
      ctx.setLineDash([4, 4]);
      ctx.lineDashOffset = reducedMotion ? 0 : -time * 0.02;
      ctx.beginPath();
      ctx.arc(c.x, c.y, r + 5, 0, Math.PI * 2);
      ctx.stroke();
      ctx.setLineDash([]);
    }
    if (isTarget) {
      ctx.strokeStyle = 'rgba(226,91,79,0.9)';
      ctx.lineWidth = 2;
      ctx.beginPath();
      ctx.arc(c.x, c.y, r + 4, 0, Math.PI * 2);
      ctx.stroke();
    }
    if (hovered) {
      ctx.strokeStyle = 'rgba(232,239,244,0.55)';
      ctx.lineWidth = 1;
      ctx.beginPath();
      ctx.arc(c.x, c.y, r + 2, 0, Math.PI * 2);
      ctx.stroke();
    }

    // Basis
    ctx.fillStyle = col.fill;
    ctx.strokeStyle = col.stroke;
    ctx.lineWidth = Math.max(1.5, t * 0.045);
    ctx.beginPath();
    ctx.arc(c.x, c.y, r, 0, Math.PI * 2);
    ctx.fill();
    ctx.stroke();

    // Glyphe
    drawGlyph(u, c, r * 0.52, col.glyph);

    // TP-Leiste
    const bw = Math.max(16, t * 0.62);
    const bh = Math.max(3, t * 0.065);
    const bx = c.x - bw / 2;
    const by = c.y + r + Math.max(4, t * 0.08);
    ctx.fillStyle = 'rgba(0,0,0,0.55)';
    ctx.fillRect(bx - 1, by - 1, bw + 2, bh + 2);
    const ratio = u.hp / u.maxHp;
    ctx.fillStyle = ratio > 0.6 ? C.green : ratio > 0.3 ? C.amber : C.red;
    ctx.fillRect(bx, by, bw * ratio, bh);

    // Aktionen
    if (isSel && u.side === 'player') {
      for (let i = 0; i < u.maxAp; i++) {
        ctx.fillStyle = i < u.ap ? C.cyan : 'rgba(127,216,232,0.18)';
        ctx.fillRect(c.x - 7 + i * 8, c.y - r - 9, 5, 3);
      }
    }

    // Zustände
    let sx = c.x + r * 0.72;
    const sy = c.y - r * 0.72;
    if (u.overwatch) { drawStatus(sx, sy, 'eye'); sx += 9; }
    if (u.hunkered) { drawStatus(sx, sy, 'shield'); sx += 9; }
    if (u.markedUntil > game.state.round) { drawStatus(sx, sy, 'mark'); sx += 9; }
    if (u.stunned) drawStatus(sx, sy, 'stun');

    // Name
    if (isSel || hovered) {
      const label = u.label;
      ctx.font = '600 8px "IBM Plex Mono", monospace';
      const tw = ctx.measureText(label).width;
      ctx.fillStyle = 'rgba(7,11,16,0.8)';
      ctx.fillRect(c.x - tw / 2 - 3, by + bh + 2, tw + 6, 11);
      ctx.fillStyle = u.side === 'player' ? C.cyan : C.red;
      ctx.textAlign = 'center';
      ctx.textBaseline = 'middle';
      ctx.fillText(label, c.x, by + bh + 7.5);
    }
    ctx.restore();
  }

  function drawGlyph(u, c, r, color) {
    ctx.save();
    ctx.strokeStyle = color;
    ctx.fillStyle = color;
    ctx.lineWidth = Math.max(1.5, r * 0.22);
    ctx.beginPath();
    if (u.glyph === 'triangle') {
      ctx.moveTo(c.x, c.y - r);
      ctx.lineTo(c.x + r * 0.9, c.y + r * 0.7);
      ctx.lineTo(c.x - r * 0.9, c.y + r * 0.7);
      ctx.closePath();
      ctx.stroke();
    } else if (u.glyph === 'square') {
      ctx.strokeRect(c.x - r * 0.72, c.y - r * 0.72, r * 1.44, r * 1.44);
      ctx.beginPath();
      ctx.arc(c.x, c.y, r * 0.22, 0, Math.PI * 2);
      ctx.fill();
    } else if (u.glyph === 'diamond') {
      ctx.moveTo(c.x, c.y - r);
      ctx.lineTo(c.x + r, c.y);
      ctx.lineTo(c.x, c.y + r);
      ctx.lineTo(c.x - r, c.y);
      ctx.closePath();
      ctx.stroke();
    } else if (u.glyph === 'chevron') {
      ctx.moveTo(c.x - r, c.y - r * 0.55);
      ctx.lineTo(c.x, c.y + r * 0.35);
      ctx.lineTo(c.x + r, c.y - r * 0.55);
      ctx.stroke();
      ctx.beginPath();
      ctx.moveTo(c.x - r * 0.65, c.y + r * 0.15);
      ctx.lineTo(c.x, c.y + r * 0.85);
      ctx.lineTo(c.x + r * 0.65, c.y + r * 0.15);
      ctx.stroke();
    } else if (u.glyph === 'circle') {
      ctx.arc(c.x, c.y, r * 0.8, 0, Math.PI * 2);
      ctx.stroke();
      ctx.beginPath();
      ctx.arc(c.x, c.y, r * 0.2, 0, Math.PI * 2);
      ctx.fill();
    } else if (u.glyph === 'hex') {
      for (let i = 0; i < 6; i++) {
        const a = Math.PI / 6 + i * Math.PI / 3;
        const px = c.x + Math.cos(a) * r;
        const py = c.y + Math.sin(a) * r;
        if (i === 0) ctx.moveTo(px, py); else ctx.lineTo(px, py);
      }
      ctx.closePath();
      ctx.stroke();
    } else if (u.glyph === 'oct') {
      for (let i = 0; i < 8; i++) {
        const a = Math.PI / 8 + i * Math.PI / 4;
        const px = c.x + Math.cos(a) * r;
        const py = c.y + Math.sin(a) * r;
        if (i === 0) ctx.moveTo(px, py); else ctx.lineTo(px, py);
      }
      ctx.closePath();
      ctx.stroke();
      ctx.beginPath();
      ctx.arc(c.x, c.y, r * 0.2, 0, Math.PI * 2);
      ctx.fill();
    }
    ctx.restore();
  }

  function drawStatus(x, y, kind) {
    ctx.save();
    ctx.fillStyle = 'rgba(7,11,16,0.9)';
    ctx.strokeStyle = 'rgba(232,239,244,0.25)';
    ctx.lineWidth = 0.75;
    ctx.beginPath();
    ctx.arc(x, y, 5.2, 0, Math.PI * 2);
    ctx.fill();
    ctx.stroke();
    ctx.strokeStyle = kind === 'mark' ? C.red : kind === 'stun' ? C.amber : C.cyan;
    ctx.fillStyle = ctx.strokeStyle;
    ctx.lineWidth = 1;
    if (kind === 'eye') {
      ctx.beginPath();
      ctx.ellipse(x, y, 3, 1.7, 0, 0, Math.PI * 2);
      ctx.stroke();
      ctx.beginPath();
      ctx.arc(x, y, 0.8, 0, Math.PI * 2);
      ctx.fill();
    } else if (kind === 'shield') {
      ctx.beginPath();
      ctx.moveTo(x, y - 3);
      ctx.lineTo(x + 2.5, y - 1.8);
      ctx.lineTo(x + 2, y + 1.5);
      ctx.lineTo(x, y + 3);
      ctx.lineTo(x - 2, y + 1.5);
      ctx.lineTo(x - 2.5, y - 1.8);
      ctx.closePath();
      ctx.stroke();
    } else if (kind === 'mark') {
      ctx.beginPath();
      ctx.arc(x, y, 2.5, 0, Math.PI * 2);
      ctx.stroke();
      ctx.beginPath();
      ctx.moveTo(x - 3.5, y); ctx.lineTo(x - 1.5, y);
      ctx.moveTo(x + 1.5, y); ctx.lineTo(x + 3.5, y);
      ctx.moveTo(x, y - 3.5); ctx.lineTo(x, y - 1.5);
      ctx.moveTo(x, y + 1.5); ctx.lineTo(x, y + 3.5);
      ctx.stroke();
    } else if (kind === 'stun') {
      ctx.beginPath();
      ctx.moveTo(x + 1, y - 3.5);
      ctx.lineTo(x - 1.5, y + 0.2);
      ctx.lineTo(x + 0.3, y + 0.2);
      ctx.lineTo(x - 1, y + 3.5);
      ctx.lineTo(x + 2, y - 0.2);
      ctx.lineTo(x + 0.2, y - 0.2);
      ctx.closePath();
      ctx.fill();
    }
    ctx.restore();
  }

  function addEffect(fx) {
    const durations = { shot: 420, special: 620, spawn: 520, death: 620, step: 300, text: 900 };
    effects.push({ ...fx, t0: performance.now(), dur: fx.dur ?? durations[fx.kind] ?? 400 });
    if (fx.kind === 'shot') shake = Math.max(shake, fx.side === 'enemy' ? 3.5 : 2.2);
    if ((fx.specialKind ?? fx.kind) === 'emp') shake = Math.max(shake, 4);
  }

  function drawEffects() {
    const now = performance.now();
    effects = effects.filter((e) => now - e.t0 < e.dur);
    for (const e of effects) {
      const p = Math.max(0, Math.min(1, (now - e.t0) / e.dur));
      const a = 1 - p;
      if (e.kind === 'shot') drawShot(e, p, a);
      else if (e.kind === 'special' || e.kind === 'emp' || e.kind === 'mark') drawSpecial(e, p, a);
      else if (e.kind === 'spawn') drawRing(e.x, e.y, p, C.red, 0.8);
      else if (e.kind === 'death') drawDeath(e, p, a);
      else if (e.kind === 'step') drawStep(e, p, a);
    }
  }

  function drawShot(e, p, a) {
    const from = cellCenter(e.from.x, e.from.y);
    const to = cellCenter(e.to.x, e.to.y);
    ctx.save();
    ctx.globalAlpha = a;
    ctx.strokeStyle = e.side === 'player' ? 'rgba(190,245,255,0.95)' : 'rgba(255,170,150,0.95)';
    ctx.lineWidth = 2;
    ctx.beginPath();
    ctx.moveTo(from.x, from.y);
    ctx.lineTo(to.x, to.y);
    ctx.stroke();
    // Muendungsfeuer
    ctx.fillStyle = e.side === 'player' ? C.cyan : C.red;
    ctx.beginPath();
    ctx.arc(from.x, from.y, 3 + 5 * (1 - p), 0, Math.PI * 2);
    ctx.fill();
    if (e.hit) {
      ctx.strokeStyle = 'rgba(255,255,255,0.9)';
      ctx.lineWidth = 1.5;
      ctx.beginPath();
      ctx.arc(to.x, to.y, 5 + 12 * p, 0, Math.PI * 2);
      ctx.stroke();
      if (e.damage) drawFloat(to.x, to.y - 12, `-${e.damage}`, C.amber, a);
    } else {
      drawFloat(to.x, to.y - 12, tr('canvas.miss'), C.muted, a * 0.9);
    }
    if (e.killed) drawDeath({ x: e.to.x, y: e.to.y }, p, a);
    ctx.restore();
  }

  function drawSpecial(e, p, a) {
    const c = cellCenter(e.to.x, e.to.y);
    ctx.save();
    ctx.globalAlpha = a;
    if (e.kind === 'emp' || e.specialKind === 'emp') {
      ctx.strokeStyle = C.amber;
      ctx.lineWidth = 2;
      for (let i = 0; i < 3; i++) {
        ctx.beginPath();
        ctx.arc(c.x, c.y, 6 + i * 10 + p * 20, 0, Math.PI * 2);
        ctx.stroke();
      }
      if (e.damage) drawFloat(c.x, c.y - 12, `-${e.damage}`, C.amber, a);
    } else {
      ctx.strokeStyle = C.cyan;
      ctx.lineWidth = 1.5;
      const r = 12 + p * 8;
      for (let i = 0; i < 4; i++) {
        const ang = i * Math.PI / 2 + p * 0.6;
        const x = c.x + Math.cos(ang) * r;
        const y = c.y + Math.sin(ang) * r;
        ctx.beginPath();
        ctx.arc(x, y, 4, 0, Math.PI * 2);
        ctx.stroke();
      }
      drawFloat(c.x, c.y - 14, tr('canvas.marked'), C.cyan, a);
    }
    ctx.restore();
  }

  function drawRing(gx, gy, p, color, alpha) {
    const c = cellCenter(gx, gy);
    ctx.save();
    ctx.globalAlpha = (1 - p) * alpha;
    ctx.strokeStyle = color;
    ctx.lineWidth = 2;
    ctx.beginPath();
    ctx.arc(c.x, c.y, 8 + p * 26, 0, Math.PI * 2);
    ctx.stroke();
    ctx.restore();
  }

  function drawDeath(e, p, a) {
    const c = cellCenter(e.x, e.y);
    ctx.save();
    ctx.globalAlpha = a;
    ctx.strokeStyle = 'rgba(226,91,79,0.8)';
    ctx.lineWidth = 2;
    ctx.beginPath();
    ctx.arc(c.x, c.y, 6 + p * 24, 0, Math.PI * 2);
    ctx.stroke();
    ctx.fillStyle = 'rgba(240,181,74,0.8)';
    for (let i = 0; i < 6; i++) {
      const ang = i * Math.PI / 3;
      const d = 6 + p * 22;
      ctx.fillRect(c.x + Math.cos(ang) * d - 1, c.y + Math.sin(ang) * d - 1, 2, 2);
    }
    ctx.restore();
  }

  function drawStep(e, p, a) {
    const c = cellCenter(e.x, e.y);
    ctx.save();
    ctx.globalAlpha = a * 0.4;
    ctx.strokeStyle = C.muted;
    ctx.lineWidth = 1;
    ctx.beginPath();
    ctx.arc(c.x, c.y + 6, 3 + p * 6, 0, Math.PI * 2);
    ctx.stroke();
    ctx.restore();
  }

  function drawFloat(x, y, text, color, alpha) {
    ctx.save();
    ctx.globalAlpha = Math.max(0, alpha);
    ctx.font = '700 11px "IBM Plex Mono", monospace';
    ctx.textAlign = 'center';
    ctx.textBaseline = 'middle';
    ctx.fillStyle = 'rgba(7,11,16,0.7)';
    const tw = ctx.measureText(text).width;
    ctx.fillRect(x - tw / 2 - 3, y - 7, tw + 6, 14);
    ctx.fillStyle = color;
    ctx.fillText(text, x, y);
    ctx.restore();
  }

  function drawAmbient(dt) {
    ambientTime += dt;
    const g = ctx.createLinearGradient(0, 0, w, h);
    g.addColorStop(0, '#030b11');
    g.addColorStop(0.5, '#061822');
    g.addColorStop(1, '#082431');
    ctx.fillStyle = g;
    ctx.fillRect(0, 0, w, h);

    // Aurora-Schleier.
    const aurora = ctx.createLinearGradient(0, h * 0.12, w, h * 0.7);
    aurora.addColorStop(0, 'rgba(56, 199, 229, 0)');
    aurora.addColorStop(0.4, 'rgba(56, 199, 229, 0.055)');
    aurora.addColorStop(0.65, 'rgba(101, 144, 255, 0.045)');
    aurora.addColorStop(1, 'rgba(56, 199, 229, 0)');
    ctx.fillStyle = aurora;
    ctx.fillRect(0, 0, w, h);

    const map = MAPS.hangar;
    const tile = Math.min((w * 0.58) / map.width, (h * 0.72) / map.height);
    const ox = w * 0.47;
    const oy = (h - tile * map.height) / 2;
    ctx.save();
    ctx.globalAlpha = 0.6;
    for (let y = 0; y < map.height; y++) {
      for (let x = 0; x < map.width; x++) {
        const id = map.tiles[y][x];
        const px = ox + x * tile;
        const py = oy + y * tile;
        if (id === 'wall') {
          ctx.fillStyle = 'rgba(54, 88, 106, 0.34)';
          ctx.fillRect(px + 1, py + 1, tile - 2, tile - 2);
        } else if (id === 'crate') {
          ctx.fillStyle = 'rgba(125, 100, 59, 0.25)';
          ctx.fillRect(px + tile * 0.16, py + tile * 0.16, tile * 0.68, tile * 0.68);
        } else {
          ctx.strokeStyle = 'rgba(159, 232, 255, 0.075)';
          ctx.lineWidth = 1;
          ctx.strokeRect(px + 0.5, py + 0.5, tile - 1, tile - 1);
        }
      }
    }
    const dots = [
      [2, 8, C.cyan], [5, 8, C.cyan], [7, 8, C.cyan],
      [5, 4, C.red], [4, 2, C.red], [8, 2, C.red], [8, 6, C.red],
    ];
    for (const [x, y, color] of dots) {
      const px = ox + (x + 0.5) * tile;
      const py = oy + (y + 0.5) * tile;
      ctx.fillStyle = color;
      ctx.globalAlpha = 0.35 + 0.15 * Math.sin(ambientTime * 0.001 + x);
      ctx.beginPath();
      ctx.arc(px, py, Math.max(3, tile * 0.11), 0, Math.PI * 2);
      ctx.fill();
    }
    ctx.restore();

    // Polare Peilung.
    ctx.save();
    ctx.strokeStyle = 'rgba(159, 232, 255, 0.075)';
    ctx.lineWidth = 1;
    const cx = w * 0.74;
    const cy = h * 0.4;
    for (let i = 1; i <= 5; i++) {
      ctx.beginPath();
      ctx.arc(cx, cy, Math.min(w, h) * 0.1 * i, 0, Math.PI * 2);
      ctx.stroke();
    }
    for (let i = 0; i < 8; i++) {
      const angle = (i * Math.PI) / 4 + ambientTime * 0.00004;
      ctx.beginPath();
      ctx.moveTo(cx, cy);
      ctx.lineTo(cx + Math.cos(angle) * Math.min(w, h) * 0.5, cy + Math.sin(angle) * Math.min(w, h) * 0.5);
      ctx.stroke();
    }
    ctx.beginPath();
    ctx.moveTo(cx - Math.min(w, h) * 0.56, cy);
    ctx.lineTo(cx + Math.min(w, h) * 0.56, cy);
    ctx.moveTo(cx, cy - Math.min(w, h) * 0.56);
    ctx.lineTo(cx, cy + Math.min(w, h) * 0.56);
    ctx.stroke();
    ctx.restore();
  }

  function drawSnow(dt) {
    const move = reducedMotion ? 0 : dt;
    for (const f of flakes) {
      if (move) {
        f.y += (f.v * move) / 1000;
        f.x += Math.sin((time + f.p * 1000) * 0.0006) * 0.25;
        if (f.y > h + 4) { f.y = -4; f.x = Math.random() * w; }
        if (f.x > w + 4) f.x = -4;
        if (f.x < -4) f.x = w + 4;
      }
      ctx.fillStyle = `rgba(220,240,250,${f.a})`;
      ctx.beginPath();
      ctx.arc(f.x, f.y, f.r, 0, Math.PI * 2);
      ctx.fill();
    }
  }

  function frame(now) {
    const dt = Math.min(60, Math.max(0, now - last));
    last = now;
    time += dt;
    ctx.clearRect(0, 0, w, h);
    if (game) drawGame();
    else drawAmbient(dt);
    drawSnow(dt);
    if (vignette) {
      ctx.fillStyle = vignette;
      ctx.fillRect(0, 0, w, h);
    }
    if (shake > 0.1) shake *= 0.88;
    else shake = 0;
    requestAnimationFrame(frame);
  }

  function setGame(g) {
    game = g;
    effects = [];
    shake = 0;
    buildLayout();
    buildMapCache();
  }

  function setReducedMotion(value) {
    reducedMotion = Boolean(value);
    buildSnow();
  }

  window.addEventListener('resize', resize);
  if (window.ResizeObserver) {
    const ro = new ResizeObserver(() => resize());
    ro.observe(canvas);
  }

  return {
    resize,
    start() { last = performance.now(); requestAnimationFrame(frame); },
    setGame,
    setReducedMotion,
    effect: addEffect,
    pointerToCell,
    get layout() { return layout; },
    get reducedMotion() { return reducedMotion; },
  };
}
