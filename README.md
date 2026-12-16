# Cités rivales

Un jeu de plateau 3D pour deux joueurs, dans le navigateur, en application PC et en réalité virtuelle.

*A two-player 3D board game for the browser, desktop and VR (WebXR), with serverless peer-to-peer online play. The game and its code comments are in French.*

Chaque joueur bâtit sa cité sur trois Âges, en prenant des cartes dans un marché commun. On gagne par la
suprématie militaire, par le savoir, ou aux points à la fin du troisième Âge. Les règles complètes sont dans
[regles.txt](regles.txt).

Un second jeu se joue sur la même table : **Dés des Neuf Royaumes**, un duel de dés viking, contre l'IA ou à deux.

## Ce que fait le projet

- Table, cartes, cités et monuments en 3D (three.js).
- Partie à deux sur le même PC, ou en ligne avec un code à partager.
- Jeu en ligne de navigateur à navigateur (WebRTC) : seules les actions voyagent, et la partie reprend après une coupure.
- Réalité virtuelle pour les parties en ligne (WebXR), pensée pour le Pico 4.
- Application Windows, Mac et Linux (Electron).

## Lancer le jeu

Dans le navigateur, depuis la racine du dépôt (Python 3 requis) :

```bash
python -m http.server 8123 --directory jeu
```

Puis ouvrir <http://localhost:8123>. Il faut une connexion internet pour charger three.js et PeerJS.

En application PC : voir [app/LISEZMOI.md](app/LISEZMOI.md).

Pour obtenir un seul fichier HTML à ouvrir d'un double-clic (Node.js requis) :

```bash
node outils/construire-jeu.js
```

## Tester les règles

```bash
node outils/tester-moteur.js
```

Ces tests tournent aussi sur GitHub à chaque modification du jeu, avant la construction de l'application.

## Organisation

| Dossier ou fichier | Contenu |
| --- | --- |
| `jeu/engine.js`, `jeu/data.js` | Règles et données des cartes |
| `jeu/table3d.js`, `jeu/modeles.js` | Table et modèles 3D |
| `jeu/reseau.js`, `jeu/relais.js` | Jeu en ligne |
| `jeu/vr.js`, `jeu/vr3d.js` | Réalité virtuelle |
| `jeu/orlog/` | Dés des Neuf Royaumes |
| `app/` | Application PC |
| `outils/` | Tests, construction, saisie des cartes |

## Licence et crédits

Le code du projet est sous [licence MIT](LICENSE). Elle ne couvre pas les éléments suivants :

- **Sons du jeu de dés** : Freesound, CC0 ou CC BY selon le fichier. Auteurs et licences dans [CREDITS.md](jeu/orlog/sfx/CREDITS.md).
- **Musique (`musiques/`) et bruitages (`jeu/sons/`)** : sons libres de droits, de sources tierces. Ils restent soumis aux conditions de leur source.
- **Bibliothèques** : three.js, PeerJS et cannon-es, chacune sous sa propre licence.
