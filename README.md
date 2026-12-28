# GOLAÇO SOCCER

Browser-based Three.js football game. Play at [golaco.lol](https://golaco.lol).

Player names and ratings are gameplay data, not official licensed likenesses or ratings.

## Local multiplayer

In **Player Settings**, select **2 Players · Co-op** to share a team against the computer or **2 Players · Versus** to play against each other. Choose a controller layout and open Football or Soccer Quick Match. See [multiplayer controls and online development plan](MULTIPLAYER.md).

## Run (dev server)

```bash
npm install
npm run dev
```

Open `http://127.0.0.1:5173`.

On Mac/Windows you can also double-click `Play.command` / `Play.bat` (starts the Vite server).

## Play offline (no server)

Browsers cannot load the TypeScript source entry (`index.html` + `/src/main.ts`) as a local file. Build a static bundle first:

```bash
npm install
npm run build
```

Then open **`dist/index.html`** (double-click or File → Open).  
The build uses relative asset paths (`base: "./"`) and inlines JS/CSS so it works from `file://` and from any static host.

> Keep the whole `dist/` folder together (`index.html` plus `assets/`, `images/`, `audio/`, `data/`).

## GitHub Pages

Production deploys from `main` via GitHub Actions (`.github/workflows/pages.yml`):

1. `npm ci`
2. `npm test`
3. `npm run build`
4. Publish `dist/` to GitHub Pages

Custom domain: **golaco.lol** (`public/CNAME` → copied into `dist/` on build).

## Test

```bash
npm test
```

## Controls

Keyboard:

- `WASD` / arrows — move / aim
- `J` / `K` — quick pass backwards / forwards. Use W or S to favour a side.
- `Space` — short pass (hold for power)
- `Shift+Space` — through ball
- `F` — toggle fullscreen
- `N` — chip / lofted pass or sliding goal celebration
- `X` — hold for power and height, steer across goal with W/S, hold Ctrl at release for a placed finish
- `C` — cross
- `Q` — switch player
- `E` — sprint
- `Ctrl` — close control in possession, jockey / contain in defence
- `R` — burst with longer touches. Release Ctrl and R for normal movement.
- After kick — nudge aim for aftertouch (early window)
- `Esc` — pause

Controller (standard mapping):

- Left stick — move / pass intent
- Right stick — shot aim / aftertouch
- A — pass
- B — shoot
- X — cross
- Y — through pass (hold for more distance)
- L3 — chip
- L1 / LB — quick pass back in possession, switch player in defence
- R1 / RB — quick pass forward in possession, tackle in defence
- R2 / RT — burst with longer touches
- L2 / LT — close control, jockey or placed finish with B. Right stick up aims high in open play by default.
- Start — pause

After 60 seconds without input, autoplay starts. While watching open play, tap J, K or X (L1, R1 or B on a standard gamepad) for a single pass back, pass forward or shot by the current outfield carrier on either team. Movement takes control. A quick pass needs an eligible outlet. Changing ends reverses the attacking direction automatically.

## Supporters

Add optional portraits to [crowd-faces](crowd-faces/README.md) and rebuild. Home Park uses a separate two-tier grandstand, wraparound northern corners and a visiting section in the Barn Park End. Foreground stands are cut away as the camera moves.

## Data

JSON in `public/data/`:

- `players.json` — canonical player database
- `teams.json` — team records
- `teamMemberships.json` — multi-team memberships and optional rating overrides
- `lineups.json` — starting XIs
- `fixtures.json` — next fixture
- `stadiums.json` — venues including Home Park
- `advertising.json` — replaceable perimeter boards
- `stories.json` — future campaign outline only

Optional image pack under `public/assets/` (portraits, crests, kits). See `src/data/AssetPack.ts`.

Edits in the in-game editors save to `localStorage`.

## Repository

- GitHub: [Golacolol/GOLACO](https://github.com/Golacolol/GOLACO)
- Domain: [golaco.lol](https://golaco.lol)

## License

MIT — see [LICENSE](LICENSE).
