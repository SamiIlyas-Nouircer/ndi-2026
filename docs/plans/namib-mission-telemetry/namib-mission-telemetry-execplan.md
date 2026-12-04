# NAMIB mission telemetry and field response

## Purpose

An explorer leaves Sesriem Camp and can tell what changed, which device reported it, where it happened, and what they can do next. One server-driven simulation connects the map, the existing interactive bodyHealth model, the illustrated field guide, and Star Command. The jury can follow the same event end to end in 90 seconds, on a phone and a QG screen.

This plan applies the team rules in `REGLES_EQUIPE.md`, the contribution workflow, and the commands in `Makefile`. The current planning baseline is `develop` at `27a0f26` in the existing `ndi-2026-develop-verify` worktree. The feature branch is `feat/namib-mission-telemetry`. The hackathon branch and PR workflow governs this workstream.

## Progress

- [x] Read the field-guide gist and the two-page 2018 brief. Compare current desktop and 390 px captures with the two map/bodyHealth concepts.
- [x] Trace the map replay, backend simulator, anatomy highlights, alert delivery, incident evidence and QG. Inspect the overlapping work in PR #26.
- [x] Build and test the backend telemetry slice with a deterministic Sesriem replay.
- [x] Connect map markers, field alerts, bodyHealth highlights and the QG feed for the pinned warning run.
- [ ] Integrate the map-first layout and contextual illustrated guides.
- [ ] Run the integrated demo, record evidence, and prepare the review handoff.

**Active unit** is polishing and verifying the map and health layout, then adapting the remaining PR #30 scan and reroute ideas. The backend slice runs on the existing lifespan clock and has focused tests for unattended packet production, order and duplicate rejection, freshness, mission reset, and separate QG and field acknowledgements.

The two-browser check ran against the Vite and FastAPI dev servers. It proved the shared field and QG run, duplicate observation receipts, the 55% simulated hydration warning, contextual guide, stale QrX16, QG acknowledgement and reset. The warning run uses the bodyHealth classification and anatomy components with the run's own samples. The standalone critical simulation and SOS are separate and have not yet been connected to this run. Google menu and camera behavior passed the stubbed integration tests. The local key made the control selectable, but live Google relief did not become ready in the browser check. The local map remained usable.

The pinned shared browser run was `6983f6321ae94a6dbbff77368205a3f1`, with hydration event `6983f6321ae94a6dbbff77368205a3f1:3` acknowledged on the QG browser. At phone widths of 360 and 390 px, the 844 px viewport has a 611 px map. Chromium verified sheet expansion, return to the map, the health entry, and zoom tools under their toggle. Captures are in `mockups/map-bodyhealth/telemetry/` in the shared workspace. The full backend suite and the 309-test frontend suite passed. The later sound refinement also passed focused alarm and map tests.

The three additional PR #30 observations are in the current CH2019 catalogue. A rover reaching a flood-wash point is covered by the cockpit test. Live destination changes during a walk, the automatic scan mode and its mapped coverage trail remain open.

## What exists today

