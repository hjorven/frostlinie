English | [Deutsch](README.de.md)

# FROSTLINIE

Compact 2D turn-based tactics in the browser. One recovery squad, three sectors,
two actions per round – and a polar station that has stopped answering.

The game is in English by default; switch to German under **Settings → Language**.

## Running

```bash
npm run serve
```

Then open `http://localhost:8080/`. No dependencies and no build step are needed
for local development.

## Testing and building

```bash
npm test
npm run build
```

`npm run build` creates the static bundle in `dist/`.

## Cloudflare Pages

**Via Git:**

- Connect the repository to Cloudflare Pages.
- Build command: `npm run build`
- Output directory: `dist`

**Directly with Wrangler:**

```bash
npx wrangler login
npm run deploy
```

The project is called `frostlinie` in the configuration.

## Controls

- Tap a unit or press `1`–`3`.
- Tiles marked blue are reachable.
- Tap an enemy to pick a target; tap it again or press "Attack" to confirm.
- `Space` ends the turn, `Esc` clears the selection.

## Structure

- `js/core/` – maps, units, rules, state, AI
- `js/i18n.js` – English/German texts and language switching
- `js/game.js` – game flow
- `js/render.js` – canvas rendering
- `js/main.js` – interface and menus
- `test/` – tests for maps, rules and state
