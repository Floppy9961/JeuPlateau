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

// Les modules de orlog/ en un script classique (un fichier ouvert d'un double-clic ne charge pas de modules) :
// chacun dans sa fonction, ses « import » deviennent des constantes, ses « export » l'objet qu'elle rend.
// Ne gère que les formes utilisées ici : import { a } / import * as X, export const|class, export { a, b }.
function regrouperOrlog() {
  const ordre = ['sfx_defaults.js', 'sfx.js', 'lib/cannon-es.js', 'table.js', 'jeu.js'];
  const nomModule = (f) => '__orlog_' + f.replace(/\W/g, '_');
  const morceaux = ordre.map((f) => {
    const dossier = path.posix.dirname(f);
    const cible = (rel) => {
      const c = path.posix.normalize(path.posix.join(dossier, rel));
      if (!ordre.includes(c)) throw new Error(`orlog/${f} : import inconnu ${rel}`);
      return nomModule(c);
    };
    const exports = [];
    let code = lire('orlog/' + f)
      .replace(/^\s*import \* as (\w+) from '([^']+)';/gm, (_, n, rel) => `const ${n} = ${cible(rel)};`)
      .replace(/^\s*import \{([^}]+)\} from '([^']+)';/gm, (_, noms, rel) => `const {${noms}} = ${cible(rel)};`)
      .replace(/^export \{([^}]+)\};?/gm, (_, noms) => { exports.push(...noms.split(',').map((n) => n.trim()).filter(Boolean)); return ''; })
      .replace(/^export (const|let|class|function) (\w+)/gm, (_, mot, n) => { exports.push(n); return `${mot} ${n}`; });
    if (/^\s*(import|export)\b/m.test(code)) throw new Error(`orlog/${f} : import/export non pris en charge`);
    if (exports.some((n) => /\sas\s/.test(n))) throw new Error(`orlog/${f} : « export … as » non pris en charge`);
    return `const ${nomModule(f)} = (() => {\n'use strict';\n${code}\nreturn { ${[...new Set(exports)].join(', ')} };\n})();`;
  });
  return morceaux.join('\n');
}

async function construire() {
  let html = lire('index.html');

  html = html.replace(/<link rel="stylesheet" href="([^"]+)">/g, (_, f) => `<style>\n${lire(f)}\n</style>`);

  // Dés des Neuf Royaumes : ses modules regroupés en un script (esbuild), ses modèles et ses sons intégrés
  // sous leur chemin (window.ORLOG_FICHIERS, lu par orlog/table.js et orlog/sfx.js).
  const orlog = {};
  const types = { '.glb': 'model/gltf-binary', '.mp3': 'audio/mpeg', '.json': 'application/json' };
  for (const dossier of ['orlog/models', 'orlog/sfx']) {
    for (const f of fs.readdirSync(path.join(JEU, dossier))) {
      const type = types[path.extname(f)];
      if (type) orlog[`${dossier}/${f}`] = `data:${type};base64,` + fs.readFileSync(path.join(JEU, dossier, f)).toString('base64');
    }
  }
  html = html.replace('<script type="module" src="orlog/jeu.js"></script>',
    () => scriptIntegre(`window.ORLOG_FICHIERS = ${JSON.stringify(orlog)};\n`) + '\n' + scriptIntegre(regrouperOrlog()));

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
