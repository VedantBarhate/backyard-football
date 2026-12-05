# Stage 5 · Reliability, performance, and security

The app still uses the pinned Backyard Connect Rooms `0.1.0-alpha.0` release. The stage exercises the app on two real loopback WebRTC peers and measures controlled packet impairment separately. The separate-network and hosted match remain release evidence.

## Recovery and safeguards

- Switching away from the host's game tab publishes a pause to the guest and freezes the score and clock. Returning clears old movement and charge and continues the same match. The frame loop discards long scheduling gaps beyond its catch-up cap.
- Leaving the pitch or browser focus clears held inputs. The guest sends a neutral update immediately when the link is available. The host's 300 ms input expiry covers a missing neutral update. Inputs from before a visibility pause, a reconnect, or a new match do not trigger a later shot or player switch.
- Guest refresh uses the SDK's `resumeGuest` flow. The guest bearer is scoped to the same browser tab in session storage. The live host keeps its match and the two ready players resynchronize within the existing 30-second reconnect window. Intentional leave or SDK room closure clears the saved handle.
- The host's previous room can be closed on refresh using the SDK and its existing owner cookie. The new host page offers a fresh lobby. The gameplay state is in memory and ends if the host runtime is lost. Storage failures leave normal joining available.
- The Rooms client now caps the application payload at 4 KiB and the send buffer at 24 KiB. Protocol regression tests cover invalid and oversized roster shapes, unauthorized game state, stale or duplicate inputs, and wrong epochs. The Rooms origin and owner-authentication tests and the third-seat rejection still run.

## Controlled impairment

`tests/online-match.test.ts` injects packet delivery delays on a 60 Hz simulated clock. Each direction starts at half the listed RTT. Delay varies within the indicated jitter bound. Loss applies to unordered snapshots and uses a deterministic sequence. Reliable messages stay ordered. This exercises the football protocol without modeling SCTP retransmission, radio interference, or actual browser rendering.

| Configured RTT | Jitter | Target snapshot loss | Snapshots dropped / attempted | Peak simulated queue | Guest input to predicted motion |
| --- | --- | --- | --- | --- | --- |
| 50 ms | ±10 ms | 1% | 1 / 195 | 4 packets | 16.7 ms |
| 100 ms | ±20 ms | 2% | 3 / 193 | 5 packets | 16.7 ms |
| 150 ms | ±35 ms | 3% | 5 / 191 | 6 packets | 16.7 ms |

All three profiles settled to the host position after movement stopped and delivered the same final score. The input measurement is the first movement in the guest presentation model. It measures prediction on the simulation clock. The sample is independent of keyboard, compositor, display, and human reaction time.

## Chrome loopback measurement

Windows, Chrome 158.0.8127.38, Playwright 1.65.2, the local Vite development server, and two isolated browser contexts. The sample covers 4.2 seconds of active match on a direct WebRTC path. `requestAnimationFrame` gives the browser frame cadence. Data-channel bytes include SDK frame headers and control messages. Queued bytes are the highest per-channel `bufferedAmount` observed at a send. UDP, SCTP, DTLS, and relay overhead are outside the sample.

| Peer | Frame callbacks/s | Frame interval p95 | Send rate | Data-channel B/s | Peak queued bytes | Latest RTT |
| --- | --- | --- | --- | --- | --- | --- |
| Host | 59.6 | 16.8 ms | 60 simulation ticks/s, 20 snapshots/s | 7,312.6 | 367 | 2.1 ms |
| Guest | 59.7 | 16.8 ms | 30 input packets/s | 3,521 | 118 | 1.7 ms |

The two browsers made four Rooms HTTP requests during the window, all SDK `sync` requests. Gameplay messages traveled over the peer channel. The browser test attaches the measured values as `loopback-peer-metrics`.

## Reproduce and verify

```powershell
pnpm check
$env:BACKYARD_NET_REPORT = '1'
pnpm exec vitest run tests/online-match.test.ts --disableConsoleIntercept
$env:BACKYARD_BROWSER_CHANNEL = 'chrome'
pnpm test:browser -g 'visibility and refresh' --reporter=list
pnpm audit --audit-level moderate
```

`pnpm check` passed lint, TypeScript, 38 unit tests, and the production build. The registry audit returned no known vulnerabilities. The browser build was produced with dummy owner, Redis, signing, and TURN values, and the asset scan found none of those canaries or server-only configuration markers.

All seven tests passed in Chrome 158.0.8127.38, Edge 158.0.4370.61, and Playwright's Firefox 159.0 on Windows. Coverage includes the tab-visibility event, guest refresh and resync, host refresh cleanup, reconnect, two rematches, the seat limit, and invalid and expired invites. The visibility event is injected in the test browser. Guest and host refreshes and the WebRTC data paths are real. The clipboard check uses Chromium permissions. Firefox exercises the same invite flow using the displayed URL.

The focused resource regression passed in all three browser engines. Two consecutive rematches reused the current data channels. Leaving closed the host's channels, and another 5.5 simulated seconds produced zero Rooms requests.

A separate Chrome loopback soak advanced the host clock through four automatic rematches. The DevTools protocol collected garbage before each JavaScript heap sample. Host readings started at 5.64 MiB, reached 6.35 and 6.36 MiB after the last two rematches, and fell to 6.06 MiB after leaving. Guest readings started at 5.74 MiB, held at 6.41 MiB over the last two rematches, and fell to 6.24 MiB after leaving. This is a short, accelerated development-build sample. Longer sessions and browser-native memory are outside that measurement.

## Release follow-up

Test a full hosted match with the two players on different networks and record the path, RTT, and how controls feel for the guest. Verify TURN when configured and available. Safari and mobile gameplay have no compatibility result from this run. Proceed to Stage 6 after owner approval.
