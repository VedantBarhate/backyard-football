# Stage 6 · Hosted deployment and play test

**Production deployment.** [Backyard Football on Vercel](https://backyard-football-nu.vercel.app/)

**Repository baseline.** The Stage 5 commit before the final documentation changes is `77cc9b5eb848d6c931f6d0784c8954e9d57f3a1d`. The deployed commit SHA is pending confirmation from Vercel. [Stage 5 commit](https://github.com/VedantBarhate/backyard-football/commit/77cc9b5eb848d6c931f6d0784c8954e9d57f3a1d)

## Verification

| Check | Status | Evidence |
| --- | --- | --- |
| Production URL | Passed | A public HTTPS request returned HTTP 200 and the page title was `Backyard Football`. |
| Hosted play across separate devices and networks | Passed by owner report | The owner tested the production deployment on different devices and different networks and reported successful gameplay. |
| Turnix configuration | Tested by owner report | The owner identified Turnix as the tested provider. The HUD connection path and ping are pending, so selected TURN relay traffic still needs evidence. |
| Cloudflare Realtime TURN | Alternative | The pinned Rooms SDK supports the Cloudflare key pair. Cloudflare testing is pending. |
| Clean-fork and match lifecycle evidence | Pending | Capture the fork and deployed commit, the clean install of Backyard Connect `0.1.0-alpha.0` in Vercel build logs, and the hosted full-time, automatic rematch, and guest refresh results before tagging V1. |

The [README](../../README.md#how-to-play) records the deployment order and what each player does after redeployment. The [Stage 5 report](stage-05-report.md) contains the local recovery, browser, and performance checks.
