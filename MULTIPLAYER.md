# GOLAÇO multiplayer

## Phases 202–206

| Phase | What to check |
| --- | --- |
| 202 | Choose 2 Players · Co-op in Player Settings. The choice persists and leaves solo and Versus available. |
| 203 | Pick Home or Away in Football Quick Match. Both players control the same team. Either can move, switch or challenge independently. |
| 204 | In Soccer Quick Match, two outfielders can combine against the computer. Only the active taker or keeper participates in a penalty duel. |
| 205 | P1 stays cyan and P2 stays orange. Each card opens the right teammate. Check Quick Forward in both directions, substitutions, dismissals and half-time. |
| 206 | Verify local multiplayer regressions and define the online trial below. No online connection is needed for local multiplayer. |

In open play use Quick Forward to pass to the other human. On a shared keyboard use **K** for P1 and **9** for P2. On a standard pad use **RB / R1**. On touch use **Loft** in Football or **Long** in Soccer. Normal passing still selects other teammates. A marked receiver can lose the ball and Football offside still applies. Use the switch control to choose another runner. P1's automatic substitution preference applies to the shared Football team.

## Phases 207–211 · Private online Soccer

The first trial uses seven-a-side Soccer. Eleven-a-side Football stays on gameplay 167–171. Local multiplayer and solo matches still work offline. Online friendlies use the bundled squads, automatic kits, normal difficulty and walls. Results stay outside league tables and records.

| Phase | What to try |
| --- | --- |
| 207 | Open Player Settings → Online Soccer. Pick two teams, 3, 5 or 10 minutes and a mode. Create a match and share the 12-character code privately. |
| 208 | Join from a second device using the same service and build. Check the fixture and press Ready on both devices. In Versus, P1 plays home in cyan and P2 plays away in orange. |
| 209 | In Co-op, both play home against the computer. Use the usual single-player controls on each device. Quick Forward targets the other player. Check that colours follow the players through a pass. |
| 210 | Check the same score, clock, half-time switch and shootout on both screens. Each device controls its own camera. |
| 211 | Pause or briefly lose connection. Both players must confirm Ready again. A new friendly needs a new invite. |

### Run the trial

Use Node 22.6 or newer and install dependencies with `npm ci`. Run `npm run online` in one terminal and `npm run dev` in another. Open [the lobby](http://localhost:5173/?online=1) in two visible browser windows. Hiding a match tab requests a pause. The development service defaults to `ws://127.0.0.1:8787/online`, which works only on the same machine.

For two devices, host the Node process separately from the static game. Build the service with `npm run online:build`. Run `node online.local/server.mjs` with the installed production dependencies behind a TLS proxy that forwards WebSocket upgrades for `/online`. Set `ONLINE_ORIGINS` to the exact allowed game origins, comma-separated, for example `https://golaco.lol`. The server defaults to loopback. Override `ONLINE_HOST` and `PORT` if required. Use one process for the trial because rooms are held in memory.

Set `VITE_ONLINE_URL` to the trusted public WSS URL when building the game or enter it on both devices. No public service is configured by default. Deploy matching game and server builds. Bump the protocol version for incompatible changes. The client also checks roster IDs. No connection opens until Create or Join.

### Synchronisation and limits

The service runs one SoccerEngine per match at 60 Hz. Both browsers submit controls and interpolate full snapshots sent at 20 Hz. There is no client prediction. Each input has a sequence number and pause generation. The service clears stale controls after 250 ms and pauses on two seconds of silence. An unexpected disconnect reserves the seat for 30 seconds. The tab retries for up to 25 seconds with a private token that changes on reconnection. Closing or reloading the tab loses the token. Leaving deliberately ends the friendly. Unused invitations expire after five minutes and rooms expire after 30 minutes.

The initial limits of 32 rooms and 80 connections are safeguards, not measured capacity. Before opening the trial publicly, test concurrent rooms, apply connection limits at the proxy, and measure real device latency, mobile backgrounding, bandwidth and recovery over separate networks. There is no account system, matchmaking, persistent match history or networked match audio.

### Verification

- `npm test -- src/online` checks the lobby, seats, control routing, delayed passes at simulated 30, 80 and 150 ms round trips, stale inputs, score authority, reconnects and match transitions.
- `npm run online:check` builds the Node service and sends WebSocket handshakes and frames through in-memory streams in both modes. This check opens no port.
- Before adding eleven-a-side play, separate Football simulation from rendering and cover substitutions, formations, captain changes, cards, offside and restarts with shared-state tests. Keep gameplay 167–171 as the reference.

### Hosting references

- [GitHub Pages hosting model](https://docs.github.com/en/pages/getting-started-with-github-pages/what-is-github-pages)
- [WebSocket browser API](https://developer.mozilla.org/en-US/docs/Web/API/WebSockets_API)
