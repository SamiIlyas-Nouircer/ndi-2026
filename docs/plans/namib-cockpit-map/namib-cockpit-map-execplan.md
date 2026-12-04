# NAMIB cockpit map

## Outcome

Open the existing site in a browser without a backend and play the same Sesriem mission shown in the approved NAMIB mockups. Select a destination and route, finish the departure checklist, follow the explorer and two simulated rovers, investigate a scout report, and preview or apply an alternate route.

## Context and scope

Team repository `ndi-2026-khaliha-ala-claude/ndi-2026`. The first prototype was built on `main` at `322e752`, local branch `feat/namib-cockpit-map`. The integration candidate is `feat/namib-map-python`, based on the coworker's `feat/python-namib-scaffold` at `b6392d2`. That branch already has cockpit, checklist, vigilance, HQ and admin log pages. Add the map as the **Carte** link at `#/map`. Keep those pages as authored. This unit changes the frontend, its dependencies, and local demo documentation.

Visual reference: the agreed map-first NAMIB mockups from the team briefing. Use real Sesriem satellite imagery with an open license and maintain the roles, palette, visual hierarchy, and simulation labels that the team already reviewed.

## Active unit and plan

1. Add a local georeferenced satellite image and geographic route fixtures.
2. Implement a responsive, map-led cockpit with deterministic mission playback, clickable actors, and robot evidence.
3. Verify the app against the built production preview at desktop and mobile sizes, then update this plan with the handoff evidence.

## Decisions

- Leaflet renders one local satellite overlay, geographic lines, and three interactive markers without requiring credentials or a GPU-dependent map renderer.
- Coordinates, telemetry, and route choice are local demo data. Keep that boundary in `frontend/src/namib/mission.ts` so the backend can replace the fixture separately.
- The wildlife event identifies a simulated observation. The preview is illustrative, with no claim about the animal's current position or route safety.
- Preserve the Python scaffold's current homepage and API consumers. The demo map runs without calling their API. The data adapter for backend-driven position and alert events is a separate integration after the team agrees on route and incident ownership.

## Run and show the map

From `frontend/`, run `npm ci` and `npm run dev`. Open `http://localhost:5173/#/map`, or use **Carte** in the existing cockpit navigation. For a build check run `npm run build`, then `npm run preview`.

The recorded Python-served demo used `cd backend && .venv/bin/uvicorn app.main:create_app --factory --host 127.0.0.1 --port 4182`.

1. Select Sesriem Canyon and Main access road. Mark all three departure checks and start the mission.
2. The explorer and both rovers move on the map. At the CH2019 observation, playback pauses and opens the evidence. Expand the source receipts to see the two deliveries of `obs-001`.
3. Preview and apply the alternate route. Resume to continue or use **Reset mission** to start again. The **Base camp** view shows the mission snapshot and both rover markers.

### Map and media provenance

