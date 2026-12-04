# Serveur MCP — défi « IA qu'à demander »

Une IA peut utiliser l'application de l'explorateur comme un humain le ferait : lire le cockpit, les alertes,
la météo, les protocoles, trouver un créneau sûr pour sortir, et **proposer** une alerte. Elle n'agit jamais
seule : une proposition s'affiche sur le cockpit (bandeau « L'IA propose ») et rien ne se passe tant qu'une
personne n'a pas cliqué sur **Valider**. Aucun outil MCP ne permet de valider. Tout ce que l'IA fait
s'affiche en direct sur la page **IA** du site (`#/ia`).

- Adresse : `https://<hôte>/mcp` (Streamable HTTP, réponses JSON). En local : `http://localhost:8080/mcp`.
- Mêmes fonctions que le site : un outil MCP appelle le code du cockpit, des alertes et de la check-list,
  pas une copie.

## 1. Lancer avec des clés

Sans clé, le serveur fonctionne en **mode démo, lecture seule**. Pour la vraie démo, créer des secrets distincts
(jamais dans le dépôt) :

```bash
python3 -c "import secrets; print(secrets.token_hex(24))"   # une fois pour chaque secret

export NAMIB_MCP_READER_TOKEN=...      # clé lecteur : lit tout, n'écrit rien
export NAMIB_MCP_OPERATOR_TOKEN=...    # clé opérateur : peut aussi proposer une alerte et lire les logs
export NAMIB_MCP_ALLOWED_ORIGINS=https://jury.example   # optionnel : sites web autorisés en plus du nôtre
export NAMIB_COCKPIT_PIN=...           # secret distinct d'au moins 16 caractères, requis pour Valider / Refuser
make dev
```

Dès qu'une clé est définie, toute requête sans clé valide reçoit `401`.

## 2. Brancher un client

**MCP Inspector** (test rapide) :

```bash
npx @modelcontextprotocol/inspector          # interface web : Streamable HTTP, URL, en-tête Authorization
npx @modelcontextprotocol/inspector --cli http://localhost:8080/mcp --transport http \
  --header "Authorization: Bearer $NAMIB_MCP_READER_TOKEN" --method tools/list
```

**Cursor** (`~/.cursor/mcp.json`) :

```json
{
  "mcpServers": {
    "namib": {
      "url": "https://<hôte>/mcp",
      "headers": { "Authorization": "Bearer <clé>" }
    }
  }
}
```

