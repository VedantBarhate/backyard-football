# Backyard Football

Backyard Football is a private 3-a-side browser game with one human per team. Backyard Connect Rooms handles invites and the WebRTC connection. The host's browser runs the match and both players see the same score and clock.

## Fork → Configure → Deploy → Invite → Play

1. Fork this repository on GitHub and import your fork as a new Vercel project. Use the repository root, Vite, and Node.js 24. Keep the install, build, and output settings from `vercel.json`. Vercel installs the pinned public Backyard Connect release from `pnpm-lock.yaml` during the build.
2. Connect an Upstash Redis database to the project through Vercel Marketplace. Check that `KV_REST_API_URL` and `KV_REST_API_TOKEN` are available to Production. For an existing Upstash database, enter the REST URL and read-write REST token as `UPSTASH_REDIS_REST_URL` and `UPSTASH_REDIS_REST_TOKEN` instead. Use the database's primary REST endpoint. [Upstash on Vercel Marketplace](https://vercel.com/marketplace/upstash/upstash-kv)
3. Use a password manager to generate and save a unique owner passphrase of at least 12 characters. Set `BACKYARD_OWNER_PASSPHRASE` as a server-side Production variable. Leave Vercel system environment variables enabled so the SDK can use your stable production domain and project ID. [Vercel system environment variables](https://vercel.com/docs/environment-variables/system-environment-variables)
4. Deploy or redeploy after saving the settings. Open the stable production HTTPS domain. Sign in with the passphrase, create a room, and copy the invite link to send to a friend.
5. Your friend opens the link on the same site and selects **Join room**. Once connected, both players select **Mark ready**. The kickoff countdown starts after the browsers confirm they can exchange game data. The host plays Blue and the guest plays Red. Both use **WASD** to move, **Q** to switch, and **Space** to shoot. Connection path and ping appear in the lobby and the match. The lobby also offers an optional test message.

At full time, both players see the result and a five-second countdown. The room starts a fresh match automatically while both players stay connected. Select **Leave room** whenever you want to stop.

Guests can use the invite without a GitHub, Vercel, Upstash, TURN, or game account. Keep deployment access configured so invited guests can open the production domain. Each fork uses its own deployment and database configuration.

### Production environment

Set values in the Vercel dashboard and redeploy after changing them. Configure either Redis credential pair. If an explicit Upstash variable is present, the SDK requires the complete explicit pair.

| Variable | Requirement and source | Visibility |
| --- | --- | --- |
| `BACKYARD_OWNER_PASSPHRASE` | Required in the default mode. Use a password manager to create your own passphrase. | Server only |
| `KV_REST_API_URL`, `KV_REST_API_TOKEN` | Required with the Marketplace setup. Upstash supplies these to the connected project. | Server only |
| `UPSTASH_REDIS_REST_URL`, `UPSTASH_REDIS_REST_TOKEN` | Alternative pair for an independently configured Upstash database. | Server only |
| `BACKYARD_ROOMS_ORIGIN` | Optional exact HTTPS override, such as `https://football.example.com` without a trailing slash. Required if the stable Production URL cannot be derived or when testing an explicitly configured preview. Open the same domain in both browsers. | Server configuration |
| `BACKYARD_REDIS_NAMESPACE` | Optional room-store namespace override. Vercel's project ID normally supplies a deployment-specific default. | Server only |
| `BACKYARD_OWNER_VERIFIER`, `BACKYARD_GUEST_TOKEN_KEY` | Advanced alternative provided by the SDK's credential helpers. Configure both to replace passphrase mode. Fresh deployments can use the passphrase alone. | Server only |
| `TURNIX_API_TOKEN` | Optional project token from Turnix. Takes precedence over Cloudflare when set. | Server only |
| `CLOUDFLARE_TURN_KEY_ID`, `CLOUDFLARE_TURN_KEY_SECRET` | Optional Cloudflare Realtime TURN key pair. | Server only |

The app uses the public Google STUN endpoint on HTTPS deployments. A compatible network path may connect directly. For restrictive networks, configure a relay supported by the pinned SDK and test it with your guest. The SDK supplies temporary relay credentials to authorized room seats. Check your provider's current terms and quotas before using it. [Pinned Rooms SDK guide](https://github.com/VedantBarhate/backyard-connect/blob/v0.1.0-alpha.0/docs/sdk.md#managed-turn)

If the invite expires, select **Generate new link** while the guest seat is open. Your friend can open the replacement in the same tab after leaving their old room. If the room fails to connect, check that both browsers use the configured domain, then try **Reconnect**. For **Rooms is unavailable**, check the Production environment settings and redeploy.

If the peer connection drops mid-match, select **Reconnect** when it appears and mark both players ready again if prompted. A guest who refreshes can rejoin from the same browser tab and mark ready again, provided the host still has the match. A recovered connection continues from the paused score, positions, and clock. Refreshing the host ends the match and closes the previous room when the page reconnects. Create a new room if the host leaves or recovery times out.

Switching away from the host's game tab pauses the match for both players. Play resumes when the host returns. Moving keyboard focus away clears held controls.

## Local development

Use Node.js 24 and pnpm 10.28.2.

### Local football match

```sh
pnpm install --frozen-lockfile
pnpm dev:game
```

Open `http://127.0.0.1:4173` on a desktop browser and select **Kick off**. One human controls each three-player side using the shared keyboard. The harness runs without a Rooms server or owner passphrase. Local practice uses a separate key layout for Red.

| Team | Move | Shoot | Switch |
| --- | --- | --- | --- |
| Blue | WASD | Space | Q |
| Red | Arrow keys | Enter | Right Shift |

The ring and scoreboard show the active footballer. Control moves to a substantially closer teammate as the ball moves. A manual switch cycles through teammates and holds your choice briefly. Inactive teammates stay on the pitch and can block the ball. Tap shoot for a quick kick, or hold it until the meter fills and release for more power. The active player must be within kicking range when you release.

In local play, press **Esc** or select **Pause** to pause. Moving away from the browser window also pauses local play. A match runs for three minutes of play. The clock stops during kickoff countdowns, goal resets, and pauses. The final score determines a winner or draw.

### Rooms lobby

Copy `.env.example` to `.env.local` and fill in `BACKYARD_OWNER_PASSPHRASE`. The local Rooms lobby uses a loopback handler and an in-memory store. Rooms reset when the local server restarts.

```sh
pnpm install --frozen-lockfile
pnpm dev
```

Open `http://127.0.0.1:4173`. Use a separate browser profile or private window for the guest.

```sh
pnpm check
pnpm exec playwright install chromium
pnpm test:browser
```

`pnpm check` runs lint, type checking, Vitest, and the production build. Playwright starts its own local server on an available port with an ephemeral test passphrase. Set `BACKYARD_BROWSER_CHANNEL` to `chrome` or `msedge` to use the installed browser. For Firefox, install it with `pnpm exec playwright install firefox` and set `BACKYARD_BROWSER_ENGINE=firefox`. The [Stage 5 report](docs/stages/stage-05-report.md) describes how to reproduce the local measurements and simulated impairment checks. Local checks require no Redis or TURN configuration.

See the [project specification](FOOTBALL_CONTEXT.md) and [roadmap](ROADMAP.md).
