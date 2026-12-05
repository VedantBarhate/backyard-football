# Stage 2 · Standalone football engine

Updated 2026-12-05. The local harness supports a complete keyboard-controlled 1v1 match. Launch it with `pnpm dev:game` and open `http://127.0.0.1:4173`.

## Implementation

- `src/game/engine.ts` owns match state and advances it in fixed 60 Hz ticks. Three collision substeps per tick keep each ball movement below the ball radius at the speed cap. The engine is pure TypeScript with explicit inputs and no browser or SDK dependency.
- `src/game/rules.ts` holds the starting values for movement, ball drag, kicks, and match duration. Movement normalizes diagonals, accelerates to a speed cap, and damps on release. Kicks travel from player to ball and have a bounded impulse, range, and cooldown. The initial ball drag of `1.25` allows a clean, unopposed center-pitch shot to reach the goal.
- A goal counts when the whole ball clears the end line and its center crosses between the posts. Posts and walls affect the ball before scoring is checked. The goal freezes play, resets the players and ball, and starts a new kickoff countdown. Three minutes of active play determine the winner or draw. A goal on the final tick counts.
- `src/game/keyboard.ts`, `pitch.ts`, `local-match.tsx`, and `local-match.css` provide independent keyboard layouts, the scaled Canvas pitch, and the lobby-free match screen. The HUD updates when displayed values change. Losing browser focus pauses the match. Losing pitch focus clears held controls. The frame loop caps catch-up after long scheduling gaps.
- `package.json`, `vite.config.ts`, and `src/main.tsx` provide a development-only entry point. The Vercel build continues to serve the Rooms lobby using the pinned `backyard-connect` `0.1.0-alpha.0` GitHub release. `README.md` and `ROADMAP.md` document the launch path and controls.

## Verification

| Status | Check | Evidence |
| --- | --- | --- |
| Passed | `pnpm check` | ESLint, strict TypeScript, 17 Vitest tests, and the Vite build passed on Windows with Node 24.11.0 and pnpm 10.28.2. Twelve new checks cover movement and drag, collisions, kicks, high-speed goals in both directions, post deflection, pause and reset, winner and draw, input replay, and keyboard edge handling. The existing Zod annotation warnings were non-blocking. |
| Passed | `pnpm test:browser --reporter=list` | Three tests passed on Chrome 158.0.8127.38 and Playwright 1.65.2. The local test exercised both keyboard layouts, a goal, a paused clock, restart, focus-loss pause, and the full-time draw screen using a controlled browser clock. It observed zero Rooms API requests. Both Stage 1 Rooms browser tests passed. |
| Passed | Real-time browser play and visual check | A separate scripted Chrome run kicked off at real time, moved both footballers, scored for Blue, and paused while leading 1–0. Desktop captures were reviewed at 1280 × 900. |
| Passed | Release assets | The production asset scan found none of the local harness screen text. The local match is available through the Vite development mode. |

The initial browser run exposed a port collision between the local match and Rooms tests. The local match now uses a separate listener and Vite dependency cache. The combined browser suite passed on rerun.

## Local 3-a-side follow-up

The match setup now offers 1-a-side and 3-a-side. One human controls each side. Teammates start in a central and two wider positions, collide normally, and hold position after their movement settles. A ring and the scoreboard identify the controlled player. Automatic selection picks a teammate who is more than 18 pitch units closer to the ball. Blue can switch with Q and Red with Right Shift. A switch cycles through the roster and pauses automatic selection for 48 ticks, or 0.8 seconds.

Both formats support a quick shot on tap and a stronger shot on hold and release. Space shoots for Blue, and Enter shoots for Red. The charge meter appears below the controlled player and fills in 39 ticks, or 0.65 seconds. The shot impulse ranges from 735 to 940 pitch units per second, subject to the ball speed cap. A shot requires kicking range on release. Switching players cancels the previous charge, while changing match phase or losing input focus clears it.

**Passed** `pnpm check` with 22 Vitest checks, including nearest-player selection, the manual selection window, charge and release, cancellation on switch, and formation reset. All four Chrome browser tests passed. The new browser test used both switch keys, observed automatic selection returning, detected the drawn charge meter, and scored with a charged shot. The production bundle scan excluded both local formats.

**Pending** Independent two-person feedback on movement and kick feel. The current baseline is verified with repeatable simulation and scripted browser play.

Stage 3 adds host-authoritative gameplay over Rooms after explicit owner approval.
