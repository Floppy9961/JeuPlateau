# Cités rivales — application PC

Le jeu du dossier `jeu/` dans sa propre fenêtre (Electron), sans navigateur. C'est le même code que la version
HTML : mêmes règles, même réseau. On peut donc jouer en ligne entre l'application et un navigateur.

Ce que l'application apporte :

- la carte graphique la plus puissante du PC est utilisée, même avec des pilotes que Chrome refuse ;
- le jeu ne ralentit pas quand la fenêtre est en arrière-plan ;
- three.js et PeerJS sont inclus : démarrage immédiat, plateau jouable hors connexion (sur ce PC) ;
- fenêtre agrandie au lancement, **F11** plein écran, **F12** outils de développement, **Ctrl+R** recharger.

## Télécharger l'application

À chaque modification de `jeu/` ou `app/` poussée sur GitHub, l'onglet **Actions** du dépôt construit
l'application (« Application PC »). Ouvrir la dernière construction réussie, puis en bas de la page :

- `Cites-rivales-Windows` : `Cites-rivales-installation.exe` (installe le jeu avec un raccourci) et `Cites-rivales-portable.exe` (se lance directement, sans installation) ;
- `Cites-rivales-Mac` : un `.dmg` (non signé : clic droit → Ouvrir la première fois) ;
- `Cites-rivales-Linux` : un `.AppImage`.

Windows peut afficher « Windows a protégé votre ordinateur » (application non signée) : *Informations
complémentaires* → *Exécuter quand même*.

## Lancer depuis le dépôt (Node.js 22 requis)

```bash
cd app
npm install
npm start
```

`npm run dist` construit l'installateur pour le système en cours (dans `app/dist/`).
