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
| 207 | Open Player Settings → Online · Football & Soccer and choose Soccer. Pick two teams, 3, 5 or 10 minutes and a mode. Create a match and share the 12-character code privately. |
| 208 | Join from a second device using the same service and build. Check the fixture and press Ready on both devices. In Versus, P1 plays home in cyan and P2 plays away in orange. |
| 209 | In Co-op, both play home against the computer. Use the usual single-player controls on each device. Quick Forward targets the other player. Check that colours follow the players through a pass. |
| 210 | Check the same score, clock, half-time switch and shootout on both screens. Each device controls its own camera. |
| 211 | Pause or briefly lose connection. Both players must confirm Ready again. A new friendly needs a new invite. |

## Phases 212–216 · Private eleven-a-side Football

| Phase | Behaviour |
| --- | --- |
| 212 | One Node service handles the game and health checks. The static game can use an optional service URL. |
| 213 | The service runs the existing REAL Football match at gameplay 167–171 without building a stadium, officials or player meshes. |
| 214 | Choose Football · 11 v 11 in the lobby. Versus gives P1 home and P2 away. In Co-op both play for home with Quick Forward available. |
| 215 | Both screens receive the same players, ball, clock, stoppages, cards and score. Each browser follows its own player with its saved camera. |
| 216 | Verify both games with WebSocket checks and scripted fixtures, then test two physical devices on separate networks before wider release. |

This trial uses fixed starting lineups. Substitutions, formation edits and changing captain during a match are unavailable online. A sent-off player retains a slot in the network data and disappears from play. The server uses a pitchside attendant for balls going into the crowd. Normal local and offline play keep their existing presentation and substitution rules.

### Run the trial

Use Node 22.6 or newer and install dependencies with `npm ci`. Run `npm run online` in one terminal and `npm run dev` in another. Open [the lobby](http://localhost:5173/?online=1) in two visible browser windows. Hiding a match tab requests a pause. The development service defaults to `ws://127.0.0.1:8787/online`, which works only on the same machine.

For two devices, host the Node process separately from the static game. Build the service with `npm run online:build`. Run `node online.local/server.mjs` with the installed production dependencies behind a TLS proxy that forwards WebSocket upgrades for `/online`. Set `ONLINE_ORIGINS` to the exact allowed game origins, comma-separated, for example `https://golaco.lol`. The server defaults to loopback. Override `ONLINE_HOST` and `PORT` if required. Use one process for the trial because rooms are held in memory.

Set `VITE_ONLINE_URL` to the trusted public WSS URL when building the game or enter it on both devices. The production game at golaco.lol defaults to `wss://golaco-rooms.onrender.com/online`. Deploy matching game and server builds. Bump the protocol version for incompatible changes. The client also checks roster IDs. No connection opens until Create, Join or an explicit connection test.

### Phases 217–221 · Hosting trial on Render

The free Frankfurt service was provisioned directly from the public repository with automatic deploys off. Use the existing service for manual server updates. Creating another Blueprint would duplicate the server.

To verify both modes, open [the live lobby](https://golaco.lol/?online=1), expand Room service settings and choose Test 11 v 11 Versus and Co-op. The browser opens two WebSockets and uses normal controls. Each match requires 101 matching snapshots with 22 players, the right team assignments, input acknowledgements from both seats and ball movement. The check uses one room at a time. It does not measure two-device rendering or network latency.

### Recreating the service

The repository contains a [Render Blueprint](render.yaml) for one free Node service in Frankfurt. It does not provision anything until an account owner creates the service. It is intended for a small private test. See [WebSocket support](https://render.com/docs/websocket) and [free instance limitations](https://render.com/docs/free).

1. After the client and server changes reach main, create a Blueprint from this repository and review the free instance selection. The build installs dependencies and exercises the bundled service in memory. Automatic redeployment is off so unrelated site updates do not end live games.
2. Check the assigned HTTPS address at `/healthz`. Expect `ok` true and protocol `golaco-216.1`. The allowed game origin is `https://golaco.lol`. Adjust `ONLINE_ORIGINS` if serving a separate preview.
3. On both devices, enter `wss://<assigned-host>/online`. An idle free instance can take about a minute to wake. Initial connections allow 90 seconds. To prefill the address, set the GitHub Actions repository variable `VITE_ONLINE_URL` and rebuild Pages. This address is public.
4. Test each mode on broadband and mobile data, including touches, a pass to P2, a dropped connection, a restart and both periods. Check service CPU, memory and outbound bytes during two overlapping games. Do not increase `ONLINE_ROOMS` without testing.
5. To roll back, remove the production fallback and clear the URL variable, rebuild the site and stop the service after matches finish. A restart drops all rooms. The earlier Soccer-only build uses a different protocol and needs its matching server.

### Synchronisation and limits

The service runs one SoccerEngine or Football Match per room at 60 Hz. Both browsers submit controls and interpolate full snapshots sent at 20 Hz. There is no client prediction. Each input has a sequence number and pause generation. The service clears stale controls after 250 ms and pauses on two seconds of silence. An unexpected disconnect reserves the seat for 30 seconds. The tab retries for up to 25 seconds with a private token that changes on reconnection. Closing or reloading the tab loses the token. Leaving deliberately ends the friendly. Unused invitations expire after five minutes and rooms expire after 30 minutes.

The service defaults to four rooms and 80 connections. The hosting trial limits this further to two rooms. These limits are provisional. Before opening the trial publicly, test concurrent rooms, apply connection limits at the proxy, and measure real device latency, mobile backgrounding, bandwidth and recovery over separate networks. There is no account system, matchmaking, persistent match history or networked match audio.

### Verification

- `npm test -- src/online` checks the lobby, seats, control routing, delayed passes at simulated 30, 80 and 150 ms round trips, stale inputs, score authority, reconnects and match transitions.
- `npm run online:check` builds the Node service and sends WebSocket handshakes and frames through in-memory streams in both modes. This check opens no port. It also verifies the health endpoint and a 404 for the private room list.
- The Football tests compare frames from both seats through full time and render a guest view with a simulated canvas. They do not measure internet latency, GPU output or host capacity.

### Hosting references

- [GitHub Pages hosting model](https://docs.github.com/en/pages/getting-started-with-github-pages/what-is-github-pages)
- [WebSocket browser API](https://developer.mozilla.org/en-US/docs/Web/API/WebSockets_API)

### Testing a provisioned Render service

Run `node scripts/online-check.mjs --live wss://<assigned-host>.onrender.com/online` with the assigned Render hostname. This checks the health response and protocol before creating two short private Football matches in sequence. Two scripted clients send movement and pass inputs. The check compares 101 snapshots in each mode, verifies seat assignments, input acknowledgements and ball movement, then leaves. It prints timing and payload sizes without invite codes or seat tokens. This is a connection check. A full match between physical devices still needs separate verification.

The default `npm run online:check` uses the bundled service in memory and never connects to Render.
