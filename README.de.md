[English](README.md) | Deutsch

# FROSTLINIE

Kompaktes 2D-Rundentaktik-Gefecht im Browser. Ein Bergungstrupp, drei Sektoren,
zwei Aktionen pro Runde – und eine Polarstation, die nicht mehr antwortet.

## Starten

```bash
npm run serve
```

Danach `http://localhost:8080/` öffnen. Es sind keine Abhängigkeiten und kein
Build-Schritt für die lokale Entwicklung nötig.

## Prüfen und bauen

```bash
npm test
npm run build
```

`npm run build` erzeugt das statische Paket in `dist/`.

## Cloudflare Pages

**Über Git:**

- Repository mit Cloudflare Pages verbinden.
- Build-Befehl: `npm run build`
- Ausgabeordner: `dist`

**Direkt mit Wrangler:**

```bash
npx wrangler login
npm run deploy
```

Das Projekt heißt in der Konfiguration `frostlinie`.

## Steuerung

- Einheit antippen oder `1`–`3` drücken.
- Blau markierte Felder sind erreichbar.
- Gegner antippen, um ein Ziel zu wählen; erneut antippen oder „Angriff“ bestätigen.
- `Leertaste` beendet den Zug, `Esc` löst die Auswahl.

## Aufbau

- `js/core/` – Karten, Einheiten, Regeln, Zustand, KI
- `js/i18n.js` – englische/deutsche Texte und Sprachumschaltung
- `js/game.js` – Spielfluss
- `js/render.js` – Canvas-Darstellung
- `js/main.js` – Oberfläche und Menüs
- `test/` – Tests für Karten, Regeln und Zustand