| Surface | Current behavior and integration point |
| --- | --- |
| Mission map | `frontend/src/namib/Cockpit.tsx`, `mission.ts`, and `roverMotion.ts` own a browser clock, positions, route selection and robot orders. Keep the map providers, destination picker, route choices and free-roam behavior. Move the pinned demo's sampled positions to the server in the first slice. |
| Backend | `backend/app/simulator.py` returns deterministic snapshots on demand through `cockpit.py`. It already synthesizes environmental readings, vitals, positions and robot battery/status. Sesriem Camp in the map differs by roughly 53 km from the backend simulator's camp. Mixing those positions would also put the wrong coordinates in a guide draft or QG report. |
| Human telemetry | `bodyhealth.py`, `bodyhealth_care.py` and the existing lifespan monitor in `main.py` classify vitals, reconcile incidents, and can send an automatic simulated SOS without a viewer. The standalone app already supports scenarios, trends, sensor availability and incident acknowledgement. `Anatomy3D.tsx` and `anatomy.ts` highlight affected structures or a systemic state, with `BodyMap.tsx` as the 2D fallback. |
| Teammate work | Open PR #26 adds a separate BodyGuard health API, streaming, manual reports, custom telemetry and richer anatomy/catalog work. Build against the bodyHealth contract in current `develop`. Recheck with its owners before changing that contract and reuse a single health evaluation path if #26 lands. |
| Alerts and evidence | `alerts.py`, `AlertBanner.tsx` and `alarm.ts` already provide alerts, acknowledgement, beeps and optional vibration. The map and health routes return before the shared alert outlet. `evaluate_now` evaluates the older snapshot on request. `incidents.py` contains the seeded `inc-001` observation and receipt review. |
| Guide and QG | `FieldGuide.tsx` and `fieldGuideData.ts` ship illustrated cards for a small cut, a snake sighting and a reported scorpion sting, with a local QG draft. `pages/HQ.tsx` uses `hq.py`. Run-scoped telemetry and a shared event timeline are missing. |

