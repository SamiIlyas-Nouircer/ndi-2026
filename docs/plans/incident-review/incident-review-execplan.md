# Stabiliser la revue des incidents

La PR #21 doit préserver les routes BodyHealth et incidents après l’intégration de develop. Une réponse de lecture ancienne doit rester sans effet après une décision humaine. Remplacer le lien circulaire par un retour à la carte.

Validation ciblée. Suite backend pour le démarrage FastAPI et la coexistence des routes. Vitest pour les réponses arrivées dans le désordre. Exécuter les vérifications du Makefile et le build frontend. Après la mise à jour de la branche, vérifier la CI de la PR.

L’intégration conserve les deux routeurs FastAPI et adapte le raccourci BodyHealth au routeur React de la PR. Le test de régression retarde une lecture jusqu’après la validation d’un brouillon et vérifie que la décision reste affichée.

Validation locale réussie avec Ruff, pytest (319 tests), Oxlint, Vitest (164 tests) et le build de production Vite. Les vérifications GitHub de la PR restent à exécuter après le push.
