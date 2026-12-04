# Portale integration recovery

## Scope

Restore a direct cockpit entry on `develop` after PR #32. Keep the intro accessible at `#/accueil` and provide a direct cockpit link even while the intro's optional resources are loading. Keep the new critical alert while making its full-screen keyboard behavior match its modal semantics.

## Review and work

- [x] Compare `7d60eac` against its first parent `dc5e8c9`.
- [x] Restore the bare route and limit external resources to the optional intro.
- [x] Use the browser's modal behavior for the critical alert.
- [x] Verify the production build and the actual cockpit and keyboard flows, then package the repair for `develop`.

The entry regression combines a default route change with hidden navigation and an unbounded wait for external photos. The critical alert uses a regular div with modal semantics, which leaves the cockpit in the keyboard focus order.

## Validation

- Touched surfaces — SPA entry and route selection, optional assets, critical alert focussing.
- Risk class — navigation availability and critical alert interaction.
- Required validation — frontend lint, build, full tests, and Chromium at mobile width with remote assets stalled. Exercise the standalone map route and tabbing, escape and acknowledgement in a critical alert.
- Deferred validation — GitHub Docker and SonarCloud checks for the fix PR. No production promotion is in this unit.

## Verification

Chromium reproduced both regressions at 390 px before the patch. After the patch it entered the cockpit with remote assets blocked, returned from the stalled optional intro, navigated to the map and bodyHealth, and kept keyboard navigation inside the critical alert until acknowledgement. The production build, lint, backend suite and all 259 frontend tests passed. The preview runs on port 4185.

The PR review also found that the intro could start before its stylesheet registered the font faces. The intro now waits up to 1.5 seconds for the stylesheet and fonts and removes the stylesheet on failure so a late font cannot change the layout. The production build, lint, all 330 backend tests and 264 frontend tests passed. Mobile Chromium exercised font success, a stalled stylesheet and direct cockpit navigation during the wait.
