# Stage 3 · Online 3-a-side over Rooms

Backyard Football now uses one human per three-player team. Local practice and the online match share the engine, pitch, score, and clock. The host controls Blue, and the guest controls Red. Both online seats use WASD, Q, and Space. Local practice uses separate layouts for the shared keyboard.

## Implementation

- The owner passphrase, invitation, admission, readiness, and WebRTC transport still use the pinned Backyard Connect `0.1.0-alpha.0` Rooms release. The two browsers exchange versioned hello messages, and the host sends a full state. The host begins ticking after both room seats are ready and the guest acknowledges that state.
- The host owns all six players, ball physics, selection, shooting, scoring, match phase, and time. The guest sends full movement inputs with sequence-tagged switch and shot-release edges. Packet shape, role, sequence, epoch, freshness, and input rate are checked before use. Held guest inputs expire after 300 ms without an accepted update. An edge can be retried after SDK backpressure for up to 150 ms and expires on the host after 60 simulation ticks. A new kickoff or connection epoch rejects old actions.
- Inputs use the SDK's reliable ordered channel at 30 updates per second. The host requests the optional unordered channel for replaceable state snapshots at 20 updates per second and falls back to reliable snapshots at 15 updates per second. Start and resync states and phase changes, including goals and full time, use reliable delivery. Snapshots include the score, phase, and clock, so newer snapshots can recover from a missed position update. The SDK send buffer is capped at 24 KiB.
- The guest interpolates the ball and other footballers between snapshots. It predicts its active footballer's movement and reconciles against the latest host state and acknowledged input sequence. Collisions, charge, player switching, and goals use host results.
- On connection loss, the host freezes the same match and both browsers clear held inputs. A new epoch and full-state exchange restart play after Rooms reconnects and both seats are ready. An interruption lasting 30 seconds ends the match. Leaving the seat or losing the host's in-memory match requires a fresh match.
- At full time, the host publishes the result and a five-second countdown to both players. The next match starts in the same room with reset formations, score, clock, and input state. Protocol version 2 identifies the previous match when starting a new epoch, so delayed packets from the old match cannot change the rematch. A reconnect during the result screen preserves the countdown.
- `src/multiplayer/` contains the versioned wire format, match controller, and Rooms UI integration. `src/game/` contains the shared simulation and match screen. Movement and snapshots go through the WebRTC data channel. The Vercel and Upstash route continues handling Rooms coordination and signaling.

## Verification

| Status | Check | Evidence |
| --- | --- | --- |
| Passed | `pnpm check` | Lint, strict TypeScript, the simulation, protocol and transport tests, and the production build. The asset scan found the online match in the build. The local practice entry remains development-only. |
| Passed | Transport rates on a controlled clock | With 180 ticks over three simulated seconds, the fixture measured 90 reliable input packets and 60 unordered state snapshots. With unordered delivery disabled, the host sent 45 reliable state snapshots in three simulated seconds. These measurements do not characterize hosted bandwidth or latency. |
| Passed | Real two-browser Rooms match on loopback | Chrome and Playwright verified both-ready gating, the guest using Q, WASD, and Space to switch and score, and both browsers showing the same score. The test closed the real reliable WebRTC channel, waited for reconnect and readiness, and verified the preserved score and clock. The host's browser clock was then advanced through full time. Both browsers showed Red winning 1–0, displayed the next-match countdown, and kicked off the next match at 0–0. |
| Passed | Local game and Stage 1 regression | The browser suite also exercised the local 3-a-side match, switching and shot charging, and the existing Rooms invitation, third-seat rejection, messaging, ping, and error flows. |
| Pending | Hosted match and separate-network relay evidence | The browser result used a loopback connection. Vercel and Upstash, cross-network play, and TURN still need a hosted run. |

Stage 4 covers the complete game experience after owner approval.
