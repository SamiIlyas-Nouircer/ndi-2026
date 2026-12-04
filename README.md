# NDI 2026 — Seul dans le Namib

Projet de l'équipe **Claude خليها على** pour la **Nuit de l'Info 2026**.

Sujet : *l'assistance numérique d'un explorateur en conditions extrêmes*. Stéphane Lévin
passe 121 jours seul dans le désert du Namib. Notre application web (pensée mobile) l'aide
à garder toute sa concentration : cockpit numérique, alertes, check-lists et télé-assistance
vers le QG.

Stack : **Python 3.12 + FastAPI** (API) et **React + Vite** (front), servis par une seule
app dans un conteneur Docker.

## Démarrer

```bash
# prérequis : Python 3.12+, Node 22+
make setup        # venv Python + dépendances front
make dev          # API :8080 (auto-reload) + Vite :5173 (proxy /api et /mcp)
```

| Commande      | Effet                                                              |
| ------------- | ------------------------------------------------------------------ |
| `make dev`    | API + front en hot-reload                                          |
| `make test`   | pytest + couverture (Cobertura) puis Vitest + couverture (LCOV)    |
| `make lint`   | ruff (lint + format) et oxlint                                     |
| `make fmt`    | reformate le Python                                                |
| `make build`  | build du front dans `backend/web/dist`, servi par FastAPI          |
| `make docker` | image `ndi-2026` (healthcheck hors ligne)                          |

Doc interactive de l'API : http://localhost:8080/docs

### Déployer (gratuit) : Render + Cloudflare Pages

- **API sur Render** : *New → Blueprint* sur ce dépôt ; `render.yaml` construit le `Dockerfile`
  racine (plan free, branche `main`) et demande les secrets (`NAMIB_*`, `OPENWEATHER_API_KEY`).
  `NAMIB_MCP_ALLOWED_ORIGINS` = l'URL Pages. Le service s'endort après 15 min sans visite
  (~30 s de réveil, état en mémoire remis à zéro) : l'ouvrir une minute avant la démo.
- **Front sur Pages** (projet `ndi-2026`, https://ndi-2026.pages.dev, envoi direct) : `make pages`
  construit le front et le publie avec `functions/`. Variables du projet (tableau de bord Pages) :
  `BACKEND` = URL Render (ex. `https://ndi-2026.onrender.com`), et `VITE_GOOGLE_MAPS_API_KEY`
  dans `frontend/.env.local` au moment du build si besoin. `functions/_middleware.ts` relaie `/api` et `/mcp` vers Render.
- **Déploiement automatique** : à chaque push sur `main`, une fois la CI verte, Render se redéploie
  (`autoDeployTrigger: checksPass`) et le job `pages` de la CI publie le front
  (secrets GitHub `CLOUDFLARE_API_TOKEN` et `CLOUDFLARE_ACCOUNT_ID`). `make pages` reste possible à la main.

### Fonds de carte

Le sélecteur de la carte propose le satellite local, les pistes, Google Satellite et **Relief 3D**. Pour activer les deux fonds Google dans l'application, définir `VITE_GOOGLE_MAPS_API_KEY` dans `frontend/.env.local`, puis redémarrer Vite ou reconstruire le frontend. Utiliser une clé Maps JavaScript API autorisée pour l'origine réellement utilisée. Le lien **Earth ↗** ouvre Google Earth dans un nouvel onglet. Les fonds locaux restent utilisables lorsque Google est indisponible.

## Interface « Portale »

L'app ouvre le cockpit par défaut. L'intro « Portale » reste disponible via **Accueil**
(`#/accueil`), avec un accès direct au cockpit même pendant le chargement :
préchargeur blanc (grand logotype pâle, compteur jusqu'à 100 % calé sur les octets réellement
téléchargés), la photo du désert grandit depuis le centre, la lumière de la carte de verre
s'allume en vacillant, puis le titre « Seul dans le Namib / Jamais seul » apparaît mot à mot. Au
défilement, l'écran reste épinglé : la caméra avance, la carte se tourne vers nous, son contour
s'allume, elle se remplit de blanc et déborde de l'écran ; le second écran « Tout est prêt / avant
de partir » apparaît avec la carte qui flotte et suit le pointeur. **Entrer dans le cockpit** mène
à l'app. Animations GSAP + ScrollTrigger (seule dépendance ajoutée, `gsap` 3.15.1 épinglée, chargée
uniquement sur cette page), police Geist, images hébergées par Uberdesigner. Avec
`prefers-reduced-motion`, pas de compteur ni de zoom : un simple fondu entre les deux écrans.

