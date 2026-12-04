# Défi Cyber Escape — « QrX16 sous attaque »

En pleine mission, un virus prend le contrôle du robot mule **QrX16**, qui transporte l'explorateur.
Ses 5 modules tombent. Le joueur, seul ingénieur sécurité en ligne, a **5 minutes** avant le coup de
chaleur de l'explorateur pour reconstruire le robot, pièce par pièce, depuis une console.

Depuis le cockpit, ouvrez **Cyber Escape · Entraînement QrX16** sur la carte du robot. La page est aussi disponible dans l’onglet **Escape** (`#/escape`). Backend : `backend/app/escape.py`. Front : `frontend/src/escape/`.

## Les 5 énigmes, dans l'ordre

Une énigme ne se débloque qu'une fois la précédente résolue (le fichier suivant reste verrouillé).

| Module | Thème | Fichier | Commande |
| ------ | ----- | ------- | -------- |
| 🦿 LOCOMOTION | Cryptographie : chiffre de César | `message_qg.txt` | `login <code>` |
| 🛡️ BLINDAGE | Réseau : trouver la machine qui envoie le virus | `trafic.log` | `bloquer <ip>` |
| 🦾 BRAS | Hameçonnage : le vrai domaine d'un faux mail | `mail_urgent.txt` | `signaler <domaine>` |
| 👁️ CAPTEURS | Web : secret dans le code source d'une page | `maintenance.html` | `sudo <motdepasse>` |
| ⚛️ NOYAU | Binaire : encodage ASCII | `noyau.bin` | `reboot <code>` |

Outils de la console : `aide`, `objectif`, `ls`, `cat`, `source`, `cesar <texte> <n>`, `table`, `ping`,
`indice`, `scan`, `statut`, `historique`, `son on|off`, `clear`, `quitter` ; ↑/↓ pour l'historique, Tab pour compléter.

## Règles

- 5:00 au chrono, **−10 s** par mauvaise réponse, **−15 s** par indice (une seule fois par énigme).
- Score : `marge × 10 − indices × 100 − erreurs × 30 + 500` ; 3 étoiles sans indice, ≤ 1 erreur et ≥ 2:30 de marge.
- À la fin, l'écran « Ce que vous avez appris » explique chaque faille et comment s'en protéger.

## Pourquoi on ne peut pas tricher

- Les réponses, le chrono, les pénalités et le score sont **sur le serveur**. Le navigateur ne reçoit un
  fichier qu'une fois son module débloqué, et jamais une réponse : impossible de gagner en lisant le
  JavaScript. Seule exception, voulue : l'énigme web, où lire le code source **est** l'énigme.
- Le chrono tourne côté serveur : une partie dont le temps est écoulé est perdue, même si la page dit autre chose.
- Identifiants de partie aléatoires (`secrets.token_urlsafe`), réponses limitées à 200 caractères, 200 parties max en mémoire.

## Lien avec le reste de l'application

- **Simulation** : l’intrusion et son état sont affichés dans la console du jeu. Les alertes opérationnelles restent dédiées à la mission.
- **Logs** : chaque étape est tracée avec le composant `cyber` (page `#/admin/logs`).
- **Robot 3D** : three.js chargé seulement à l'ouverture de la console ; repli SVG 2D sans WebGL.

## Solution (pour le jury)

<details><summary>Afficher</summary>

`login DUNE42` · `bloquer 172.16.99.8` · `signaler verif-compte.xyz` · `sudo SIROCCO` · `reboot OASIS`

</details>
