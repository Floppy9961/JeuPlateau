// Cités rivales en application pour PC (Electron) : le jeu du dossier « jeu », tel quel, dans sa propre fenêtre.
// Même code que la version navigateur, donc mêmes règles et même réseau : on joue en ligne contre quelqu'un
// qui a ouvert le jeu dans son navigateur. Ce qui change :
// - la carte graphique la plus puissante est demandée, sans liste noire de pilotes ;
// - le jeu tourne à plein régime même en arrière-plan (pas de ralentissement des minuteurs ni du rendu) ;
// - three.js et PeerJS sont fournis avec l'application : démarrage immédiat, sans attendre un CDN.
// Raccourcis : F11 plein écran, F12 outils de développement, Ctrl+R recharger.
const { app, BrowserWindow, protocol, net, shell } = require('electron');
const path = require('path');
const { pathToFileURL } = require('url');

// Les fichiers du jeu : à côté de l'application une fois installée, sinon dans le dépôt.
const JEU = app.isPackaged ? path.join(process.resourcesPath, 'jeu') : path.join(__dirname, '..', 'jeu');
// Bibliothèques chargées depuis un CDN par index.html : servies depuis l'application.
const LOCALES = {
  'https://cdnjs.cloudflare.com/ajax/libs/three.js/r128/three.min.js': 'node_modules/three/build/three.min.js',
  'https://cdnjs.cloudflare.com/ajax/libs/peerjs/1.5.4/peerjs.min.js': 'node_modules/peerjs/dist/peerjs.min.js',
};

// Carte graphique dédiée et pilotes acceptés même s'ils figurent sur la liste noire de Chromium.
app.commandLine.appendSwitch('force_high_performance_gpu');
app.commandLine.appendSwitch('ignore-gpu-blocklist');
app.commandLine.appendSwitch('enable-gpu-rasterization');
app.commandLine.appendSwitch('enable-zero-copy');
// Fenêtre cachée ou en arrière-plan : la partie en ligne continue au même rythme.
app.commandLine.appendSwitch('disable-renderer-backgrounding');
app.commandLine.appendSwitch('disable-background-timer-throttling');
app.commandLine.appendSwitch('disable-backgrounding-occluded-windows');

// Le jeu est servi sous « app://jeu/ » : une origine fixe et sûre, où localStorage, fetch (les sons)
// et le presse-papiers fonctionnent comme sur un site.
protocol.registerSchemesAsPrivileged([
  { scheme: 'app', privileges: { standard: true, secure: true, supportFetchAPI: true, corsEnabled: true, stream: true } },
]);

function servir() {
  protocol.handle('app', async (req) => {
    const chemin = decodeURIComponent(new URL(req.url).pathname).replace(/^\/+/, '') || 'index.html';
    const fichier = path.normalize(path.join(JEU, chemin));
    if (!fichier.startsWith(JEU + path.sep)) return new Response('Interdit', { status: 403 });
    if (chemin === 'index.html') {
      let html = await (await net.fetch(pathToFileURL(fichier).toString())).text();
      for (const url of Object.keys(LOCALES)) html = html.replace(url, `app://jeu/@local/${encodeURIComponent(url)}`);
      return new Response(html, { headers: { 'content-type': 'text/html; charset=utf-8' } });
    }
    if (chemin.startsWith('@local/')) {
      const local = LOCALES[decodeURIComponent(chemin.slice(7))];
      if (!local) return new Response('Introuvable', { status: 404 });
      return net.fetch(pathToFileURL(path.join(__dirname, local)).toString());
    }
    return net.fetch(pathToFileURL(fichier).toString());
  });
}

function ouvrirFenetre() {
  const fen = new BrowserWindow({
    width: 1600,
    height: 950,
    minWidth: 960,
    minHeight: 600,
    show: false,
    backgroundColor: '#14110e',
    title: 'Cités rivales',
    autoHideMenuBar: true,
    webPreferences: {
      backgroundThrottling: false,
      contextIsolation: true,
      sandbox: true,
      spellcheck: false,
    },
  });
  fen.setMenu(null);
  fen.once('ready-to-show', () => { fen.maximize(); fen.show(); });

  // Liens externes (s'il y en a) : dans le navigateur, pas dans la fenêtre du jeu.
  fen.webContents.setWindowOpenHandler(({ url }) => {
    if (/^https?:/.test(url)) shell.openExternal(url);
    return { action: 'deny' };
  });
  fen.webContents.on('will-navigate', (e, url) => { if (!url.startsWith('app://')) e.preventDefault(); });

  fen.webContents.on('before-input-event', (e, input) => {
    if (input.type !== 'keyDown') return;
    if (input.key === 'F11') fen.setFullScreen(!fen.isFullScreen());
    else if (input.key === 'F12') fen.webContents.toggleDevTools();
    else if ((input.control || input.meta) && input.key.toLowerCase() === 'r') fen.webContents.reload();
    else return;
    e.preventDefault();
  });

  // « ?appareil=pc » : la version PC complète (salle, décor, souris), quel que soit l'écran.
  fen.loadURL('app://jeu/index.html?appareil=pc');
}

app.whenReady().then(() => {
  servir();
  ouvrirFenetre();
  app.on('activate', () => { if (!BrowserWindow.getAllWindows().length) ouvrirFenetre(); });
});

app.on('window-all-closed', () => { if (process.platform !== 'darwin') app.quit(); });
