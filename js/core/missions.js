// Einsaetze. Jede Mission ist reine Daten: Karte, Aufstellung, Ziel, Wellen.
import { MAPS } from './maps.js';

export const MISSIONS = [
  {
    id: 'erstkontakt',
    number: '01',
    name: 'Erstkontakt',
    sector: 'Sektor A – Laderampe',
    difficulty: 1,
    map: MAPS.laderampe,
    brief: 'Polaris 9 schweigt seit vierzehn Stunden. Der Bergungstrupp geht durch die Laderampe. Ziel: den Bereich sichern und alle feindlichen Drohnen ausschalten.',
    objective: {
      type: 'eliminate',
      label: 'Alle Drohnen ausschalten',
      short: 'Drohnen:',
    },
    players: [
      { type: 'scout', x: 2, y: 7 },
      { type: 'tech', x: 4, y: 7 },
      { type: 'guard', x: 6, y: 7 },
    ],
    enemies: [
      { type: 'drone', x: 9, y: 1 },
      { type: 'needle', x: 8, y: 3 },
      { type: 'drone', x: 10, y: 5 },
    ],
    seed: 1101,
  },
  {
    id: 'funkstille',
    number: '02',
    name: 'Funkstille',
    sector: 'Sektor C – Verwaltung',
    difficulty: 2,
    map: MAPS.kernraum,
    brief: 'Der Datenkern im Verwaltungstrakt hält die Stationsprotokolle. Halte den Kern drei Runden lang besetzt, während die Drohnen aus den Schächten nachrücken. Der Kern ist der einzige Weg an die Aufzeichnungen.',
    objective: {
      type: 'hold',
      label: 'Datenkern 3 Runden halten',
      short: 'Kern:',
      rounds: 3,
      tile: { x: 5, y: 7 },
    },
    players: [
      { type: 'scout', x: 4, y: 7 },
      { type: 'tech', x: 5, y: 6 },
      { type: 'guard', x: 6, y: 7 },
    ],
    enemies: [
      { type: 'needle', x: 2, y: 2 },
      { type: 'needle', x: 9, y: 2 },
      { type: 'drone', x: 5, y: 2 },
    ],
    waves: {
      startRound: 2,
      endRound: 4,
      spawns: [{ x: 1, y: 1 }, { x: 10, y: 1 }],
      types: ['drone', 'needle', 'drone'],
      cap: 6,
    },
    seed: 2202,
  },
  {
    id: 'aufseher',
    number: '03',
    name: 'Der Aufseher',
    sector: 'Sektor F – Hangar',
    difficulty: 3,
    map: MAPS.hangar,
    brief: 'Der Aufseher steuert den Schwarm aus dem Hangar. Solange er läuft, bleibt die Station verloren. Der Trupp geht mit drei Mann rein. Alle feindlichen Einheiten ausschalten.',
    objective: {
      type: 'eliminate',
      label: 'Aufseher und Eskorte ausschalten',
      short: 'Feinde:',
    },
    players: [
      { type: 'scout', x: 2, y: 8 },
      { type: 'tech', x: 5, y: 8 },
      { type: 'guard', x: 7, y: 8 },
    ],
    enemies: [
      { type: 'boss', x: 5, y: 4 },
      { type: 'needle', x: 4, y: 2 },
      { type: 'drone', x: 8, y: 2 },
      { type: 'brute', x: 8, y: 6 },
    ],
    seed: 3303,
  },
];

export function missionById(id) {
  return MISSIONS.find((m) => m.id === id) ?? null;
}

export function nextMission(id) {
  const i = MISSIONS.findIndex((m) => m.id === id);
  return i >= 0 ? MISSIONS[i + 1] ?? null : null;
}

export const DIFFICULTY = ['', 'Leicht', 'Mittel', 'Schwer'];
