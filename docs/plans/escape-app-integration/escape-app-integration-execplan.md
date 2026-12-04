# Integrate QrX16 Cyber Escape into Namib

## Outcome

From the QrX16 card on the Namib cockpit, an explorer can launch Cyber Escape and return to the cockpit. The challenge keeps its original launch screen, console, robot and puzzle presentation.

## Baseline and decisions

- PR [#27](https://github.com/ndi-2026-khaliha-ala-claude/ndi-2026/pull/27) was open at `1acf859`. It adds a lazy hash route and a server-run game. The branch started at `df4218e` in an isolated worktree and was advanced to `458d2c2` after the incident-review merge.
- The original cockpit owns the QrX16 robot card. Link it to the existing `#/escape` page. Give the launch page a cockpit return link and return keyboard focus to the console launcher when it closes.
- The attack is a practice scenario. Keep it in the game and in `cyber` logs so shared mission alerts remain available for the explorer's safety.
- `CONTRIBUTING.md`, `REGLES_EQUIPE.md`, the Makefile and the PR template govern local delivery. No existing Escape plan or dedicated testing guide was found.

## Progress

- [x] Fetched the team remote, prepared an isolated worktree and reviewed the PR and GitHub feedback.
- [x] Apply the PR to the latest develop and wire the cockpit, challenge and alert boundaries.
- [x] Validate and record a local handoff.
- [x] Implement and smoke-test recovery of the authoritative game result after a connection failure at zero.

## Validation and acceptance

- **Touched surfaces** — app routing, cockpit robot card, focus and navigation, shared-alert isolation, timer reconciliation, and documentation.
- **Risk class** — app integration and isolation of the shared safety-alert channel.
- **Required validation** — `make lint`, `make test`, frontend production build, regression checks for cockpit → Escape → console close → cockpit, and gameplay with a pre-existing critical alert.
- **Timer regression** — a timed-out or rejected status request retries while the console is open. A late reply cannot replace a terminal result. Verify with fake timers and a Chromium smoke check.
- **Release smoke required** — before publishing, replay cockpit entry, console and return in a mobile and desktop browser against the hosted build.

## Local handoff

- Branch `feat/escape-app-integration` carried the staged fixes through `458d2c2` and then `7aec0fb`. The backend startup conflict was resolved by registering both the Escape and incident routers. Original PR code and integration changes are staged in this worktree. The remote PR was reviewed at `1acf859` and was open during the initial review. GitHub provided the SonarCloud result and no human review.
- `make lint` passed. `make test` passed with 360 backend and 267 frontend tests. `npm run build --prefix frontend` passed with a Vite size warning for the lazy Three.js chunk. The Escape stylesheet matches the PR.
- Local Chromium checks passed against the production build served by FastAPI at 1280 × 800 and 390 × 844. Verified the QrX16 link, timer start, exit via Escape on desktop and tap on mobile, launcher focus after exit, return link, and isolation from the shared alert stream. The backend walkthrough verified all five stages and preservation of an existing critical alert.
- The implementation is ready for team review and packaging. The shared checkout has concurrent work. Remote updates and hosted verification were pending at that checkpoint.

## Timer recovery

Move status requests out of the countdown updater. At zero, retry the read-only game-state request after a connection failure and abort it when leaving the console. Keep the server authoritative and discard replies superseded by newer game state. Use the existing terminal output for progress feedback.

The browser retries every two seconds after a failed read. Each request times out after five seconds, and leaving the console cancels pending work. The local countdown stays at zero if a command sent before expiry returns an active snapshot while the final result is pending.

Focused tests cover rejected and stalled requests, cancellation, and command replies arriving on either side of the final result. Chromium reproduced a dropped status request against FastAPI with an accelerated test clock and verified recovery to the debrief. The standard desktop and mobile cockpit flows also passed against the production build.

Final local verification on `458d2c2` passed `make lint`, `make test` (360 backend and 271 frontend tests), the production frontend build, and the Chromium tests above. The Three.js chunk size warning remains. The timer fix and prior integration are staged in the isolated worktree for team review.

## PR update

The review of `1acf859` against `develop` at `7aec0fb` confirmed four required changes. Register both routers in the app factory, isolate simulated alerts, link the QrX16 cockpit card to Escape and restore focus on exit, and retry result retrieval at zero. All four are present in the staged worktree. The new mobile-map merge applies cleanly alongside that patch.

Validate this tree with the repo lint and test targets, a production frontend build, and Chromium with the existing mobile, desktop, and timer-recovery cases. Package only the validated tree in a merge commit on `feat/cyber-escape` with current `develop`, then update PR #27 targeting `develop`. Keep the author's existing commits. This repo uses GitHub PR #27 as the work item. No TeamBoost task applies.

On `7aec0fb`, `make lint`, `make test` (360 backend and 272 frontend tests), and the production build passed. Chromium verified desktop and mobile navigation and recovery after the first status request failed. Vite still reports the lazy Three.js chunk-size warning. Package the update with `merge(escape): sync develop` and `fix(escape): integrate QrX16 challenge into the cockpit`. PR CI and hosted smoke follow on their respective GitHub and release checkpoints.

## Follow-up review on `88b4830`

Resolve three console findings in the existing PR. Use a deadline to account for suspended browser timers, stop polling when the server confirms the game is missing, and let keyboard focus move when autocomplete has no work. Keep the existing server timer, console style and replay flow.

The touched surfaces are the countdown, result request, and keyboard navigation. Validate clock jumps and resume, HTTP 404 with replay and no additional polls, and both Tab directions with and without completion. Run `make lint`, `make test`, and the frontend production build, then verify the updated PR checks. The hosted smoke remains a release checkpoint.

Local follow-up validation passed lint, 360 backend and 275 frontend tests, and the production build on the same develop base. Chromium verified desktop and mobile cockpit navigation, Tab and Shift+Tab focus, resume at expiry, and replay after a single missing-session response. The planned commit is `fix(escape): recover on resume and preserve keyboard navigation` on the existing PR branch.

## Critical alert priority after the Portale sync

PR review on `b6c94f1` found that an Escape session can cover the critical mission alert. Use the existing native dialog pattern for the critical screen so the browser puts it above Escape and blocks interaction behind it. Require acknowledgment and restore the player's previous focus when the alert clears. The simulation and its timer continue during the interruption.

The touched surfaces are the critical alert dialog and its styling. Validate an alert arriving during active play, keyboard priority and acknowledgment, focus restoration, and the existing failed-acknowledgment path. Use a component regression and Chromium in normal and reduced-motion modes, then run the repo checks and update PR #27.

Local validation passed lint, the production frontend build, 360 backend tests, and 302 frontend tests. The frontend suite passed with one worker after timeouts in the parallel run. Real Chromium verified that a critical alert opened in the top layer during gameplay, kept keyboard focus, ignored Escape, accepted acknowledgment, and restored the game input in both normal and reduced-motion modes. The existing PR branch carries the fix for review.

## Integration with the direct cockpit entry

The sync of PR #27 with develop at `3162a1e` preserves direct entry to the cockpit, the optional Portale intro and the modal alert. The alert still restores focus to the command input after acknowledgment. Both the ordinary alert and active-game regressions exercise the modal cancellation guard.

Local checks passed with 360 backend and 307 frontend tests, lint and the production build. Vitest passed with one worker and a 15-second test timeout after failures in the parallel run. The updated commit needs a fresh GitHub check run after publication.
