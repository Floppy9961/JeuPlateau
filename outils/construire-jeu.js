// Assemble le jeu en un seul fichier HTML, à copier sur n'importe quel PC et à ouvrir d'un double-clic :
// feuille de style, scripts (y compris three.js et PeerJS, téléchargés ici une fois) et sons y sont intégrés.
// Usage : node outils/construire-jeu.js  →  « Cités rivales/Cités rivales.html »
const fs = require('fs');
const path = require('path');

const RACINE = path.join(__dirname, '..');
const JEU = path.join(RACINE, 'jeu');
const SORTIE = path.join(RACINE, 'Cités rivales');
const FICHIER = path.join(SORTIE, 'Cités rivales.html');

const lire = (f) => fs.readFileSync(path.join(JEU, f), 'utf8');
// « </script> » dans un script intégré fermerait la balise trop tôt.
const scriptIntegre = (code) => `<script>\n${code.replace(/<\/script/gi, '<\\/script')}\n</script>`;

async function telecharger(url) {
  const r = await fetch(url);
  if (!r.ok) throw new Error(`${url} : ${r.status}`);
  return r.text();
}

async function construire() {
  let html = lire('index.html');

  html = html.replace(/<link rel="stylesheet" href="([^"]+)">/, (_, f) => `<style>\n${lire(f)}\n</style>`);

  const sons = {};
  for (const f of fs.readdirSync(path.join(JEU, 'sons')).filter((f) => f.endsWith('.mp3'))) {
    sons[f.slice(0, -4)] = 'data:audio/mpeg;base64,' + fs.readFileSync(path.join(JEU, 'sons', f)).toString('base64');
  }

  const balises = [...html.matchAll(/<script src="([^"]+)"><\/script>/g)];
  for (const [balise, src] of balises) {
    const code = /^https?:/.test(src) ? await telecharger(src) : lire(src);
    const avant = src === 'sons.js' ? `window.SONS_INTEGRES = ${JSON.stringify(sons)};\n` : '';
    html = html.replace(balise, () => scriptIntegre(avant + code));
  }

  fs.mkdirSync(SORTIE, { recursive: true });
  fs.writeFileSync(FICHIER, html);
  console.log(`${path.relative(RACINE, FICHIER)} (${(fs.statSync(FICHIER).size / 1e6).toFixed(1)} Mo)`);
}

construire().catch((e) => {
  console.error('Échec :', e.message);
  process.exit(1);
});
