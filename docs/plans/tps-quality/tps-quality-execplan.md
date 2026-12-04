# Toyota TPS quality recovery

## Outcome

Restore a verified green Quality Gate and establish contest eligibility on the team repository. Preserve the organizer-supplied caller and use normal PR review. Team rules reserve `main` merges to Firas. Hosted score and contest eligibility depend on the organizer's scoring pipeline and GitHub settings.

## Evidence and sequence

1. The hosted leaderboard snapshot at 19:42 UTC on December 3 lists rank 14, 16.68 points, and `eligible: false`. Identity passed. It counted three commits and showed 0% coverage, no test report, and Security E. Treat that snapshot separately from current SonarCloud evidence.
2. On `main` at `cb66799`, Toyota run `47193998067` collected Cobertura and LCOV. Public SonarCloud shows 99.0% overall coverage, 99.2% new-code coverage, Security C, Maintainability A and 0.0% duplication. Only `new_security_rating` fails. Open `githubactions:S7637` (`AaI9Oun3MvlHzKDQ3bV-`) points to Toyota's mandatory `quality.yml@v1` call in `.github/workflows/tps-challenge.yml`. The workflow run itself can succeed while `SonarCloud Code Analysis` fails.
3. Ask Toyota to provide an approved SHA-pinned caller or an official resolution for their template. Their rules disqualify modified callers. Keep the rule active and the finding visible until Toyota responds. No team token is required for this diagnosis.
4. GitHub reports no classic protection or active rules for `main`. The CI syntax fix already has three passing checks on PR #5. The PR does not have a SonarCloud check. Team owners should establish and verify the actual PR gate before requiring it, then protect `main` with that check, team CI, and PR review. A post-merge Toyota scan cannot block a PR. Avoid duplicating the pending CI fix.
5. After template resolution, read back the Sonar gate, test and dependency reports, and leaderboard. Verify the organizer counts at least 20 genuine night commits. Bundle real work into small tested commits and keep the gate green. Coverage has already cleared the 60% cap and the 80% new-code gate, so prioritize eligibility and security over adding tests for points alone.

Testing checkpoint. Touched surfaces are read-only GitHub, SonarCloud and leaderboard investigation. Repository or quality settings changes need a verified PR check and organizer direction on the workflow. Required proof is a green check visible on a real PR and mandatory on `main`, both report formats parsed, no critical/high dependencies on the last score, and the organizer marking the team eligible. No app deployment is involved.