The original brief assigns CH2019 to watch the camp with unspecified sensors and QrX16 to follow and support the explorer. Camera, GNSS, signal-strength, equipment and environment readings in this plan are proposed simulation channels. [2018 expedition brief](https://www.nuitdelinfo.com/materiel_communication/2026/sujets/LaNuitDeLInfo2026-Sujet-2-Explorateur-2018.pdf) · [Field-guide gist](https://gist.github.com/AdamNgazzou/480b7eb5954aca35ac9e2e3c011a2d0b) · [BodyGuard PR #26](https://github.com/ndi-2026-khaliha-ala-claude/ndi-2026/pull/26)

## Decisions

- **One authored scenario first.** Use the map's Sesriem Camp and canyon coordinates. Define a pinned server-side run fixture with the same track and stable checkpoints. Add a contract check to catch drift from the existing map route data. During that run, explorer position, robot position, incident context, and QG content all use its run ID and timestamps. Keep the current custom-route preview and robot controls on their verified path until their commands have backend ownership. After the demo works, move waypoint, follow, stop and patrol to the same authority and keep only presentation interpolation in the browser.
- **Simulate devices as producers and ingest their messages.** The fixture emits typed packets on a server tick. The app ingests them through one internal validation path and updates snapshots, the event journal and rule outcomes. Start with an explicitly armed, resettable demo on one FastAPI process and bounded in-memory data. A read-only API exposes run state and recent events, plus a demo start/reset command following the existing scenario controls. Reuse the app clock and lifespan pattern. No public device-ingestion endpoint or external services are needed for this tranche.
- **Use one health incident and one alert per episode.** Route simulated wearable samples into the existing bodyHealth assessment. Reuse its incident and simulated SOS authority. Make warning publication explicit where needed and keep the same stable alert identity across map and health UI refreshes. Use contextual guide IDs and evidence links as typed data. Field acknowledgement, recovery and QG acknowledgement represent distinct actions.
- **Keep simulation provenance visible.** Robot equipment or an air-temperature packet does not establish a medical condition. A camera observation remains unconfirmed evidence. Age, missing fields and sensor disconnects remain visible. Hydration is a simulated estimate and must retain its source label. Clinical copy or illustrations of first-aid technique need an editorial and safety review before they are presented as real-world instructions. Keep the demo limited to labeled scenarios and in-app QG and SOS actions. [CDC Yellow Book heat guidance](https://www.cdc.gov/yellow-book/hcp/environmental-hazards-risks/heat-and-cold-illness-in-travelers.html) · [WHO snakebite reference](https://www.who.int/news-room/fact-sheets/detail/snakebite-envenoming)
- **Preserve the real body explorer.** Reuse the 3D anatomy, layer toggles, highlights, recenter, attribution, and fallback. Apply NAMIB typography, ivory panels, forest green controls and existing contrast tokens. Keep the standalone bodyHealth entry and reuse its content in the integrated health view.
- **Carry forward the useful parts of Tarek's map.** PR #31 already brought free-roam selection and simulated soft sand and rockfall observations from PR #30 into `develop`. Adapt PR #30's live destination changes, explicit CH2019 auto/manual scan controls, coverage trail, and the remaining scorpion, steep terrain and flash-flood observations into the current planner and robot view. Use simulated, unconfirmed observations and label a detour as reducing exposure to a known hazard. Keep turn-by-turn state and actor selection in the current map rather than adopting the alternate cockpit wholesale. [Tarek's PR #30](https://github.com/ndi-2026-khaliha-ala-claude/ndi-2026/pull/30) · [Integrated PR #31](https://github.com/ndi-2026-khaliha-ala-claude/ndi-2026/pull/31)
- **Make in-app Google relief discoverable.** Both Google renderers remain in `MissionMap.tsx`. The development checkout lacked the build-time `VITE_GOOGLE_MAPS_API_KEY` setting. Restore the approved local value in the ignored environment file and verify rendering, tilt and rotation. Show why Google layers are disabled when the setting is absent. Keep the external Earth link and the local fallback for unavailable Google imagery.
- **Keep delivery scoped.** Land through review on `develop` in small, independently testable units. Leave Toyota's workflow unchanged. Real hardware, new detection models, real emergency dispatch, persistence across restarts, and offline reload with a new service worker are later work. A production promotion requires the team's usual approval.

## Plan of work

### 1. Produce and ingest a repeatable run

Use CH2019 for GNSS, battery, link and a recorded camera observation. Use QrX16 for GNSS, battery, link, and one equipment reading such as water reserve. Feed a separate synthetic wearable source into the existing pulse, temperature, SpO₂ and hydration display. Track freshness per source and show the last good sample with its age on link loss. Each packet carries run ID, source ID, stable event or sample ID, observed time, received time, typed values with units, and position when the source has one. Use ordered sequence numbers within a run and prevent old packets from replacing fresh status. An observation ID stays stable when its delivery is retried.

The backend stores a latest snapshot and a bounded recent journal. Design the tick so ingest, state updates, and deduplication are atomic for the run, and avoid lock inversion with the existing care store. A pause or reset on the demo control must have defined clock and outcome semantics. A reset creates a new run ID and read cursors cannot cross into the old run. Build deterministic tests by advancing the injected clock rather than sleeping. Record one sample received, one repeated delivery discarded, and one stale device in the run timeline.

### 2. Share the run across the map, health panel and QG

Map markers read the latest accepted positions and interpolate briefly for smooth movement. Stop extrapolating when a source is stale. The robot sheet shows battery, link, last packet, most useful sensor, and recent events. The observation opens existing evidence with receipt count distinguished from sighting count. The heat/hydration scenario carries one shared event through the map, bodyHealth, and QG. A systemic warning lights the whole-body indicator. A separately declared limb incident uses its appropriate region. Keep those two cases readable in the 2D fallback.

Mount one persistent mission alert outlet across the map and health routes. A warning uses a compact banner and health marker. A critical case uses the existing modal pattern with a clear action, predictable focus restoration, and reduced-motion support. Audio is user-enabled on a tap. One event rings once per client session across polling and tab changes within the app, with an independent visual indicator and optional vibration. Acknowledgement silences the episode. It preserves the history and allows a distinct recurrence or severity escalation to surface. The QG timeline links each event to its source and last known explorer position.

### 3. Polish the map-first layout and the field guide

- At 360 and 390 px, target at least 65% of the viewport as an interactive map in the default collapsed state. Use one lower sheet with Mission, Santé or Robots content and a clear expand/collapse control. Main map controls are layers and recenter. Move guide, QG and secondary tools into one reachable menu. Keep zoom gestures and an accessible button alternative. Account for safe areas and keep attribution visible.
- Tapping the explorer brings up the health preview with current status, vitals and measurement age. Tapping Santé opens the real anatomy panel. Closing it returns to the same position, zoom and selected route. Desktop shows map and health side by side, with only the active detail panel open. The model loads on demand. Test map resize, touch gestures, overlay focus and keyboard navigation.
- Link the wildlife observation to the existing sighting card. Link the health warning to a reviewed heat/hydration card with the observed reading, source, freshness and clear escalation copy suitable for the demo. Keep the three existing guides available, improve their illustrated step navigation, and use text and alt descriptions that remain usable if images fail. Add ankle and arm guides only after editorial review for this tranche or the follow-up. Keep the guide usable during a connection interruption after the view and its resources have loaded.
- Let the explorer copy an accurate local draft or use the existing simulated SOS path when appropriate. Show actual transport status. An acknowledged QG receipt requires a QG action. A failed request keeps the local draft intact.

Visual references live in the shared workspace at `mockups/map-bodyhealth/`, including the current captures and the two generated concepts. Follow their map-first hierarchy and palette. Use the current anatomical model in place of the generated mannequin, and consolidate both mockup menus into one.

## Validation and acceptance

- **Touched surfaces** — FastAPI lifespan and app state, typed telemetry and public read shapes, robot movement and freshness, health incident and SOS policy, map/bodyHealth integration, and accessibility of alarm and guide.
- **Risk class** — shared data contract, timed background work and concurrent state, plus safety-sensitive demo behavior and mobile interaction.
- **Required backend proof** — injected-clock tests for nominal and stale transitions, out-of-order and duplicate packets, invalid ranges and units, reset isolation, simultaneous tick/read/ack, one alert per episode, distinct recurrence, and no automatic SOS from a robot sighting or from missing data. One lifespan test proves event emission with no writes or reads from a web client after arming.
- **Required frontend proof** — integration tests with real payload shapes for rendering an alert and routing it to guide/evidence, source and age display, warning and critical presentation, once-per-event sound, audio-disabled fallback, keyboard focus restoration and route retention. Verify the existing map picker and robot actions, 2D fallback and standalone bodyHealth. Exercise touch and desktop mouse interactions.
- **Runtime and regression** — use `make dev` with Vite on 5173 and FastAPI on 8080. Probe `/api/health`. Run `make fmt`, `make lint`, `make test`, and `npm --prefix frontend run build`. Confirm Docker and SonarCloud on the PR. Capture before and after at 360/390 px and 1440 px. Repeat one run with imagery blocked and one with audio blocked. Verify a native Windows frontend build if imports or asset paths change.
- **Deferred validation** — real radio or hardware intake, clinical verification, multi-worker persistence, and offline reload. Release smoke is required if promoted to a shared demo host. Confirm the same scripted run opens in two browsers on the host and that all actions remain in simulation.
- **Finish line** — record browser captures, an event ID that can be matched in the same run across field and QG, test and CI links, and PR review outcomes. Resolve actionable issues before staging acceptance. Promote only through the normal team workflow. A leaderboard rank is an aspiration. Demo consistency, readable UI and the evidence above are the delivery criteria.

## Pinned jury walkthrough

1. Start the selected Sesriem scenario on one phone, with Star Command open on a second screen. Confirm both identify the same demo run.
2. CH2019 reports a possible snake. The marker shows when and where it recorded the observation. Open the evidence and sighting guide, and demonstrate that a repeated delivery leaves one sighting.
3. The simulated wearable reports declining hydration. One warning appears, the explorer opens Santé from the map, the systemic indicator and measured value agree, and the warning links to the guide.
4. Open QG and match the source, event ID and position. Demonstrate acknowledgement or a confirmed simulated SOS in the separate critical fixture. Interrupt a robot link and show the stale state. Close the health pane and return to the original map view.

## Session posture

This is a mission anchor for implementation through validation and review. Continue from this plan with `$build-loop`, `$execution-planning` and `$testing-strategy`. Use the repo's FastAPI wiring and review workflow for the applicable units. Work in the existing worktree and preserve unrelated work. The planning request authorizes this plan and goal setup. Deploy, promotion to main, and real-device or external emergency integrations are outside this setup.
