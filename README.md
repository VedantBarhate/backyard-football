# Backyard Football

Backyard Football is a private 1v1 browser football project. Stage 1 provides the Rooms lobby. You can deploy it, invite a friend, mark ready, exchange test messages, and check WebRTC ping. Football gameplay comes in later stages.

## Fork → Configure → Deploy → Invite → Play

1. Fork this repository on GitHub and import your fork as a new Vercel project. Use the repository root, Vite, and Node.js 24. Keep the install, build, and output settings from `vercel.json`. Vercel installs the pinned public Backyard Connect release from `pnpm-lock.yaml` during the build.
2. Connect an Upstash Redis database to the project through Vercel Marketplace. Check that `KV_REST_API_URL` and `KV_REST_API_TOKEN` are available to Production. For an existing Upstash database, enter the REST URL and read-write REST token as `UPSTASH_REDIS_REST_URL` and `UPSTASH_REDIS_REST_TOKEN` instead. Use the database's primary REST endpoint. [Upstash on Vercel Marketplace](https://vercel.com/marketplace/upstash/upstash-kv)
3. Use a password manager to generate and save a unique owner passphrase of at least 12 characters. Set `BACKYARD_OWNER_PASSPHRASE` as a server-side Production variable. Leave Vercel system environment variables enabled so the SDK can use your stable production domain and project ID. [Vercel system environment variables](https://vercel.com/docs/environment-variables/system-environment-variables)
4. Deploy or redeploy after saving the settings. Open the stable production HTTPS domain. Sign in with the passphrase, create a room, and copy the invite link to send to a friend.
5. Your friend opens the link on the same site and selects **Join room**. Once connected, both players can mark ready. Use **Connection test** to send a message and measure ping in Stage 1.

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

If the invite expires, the host can generate a new one while the guest seat is open. If the room fails to connect, check that both browsers use the configured domain, then try **Reconnect**. For **Rooms is unavailable**, check the Production environment settings and redeploy.

## Local development

Use Node.js 24 and pnpm 10.28.2. Copy `.env.example` to `.env.local` and fill in `BACKYARD_OWNER_PASSPHRASE`. Local development uses a loopback Rooms handler and an in-memory store. Rooms reset when the local server restarts.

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

`pnpm check` runs lint, type checking, Vitest, and the production build. Playwright starts its own local server on an available port with an ephemeral test passphrase. To use an installed Chrome channel, set `BACKYARD_BROWSER_CHANNEL=chrome`. Local checks require no Redis or TURN configuration.

See the [project specification](FOOTBALL_CONTEXT.md), [roadmap](ROADMAP.md), and [Stage 1 verification report](docs/stages/stage-01-report.md).