The bundled basemap is a bounded WMS render of [EOxCloudless 2016](https://maps.eox.at/), by EOX IT Services GmbH, containing modified Copernicus Sentinel data from 2016–2017. The 2016 layer is licensed [CC BY 4.0](https://cloudless.eox.at/license-non-commercial). This viewport fetch uses layer `s2cloudless_3857`, EPSG:3857, and bounds from `mission.ts`. Attribution appears on the map. The three actor sprites and illustrative camera frame are generated artwork. The app does not perform wildlife inference.

## Testing checkpoint

- Touched surfaces: frontend home route, mission simulation, Leaflet interactions, responsive cockpit, and a bundled still of Sesriem.
- Risk class: interactive state and responsive navigation. No backend, credential, or deployment change.
- Required validation: frontend lint, Vitest and production build. Browser checks for desktop and mobile, route selection, departure checklist, moving markers, scout event/evidence, detour confirmation and reset. Check map-local assets and the existing Python scaffold’s frontend routes.
- Deferred validation: Python API contract, real detector sample, cross-device shared state and any production release smoke.
- Release smoke required: no release requested. The built frontend preview is the demo gate for this unit.

## Progress

- [x] Retrieved the team repository and confirmed the frontend and build entry points.
- [x] Verified the downloaded Sesriem basemap and recorded its provenance.
- [x] Implemented the standalone map and exercised the mission on desktop and mobile.
- [x] Found the Python branch's new frontend. Created a separate local integration candidate to preserve it and added a tested map route.
- [x] Verified the Python-based version in Chromium desktop and mobile, both through Vite preview and through the Python server serving the built frontend.

## Receipt and handoff

- Frontend lint, production build, and all 46 Vitest tests passed. Local frontend line coverage is 96.64%. The new cockpit tests exercise the real Leaflet adapter in jsdom, plus an actual interactive browser replay was checked separately.
- The Python scaffold's Ruff checks and 90 backend tests passed. The integration candidate makes no backend code changes.
- The desktop and mobile browser checks exercised imagery loading with no external requests, actor movement, the checklist, the observation and source receipts, route preview and application, pause/reset, and navigation back to the existing Python cockpit and checklist.
- Scope checkpoint complete for a local frontend handoff. Remote integration and the live mission API remain separate work. The local feature worktree is based on the coworker's Python branch at `b6392d2`.

## Completed unit — map and movement polish

### Assessment and decision

Reviewed the running `#/map` desktop mission through departure, alert, and alternate-route preview. Keep the media and operational hierarchy that already work: real Sesriem imagery, scout evidence on the map, direct route choice, and one readable mission panel. At mission zoom the image is soft and the path bends look angular. The explorer and rover labels crowd near camp during playback. In the detour view the dashed line is cream on pale sand, while the legend shows a darker dashed swatch.

Keep Leaflet and the bundled imagery for the judged mission. Use Google Earth as an optional visual reference only. Google's guidelines say the Earth app may not be embedded, and the Google Maps Platform coverage table lists Namibia for 2D tiles while leaving its Maps 3D column blank. The Google Map Tiles API would also introduce a credential, billing setup, and content-use restrictions. A higher-detail, redistributable Sesriem raster can be assessed independently if the current image still limits readability after the motion and route improvements.

### Proposed implementation order

1. **Make routes readable.** Work in `frontend/src/namib/MissionMap.tsx` and `cockpit.css`. Give the remaining route, traveled trail, and alternate clearly different line treatments. Use a casing for the dashed alternate that survives both bright dunes and dark ridges. Make legend swatches match the map. Prioritize the hazard, selected actor, and destination labels when labels compete. On phones keep the chosen action and hazard area visible together.
2. **Make the three actors behave differently.** In `mission.ts`, interpolate by distance along each path and use short, explicit movement phases. Render marker positions between playback updates in `MissionMap.tsx`. Derive a heading cue from movement. Have CH2019 lead and stop at the observation, QrX16 stage and trail with a separation from the explorer, and the explorer stop at the decision point. Keep figures upright and legible as markers. Favor a clear heading indicator and grounded contact point over animated wheels or a modeled gait in this unit.
3. **Add a predictable camera.** Start with the mission overview, keep the desktop camera steady during playback, and add an opt-in follow control in the field view if it improves phone legibility. Manual panning should disengage follow. On the alert, keep the explorer, observation and route choice in view without jumping the camera during a user's pan. Respect reduced-motion preferences.

### Validation and stop rule

- Surfaces: local playback math, Leaflet marker and camera rendering, CSS route hierarchy, desktop and mobile layout. Frontend behavior and visual regression risk.
- Required when implemented: frontend lint, unit tests, production build, and Chromium playback at 1440×900 and 390×844. Add focused tests that sample movement across unequal segments, confirm CH2019 is stationary after its report, and verify that switching routes preserves the explorer's geographic position. Verify the manual-pan and reduced-motion flows in a real browser.
- Pin the current regression scenario: **Sesriem Canyon → Main access road → departure checklist → CH2019 observation → alternate route → resume → arrival**. Check that one person can identify who stopped, where the report came from, and which path will be used before pressing resume. Confirm that home, checklist and other Python scaffold routes still open.
- Deferred: live coordinates, rover command/control, real inference, hosted-map credentials and deployment smoke.

References: [Google Earth geo guidelines](https://about.google/brand-resource-center/products-and-services/geo-guidelines/) · [Google Maps Platform country coverage](https://developers.google.com/maps/coverage) · [Map Tiles API setup](https://developers.google.com/maps/documentation/tile/get-api-key) · [Map Tiles API policies](https://developers.google.com/maps/documentation/tile/policies)

### Implementation and verification

- The map shows the traveled segment in green, the remaining route in blue, and the alternate in dashed amber. The explorer stops at the shared junction when the scout reports. CH2019 stays at the observation, and QrX16 stages and follows behind the explorer. Applying the detour preserves the explorer's position.
- The field view has an opt-in **Follow explorer** control. Dragging or zooming disengages it. **Recenter on route** restores the overview. Reduced-motion mode keeps position updates and skips marker tweening, heading cues, and camera animation.
- `make lint`, `make test`, and `make build` passed. The suite includes 48 frontend tests and 90 backend tests. Chromium exercised the production build on desktop and mobile, including the alert, alternate route, reduced motion, manual panning, and navigation back to the cockpit and checklist. The desktop run verified arrival and the scout remaining at the observation.
- The local build is available at `http://localhost:4182/#/map` on `feat/namib-map-python`. The movement and rover readings are simulated. The preview uses the existing Satellite imagery for Sesriem.

## Active unit — tiled basemaps and touch navigation

Replace the bounded single-image camera with a pannable online satellite layer and a street layer. Keep the bundled image beneath the satellite tiles for an offline start around Sesriem. Leaflet remains responsible for actor and route overlays. Add an external Google Earth link centered on the mission area. Google Earth has no supported embed or client API, and Namibia is not listed for Maps JavaScript 3D. Satellite tiles are dated imagery. Requests update as the viewport moves, and actors remain the existing simulation.

1. Use the public EOxMaps 2025 WMTS and OpenStreetMap tiles with their attribution. Set an independent native tile zoom for the satellite provider. Allow inspection to zoom 19 and explain the satellite detail limit by offering streets.
2. Enable direct wheel, pinch, double-click, and drag gestures. Manual navigation disengages follow. Keep route overview and follow controls, add 44px touch targets, and offer a larger map on phones without losing the panel below it.
3. Run repo lint, tests and build. Check layer changes and offline fallback, wheel/pinch zoom at 1440×900 and 390×844, panning beyond the old bounds, route reframe, and the pinned scout-detour mission. Verify Windows can open the preview on port 4182.

Testing checkpoint. Touched surfaces are Leaflet basemap and gesture configuration, mobile layout, and layer controls. Main risks are network loss, incorrect attribution, camera resets, and mobile gesture regressions. Require unit and real Chromium tests with actual network and blocked tiles. Physical-device and production smoke remain outside this local preview unit.

Sources: [EOxMaps reuse and attribution](https://maps.eox.at/) · [OSM raster tile usage policy](https://operations.osmfoundation.org/policies/tiles/) · [Google Earth quick reference](https://developers.google.com/maps/documentation/earth/quick-reference)

### Product audit and next additions

The team app already has a simulated cockpit snapshot and forecast, alert rules and acknowledgement, departure and equipment checks, vigilance tests, a base-camp summary, logs and MCP. The map remains a self-contained replay. That leaves the user with two departure and alert flows backed by different state. The next product unit should replace the map's independent state with a shared mission snapshot used by the cockpit, base camp and MCP. Start with API-backed departure readiness, route progress, last-known actor positions with timestamps, and one durable observation with a source URL or receipt. Keep one alert identity across the scout pin, field workflow and QG. Use position age to signal a lost link and keep showing the last known coordinates.

For phones, put active mission status, the next action and the map in one thumb-reachable view. Surface only the most urgent alert during playback. Leave full sensor history and the detailed rover logs a tap away, and put the wider evidence and timeline side by side on the desktop QG. Localize the map labels to match the existing French cockpit. Defer automated snake inference until the core scenario is shared across views. A clearly marked recorded observation is already enough to prove the detection-to-decision loop. The next challenge tie-in is a safe, confirmed MCP acknowledgement or check-in using the same backend action, with provenance visible in the event log.

### Integration checkpoint

The team merged the Python scaffold and switched the current frontend to Preact. The local `feat/namib-map-refresh` candidate starts at `origin/main` commit `cb66799` and preserves those dependencies, the lockfiles and both coverage formats. The older prototype remains in its original worktree. Preview stays on `http://127.0.0.1:4182/#/map`.

### Verification receipt

- On the Preact integration candidate, `make lint`, `make test` and `make build` passed. 49 frontend and 95 backend tests passed. Frontend LCOV line coverage is 96.77%. The worktree changes are local.
- Chromium at 1440×900 and 390×844 loaded the real EOX and OSM tile endpoints. The desktop wheel and mobile pinch both changed map scale and disengaged follow. Recenter restored the route overview. The pinned scout-and-detour flow passed on both layouts, and blocking satellite requests left the bundled map and controls usable. Windows returned HTTP 200 from the systemd user preview.
- Refreshed screenshots are in Windows Downloads under `NAMIB Working App` as `NAMIB-tiles-desktop.png`, `NAMIB-tiles-mobile.png`, and `NAMIB-streets-mobile.png`.

### Staging handoff

Publish the tested map as the `feat/namib-map-refresh` PR into `develop`, the team's staging integration branch. Begin from the team's `main` and land the existing CI YAML fix separately before merging the map. Verify the PR's backend, frontend and Docker checks. The staging branch is the shared test source. The local preview is the running test instance until a staging host is selected.

## Next unit — route selection and rover control

### Outcome and current baseline

On a phone, open the map, pick a destination by tapping a track or choosing a place, compare routes, and start the mission. Give either rover a clear simulated assignment and see what it is doing. The demo finishes when CH2019 reports an observation, the explorer reviews the evidence, and a new route can be accepted from the current position. Carry the existing Sesriem detour through as a regression case.

The current Leaflet map already has wheel and touch zoom, follow, tiled imagery, alerts and three moving actors. `frontend/src/namib/mission.ts` still selects among fixed route IDs and calculates both rover positions from the replay clock. `frontend/src/namib/Cockpit.tsx` owns separate mission state. `backend/app/simulator.py` computes an independent position and rover status. Confirm a shared Sesriem coordinate and mission clock before connecting the API snapshot. UI terminology and touch targets follow `REGLES_EQUIPE.md`; use French for new cockpit labels and stage implementation PRs through `develop`.

### Delivery sequence

1. **Tap-to-route and mobile route sheet.** Use connected permitted demo tracks near Sesriem, splitting track edges at real shared junctions in the fixture. Add small named-place search and an explicit **Choisir sur la carte** mode. A map tap previews a pin and its snapped position on the closest reachable edge within a tolerance. Show a clear out-of-area or no-route state when it cannot be snapped. Dragging, pinching and inspecting existing markers keep their existing behavior. Preview distance, estimated walking time and the reason each route differs. Keep the map at the top of the phone view and put the two route cards plus **Démarrer** in a bottom sheet.
2. **Compute and update routes.** Add a pure path solver alongside `mission.ts`, with per-edge geometry, access and travel time. **Le plus rapide** minimizes time over open edges. **Évite les alertes** reranks feasible routes using current simulated hazard exposure and prefers a longer path only when it lowers that exposure. Hard closures apply to both profiles. Show one card when both choices have the same path. Display why a route was favored and which observations were used, with status and age visible. Use a reproducible graph and let the user confirm a detour from their present location. A destination beyond a hard closure with no viable connection produces an explicit no-route result.
3. **Dispatch rovers from the same map.** Tap a rover or use its card, choose an action, and preview the exact destination or path before dispatch. Start with **Aller à un point**, **Suivre l’explorateur** for QrX16, and **Scout ahead** plus **Ronde proche** for CH2019. Scout-ahead follows selected reachable track points and can stop to attach a camera report. Ronde proche uses a user-selected radius, initially 50, 100 or 200 m in the demo. Display an inspection area and the planned passable loop separately. If a loop is unavailable at that radius, offer a supported patrol route before confirming. Draw the moving loop around the explorer without teleporting the rover. Show its assignment, status and the age of its last report. Keep **Arrêt** reachable without opening another screen.
4. **Share the mission.** After the first slice works locally, move the mission state once to FastAPI. Field and Base Camp then read the same route, progress, rover assignments and observation IDs. Requests must distinguish preview from dispatch. Stale acknowledgements must not override a newer stop or route. Keep any MCP action behind the existing proposal and cockpit approval flow. For the judged demo the positions, hazards and commands remain simulated.

### Phone interaction details

Use a compact status header, map, and bottom sheet with collapsed and expanded states. Keep the bottom action above the safe-area inset. Provide 44 px touch targets, visible focus, route styles distinguishable without color, and reduced-motion behavior. Give destination search and selectable places the same functionality as the map tap for keyboard or screen reader users. Keep the layer selector compact, the selected rover visible during dispatch, and the hazard photo and details one tap from the alert. Use fewer simultaneous labels around the explorer when zoomed out. On desktop, show route comparison and rover details beside the map.

### Google imagery feasibility

Google Earth Standard is no charge as a separate web viewer. Google Earth has no supported embed or client API. The existing external Earth link can stay. For an in-app Google view, use Maps JavaScript API in satellite mode as a second renderer and draw the app's own route, markers and rover paths over it. For a local prototype, the Maps Demo Key supports Satellite mode, markers, clicks, and polylines with a personal Google Account and no billing information, subject to location eligibility and daily quota. For production, use a Google Cloud project with billing enabled, enable Maps JavaScript API, and create an API key restricted to that API and the approved referrers. Keep the key out of the repository. Check the first successful load at Sesriem and set limits before making the option available. The global Dynamic Maps list shows 10,000 free monthly loads and USD 7 per 1,000 loads in the first paid tier.

For an eligible non-EEA billing account, Map Tiles API 2D satellite can use the existing Leaflet renderer with a tile session, Google logo and viewport attribution. It requires billing and a restricted API key and has a separate 100,000 free monthly 2D tile requests allowance in the global price list. New or modified EEA-billed projects cannot use raw 2D satellite or photorealistic 3D tiles, so use the JavaScript API satellite mode if those terms apply. Namibia is listed for 2D; Google Maps 3D coverage is blank. Google imagery is a visual layer. Route availability and simulated hazard decisions come from the mission tracks and observations.

[Google Earth](https://developers.google.com/maps/documentation/earth/quick-reference) · [Google pricing](https://developers.google.com/maps/billing-and-pricing/pricing) · [Maps JavaScript map types](https://developers.google.com/maps/documentation/javascript/maptypes) · [Maps JavaScript setup](https://developers.google.com/maps/documentation/javascript/get-api-key) · [EEA Map Tiles availability](https://developers.google.com/maps/comms/eea/map-tiles) · [Map coverage](https://developers.google.com/maps/coverage) · [Map Tiles policies](https://developers.google.com/maps/documentation/tile/policies)

### Testing and acceptance

- Touched surfaces are map events, mobile layout, local path graph, rover command state and mission event timing. The later API slice adds coordination across clients. The optional Google renderer has its own credential and attribution checks.
- Require lint, tests and production build. Unit cases cover snapping within and beyond tolerance, disconnected destinations, identical routes, competing routes, closures, observation age, dispatch/cancel and stopping a moving rover. Browser scenarios cover tap versus drag, route and rover previews, confirmation, cancel, visible alert and return to the current position when rerouting. Validate at 360 and 390 px phone widths and on desktop, then check a physical phone when available.
- Pin the acceptance demo. Pick canyon destination → compare two options → dispatch CH2019 ahead → receive observation → preview and accept detour without position jump → start and stop a near patrol → verify the same observation in Base Camp once the API slice lands.
- Preserve a playable mission when external imagery is unavailable. Require a credentialed Sesriem comparison and compliant attribution before shipping the optional Google layer. Actual expedition navigation and hardware control require separate validation. No production deployment is part of this plan.
- Planning checkpoint complete. The first build unit is tap-to-route and the phone route sheet, with a small deterministic track graph. No runtime code or billing setup changed during planning.

### First route selection implementation

The local feature branch `feat/map-destination-picker` is previewed at `http://127.0.0.1:4183/#/map`. The destination picker snaps to the bundled track graph within 180 metres. The quicker route minimizes walking-time estimates from the simulated tracks. The lower-exposure route minimizes distance on the flagged approach, then time. Both modes use the same graph and the view marks a route as simulated. Named destinations still run the original scout incident. The manually selected route replays to its pinned destination; dynamic alerts on these routes and rover dispatch are separate implementation units.

For the local Google prototype, start with a [Maps Demo Key](https://developers.google.com/maps/documentation/javascript/demo-key). For a standard key, use website restrictions. Add `http://127.0.0.1:4183/*` and `http://localhost:4183/*` for this preview, and exact approved deployment referrers before publishing. Put the value in the git-ignored frontend `.env.local` under `VITE_GOOGLE_MAPS_API_KEY`. Vite exposes browser keys to clients, so Google Cloud's website and API restrictions are mandatory. The local variable is reserved for the Google renderer and this unit makes no Google Maps API calls.

Verification receipt. Lint and the production build passed, with 74 frontend and 184 backend tests passing. Phone and desktop Chromium exercised an out-of-area tap, a valid destination, the faster and lower-exposure paths, and the departure checklist. The phone check also verified that the map stays inside the viewport after switching selection modes. Windows reached the local preview. Updated screenshots are in Windows Downloads under `NAMIB Working App`.

### Rover dispatch and free-exploration unit

Extend the working picker with explicit free exploration. A pin beyond the track graph can become a direct simulated path, identified as off-track with no hazard comparison. Keep standard track routing as the default. Either rover can preview and travel to a map pin or the explorer's destination. A selectable near patrol moves around the explorer, with a map radius preview and a stop control. A rover can move before or during the explorer's mission. These commands stay in the map simulation.

Verification covers finite coordinates, off-track routing, approach and patrol radius, waypoint arrival, stopping in place, intention preview versus dispatch, and the existing phone picker and scout alert. Use the current local preview at port 4183. No hosted runtime or robot hardware is involved.

Rover and free-exploration verification passed with 78 frontend and 184 backend tests, lint and the production build. Chromium at 390 px exercised an off-track destination, a tapped rover target, a same-destination preview, a 200 m patrol, and stopping. The free-exploration estimate uses a direct line in the simulation. The waypoint and patrol commands can run independently of the expedition clock. The contextual hazard report remains part of the preset scout scenario. The Windows screenshot is `NAMIB-rover-patrol-mobile.png`.

### Google Satellite prototype receipt

The local preview at `http://127.0.0.1:4183/#/map` has an opt-in **Google** map button when the browser key is configured. The current demo key loaded Satellite tiles at Sesriem without billing. The renderer uses Google Maps JavaScript directly, shares route data and actor artwork with Leaflet, accepts the same point-picking and rover operations, and leaves Google attribution visible. Leaflet remains the startup view. A rejected or unreachable Google load returns to the local map. Mobile Chromium verified live Satellite imagery, moving actors, rover dispatch and patrol, switching maps, and fallback after a blocked Maps script. Windows reached the preview. The key and built browser bundle stay ignored by Git. Demo credentials are limited to prototyping and may hit a daily quota.

## Mobile map and shared incident integration

The active unit reconciles PR #31 with the shared incident review that landed on develop in PR #21. The merge overlaps in `frontend/src/namib/Cockpit.tsx`. Keep the API-backed snake observation, evidence receipts, incident link, guide and alternate route, alongside the mobile map controls and CH2019's separate simulated terrain reports. PR #30 targets main and contains the alternative map implementation. PR #31 carries the selected behavior for develop.

- [x] Inspect both map PRs and identify the overlapping branch changes.
- [x] Integrate develop at `458d2c2` into PR #31 and review the combined cockpit.
- [x] Verify the combined cockpit locally.
- [ ] Confirm GitHub checks on the resolved PR head.

### Validation and acceptance

- Touched surfaces — shared incident API client, cockpit playback and responsive navigation, Leaflet and Google map controls.
- Risk class — integration and interactive state. A compile alone cannot verify both observation paths.
- Required validation — run the repository's format, lint, test and frontend build. In Chromium, verify the backend-backed snake receipt view and alternate route, the independent CH2019 terrain report, and mobile layer switching including Google Relief 3D.
- Local preview — build from this branch and run the FastAPI factory on port 4185 so the cockpit and incident API are served together.
- Deferred validation — GitHub Docker and SonarCloud checks on the updated PR. No production deployment is part of this unit.

### Integration receipt

Ruff format and lint, frontend lint and the production build passed. All 330 backend tests passed. The default Vitest run hit a timeout in the separate Liaison IA suite. A full rerun with two workers passed all 233 frontend tests. Chromium verified shared receipts and the guide, the alternate route, the mobile destination flow, a CH2019 terrain report, and Google Relief 3D tilt. The combined preview runs on port 4185.
