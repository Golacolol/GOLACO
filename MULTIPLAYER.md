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

## Proposed online trial

Start with one private match between two browsers. Keep the existing game on GitHub Pages. Run a separate secure WebSocket service for short-lived rooms. A Worker with one Durable Object per room is one candidate. The user hosting a friendly would run the simulation, so closing or suspending that tab would interrupt play. Keep results out of leagues, records and ranked competitions.

1. **Create and join.** Start with Soccer, whose engine is separate from its match view. Use a short-lived invite and a separate reconnect token. Agree on game build, squad version, teams, kits, match length, mode and assigned seats before both players press Ready. Reject incompatible clients. Use bundled rosters for the trial.
2. **Send controls.** Map the guest's device to a small versioned message carrying a sequence number, stick axes, held actions and button transitions. Authenticate the room and seat, validate ranges and rate, discard duplicate actions, and neutralise stale input. Leave camera, audio and accessibility settings local. The guest cannot set scores or player positions.
3. **Run one match.** Keep the current 60 Hz game loop on the host. Reuse the local P1/P2 routes for co-op and home/away routes for Versus. Send an initial full state and then trial 20 snapshots per second. Include simulation tick, last processed input, ball, players, seat assignments, possession, clock, score and restart state. Give goals, cards and subs unique event numbers. Avoid serialising the scene, meshes or local saves.
4. **Render the guest.** Interpolate between recent states and reconcile input feedback against acknowledgements. Drop obsolete snapshots if sending backs up. Do not run a second independent simulation. Test passes, tackles, keeper dives and stoppages under delay and jitter. Make Football the second integration, since its Match class also updates cameras, stadium and visuals.
5. **Reconnect and finish.** Pause both displays on disconnect, release held actions and allow 30 seconds to reclaim a seat. Restore from a full state. End abandoned rooms without awarding a result. Expire invites and tokens on exit. Require both players to agree to a rematch.

### Trial measurements

Test at 30, 80 and 150 ms round-trip delay with variable jitter, dropped connections and mobile backgrounding. Record input-to-display delay, queue depth, bytes per match and resync time. Verify that one tap produces one kick, both clients agree on every goal and restart, and neither controller changes sides after reconnection.

For capacity planning, an illustrative 1 KiB snapshot at 20 Hz for a 180-second game is about 3.5 MiB from host to relay and another 3.5 MiB from relay to guest, before protocol overhead and control messages. Measure real payloads before choosing a hosting plan. For competitive play, move simulation authority to a headless server and load-test concurrent matches before adding matchmaking.

### Hosting references

- [GitHub Pages hosting model](https://docs.github.com/en/pages/getting-started-with-github-pages/what-is-github-pages)
- [WebSocket browser API](https://developer.mozilla.org/en-US/docs/Web/API/WebSockets_API)
- [Durable Objects WebSockets](https://developers.cloudflare.com/durable-objects/best-practices/websockets/)
