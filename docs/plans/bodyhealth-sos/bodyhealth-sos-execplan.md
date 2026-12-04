# Reliable bodyHealth escalation

The simulated emergency countdown must reach Star Command even after the explorer leaves bodyHealth. Concurrent dashboard requests must never create two automatic SOS entries for the same incident. The bodyHealth skip link should focus the main content.

## Progress

- [x] Compare the direct push on develop with main and confirm the three findings.
- [x] Implement and validate the fixes on fix/bodyhealth-sos.
- [x] Review the patch against the three findings and prepare it for the develop PR.

## Decisions

The app already has process-local stores and runs as one process. Use the FastAPI lifespan to sample bodyHealth once per second with the app clock. Keep the current endpoints and lock one complete health evaluation so incident reconciliation, the deadline check, and the automatic SOS publication use the same state. The existing in-app QG alerts carry the SOS.

Team rules and CONTRIBUTING.md governed this work. The illustrated guide edits and PR #26 live separately from this patch.

## Validation and acceptance

- Touched surfaces — FastAPI lifespan, in-memory care state, existing SOS and HQ alerts, bodyHealth focus routing.
- Risk class — background processing and shared state. A non-lifespan unit test alone cannot prove unattended escalation.
- Required evidence — verify the actual lifespan with the app clock, one HQ alert/SOS without a dashboard request, repeated reads and simultaneous evaluation with one SOS, cancellation on acknowledgement, and skip-link focus without changing the hash. Run the repository's make fmt, make lint, make test, and the frontend production build.
- Deferred validation — the PR's Docker and SonarCloud runs cover integration packaging.
- Release smoke — run an unattended countdown against the local app. Production promotion follows the team's normal review process.

## Verification

The focused concurrency and lifespan tests passed together with the full suite. The production bundle built. The local FastAPI app on port 4184 delivered one automatic SOS to QG at 16 seconds after starting a demo incident, with only QG-side polling. Local coverage is 100% for Python and 99.86% of frontend lines. Docker and SonarCloud validation run on the develop PR.

The branch uses the repository CI and review path. The plan and patch are packaged together as `fix(bodyhealth): fiabiliser le SOS automatique`.
