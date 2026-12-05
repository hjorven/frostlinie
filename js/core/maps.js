// Karten als Zeilen. Ein Zeichen pro Feld:
// . Boden   ~ Eis   # Wand   o Kiste   T Datenkern   S Drohnenschacht

export const TILE = {
  floor: { id: 'floor', walk: true, sight: true, cover: 0 },
  ice: { id: 'ice', walk: true, sight: true, cover: 0 },
  wall: { id: 'wall', walk: false, sight: false, cover: 0 },
  crate: { id: 'crate', walk: false, sight: true, cover: 0.3 },
  terminal: { id: 'terminal', walk: true, sight: true, cover: 0.15 },
  spawn: { id: 'spawn', walk: true, sight: true, cover: 0 },
};

const CHARS = {
  '.': 'floor',
  '~': 'ice',
  '#': 'wall',
  'o': 'crate',
  'T': 'terminal',
  'S': 'spawn',
};

export function parseMap(rows, id = 'karte') {
  if (!rows.length) throw new Error('Leere Karte: ' + id);
  const width = rows[0].length;
  rows.forEach((row, y) => {
    if (row.length !== width) throw new Error(`Karte ${id}: Zeile ${y} ist ${row.length} statt ${width} breit`);
    for (const ch of row) if (!CHARS[ch]) throw new Error(`Karte ${id}: unbekanntes Zeichen "${ch}"`);
  });
  return {
    id,
    width,
    height: rows.length,
    rows,
    tiles: rows.map((row) => [...row].map((ch) => CHARS[ch])),
  };
}

export const MAPS = {
  laderampe: parseMap([
    '############',
    '#~........~#',
    '#..o....o..#',
    '#....##....#',
    '#....##....#',
    '#..o....o..#',
    '#..........#',
    '#~........~#',
    '############',
  ], 'laderampe'),

  kernraum: parseMap([
    '############',
    '#S...o....S#',
    '#..........#',
    '#..o.#..o..#',
    '#....#.....#',
    '#..o.#..o..#',
    '#..........#',
    '#....T.....#',
    '############',
  ], 'kernraum'),

  hangar: parseMap([
    '############',
    '#..........#',
    '#..o..##..o#',
    '#....##....#',
    '#..o......o#',
    '#....##....#',
    '#..o..##..o#',
    '#..........#',
    '#..~~..~~..#',
    '############',
  ], 'hangar'),
};
