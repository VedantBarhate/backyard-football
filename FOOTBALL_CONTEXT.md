# Backyard Football — Project Context

> Phase 2 of the Backyard ecosystem | Repository: `backyard-football` | Target: V1
>
> This document is the primary implementation brief for Codex and other coding agents. Read it before starting work. The owner approves stages individually; this is not authorization to implement the entire roadmap in one pass.

## 1. Project objective

Build a small, fast, polished, private 3-a-side browser football game with one human per team that demonstrates how a real multiplayer application can be built on top of the completed Backyard Connect framework.

The game must be an independent, ready-to-deploy application, not another networking framework, a demo embedded in the SDK repository, or a centrally hosted multiplayer service.

The most important product requirement is:

**Fork → Configure → Deploy → Invite → Play.**

Anyone should be able to fork the public football repository, import their fork into Vercel, enter the documented environment variables, deploy, and play football with a friend. They must not need to edit source code, run terminal commands, install the SDK separately, provision a game server, or ask the project maintainer for credentials.

The owner performs deployment once. Both players can then use that deployed website for future matches. The guest does not need to deploy anything, register with the game, or have a GitHub, Vercel, Upstash or TURN account.

## 2. Relationship to Backyard Connect

- Phase 1: [backyard-connect](https://github.com/VedantBarhate/backyard-connect) — reusable two-peer networking SDK, reported complete by the project owner.
- Phase 2: `backyard-football` — original lightweight football game using **Rooms**.
- Future phase: `backyard-cricket07` — a separate project; not part of this implementation.

Use the public Rooms SDK and its supported server/deployment integration. Core is the underlying transport; use it directly only when the supported Rooms integration requires it. Federation / Smart Room Codes are not part of Football V1.

### 2.1 Mandatory first task: inspect the real SDK

Before writing integration code, inspect the completed upstream repository, the owner-selected `v0.1.0-alpha.0` release tarball, package manifests and the documentation corresponding to that release. Start with its README, SDK and Rooms guides, Rooms demo / deployment template, exported browser and server APIs, Vercel adapter, environment schema, and TURN documentation. Paths and exports may have changed since earlier framework stages.

Record in `docs/stages/stage-01-report.md`:

- Upstream version, tag and/or exact commit inspected, with links.
- Actual dependency package name and version from the tarball manifest, pinned release URL, lockfile integrity information, and clean-install evidence.
- Actual browser/server import paths and integration lifecycle: authentication, room creation, invitation, admission, ready state, connection, messaging, ping, reconnect and cleanup.
- Supported reliable/unreliable delivery, binary messages, connection path diagnostics and managed TURN options.
- Exact required and optional environment variable names, whether each is server-only or public, and whether changes require rebuilding.
- Supported hosting/runtime requirements and any incompatibilities.

The owner has explicitly selected the `v0.1.0-alpha.0` GitHub release artifact in section 2.2. The artifact contents, availability, package name, API signatures and environment variables have not been independently verified when updating this context. Inspect and use the installed release as the authoritative implementation contract, not potentially newer code on the upstream default branch. If the repository or release is unavailable, report the specific blocker instead of inventing an API or silently building a replacement.

### 2.2 Dependency and repository boundaries

**Mandatory SDK distribution:** install Backyard Connect `v0.1.0-alpha.0` directly from the owner's public GitHub release asset. This is the required dependency source for Football V1 unless the owner explicitly approves an upgrade or alternative. Publishing to the npm registry is not required.

Release: [v0.1.0-alpha.0](https://github.com/VedantBarhate/backyard-connect/releases/tag/v0.1.0-alpha.0)

Exact owner-provided installation command:

```bash
npm install https://github.com/VedantBarhate/backyard-connect/releases/download/v0.1.0-alpha.0/backyard-connect-0.1.0-alpha.0.tgz
```

Since Football uses pnpm, run the equivalent command once during Stage 1 from the football repository root:

```bash
pnpm add https://github.com/VedantBarhate/backyard-connect/releases/download/v0.1.0-alpha.0/backyard-connect-0.1.0-alpha.0.tgz
```

Use pnpm consistently for this repository; do not create a second npm lockfile. The command should save the tarball URL in `package.json` under `dependencies` (not just `devDependencies`) using the actual package name from the installed manifest. For illustration, **if** its package name is `backyard-connect`, the manifest contains:

```json
{
  "dependencies": {
    "backyard-connect": "https://github.com/VedantBarhate/backyard-connect/releases/download/v0.1.0-alpha.0/backyard-connect-0.1.0-alpha.0.tgz"
  }
}
```

Preserve the rest of the application's manifest and confirm the real package name and public exports instead of assuming this example is exact. Import the installed SDK using its supported package exports. Do not import from upstream source directories or undocumented internal files.

- Commit `package.json` and `pnpm-lock.yaml`, including the resolved artifact and integrity information generated by pnpm. Pin compatible Node/pnpm versions (including the `packageManager` field). Ignore `node_modules`, local downloaded tarballs and credentials.
- Do not copy, vendor, commit or maintain the Backyard Connect source code, its `.tgz` file or installed `node_modules` in the football repository. Do not add a submodule, local absolute path, sibling-repository dependency, private registry, or floating `main` dependency.
- The deployment owner forks only `backyard-football`. Vercel installs the committed dependencies automatically, downloading this pinned GitHub release asset during a clean build. No separate Backyard Connect fork, SDK installation step, upstream build, GitHub access token or manual download should be needed. Verify that the release asset is accessible without authentication.
- Configure the documented Vercel install/build settings to use the pinned pnpm toolchain and lockfile. Verify `pnpm install --frozen-lockfile` and `pnpm build` in a fresh checkout with no preinstalled SDK, sibling repository or private credentials. Use an uncached clean-install check where practical to ensure the release URL actually works.
- A new upstream commit or release does not automatically upgrade Football. Only change the pinned URL and regenerate the lockfile after owner approval, then rerun SDK integration, multiplayer and deployment regression tests. Keep the referenced release asset available and unchanged; a versioned URL alone cannot prevent someone from deleting or replacing the asset.
- If the tarball is inaccessible, malformed, incompatible with Vercel or missing required exports, report a Stage 1 blocker and propose the smallest separately approved upstream packaging fix. Do not silently substitute a different version, copy the framework or introduce an unofficial SDK distribution.
- Do not duplicate signaling, authentication, invite generation, room admission, Redis storage, STUN/TURN credential issuance, transport negotiation, or connection recovery logic.
- Do not modify `backyard-connect` from this repository. If an SDK limitation is discovered, document a minimal reproduction, the expected behavior and a proposed upstream fix for separate approval.

## 3. Deployment model (non-negotiable)

```text
Owner forks backyard-football on GitHub
                 |
Owner imports the fork into Vercel
                 |
Owner enters documented credentials
                 |
          Vercel deployment
    (frontend + Rooms API endpoints)
                 |
      Owner's personal game URL
            /          \
        Owner          Friend
        login          invite
            \          /
      Private 3-a-side room
                 |
        WebRTC football match
```

One owner deployment serves both players. Every independently deployed copy uses its own configured storage, authentication and optional relay credentials. Separate deployments do not share rooms or state. There is no mandatory Backyard-operated database, TURN server, account service, matchmaking system or central website.

### 3.1 Owner setup

The public README must explain how to:

1. Fork the football repo on GitHub.
2. Create an Upstash Redis database suitable for the upstream Rooms adapter.
3. Choose a strong private owner passphrase and create any independent server signing/session secrets required by the SDK. Provide a safe generation method that does not require local terminal commands.
4. Optionally set up a supported TURN provider for restrictive networks; Turnix is a candidate, not an assumed supported provider or guaranteed free service. Confirm actual upstream provider support and current terms before recommending it.
5. Import the fork into Vercel; enter the environment variables exactly as documented.
6. Deploy using the repository defaults, then open the resulting HTTPS URL.
7. Sign in, create a room, copy the invitation and send it to a friend.
8. Configure additional credentials and redeploy if TURN or other build-time settings change later, following the actual SDK guidance.

Target hobby/personal use and minimal setup, with a no-payment-details baseline when the relevant services permit it. Never promise perpetual free service, unlimited usage, or universal P2P connectivity. Provider quotas, terms and account requirements can change. TURN is optional to configure, but may be necessary on particular networks. A deploy button is desirable in addition to the explicit fork-and-import instructions; ensure its actual behavior matches the README.

### 3.2 Environment configuration

Use the **actual upstream names** for required SDK variables; do not create a parallel naming convention just to fit this document.

| Logical setting | Requirement | Visibility |
| --- | --- | --- |
| Upstash Redis REST URL and token (or equivalent supported adapter configuration) | Required for hosted Rooms | Server-side |
| Owner passphrase | Required | Server-only |
| Session/signing secret(s), if required by SDK | Required as specified by SDK | Server-only |
| STUN server list / public ICE config | Use supported default; override optional | Public, if SDK requires |
| TURN provider configuration and long-lived credentials | Optional | Server-only |
| Temporary TURN ICE credentials | Issued through supported authenticated flow, if configured | Scoped to authorized browser clients |

Include `.env.example` with placeholders and a table in README stating purpose, required/optional status, where to obtain values, Vercel scope, and redeployment behavior. Validate config and fail clearly without exposing secrets. Do not silently switch a production deployment to process-local memory if Redis is missing; serverless instances cannot safely rely on a shared in-memory room store.

### 3.3 Deployment release gate

The release must work from a **fresh fork**, on a clean Vercel project, using only the public repo, the documented environment variables and the pinned `v0.1.0-alpha.0` GitHub release dependency (section 2.2). Verify that Vercel resolves the SDK automatically from `package.json` and `pnpm-lock.yaml`, without a manual SDK install or upstream repository checkout. No source edits or special maintainer steps may be required. Include a preconfigured `vercel.json` or equivalent supported Vercel defaults, build scripts, lockfile and server routes. The deployed browser app must use the correct same-origin Rooms endpoints, including on an arbitrary fork/deployment URL; never hardcode the maintainer's origin.

Test the fork-to-play flow for real, not just a local production build. If live credentials or independent network/device access are unavailable, mark live verification pending. Do not declare production release complete until the required evidence exists.

## 4. Game design and V1 scope

A HaxBall-inspired, original 2D top-down arcade football game. It should be easy to understand, quick to start, responsive, and fun with two friends. Do not copy proprietary game assets, branding, or source code.

| Feature | V1 target |
| --- | --- |
| Players | Exactly two human players, each controlling one of three footballers on their team |
| View | Full pitch, top-down 2D |
| Controls | Both online players use WASD to move, Space to shoot, and Q to switch. In shared-keyboard practice Red uses arrows, Enter, and Right Shift. Holding shoot charges the shot. |
| Mechanics | Acceleration/deceleration, ball momentum and friction, player/ball/post/wall collisions |
| Pitch | Two goals, center circle, markings, arcade boundaries |
| Match | Timed match, scoreboard, winner/draw, rematch |
| Game modes | Private online 3-a-side with two humans and a local development/test harness |
| Platforms | Desktop browsers with keyboard initially; responsive layout |
| Networking | Rooms only; direct WebRTC or TURN relay |
| Visual identity | Original, clean, lightweight graphics; blue/red distinguishable players |

### 4.1 Initial gameplay defaults (proposed, tunable)

These are working defaults, not additional owner-approved requirements. Expose them through game constants, and tune after playtesting rather than hardcoding them throughout the codebase.

- Three-minute match initially; five-minute matches may be added as a simple lobby option if it does not complicate V1.
- Countdown before kickoff; brief reset after each goal. Higher score at full time wins; a tie is a draw (no extra time or penalties).
- Arcade walls keep the ball in play outside the two goal openings. No throw-ins, corners, offside or fouls.
- Normalize diagonal movement. Use acceleration, speed limits and damping rather than frame-dependent position changes.
- Kicks are allowed only within a defined range, with a bounded impulse and short cooldown. Use a consistent direction rule based on movement/facing or player-to-ball direction. Avoid duplicate kicks on key repeat.
- Goal detection must be unambiguous; define the crossing rule and test high-speed motion and post collisions. A goal increments the correct side exactly once.
- Reset positions at kickoff/after goals and prevent gameplay input during countdown, pause and final result.
- Avoid adding complex dribbling, stamina, power bars, teams, keepers or special moves before the core feels good.

### 4.2 Out of scope

Federation, public matchmaking, accounts for guests, online rankings, tournaments, additional human players, AI opponents, 3D, realistic FIFA-style simulation, licensed clubs/players/assets, native apps, mandatory controller/touch support, spectators, host migration and persistent match history are excluded from V1. Mobile browsers may display the UI but should not be advertised as fully playable until touch controls are implemented and tested.

## 5. Application flow and UI

```text
Landing / Owner login / Join invitation
                |
           Room lobby
                |
       Both players connected
                |
        Both players ready
                |
        Synchronized countdown
                |
          Match in progress
             /       \
         Goal reset   Temporary connection loss
             |             |
             |         Pause / resync / abort
             \_____________/
                |
          Full-time result
                |
       Rematch or leave room
```

The diagram is conceptual; use explicit app states and the SDK's actual room/session state instead of equating the two.

- Landing: clear Create room and Join room paths, short explanation, controls and connection troubleshooting.
- Owner: passphrase login via SDK, room creation, invitation copy/share; no secret in URL or client bundle.
- Guest: open the invite (or paste supported invitation code), choose a nickname if desired, join without owner credentials. Provide useful expired/full/invalid invite errors. Do not invent an invite format separate from Rooms.
- Lobby: two seats, player names/colors, peer connection status, measured ping, direct/relay/unknown path where supported, readiness and leave action. Do not let room readiness alone start a match before the actual game transport is usable and both clients have accepted the game protocol.
- Match: pitch, score, timer, input hints, pause/disconnect overlay, concise connection status. Canvas handles frequent game rendering; UI components do not rerender on every physics tick.
- Result: show the winner or draw and final score for five seconds, with a shared countdown. While both players stay in the room, start a fresh online match automatically with a new match identity, reset timer, and clear input and packet state. Either player can leave the room at any time.

Accessibility basics: visible keyboard focus, legible text, labels and non-color-only player indicators, contrast, reduced unnecessary animation. Keyboard events must not intercept typing in inputs. Clear movement on blur, visibility change and loss of control focus. Scale the canvas to available space without changing physics coordinates or pitch aspect ratio.

## 6. Technical architecture

### 6.1 Proposed stack

| Layer | Choice |
| --- | --- |
| Language | TypeScript, strict type checking |
| Frontend | React and Vite, if compatible with upstream Rooms template |
| Renderer | HTML5 Canvas 2D |
| Styling | Tailwind CSS or minimal CSS if simpler |
| Physics | Small custom engine, independent of browser rendering |
| Multiplayer | Backyard Connect Rooms SDK, pinned GitHub release `v0.1.0-alpha.0` |
| Backend | Supported Rooms Vercel adapter / API routes |
| Storage | Upstash Redis for room coordination; memory only for local testing where supported |
| Testing | Vitest + Playwright |
| Tooling | pnpm, lint, typecheck, CI |
| License | MIT proposed, verify third-party license compatibility |

Use the upstream deployment template as the baseline. Keep dependencies few; React/Vite/Tailwind are proposed choices, not requirements that justify replacing a simpler supported setup. No Unity, Unreal, Three.js, Socket.IO or additional multiplayer backend. No runtime game assets fetched from the maintainer's site.

### 6.2 Separation of concerns

- **Engine:** Pure TypeScript state, inputs, rules and fixed-step physics. No DOM, React, Redis, WebRTC or SDK dependency. Given an initial state and input sequence, the simulation should be repeatable enough for unit tests.
- **Rendering/input:** Canvas, animation frames, keyboard capture, presentation and interpolation. Never authoritatively change game score from the renderer.
- **Networking:** A thin adapter around actual SDK browser APIs and a separate football application message protocol. Keep SDK-specific calls out of the physics engine. Do not expose transport internals unnecessarily.
- **UI and lifecycle:** Owner/guest screens, lobby, match state, error handling, accessibility and cleanup.
- **Server:** SDK-supported Rooms routes and server-only configuration. No authoritative game physics or gameplay message storage on Vercel/Redis.

### 6.3 Host-authoritative simulation

The owner/host browser is the match authority. The guest sends inputs, not trusted positions, velocities, scores or match time. The host validates those inputs, runs the simulation, and sends authoritative snapshots/events to the guest.

```text
Guest keyboard -> input packets -> host browser
                                      |
Host keyboard ----------------> authoritative engine
                                      |
                              snapshots / events
                                      |
                           guest prediction/render
```

The host's local display reads authoritative state. The guest predicts its own movement and reconciles it with acknowledged inputs when necessary; interpolate remote player and ball movement between snapshots, with bounded extrapolation or a graceful hold on missing data. Start with a correct host/guest sync before tuning prediction. A host-authoritative design is appropriate for friends, but does not prevent a modified host from cheating or fully remove the host latency advantage.

### 6.4 Initial timing targets

| Operation | Starting target |
| --- | --- |
| Physics | Fixed 60 Hz (bounded catch-up after scheduling delays) |
| Rendering | `requestAnimationFrame`, target 60 FPS on ordinary desktops |
| Input transmission | ~30 Hz, plus appropriate handling of input changes |
| Authoritative snapshots | ~20 Hz initially; tune within 20–30 Hz if useful |
| Match events | On demand |
| Ping/diagnostics | SDK-provided low-frequency measurement |

These are engineering targets, not measured results. Match time is derived from the authoritative simulation or a monotonic host clock with defined pause handling, not independent countdowns on each client. Do not allow a hidden/throttled host tab to silently simulate a backlog of seconds; pause or recover cleanly. Keep queues bounded and do not catch up by sending stale packets in bursts.

### 6.5 Football application protocol

Define a small, versioned, validated protocol over the SDK. The following are conceptual messages, not upstream API names:

| Message | Direction | Purpose |
| --- | --- | --- |
| HELLO / compatibility | Both | Football protocol version and supported capabilities |
| MATCH_START | Host → guest | Match ID, settings, initial state/countdown and sync |
| INPUT | Guest → host | Input sequence, direction/button state, kick intent |
| SNAPSHOT | Host → guest | Match ID, tick, acknowledged input sequence, players, ball, score, timer, phase |
| MATCH_EVENT | Host → guest | Goal, pause, resume, full-time or abort |
| RESYNC_REQUEST / FULL_STATE | Guest / host | Reestablish current match state after supported reconnect |
| REMATCH_REQUEST / acceptance | Both | Agree on a new match |

Use reliable ordered delivery for lifecycle/control events where the SDK supports it; use unreliable/latest-state delivery for replaceable movement updates and snapshots where supported. Confirm the actual Rooms API capabilities first. Do not open a second raw peer connection merely to get an unreliable channel. If only reliable delivery is exposed, implement conservative rates and bounded queues, measure latency and document the limitation.

Movement packets should carry complete current input state with a sequence number so lost releases recover. Make kick intent resistant to packet loss and duplicates, e.g. bounded repeated sequence-tagged kick intents until acknowledged, or a suitable reliable action path with deduplication and expiry. Never let a late kick from an earlier state or match execute. Reject malformed, stale, wrong-match, out-of-order or rate-abusive messages as appropriate. Check role permissions, numeric finiteness, ranges and payload sizes. Deduplicate match events and reject stale snapshots; include authoritative score/phase in snapshots so dropped messages cannot permanently desync the match. Use a current-match/epoch identifier to isolate rematches and reconnect generations.

Begin with simple JSON if supported and adequate. Use compact binary packets only if profiling warrants the change. Measure actual bandwidth before estimating quotas; account for transport overhead and relay metering, not only JSON size.

## 7. Networking, NAT traversal and recovery

- Reuse the existing Rooms signaling and authentication path. Vercel/Redis are for coordination and signaling, not per-frame gameplay traffic.
- Prefer direct WebRTC using the SDK's supported STUN defaults. Same-network and compatible cross-network play can work without TURN.
- Allow the supported optional TURN configuration for networks where direct ICE connectivity fails. ICE selects a usable path; do not build a new application-level sequential relay algorithm. TURN forwards encrypted WebRTC traffic; it is not a game server.
- Do not implement or enable an HTTPS polling gameplay relay, database-based game state streaming or a separate WebSocket gameplay relay. HTTPS signaling is still needed as provided by the SDK.
- STUN discovery alone is not proof that a cross-network connection will work. Surface a helpful failure state when no route is available, with retry and documentation for optional TURN. Never report a connection as direct or relayed unless supported diagnostics provide evidence; otherwise show unknown.
- Keep long-lived provider credentials server-side and rely on the SDK's authorized temporary credential mechanism where available. No public unauthenticated TURN credential endpoint or shared maintainer account.
- On temporary disconnect, stop accepting stale movement, pause the authoritative match, show a reconnect status, and use the SDK's supported reconnect path. If the same host simulation is still alive, resume only after a full snapshot/state resync and both peers are ready. Clear held inputs and old packets.
- Host reload/crash/leave may destroy the authoritative in-memory match. V1 should explicitly abort that match and return to a fresh lobby/restart flow if possible; do not promise exact match restoration or host migration. Guest reload recovery is best-effort using the actual SDK support. Define a bounded reconnect grace period (initial proposal: 30 seconds), after which abort or restart cleanly.
- Clean up event listeners, timers, animation frames, transport subscriptions and room resources through the documented SDK lifecycle when leaving, navigating or rematching. Avoid creating duplicate peers or loops.

## 8. Security and operational requirements

- Use the SDK's owner authentication, invite authorization, seat admission, session handling, rate limiting, expiry and request protection. Do not weaken these for convenience. Third participants must not get access to the match.
- Keep owner passphrase, signing secret, Redis credentials and long-lived TURN API secrets out of client code, browser bundles, git history, error bodies and logs. `.env.example` contains placeholders only; ignore local secret files. Do not serialize environment objects wholesale or use public frontend prefixes for private values.
- Invitation tokens and temporary credentials are sensitive. Avoid logging full invite URLs or raw tokens; render nicknames as text, not HTML. Use same-origin API calls and follow upstream origin/cookie requirements rather than relaxing security to fix a deployment.
- Treat all peer messages as untrusted. Bound rates, queue sizes, payloads and simulation values. An invalid packet must not crash the game or allow a guest to set the score.
- No hidden analytics, external account creation, persistent player tracking or unnecessary personal data collection.
- Document service limits and optional TURN usage. No guarantees about third-party prices/availability; verify current terms at release.

## 9. Suggested repository layout

Adapt this to the actual supported Vercel/SDK template. Folder names are suggestions; separation of concerns is the requirement.

```text
backyard-football/
├── src/
│   ├── game/
│   │   ├── engine/       # simulation/state/tick
│   │   ├── physics/      # movement, collision, ball
│   │   ├── rules/        # goals, timer, phases
│   │   ├── rendering/    # Canvas
│   │   └── controls/     # keyboard/input
│   ├── multiplayer/
│   │   ├── connection/   # thin Rooms SDK adapter
│   │   ├── protocol/     # game message validation
│   │   └── sync/         # authority, snapshots, prediction
│   ├── components/
│   └── screens/
├── api/                  # supported Rooms server endpoints
├── public/               # original/static assets
├── tests/                # unit, integration, browser
├── docs/
│   ├── stages/
│   └── deployment.md
├── football_context.md   # this file
├── AGENTS.md             # concise coding-agent instructions
├── ROADMAP.md
├── README.md
├── LICENSE
├── .env.example
├── .gitignore
├── package.json          # pinned SDK release URL + app dependencies
├── pnpm-lock.yaml        # reproducible dependency resolution
├── vercel.json           # if required by deployment template
└── .github/workflows/
```

## 10. Stage-wise development roadmap

Work sequentially. Do not advance to the next stage without explicit owner approval. Each stage leaves the repository buildable, testable and documented. Live hosted checks may require owner action; do not fabricate evidence. Implement deployment configuration from Stage 1, not as an afterthought.

### Stage 1 — Foundation, SDK integration and deployment baseline

**Goal:** Prove the completed Rooms SDK can be consumed as an independent application.

- Inspect upstream as specified in section 2.1 and install the exact owner-selected `v0.1.0-alpha.0` GitHub release tarball using the pnpm command in section 2.2. Verify package metadata and exported browser/server APIs, then commit the dependency reference and lockfile. No copied SDK source or local tarball is permitted.
- Set up TypeScript, frontend, actual Rooms browser/server integration, CI, scripts, documentation, env validation and Vercel build configuration. Add `AGENTS.md` and `ROADMAP.md` consistent with this document.
- Establish minimal owner login, room creation, guest invite admission, readiness, direct peer connection, message/ping exchange and leave flow using the real SDK.
- Use SDK-supported local storage for local tests and document the production Upstash path. No placeholder production backend or copied networking code.
- Run `pnpm install --frozen-lockfile` and `pnpm build` from a clean checkout with no sibling repo, preinstalled SDK or private package credentials. Verify that the public release asset resolves automatically, the production build succeeds and secret boundaries hold. Where access is available, perform an early hosted Rooms smoke test; otherwise record the exact missing live checks for Stage 6.

**Acceptance:** exact release dependency and lockfile committed; clean unauthenticated release installation and frozen-lockfile build verified; typecheck/lint/tests/build; two actual browser contexts exchange data through Rooms; guest can join without owner credentials; third seat rejected; deployment config and exact SDK contract documented. A missing public dependency is a blocker, not a pass.

### Stage 2 — Standalone football engine

**Goal:** Make the football gameplay work independently of networking.

- Implement pure fixed-step simulation, movement, collisions, ball friction and kick, pitch boundaries/posts, goal detection, scoring, countdown, match timer, reset and full-time.
- Build Canvas renderer and keyboard controls. Provide a local development/test harness with two independently controllable teams and separate key sets.
- Tune basic feel with repeatable test scenarios and manual playtests. Keep engine and renderer independent.

**Acceptance:** playable local match with scoring, timer and result; deterministic/repeatable engine tests for collisions, diagonal speed, kick range/cooldown, goal once-only, high-speed crossing, pause/reset and match end. No multiplayer required yet beyond preserving Stage 1 regression tests.

### Stage 3 — Real-time two-peer gameplay

**Goal:** Two connected browsers play the same authoritative match using Rooms.

- Add game protocol compatibility, match identity, start handshake, host authority, guest input handling, snapshots, reliable events and state resync.
- Integrate guest prediction/reconciliation, interpolation, backpressure handling, loss/stale packet handling and input clearing.
- Add real browser tests proving both players control their own footballer, can kick and score, and converge on the same match result. Validate guest attempts to modify score/position are rejected.
- Add disconnect behavior sufficient for safe testing, then polish it in Stage 5.

**Acceptance:** a complete 3-a-side match in two browser contexts with one human per team; synchronized score, phase and timer; no divergent authority; no gameplay in Vercel/Redis; packet validation and duplicate/stale input tests pass. Record actual measured update rates and any SDK delivery limitations.

### Stage 4 — Complete game experience

**Goal:** Turn the prototype into a finished, understandable private game.

- Polish landing, owner login, guest invitation flow, lobby, readiness, kickoff, HUD, goal/reset, results, rematch and leave screens.
- Add clear connection/ping/path states, readable errors, controls/help, responsive pitch scaling and keyboard accessibility.
- Extend the end-to-end match lifecycle tests, including guest invite opened in a separate browser session, automatic rematch with fresh match state, and repeated cleanup.

**Acceptance:** users can go from site landing to full-time and rematch without developer tools, manual signaling, refresh hacks or terminal steps. Invite/room errors are clear; no unexplained blank screens or dangling game loops.

### Stage 5 — Reliability, performance and security

**Goal:** Make the game robust enough for actual friends on ordinary networks.

- Exercise latency, jitter, packet loss, disconnect, reconnect, guest refresh, host refresh/leave, hidden tab, missed input release, repeated rematch and malformed/oversized messages.
- Measure FPS/frame time, simulation tick rate, RTT, input-to-visible response where feasible, snapshot rates, data-channel queued bytes, payload bandwidth and connection path. Use a documented simulation/test harness for network impairments; distinguish injected protocol impairment from real network impairment. Starting scenarios: 50/100/150 ms RTT, 1–3% packet loss and jitter. Record results rather than assuming playability.
- Verify no unbounded queues, runaway timers, repeated peers, memory leaks or per-tick Redis/API operations. Test secret handling, dependency audit, invalid invites and unauthorized access.
- Check current Chrome/Edge/Firefox; report Safari and mobile limitations if not verified. Prioritize desktop quality.

**Acceptance:** regression suite passes, disconnects never cause phantom inputs or silent desync, game ends/resumes according to documented rules, security checks pass or any risk is explicitly approved, and performance findings with test conditions are documented. Tune based on evidence, not invented benchmark numbers.

### Stage 6 — Fresh-fork deployment, documentation and V1 release

**Goal:** Demonstrate the complete owner-and-friend deployment experience.

- Finish public README with a short quick start, exact env table, setup screenshots or accurate instructions, optional TURN guidance, controls, limits, and troubleshooting. Provide deploy button if appropriate and verified.
- Fork/import into a new Vercel project, configure actual Upstash and server secrets through Vercel UI, deploy without source edits, then play through an entire match with a guest. Confirm from clean deployment logs that Vercel installs the pinned GitHub release SDK automatically using the committed lockfile; no second repository, manual install, SDK tarball upload or package access token.
- Verify same-network and a real separate-network scenario (e.g. home Wi-Fi + cellular). Test direct cross-network WebRTC on a compatible network pair if possible; if a pair fails direct, record the real outcome without calling STUN discovery a pass. Verify a configured TURN relay actually carries gameplay (selected relay candidate pair or equivalent SDK evidence), preferably with a supported forced-relay test and a normal ICE selection test. Remove any test-only relay forcing from default production config.
- Confirm no shared maintainer service, no secrets in bundle/responses, no unexpected gameplay API polling, and no undocumented manual deployment steps. Check invite/reconnect/rematch on the hosted deployment.
- Document supported browsers, no-TURN limitations, provider usage/quotas and any known issues. Prepare release notes and a suggested tag after owner approval.

**Acceptance:** required clean-fork deployment and complete hosted match evidence; separate-network results and actual TURN relay verification when supported/configured; README matches deployed reality; all local CI checks pass. If live validation cannot be performed, release readiness remains pending. Do not claim that all networks work or that a free TURN provider is guaranteed.

## 11. Testing and acceptance evidence

Keep test suites runnable through stable documented pnpm scripts. At minimum provide `pnpm dev`, `pnpm build`, `pnpm test` and a `pnpm check` aggregating lint, typecheck, unit/integration tests and build; document the browser test command and any external Redis prerequisites. The actual scripts may follow upstream conventions. Run CI on pushes/PRs; do not make standard local checks depend on undocumented paid services.

Minimum release test matrix:

| Scenario | Expected result / evidence |
| --- | --- |
| Fresh install and build | Public `v0.1.0-alpha.0` release tarball installs without authentication; frozen lockfile and production build succeed |
| Owner + guest in two browser contexts | Full match, no guest account |
| Invalid/expired invite and third join | Rejected by supported Rooms flow |
| Both ready / one not ready | Start only with two ready, usable game peers |
| Physics / goal / timeout | Correct, single authoritative scoring and result |
| Guest spoofed state / invalid message | Rejected without crashing or affecting score |
| Packet loss / delay / reorder | Bounded queues and convergence or clear pause/failure |
| Focus loss / missing release | No stuck movement |
| Disconnect / reconnect | Defined pause/resync or abort; no silent divergence |
| Rematch / leave | New match identity, old packets ignored, cleanup |
| Same Wi-Fi | Actual match via supported path; record path |
| Separate networks | Record actual ICE outcome and successful hosted match on an available supported path |
| Configured TURN relay | Actual relay candidate/path evidence and working game |
| Fresh fork on Vercel + Upstash | No local dependency, source edit or manual SDK setup |
| Secrets and resource usage | No permanent credentials exposed; no per-frame backend relay |

Use evidence labels: **Passed**, **Failed**, **Skipped**, **Pending**, with reasons and exact test conditions. A simulated browser test is not proof of live separate-network connectivity. A successful STUN candidate gathering test is not proof of direct connectivity. A successful deploy is not proof that gameplay works.

## 12. Coding-agent workflow

1. Read this context, `AGENTS.md` and `ROADMAP.md`, inspect current repository status and identify the requested stage.
2. Work only on that stage. Make focused, readable changes, preserve working behavior and avoid speculative dependencies.
3. Run the relevant checks and record actual commands/results. Add regression tests for new bugs. If a check cannot run, state why.
4. Update docs, `.env.example` and deployment instructions when actual behavior or config changes. Keep context/roadmap aligned with owner-approved decisions.
5. Write `docs/stages/stage-XX-report.md` containing objective, scope, upstream SDK version where relevant, implementation summary, changed files, architecture decisions, commands, test results/counts, manual evidence, blockers/risks, known limitations, next stage and explicit approval request. Never include credentials or raw invite tokens in reports.
6. Stop after the stage report. Do not advance to the next stage automatically. Do not commit, push, tag, publish or deploy on the owner's behalf unless explicitly authorized. Provide suggested git commands when requested.

If this document conflicts with actual SDK capabilities, do not invent a feature. Report the conflict, suggest the smallest compatible solution, and obtain approval for material product/architecture changes. Routine implementation choices can be made and documented without blocking progress.

## 13. Definition of done

Backyard Football V1 is complete when a new person can follow the public README from a fresh GitHub fork, import it into Vercel, configure their own documented credentials, deploy without editing code, invite a friend who has no deployment/account requirements, and play a complete private 3-a-side match with synchronized scores and a rematch option.

The application must use the owner-selected Backyard Connect `v0.1.0-alpha.0` release as its actual Rooms networking dependency, automatically installed through the committed manifest and lockfile, keep long-lived credentials private, prefer direct WebRTC and support documented optional TURN without a mandatory shared Backyard service. It must honestly describe network restrictions, free-tier limitations and verified platform support.

The proof is a working game and a reproducible independent deployment, not just a successful compilation or a local demo.

---

**Decision status:** The separate football repository, Rooms-only V1 and fork/configure/deploy/invite/play experience are owner requirements. The proposed 2D arcade design, host-authoritative model, stack, timing rates, gameplay defaults and six-stage plan are the current working design, subject to playtesting and owner-approved refinements. The owner-selected SDK distribution is the exact `v0.1.0-alpha.0` GitHub release asset in section 2.2. Its availability, actual package metadata/API/configuration and provider support must be confirmed at Stage 1; live deployment and networking results must be measured, not assumed.
