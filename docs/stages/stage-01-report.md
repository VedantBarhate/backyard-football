# Stage 1 · Foundation, SDK integration, and deployment baseline

Updated 2026-12-05. Stage 1 delivers an independent Rooms lobby and its deployment configuration. The full fork-to-play match is the V1 release gate.

## Release contract

The unauthenticated GitHub tag lookup resolved `v0.1.0-alpha.0` to `326f9e61f1f386034eba69a3309b2e168ff35f7b`. The downloaded tarball manifest identifies `backyard-connect` version `0.1.0-alpha.0`, MIT, Node `24.x`, and ES modules. The tarball SHA-256 is `0d253f99d6016a46651f91e84acd9107eb4cc7c81beea660ec460521ee2f7803`. The downloaded archive's SHA-512 matched the `pnpm-lock.yaml` integrity value `sha512-oi0V6QRgVElXfQ16KIVQCICWpwnqmuSSc2rvLYzSs3pwBaIqOmBMfZjayCC7ECfNc3qtUOJfdUBPtg3EZwwZHA==`. [Release](https://github.com/VedantBarhate/backyard-connect/releases/tag/v0.1.0-alpha.0) · [Pinned release asset](https://github.com/VedantBarhate/backyard-connect/releases/download/v0.1.0-alpha.0/backyard-connect-0.1.0-alpha.0.tgz) · [Tagged SDK guide](https://github.com/VedantBarhate/backyard-connect/blob/v0.1.0-alpha.0/docs/sdk.md)

| Area | Verified release contract |
| --- | --- |
| Browser | `createRoomsClient` from `backyard-connect/rooms` calls the same-origin `/api/rooms` route. `login` sets the owner session with the SDK's HTTP cookie. The owner calls `createRoom` or `renewInvitation`; a guest calls `joinRoom(code)` and receives a scoped session. |
| Room lifecycle | `room`, `onRoomChange`, `setReady`, and `onStateChange` expose room and transport state. `reconnect` uses the active room's restart flow. `resumeOwner` and `resumeGuest` exist for a future reload recovery flow. `leave` releases the guest seat or closes the owner's room. `disconnect` stops local transport and polling. Subscriptions return unsubscribe functions. |
| Peer transport | `send` accepts text, JSON, and `Uint8Array` binary payloads. Reliable delivery is the default. The initiator can request an optional unordered channel through `peer.unreliable`; `deliveryModes` shows what is available. `send` reports local buffer acceptance, and received payloads arrive through `onMessage`. Stage 1 exercises reliable text in both directions. |
| Diagnostics and ICE | `ping()` measures data-channel round-trip time. `getIcePath()` reports the selected local and remote candidate types when browser stats expose them. The app supplies Google public STUN for HTTPS deployments. Managed TURN appends authorized temporary credentials when the hosting adapter advertises them. The release supports Turnix and Cloudflare, with Turnix precedence. |
| Local server | `createBackend`, `createPassphraseVerifier`, and `createGuestTokenKey` come from `backyard-connect/core/server`. The handler and store come from `backyard-connect/rooms/server` and `backyard-connect/adapters/memory`. The SDK accepts an exact HTTP loopback origin for development. |
| Vercel | `createVercelRoomsHandler` from `backyard-connect/adapters/vercel/rooms` uses Upstash REST and an exact HTTPS origin. The API exports a Web-standard `fetch` handler. The adapter returns `503 configuration-unavailable` when required configuration is absent. [Vercel Node.js runtime](https://vercel.com/docs/functions/runtimes/node-js) |

The [README environment table](../../README.md#production-environment) records the exact names, visibility, and redeployment behavior. The default deployment uses the owner passphrase plus one complete Redis credential pair. The adapter derives the signing material in that mode. Vercel supplies `VERCEL_ENV`, `VERCEL_PROJECT_PRODUCTION_URL`, and `VERCEL_PROJECT_ID` for production origin and scope. The [SDK template](https://github.com/VedantBarhate/backyard-connect/tree/v0.1.0-alpha.0/templates/rooms-vercel) and [Vercel system variables](https://vercel.com/docs/environment-variables/system-environment-variables) describe the production defaults.

## Application changes

- `package.json`, `pnpm-lock.yaml`, `.node-version`, and `pnpm-workspace.yaml` pin the GitHub dependency and toolchain. React, Vite, and plain CSS provide the Stage 1 UI. `vercel.json` uses pnpm 10.28.2 for both dependency installation and building. [Vite on Vercel](https://vercel.com/docs/frameworks/frontend/vite)
- `src/` provides owner sign-in, invite links, guest admission, readiness, ping, test messages, and leave. The invitation is carried in the link fragment, read into the join form, then removed from the address bar. Rooms supplies the underlying credential. A manual reconnect is available after transport failure while the lobby is open.
- `api/rooms.mjs` uses the packaged Vercel adapter. `server/local-rooms.ts` mounts the SDK memory-backed handler on the local Vite origin. Both entry points delegate authentication, signaling, and room management to the SDK.
- `tests/`, `.github/workflows/ci.yml`, and the tool configs provide regression checks. `README.md`, `.env.example`, `AGENTS.md`, and `ROADMAP.md` cover owner setup, local development, and the staged workflow.

## Verification

| Status | Check | Evidence |
| --- | --- | --- |
| Passed | Public release download and install | Downloaded without authentication, verified the manifest and hashes, and installed with the exact `pnpm add` URL. Removed the temporary inspection archive. |
| Passed | Clean frozen install and build | Used an isolated temporary copy of the build inputs, empty pnpm and npm caches, blank npm configuration, no private package tokens, and no installed SDK or sibling source. Node 24.11.0 and pnpm 10.28.2 resolved the GitHub tarball, installed the lockfile, and built with the configured Vercel build command. |
| Passed | `pnpm check` | ESLint, strict TypeScript, five Vitest checks, and the Vite production build passed. Vitest covers invite handling, cross-origin protection, missing production configuration, and owner authorization. Rollup emitted two non-blocking annotation warnings from upstream Zod. |
| Passed | Browser regression | Playwright 1.65.2 and Chrome 158.0.8127.38 on Windows. Two isolated browser contexts connected on loopback with `host / host` selected by both peers. Owner login, invite copy, credential-free guest admission, readiness, reliable text in both directions, SDK ping, leave, and sign-out passed. A third browser context was rejected. The invalid-invite test passed. The first restricted run timed out during connection setup. The suite passed twice with local WebRTC networking available and an isolated Vite listener. |
| Passed | Browser build boundary | A fresh build with dummy owner, Redis, and TURN values in its environment produced browser assets without those values or the checked server-only configuration and adapter markers. |
| Pending | Hosted Vercel + Upstash smoke test | Requires authorized access to a Vercel project and configured Upstash credentials. Check automatic dependency install in Vercel logs, owner login, guest invite, and peer exchange at the deployed HTTPS origin. |
| Pending | Repository commit and hosted CI | The manifest, lockfile, and workflow are ready in the working tree. A commit and push require owner authorization. |
| Pending | Full fresh-fork match, separate-network play, and live TURN | Stage 6 release evidence. The Stage 1 browser run uses loopback, and the production route tests use fixtures. |

Stage 2 begins with the standalone football engine after explicit owner approval.
