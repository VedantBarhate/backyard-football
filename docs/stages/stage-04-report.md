# Stage 4 · Guest rendering and match experience

Backyard Football now buffers the guest's view of the ball and other footballers and eases corrections to the controlled footballer. The lobby, match HUD, and rematch flow provide clearer status and controls. The game still uses the pinned Backyard Connect Rooms `0.1.0-alpha.0` release for connection and transport.

## Guest motion

The previous guest renderer started a fresh interpolation whenever a packet arrived. The active footballer could also switch between a predicted pose and a delayed pose when the pending prediction queue emptied. Both paths could jump even when the host advanced smoothly.

`src/multiplayer/playback.ts` follows the host simulation ticks through a 116 ms snapshot buffer. Playback speeds up or slows down slightly as packets arrive. Its cursor stays monotonic between rebuffer events. If snapshots run out, the guest holds the latest known position. A gap over 500 ms resets the buffer when data returns. The delay applies to the ball and other footballers on the guest screen. The guest's own footballer responds through local prediction, with ordinary server corrections eased over 75 ms. Large corrections, kickoff, goals, and reconnects can reset the presentation. The host still determines scores, collisions, selection, and the clock.

## Player flow

- The lobby identifies each seat and team, explains the next action, marks expired invite links, and lets the host replace them. A new invite can open and sanitize in the guest's current tab. A prefilled invite gives keyboard focus to **Join room**. The test message form is available under **Test messages**.
- Connection path and round-trip time follow the Rooms session into the match HUD. The diagnostics refresh every five seconds while connected and clean up on disconnect or leave.
- The match identifies your team beside the selected player's number, labels kickoff and reconnect states, and presents the five-second rematch countdown next to the result. The pitch retains its aspect ratio on narrow screens. Online play uses the existing desktop keyboard controls.

## Verification

| Status | Check | Evidence |
| --- | --- | --- |
| Passed | `pnpm check` | ESLint, TypeScript, 34 unit tests, and the production build. The new playback tests inject uneven arrivals, a missing snapshot, and a burst. They check monotonic motion, the hold and rebuffer rules, and continuity of the guest player's correction. |
| Passed | `pnpm test:browser --reporter=list` | Six Chrome tests passed using loopback WebRTC. Coverage includes keyboard invite entry, invalid and expired invites, third-seat rejection, guest scoring, real channel interruption and recovery, two automatic rematches, leaving, and rejoining with a fresh invite in the same tab. The test also checks diagnostics and the 390 px pitch layout. |
| Passed | Visual review | Reviewed the guest lobby and live match at 1280 px and match controls, scoreboard, and pitch at 390 px. |
| Pending | Separate-network gameplay | Retest guest feel on the network that showed rough movement. The new playback behavior was exercised with injected timing variation and real loopback Rooms. Cross-network latency, jitter, relay, and browser performance measurements belong to Stage 5 and the hosted release gate. |

Stage 5 covers reliability and performance on real network conditions after owner approval.