Dans le reste de l'app : palette terracotta / sable / crépuscule / encre (contrastes AA vérifiés),
cartes en verre, cibles tactiles de 56 px. Une alerte **critique** prend tout l'écran (pulsation
terracotta → encre, grande icône, un seul bouton « J'ai compris ») avec son (Web Audio) et
vibration ; une alerte attention sonne une fois, sans bloquer l'écran.

### Démo jury en 2 minutes : le coup de chaleur

1. **0:00** — ouvrir **Accueil** : l'intro compte jusqu'à 100, faire défiler à travers la carte
   de verre jusqu'à « Tout est prêt », cliquer **Entrer dans le cockpit**.
2. **0:20** — Cockpit : 47 °C l'après-midi, vent, constantes, robots QrX16 (mule) et CH2019
   (garde, détection de serpents), prévisions avec risque de tempête.
3. **0:40** — onglet **bodyHealth**, scénario **Coup de chaleur** : la peau du corps 3D vire au
   rouge, cœur et cerveau pulsent, la conduite à tenir s'affiche, l'escalade vers le QG démarre
   (15 s). La carte météo signale la chaleur (extrême l'après-midi, en hausse le matin).
4. **1:05** — revenir au **Cockpit** : l'alerte critique prend tout l'écran, sonne et vibre ;
   un seul geste, **J'ai compris**.
5. **1:20** — **Check-list** : vérification de sortie → verdict prêt / pas prêt et pourquoi
   (eau, batteries, matériel).
6. **1:35** — **IA** : la mission MCP `preparer_sortie` enchaîne `find_safe_window` (prochain
   créneau sous X °C et sans tempête) pour décider du départ en raid ; ses propositions
   attendent un clic humain sur le cockpit (voir [docs/MCP.md](docs/MCP.md)).
7. **1:50** — **QG** : la synthèse « Star Command » (nominal / attention / danger) résume l'état
   de l'explorateur pour le QG, sans appel radio.

## Les 4 chantiers du sujet

Chaque chantier = un module backend + une page front, pour travailler en parallèle sans conflits.

| Chantier | Backend | Front | Contenu |
| -------- | ------- | ----- | ------- |
| **Cockpit numérique** | `app/cockpit.py` | `pages/Cockpit.tsx` | environnement, position, constantes, robots, prévisions |
| **Alertes** | `app/alerts.py` | `components/AlertBanner.tsx` | règles (coup de chaleur, déshydratation, tempête, serpent, batterie), acquittement |
| **Check-list & sorties** | `app/checklist.py` | `pages/Checklist.tsx` | protocoles quotidiens/hebdo, vérification du sac avant de quitter le camp |
| **Télé-assistance vie** | `app/vigilance.py`, `app/hq.py` | `pages/Vigilance.tsx`, `pages/HQ.tsx` | test de réaction, référence personnelle, synthèse QG « Star Command » |
| **Télé-assistance vie : bodyHealth** | `app/bodyhealth*.py` | `bodyhealth/` (page `#/bodyhealth`) | constantes, corps 3D (repli 2D sans WebGL), incidents et premiers secours, escalade auto, SOS, météo |

Socle commun :

- `app/simulator.py` : capteurs simulés et déterministes (désert à 47 °C, sol à 70 °C, tempêtes
  de sable, marche quotidienne, robots QrX16 et CH2019). À remplacer par de vraies sources en
  gardant les mêmes dataclasses.
- `app/logs.py`, `app/middleware.py` : logs JSON corrélés par `request_id`, crashs récupérés avec la stack.
- `app/textmode.py` : version terminal (curl) sur 80 colonnes.
- `app/mcp.py` : serveur MCP.

## API

| Méthode | Route | Rôle |
| ------- | ----- | ---- |
| GET | `/api/cockpit` | instantané capteurs (texte pour curl) |
| GET | `/api/cockpit/forecast?hours=` | prévisions horaires + risque de tempête |
| GET/POST | `/api/alerts` | alertes (`?active_only=true`) / en lever une |
| POST | `/api/alerts/evaluate` | appliquer les règles aux capteurs actuels |
| POST | `/api/alerts/{id}/ack` | acquitter |
| GET | `/api/tasks` · POST `/api/tasks/done` `{task_id}` | protocoles de mission |
| GET | `/api/equipment` · PATCH `/api/equipment/{id}` | matériel et batteries |
| POST | `/api/sortie/check` | prêt à partir ? manquants, batteries, eau, poids |
| GET | `/api/vigilance` · POST `/api/vigilance/tests` | tests de réaction |
| GET | `/api/hq/summary` | synthèse QG : nominal / attention / danger |
| GET | `/api/bodyhealth` | bodyHealth : constantes, risque, zones du corps, incidents et premiers secours (texte pour curl) |
| GET | `/api/bodyhealth/history?points=` · `/api/bodyhealth/weather` | tendances toutes les 10 min · météo avec alertes tempête / chaleur |
| POST | `/api/bodyhealth/sensor` · `/scenario` · `/reset` | bracelet relié ou non, scénarios de démo, retour aux capteurs |
| POST | `/api/bodyhealth/incidents/{id}/ack` · `/resolve` | « Je vais bien » (stoppe l'escalade de 15 s) · résoudre |
| GET/POST | `/api/bodyhealth/sos` · POST `/sos/{id}/ack` | journal SOS / SOS manuel vers le QG · acquitter |
| POST | `/api/escape/games` | Cyber Escape : nouvelle partie d’entraînement (chrono serveur) |
| GET | `/api/escape/games/{id}` · `/files/{nom}?source=` | état de la partie · fichiers des énigmes déverrouillés |
| POST | `/api/escape/games/{id}/answer` · `/hint` · `/abandon` | réponse vérifiée côté serveur · indice (−15 s) · abandon |
| GET | `/api/escape/record` | meilleur score |
| GET | `/api/admin/logs`, `/api/admin/logs/stats` | explorateur de logs |
| POST | `/api/debug/fail?kind=` | démo : `error`, `db`, `panic` |
| POST | `/mcp` | serveur MCP |

## Défis

| Défi | En place |
| ---- | -------- |
| **Développez façon TPS** (Toyota) | `.github/workflows/tps-challenge.yml` (copié tel quel, ne pas modifier). Couverture backend en Cobertura (pytest-cov) et front en LCOV (Vitest), toutes deux reprises par le pipeline Toyota. |
| **curl-moi ça** | `curl <host>/` affiche le cockpit, les alertes et les prévisions en texte UTF-8 sur 80 colonnes. Aussi `/api/cockpit`, `/api/alerts`, `/api/hq/summary`. `?format=text` pour forcer. |
| **Un café, deux sucres, trois erreurs dans les logs** | logs JSON (stdout + mémoire), `request_id` partout, composants métier (`alerts`, `checklist`, `vigilance`, `mcp`…), page `#/admin/logs`. |
| **IA qu'à demander (MCP)** | 10 outils dont `find_safe_window` (créneau de sortie sûr), clés lecteur / opérateur, propositions validées par un clic humain sur le cockpit (aucun outil pour valider), mode jury, bouclier anti-injection, prompts et ressources, activité en direct sur la page `#/ia`. Guide et démo : [docs/MCP.md](docs/MCP.md). |
| **Cyber Escape** | Page `#/escape` : le robot mule QrX16 est piraté, 5 énigmes dans une console (César, réseau, hameçonnage, secret dans le code source, binaire ASCII) pour le reconstruire en 3D avant le coup de chaleur. Réponses, chrono et score vérifiés par `app/escape.py`. Guide : [docs/CYBER_ESCAPE.md](docs/CYBER_ESCAPE.md). |

Avant de commencer : [REGLES_EQUIPE.md](REGLES_EQUIPE.md) (règles de la nuit), puis
[CONTRIBUTING.md](CONTRIBUTING.md) (comment coder et tester).
