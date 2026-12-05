# Backyard Football

Read [FOOTBALL_CONTEXT.md](FOOTBALL_CONTEXT.md) and [ROADMAP.md](ROADMAP.md) before changing the application. Work on the stage the owner approved and record the checks and limitations in its stage report.

- Preserve the fresh-fork Vercel deployment and the same-origin Rooms API. The guest joins on the owner's deployment without a provider account.
- Use the pinned public Backyard Connect release through its documented exports. Keep app logic in this repo and record SDK issues with an upstream reproduction.
- Keep credentials and invitation values out of browser assets, logs, and version control. Use the SDK memory store for local development and Upstash for Vercel.
- Run `pnpm check` and the relevant browser tests. Record the exact conditions for local and hosted evidence.
- Obtain explicit authorization before Git commits, pushes, tagging, publishing, provisioning, deployment, or moving to the next stage.