[Leaderboard data](https://haingue.github.io/nuitdelinfo2026/data/leaderboard.json) · [Toyota rules](https://github.com/Haingue/nuitdelinfo2026#-contraintes-déligibilité) · [SonarCloud finding](https://sonarcloud.io/project/issues?id=ndi-2026-khaliha-ala-claude_ndi-2026&issues=AaI9Oun3MvlHzKDQ3bV-) · [Toyota run](https://github.com/ndi-2026-khaliha-ala-claude/ndi-2026/actions/runs/47193998067)

## Score recovery receipt

- Toyota's latest inspected artifact recorded both Python and Node suites passing. Trivy reported zero high or critical findings in the runtime Python lock and frontend npm lock. GitHub's commit endpoint returns 30 commits since the leaderboard's December 3 12:00 UTC+01:00 window start. The published leaderboard still shows its older three-commit snapshot. Do not manufacture commits or change timestamps to increase the count.
- Applying the published calculator to the inspected artifacts gives 33/60 quality while red, assuming the scorer picks up the dependency report. A green gate and Security A would bring this to 60/60, a 27-point quality gain. Ending green also removes the 10-point red-gate malus. If 15/60 is the valid baseline for the active scorer version, 60/60 clears the 30-point gain needed to cap Kaizen's slope at 20. Ranking, resilience, Heijunka, and score refresh still depend on the official run. The published leader in the checked snapshot has 93.22.
- Team owner action is gated on organizer guidance and a PR-level SonarCloud check. Existing PR #5 fixes the YAML parse failure and already passes backend, frontend and Docker. It has no SonarCloud check run to require yet. Keep the registered `@v1` reference until the organizer confirms a permitted resolution.

Suggested message for Toyota

> Bonjour, pour Claude خليها على, le dernier scan analyse bien LCOV et Cobertura et affiche 99 % de couverture. Le seul échec du Quality Gate est `githubactions:S7637` sur la référence `Haingue/nuitdelinfo2026/.github/workflows/quality.yml@v1` du fichier d'appel fourni, que le règlement interdit de modifier. Pouvez-vous fournir un modèle épinglé à un SHA approuvé ou nous indiquer votre procédure officielle, ainsi que le check SonarCloud à rendre obligatoire avant fusion des PR ? Le leaderboard affiche encore 3 commits alors que l'API GitHub en retourne 30 depuis le début de la fenêtre affichée.

## Admin access

The connected GitHub account already has repository admin permission. GitHub branch protection and SonarCloud project permissions are separate. Any teammate can ask Toyota about the supplied workflow. The organizer owns approval for a changed caller. The team should require `SonarCloud Code Analysis` only after it is verified on a PR, then confirm a failing gate blocks that PR and a passing gate clears the requirement. The existing `SONAR_TOKEN` runs successfully and is already stored in GitHub Actions secrets.

## Staging and branch protection

The staging branch is `develop`. The normal CI runs backend, frontend and Docker on the PRs that target it. Keep the registered Toyota workflow as supplied. The separate `SonarCloud PR Gate` job runs for PRs into `main`, reuses the Python Cobertura and frontend LCOV artifacts, and waits for the real gate result. Pull requests from forks cannot access the scan token. An authorized teammate can review the fork changes and bring them into a branch in the team repository for validation. The scanner action and its artifact and checkout actions are pinned to full commit SHAs.

1. Open a promotion PR from `develop` to `main`. Verify that backend, frontend, Docker and **SonarCloud PR Gate** run. Open the Sonar report and verify both coverage formats were imported. Confirm the job fails when Sonar returns a red gate.
2. In GitHub Settings → Branches, create a rule matching `main`. Enable **Require a pull request before merging** and **Require status checks to pass before merging**. Select **backend**, **frontend**, **docker**, and **SonarCloud PR Gate** once the last check has completed successfully. Select GitHub Actions as their expected source where offered. Do not allow bypassing if everyone including admins must follow the rule.
3. Keep `develop` on backend, frontend and Docker checks. SonarQube Cloud's Free plan supports PR analysis for the default branch, which is currently `main`.
4. Recheck the Toyota gate on `main` independently. The known `S7637` finding on the organizer's workflow can still keep the overall gate red even when a PR passes its new-code check.

[GitHub branch protection](https://docs.github.com/en/repositories/configuring-branches-and-merges-in-your-repository/managing-protected-branches/managing-a-branch-protection-rule) · [SonarQube Cloud PR analysis](https://docs.sonarsource.com/sonarqube-cloud/analyzing-source-code/pull-request-analysis)

## Promotion PR #10 recovery

The first promotion scan ran on `09a9249`. Sonar reported new coverage of 69.5% and Security C. Component metrics showed test files as executable application lines, and S6389 pointed to the literal bidi character in the sanitizer fixture.

- Classify pytest and Vitest tests as test sources while retaining the whole analysis scope. Make the sanitizer fixture use a Python Unicode escape and keep its assertions.
- Use actual uncovered application behavior to choose additional regression tests. Compare reports and verify the promoted commit's hosted gate before calling it green. Stage through a PR into `develop` and let the existing promotion PR rerun. Main merge remains with Firas.
- Validation checkpoint. CI classification and test code only. Verify actionlint, repo lint, pytest with Cobertura, Vitest with LCOV, production build and the live promotion gate. The Toyota caller and quality thresholds remain the contest baseline. No deployment is needed for this change.

Local verification passed with actionlint, 174 pytest tests, 58 Vitest tests and the production build. Pytest reported 99% combined statement and branch coverage, and Vitest measured 99.03% of frontend lines. New cockpit tests cover keyboard and touch control handoff and reopening the same scout result from base camp and the field. CI reanalysis is the authority for the promotion score.

## Couverture avant promotion de develop

Base bc8db7e sur la PR #18. SonarCloud mesure 97,0 % global et 93,5 % sur le code nouveau. Il reste 36 lignes et 92 issues de condition, dont 27 et 74 sur le code nouveau. Ajouter des tests de comportement pour la caméra Google, les erreurs de chargement, le guide, les commandes de mission et les petits écarts restants relevés par SonarCloud. Garder le périmètre d’analyse, les workflows et les règles de fusion.

Validation du lot. Tests Vitest avec doublures SDK et état de l’interface, pytest pour les chemins API ciblés, make lint, make test, build frontend. Relever l’analyse SonarCloud de la PR #18 sur le SHA exact après intégration à develop. Approbation humaine et promotion à main restent du ressort de l’équipe. Les tests SDK couvrent la logique de notre adaptateur local.

Résultat local. 220 tests Python, couverture des lignes et des branches à 100 %. 117 tests Vitest, couverture des lignes à 99,73 % et des branches à 94,77 %. Les cas couvrent la caméra, les erreurs SDK, les brouillons, les filtres de journaux et les annulations. Les chemins restants demandent une vérification sur le rapport SonarCloud de promotion.

## Suivi des deux dernières lignes frontend

Référence SonarCloud de la promotion #18 à 98,8 % global, 97,6 % sur le code nouveau, deux lignes et 50 issues de condition restantes. Couvrir le montage réel de l’application et l’échec d’accès à une piste déconnectée. Pour les cartes, tester les états reproduisibles de mouvement réduit, de caméra et de chargement ou démontage du SDK. Ne pas forcer des états internes impossibles.

Validation de ce lot de tests frontend. Vitest ciblé, couverture LCOV, suite complète, lint et build. Le résultat attendu est un démarrage testable et un refus explicite pour un trajet inaccessible sans élargir le contrat du produit. Livrer via une nouvelle PR vers develop. Aucun déploiement requis.

Résultat local du suivi. Les deux lignes visées sont exercées. 121 tests Vitest, 99,91 % des lignes et 96,11 % des branches. La seule ligne restante dans LCOV est dans un fichier de fixtures de test. Lint, build et 220 tests backend passent. GitHub valide la PR de suivi et la mesure SonarCloud définitive attend la prochaine promotion de develop vers main.