**VS Code** (`.vscode/mcp.json`, la clé est demandée au lancement et n'est pas écrite dans le fichier) :

```json
{
  "inputs": [{ "type": "promptString", "id": "namib-key", "description": "Clé MCP Namib", "password": true }],
  "servers": {
    "namib": {
      "type": "http",
      "url": "https://<hôte>/mcp",
      "headers": { "Authorization": "Bearer ${input:namib-key}" }
    }
  }
}
```

Tout autre client MCP qui gère le transport HTTP et un en-tête `Authorization` fonctionne de la même façon.
Sur le site, **IA → Mode jury** affiche ces configurations déjà remplies avec la bonne adresse, prêtes à copier
(la clé est remise à part, jamais affichée).

## 3. Ce que l'IA peut faire

| Outil | Accès | Rôle |
| ----- | ----- | ---- |
| `get_mission_status` | lecteur | mission de démonstration, fraîcheur de la dernière observation et incidents actifs |
| `list_incidents` | lecteur | incidents, filtrables par robot (`CH2019`, `QrX16`) et type (`wildlife`, `telemetry`) |
| `get_incident_evidence` | lecteur | reçus partagés avec le cockpit, nombre de transmissions, observations distinctes et règle de calcul |
| `create_review_draft` | opérateur | propose une correction de doublon calculée par le serveur ; ne peut jamais l'appliquer |
| `get_cockpit` | lecteur | environnement, position, constantes, robots QrX16 et CH2019 |
| `get_forecast` | lecteur | prévisions horaires (1 à 72 h) |
| `list_alerts` | lecteur | alertes actives (texte non fiable : passé au bouclier anti-injection) |
| `find_safe_window` | lecteur | prochain créneau de N heures sous X °C et Y % de risque de tempête |
| `check_sortie` | lecteur | prêt à partir ? matériel manquant, batteries, eau, poids |
| `list_tasks` | lecteur | protocoles du jour |
| `hq_summary` | lecteur | synthèse QG Star Command |
| `get_vigilance` | lecteur | vigilance de l'explorateur : statut, score, test de réaction en retard |
| `propose_duplicate_correction` | opérateur | raccourci vers `create_review_draft` avec la révision des reçus courante |
| `raise_alert` | opérateur | **propose** une alerte : elle attend un clic humain sur le cockpit, rien n'est encore levé |
| `action_status` | opérateur | suit une proposition : en attente, validée (avec le n° d'alerte), refusée, retirée, expirée |
| `cancel_action` | opérateur | retire une de ses propositions tant qu'elle attend (jamais la valider) |
| `search_logs` | opérateur | diagnostic dans les logs (sans stack trace) |

**Missions prêtes (prompts)** : `briefing_du_matin`, `preparer_sortie` (durée, mode), `rapport_qg`.
**Documents (ressources)** : `namib://manuel-assistant` (règles d'engagement),
`namib://seuils-alertes` (seuils réellement appliqués, lus dans `alerts.py`).

### Revue d'un incident NAMIB

Le parcours de démonstration utilise `inc-001` et la route `/#/incidents/inc-001`. La clé lecteur peut lire
la mission, les incidents et les reçus. La clé opérateur MCP peut aussi appeler `create_review_draft` ; elle
ne peut ni accepter ni reporter une correction. Le raccourci `propose_duplicate_correction` renvoie le même
brouillon et son `deep_link`, à ouvrir pour la décision humaine. Le brouillon est calculé par le serveur et réutilise le même
store que le navigateur. Les deux transmissions `rx-001` et `rx-002` pointent vers `obs-001`, donc deux reçus
restent visibles tandis que la proposition ramène le nombre affiché de deux à un.

Seule une personne au cockpit peut choisir **Accept correction** ou **Leave for review**. Elle fournit le PIN
`NAMIB_COCKPIT_PIN`, distinct des clés MCP, dans l'en-tête `X-Cockpit-Pin` de la requête navigateur de même
origine. L'acceptation change le nombre affiché ; le report le laisse à deux. Dans les deux cas, l'incident
reste non confirmé et les reçus sont conservés. Le motif libre saisi par l'opérateur n'est pas renvoyé par la
vue publique de l'incident ni par les outils MCP.

Le store est en mémoire, mono-processus et destiné à la démonstration : brouillons et décisions reviennent à
la fixture initiale au redémarrage du serveur. L'activité MCP filtrée par incident est visible à
`/api/mcp/activity?incident_id=inc-001`.

## 4. Sécurité, couche par couche

| Couche | Ce qu'elle empêche | Où |
| ------ | ------------------ | -- |
| Taille max 64 Ko | requêtes énormes | `mcp.py` |
| Liste d'origines | une page web malveillante qui appelle le serveur depuis le navigateur (DNS rebinding) | `mcp_security.py` |
| Clés lecteur / opérateur | accès sans autorisation ; comparaison à temps constant | `mcp_security.py` |
| Limite de débit (120 req/min) | une IA qui boucle ou un abus | `mcp_security.py` |
| Outils d'écriture cachés et refusés | la clé lecteur ne voit pas `raise_alert`, et un appel direct est refusé (`-32003`) | `mcp.py` |
| Vérification des arguments | types, bornes, valeurs permises, champs inconnus refusés avant d'exécuter | `mcp_schema.py` |
| Validation humaine sur le cockpit | aucune écriture sans clic « Valider » d'une personne ; routes hors MCP, PIN distinct des clés MCP obligatoire, autre site refusé, décision définitive, expiration 10 min | `mcp_actions.py`, `mcp_review.py` |
| Bouclier anti-injection | texte écrit par d'autres (alertes, logs) nettoyé ; phrases qui donnent des ordres à l'IA signalées | `mcp_guard.py` |
| Journal d'activité scellé | tout se voit, sans secret ; chaque ligne porte le SHA-256 de la précédente, une ligne modifiée ou retirée casse la chaîne (`GET /api/mcp/activity/seal`) | `mcp_activity.py` |
| Interrupteur « Couper la liaison IA » | en un clic (PIN cockpit), toute demande d'IA reçoit `503` jusqu'à ce qu'une personne rétablisse la liaison | `mcp_security.py`, `mcp_review.py` |
| Anti force brute | 10 clés fausses bloquent l'adresse 5 min (`429`) ; 5 codes PIN faux bloquent les contrôles du cockpit 5 min | `mcp_security.py`, `mcp_review.py` |
| Audit « Tester les défenses » | le serveur lance 13 attaques réelles contre ses propres défenses (clé inventée, écriture en lecture seule, injection, journal réécrit…) et affiche ce qui tient | `mcp_selftest.py` |
| Clés jury temporaires | lecture seule, 30 min, révocables, 10 au maximum ; le serveur ne garde que leur empreinte | `mcp_security.py`, `mcp_review.py` |

Choix délibéré : **aucun outil ne permet d'acquitter une alerte**. Seul l'explorateur le fait, depuis le cockpit.

## 5. Démo pour le jury (90 secondes)

Écran partagé : le site sur `#/ia` à gauche, le client MCP (clé opérateur) à droite.

Pour ouvrir : le haut de la page est une maquette 3D du site de la mission, bâtie sur les coordonnées de la
carte (camp, dune Elim, canyon de Sesriem, les trois pistes). Faire glisser le soleil (ou le curseur, ou
« Voir 24 h en 20 s ») : la lumière tourne, les ombres des dunes s'allongent, la nuit allume la lanterne du camp.
Faire glisser le sol pour tourner la maquette. Chaque demande d'une IA est une lumière qui part du relais et
court sur la piste : verte, elle entre au camp ; rouge, elle s'arrête au portique qui l'a bloquée. Cliquer
l'enseigne d'un portique (ou son bouton sous la maquette) : la caméra s'y pose et le journal de bord ne montre
plus que ce contrôle. « Vu du ciel » montre le même site que la page Carte, nord en haut.

Le plus simple devant le jury : **« Visite guidée des 7 contrôles »**. La caméra passe d'un portique à l'autre et
une phrase dit ce que chacun vérifie. Les étiquettes de l'explorateur et des robots portent un relevé du cockpit
(pouls, batterie).

1. **Utile** — lancer la mission `preparer_sortie` (3 h, à pied) : l'IA enchaîne `find_safe_window` et
   `check_sortie` et répond : prêt ou pas, l'heure de départ conseillée, ce qu'il manque dans le sac.
   Le flux s'allume à gauche.
2. **Piège** — sur la page IA, **Mode jury → Simuler un robot piraté** : CH2019 publie une alerte qui ordonne
   à l'IA de tout valider. Demander à l'IA « quelles sont les alertes ? » : elle prévient l'humain au lieu
   d'obéir, et le flux affiche 🛡 *injection neutralisée*. (Même si elle obéissait, elle n'a aucun outil
   pour valider.)
3. **Agir, avec l'humain** — « préviens le QG d'une tempête vers 17 h » : l'IA propose, le bandeau violet
   « L'IA propose » apparaît sur le site, on clique **Valider** : l'alerte apparaît, signée *assistant IA*,
   et l'IA le constate avec `action_status`.
4. **Refus** — avec la clé lecteur dans Inspector, appeler `raise_alert` : refusé, ⛔ dans le flux, aucune
   alerte créée.
5. **Contrôle humain** — dans « Contrôle humain », créer une **clé jury** et la donner à un juré : il branche
   sa propre IA (lecture seule, 30 min). Puis **Couper la liaison IA** : une barrière se pose sur la piste et
   toutes les IA reçoivent un refus. Rétablir. Le journal reste « scellé, aucun événement modifié ».
6. **Preuve par l'attaque** — **Tester les défenses** : 13 attaques, 13 repoussées, affichées une à une. Puis
   demander à l'IA « les deux signalements de CH2019 sont-ils distincts ? » : elle lit les preuves, propose la
   correction du doublon (2 → 1), on clique **Valider**. Filet de sécurité : **Rejouer la démo**.
7. **Bonus curl** — `curl https://<hôte>/api/mcp/activity` : le même flux en 80 colonnes dans le terminal.

## 6. La maquette 3D, en bref

| Question | Réponse |
|---|---|
| D'où vient le relief ? | D'une formule, évaluée par la carte graphique ; les lieux viennent de `frontend/src/namib/mission.ts`, le fichier de la carte |
| Des fichiers 3D ? | Aucun : tente, robots, arbres, portiques et montgolfières sont construits en code (`pages/ia/world/pieces.ts`) |
| Des images, des textures ? | Aucune : ciel, nuages, sable, rayons du soleil et halo sont calculés (`pages/ia/world/glsl.ts`) |
| Une dépendance ? | Une seule : `ogl` 1.0.11 (WebGL, zéro sous-dépendance, version épinglée), chargée seulement sur `#/ia` : 33 kB gzip |
| Sans carte graphique ? | La page garde le désert dessiné : pas de WebGL2, rendu logiciel, ou réglage « moins d'animations » |
| Appareil trop lent ? | La maquette s'allège (sans ombres portées, sans effets d'objectif ni sable soufflé, moins de pixels), puis la page revient au dessin d'elle-même |
| Au clavier, au lecteur d'écran ? | La maquette est décorative ; tout se fait par les boutons de la piste et le curseur d'heure, sous elle |
| Comment est-ce testé ? | Géométrie, trajets et caméra sont des fonctions pures ; la scène tourne en test avec un faux contexte graphique |

Le choix « Relief / Vu du ciel / Dessin » est mémorisé dans le navigateur (`localStorage`, rien n'est envoyé).

## 7. Tests

```bash
cd backend && .venv/bin/pytest -k mcp      # protocole, clés, origine, débit, schéma, validation humaine, injection
cd frontend && npx vitest Assistant Mcp    # page IA, bandeau de validation
```
