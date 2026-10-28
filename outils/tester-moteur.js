// Tests automatiques du moteur (jeu/data.js + jeu/engine.js), sans navigateur.
// Usage : node outils/tester-moteur.js   (code de sortie 1 si un test échoue)
const fs = require('fs');
const path = require('path');
const vm = require('vm');

// Les deux scripts partagent leurs déclarations comme dans la page : on les exécute dans un même contexte.
const JEU = path.join(__dirname, '..', 'jeu');
const contexte = vm.createContext({ console });
for (const f of ['data.js', 'engine.js']) vm.runInContext(fs.readFileSync(path.join(JEU, f), 'utf8'), contexte, { filename: f });
const { Jeu, AGE_I, MONUMENTS, DECOUVERTES } = vm.runInContext('({ Jeu, AGE_I, MONUMENTS, DECOUVERTES })', contexte);

let echecs = 0;
let reussis = 0;
function test(nom, f) {
  try {
    f();
    reussis++;
  } catch (err) {
    echecs++;
    console.error(`✗ ${nom}\n    ${err.message}`);
  }
}
function verifier(cond, msg) { if (!cond) throw new Error(msg); }
const egal = (a, b, msg) => verifier(a === b, `${msg} : ${JSON.stringify(a)} au lieu de ${JSON.stringify(b)}`);

// Hasard des tests, à graine lui aussi : un échec se reproduit à l'identique.
function hasard(g) {
  return () => {
    g = (g + 0x6d2b79f5) | 0;
    let t = Math.imul(g ^ (g >>> 15), g | 1);
    t ^= t + Math.imul(t ^ (t >>> 7), t | 61);
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}

// Toutes les décisions possibles maintenant, sous la forme [nom, ...args].
function coupsPossibles() {
  const s = Jeu.etat();
  switch (s.phase) {
    case 'draftMonuments': return s.draft.offre.map((_, i) => ['choisirMonument', i]);
    case 'decouverte': return s.decouvertesVisibles.map((_, i) => ['choisirDecouverte', i]);
    case 'choixPremier': return [['choisirPremier', 0], ['choisirPremier', 1]];
    case 'defausseAdverse':
    case 'construireDefausse': return Jeu.cartesAuChoix().map((c) => ['choisirCarte', c.uid]);
    case 'jeu': {
      const coups = [];
      const ji = s.courant;
      s.pyramide.forEach((rangee, r) => rangee.forEach((e, k) => {
        if (!Jeu.estAccessible(r, k)) return;
        coups.push(['jouer', r, k, 'vendre']);
        if (Jeu.calculerCout(ji, e.carte.cout, e.carte).possible) coups.push(['jouer', r, k, 'construire']);
        s.joueurs[ji].monuments.forEach((m, mi) => {
          const et = m.def.etapes[m.construites];
          if (et && Jeu.calculerCout(ji, et.cout).possible) coups.push(['jouer', r, k, 'monument', mi]);
        });
      }));
      return coups;
    }
    default: return [];
  }
}

const cartesEnJeu = (s) => s.pyramide.flat().filter(Boolean).length
  + s.joueurs.reduce((n, j) => n + j.cartes.length + j.monuments.reduce((m, x) => m + x.cartes.length, 0), 0)
  + s.defausse.length;

function invariants(s, contexteMsg) {
  s.joueurs.forEach((j, i) => verifier(Number.isInteger(j.or) && j.or >= 0, `${contexteMsg} : or du joueur ${i} invalide (${j.or})`));
  verifier(Math.abs(s.militaire.pos) <= Jeu.SEUIL_CAPITALE, `${contexteMsg} : pion hors de la piste (${s.militaire.pos})`);
  egal(cartesEnJeu(s), 20 * Math.max(1, s.age), `${contexteMsg} : cartes perdues ou en double`);
  const uids = [...s.pyramide.flat().filter(Boolean).map((e) => e.carte.uid), ...s.joueurs.flatMap((j) => j.cartes.map((c) => c.uid)), ...s.defausse.map((c) => c.uid)];
  egal(new Set(uids).size, uids.length, `${contexteMsg} : identifiants de cartes en double`);
}

// Joue une partie entière au hasard ; rend la liste des coups joués.
function partieAleatoire(graine, verifierEnRoute = true) {
  const alea = hasard(graine ^ 0x5bd1e995);
  Jeu.nouvellePartie(['A', 'B'], graine);
  const coups = [];
  for (let n = 0; n < 500 && Jeu.etat().phase !== 'fin'; n++) {
    const possibles = coupsPossibles();
    verifier(possibles.length, `graine ${graine} : aucun coup possible en phase ${Jeu.etat().phase}`);
    const coup = possibles[Math.floor(alea() * possibles.length)];
    const [nom, ...args] = coup;
    verifier(Jeu[nom](...args) !== false, `graine ${graine} : coup refusé ${JSON.stringify(coup)}`);
    coups.push(coup);
    if (verifierEnRoute) invariants(Jeu.etat(), `graine ${graine}, coup ${n}`);
  }
  verifier(Jeu.etat().phase === 'fin', `graine ${graine} : la partie ne se termine pas`);
  return coups;
}

// ---------- Parties complètes ----------

test('300 parties au hasard vont au bout sans casser les règles', () => {
  for (let g = 1; g <= 300; g++) partieAleatoire(g);
});

test('Même graine et mêmes coups : exactement la même partie (jeu en ligne, sauvegarde)', () => {
  for (const g of [7, 42, 2026]) {
    const coups = partieAleatoire(g, false);
    const avant = JSON.stringify(Jeu.etat().fin);
    Jeu.nouvellePartie(['A', 'B'], g);
    coups.forEach(([nom, ...args]) => Jeu[nom](...args));
    egal(JSON.stringify(Jeu.etat().fin), avant, `graine ${g} : fin de partie différente`);
  }
});

test('Les trois façons de gagner arrivent', () => {
  const types = new Set();
  for (let g = 1; g <= 600 && types.size < 3; g++) {
    partieAleatoire(g, false);
    types.add(Jeu.etat().fin.type);
  }
  verifier(types.has('civile'), 'aucune victoire aux points');
  verifier(types.has('militaire') || types.has('savoir'), 'aucune victoire immédiate');
});

// ---------- Paramètres invalides ----------

test('Indices invalides refusés sans toucher à la partie', () => {
  Jeu.nouvellePartie(['A', 'B'], 99);
  const avant = JSON.stringify(Jeu.etat());
  for (const i of [-1, 4, 99, 1.5, '0', null, undefined, NaN]) egal(Jeu.choisirMonument(i), false, `choisirMonument(${i})`);
  egal(Jeu.choisirDecouverte(0), false, 'découverte hors de sa phase');
  egal(Jeu.choisirPremier(0), false, 'choix du premier hors de sa phase');
  egal(Jeu.jouer(0, 0, 'construire'), false, 'jouer pendant le choix des monuments');
  egal(JSON.stringify(Jeu.etat()), avant, 'la partie a changé');
});

test('Jouer une carte recouverte, une action inconnue ou un monument absent est refusé', () => {
  Jeu.nouvellePartie(['A', 'B'], 5);
  while (Jeu.etat().phase === 'draftMonuments') Jeu.choisirMonument(0);
  const s = Jeu.etat();
  egal(Jeu.jouer(0, 0, 'vendre'), false, 'carte recouverte');
  const r = s.pyramide.length - 1;
  egal(Jeu.jouer(r, 0, 'voler'), false, 'action inconnue');
  egal(Jeu.jouer(r, 0, 'monument', 7), false, 'monument inexistant');
  egal(Jeu.jouer(r, 0, 'monument', -1), false, 'monument négatif');
  egal(Jeu.jouer('1', 0, 'vendre'), false, 'rangée en texte');
  egal(Jeu.jouer(r, 0, 'vendre'), true, 'vente d\'une carte libre');
});

// ---------- Règles précises ----------

function debutAge1(graine = 11) {
  Jeu.nouvellePartie(['A', 'B'], graine);
  while (Jeu.etat().phase === 'draftMonuments') Jeu.choisirMonument(0);
  return Jeu.etat();
}
const copie = (c, uid) => ({ ...c, uid });
const parNom = (nom) => AGE_I.find((c) => c.name === nom);

test('Mise en place : 7 pièces, 4 monuments chacun, 20 cartes, 4 découvertes visibles', () => {
  const s = debutAge1();
  s.joueurs.forEach((j) => { egal(j.or, 7, 'or de départ'); egal(j.monuments.length, 4, 'monuments'); });
  egal(s.pyramide.flat().length, 20, 'cartes du marché');
  egal(s.decouvertesVisibles.length, 4, 'découvertes visibles');
  egal(s.courant, 0, 'premier joueur de l\'Âge I');
});

test('Vente : 2 pièces + 1 par carte jaune', () => {
  const s = debutAge1();
  const jaune = AGE_I.find((c) => c.categorie === 'jaune');
  egal(Jeu.prixVente(0), 2, 'sans carte jaune');
  s.joueurs[0].cartes.push(copie(jaune, 't1'), copie(jaune, 't2'));
  egal(Jeu.prixVente(0), 4, 'avec deux cartes jaunes');
});

test('Achat : 2 + production adverse en cartes marron et grises', () => {
  const s = debutAge1();
  const marron = AGE_I.find((c) => c.categorie === 'marron' && Object.keys(c.gain.ressources).length === 1);
  const r = Object.keys(marron.gain.ressources)[0];
  egal(Jeu.prixAchat(0, r), 2, 'adversaire sans production');
  s.joueurs[1].cartes.push(copie(marron, 't1'));
  egal(Jeu.prixAchat(0, r), 2 + marron.gain.ressources[r], 'adversaire producteur');
});

test('Chaînage : la carte liée se construit gratuitement', () => {
  const s = debutAge1();
  const avecLien = [...AGE_I].find((c) => c.liens.length);
  verifier(avecLien, 'aucune carte à lien dans l\'Âge I');
  const cible = { name: avecLien.liens[0] };
  s.joueurs[0].cartes.push(copie(avecLien, 't1'));
  const c = Jeu.calculerCout(0, { or: 9, bois: 3 }, cible);
  verifier(c.gratuit && c.possible && c.total === 0, 'la carte liée n\'est pas gratuite');
});

test('Pillages : −2 pièces à la case 3, −5 à la case 6, une seule fois chacun', () => {
  const s = debutAge1();
  s.joueurs[1].or = 20;
  // Une découverte « Bronze » (+2 boucliers) appliquée trois fois : le pion passe 2, 4, 6.
  const bronze = DECOUVERTES.find((d) => d.bat === 2);
  verifier(bronze, 'découverte à 2 boucliers introuvable');
  for (let i = 0; i < 3; i++) {
    s.decouvertesVisibles.unshift(bronze);
    s.decouvertesEnAttente = 1;
    s.phase = 'decouverte';
    s.courant = 0;   // la découverte passe la main : on la redonne au joueur 1
    Jeu.choisirDecouverte(0);
  }
  egal(s.militaire.pos, 6, 'position du pion');
  egal(s.joueurs[1].or, 13, 'or après les deux pillages');
  s.militaire.pos = 2;
  s.decouvertesVisibles.unshift(bronze);
  s.decouvertesEnAttente = 1;
  s.phase = 'decouverte';
  s.courant = 0;
  Jeu.choisirDecouverte(0);
  egal(s.joueurs[1].or, 13, 'un pillage déjà subi ne se répète pas');
});

test('Une paire de symboles scientifiques donne une découverte', () => {
  const s = debutAge1();
  const verte = AGE_I.find((c) => c.gain.science);
  s.joueurs[0].cartes.push(copie(verte, 't1'));
  // La deuxième du même symbole est construite gratuitement depuis la défausse (Cale royale).
  s.defausse.push(copie(verte, 't2'));
  s.choixEnAttente.push({ type: 'construireDefausse' });
  s.phase = 'construireDefausse';
  Jeu.choisirCarte('t2');
  egal(s.phase, 'decouverte', 'phase après la paire');
});

test('Égalité aux points : départage aux PV bleus', () => {
  debutAge1();
  const s = Jeu.etat();
  const bleue = AGE_I.find((c) => c.categorie === 'bleu' && c.gain.points.victoire > 0);
  const pv = bleue.gain.points.victoire;
  s.joueurs[0].cartes.push(copie(bleue, 't1'));
  s.joueurs[1].or += pv * 3;   // même total : les PV de la carte bleue contre l'or du trésor
  Jeu.debug.forcerVictoire('civile', null);
  const [a, b] = s.fin.scores;
  egal(a.total, b.total, 'totaux égaux');
  egal(s.fin.gagnant, 0, 'gagnant au départage');
});

test('12 monuments, 8 découvertes', () => {
  egal(MONUMENTS.length, 12, 'monuments');
  egal(DECOUVERTES.length, 8, 'découvertes');
});

console.log(`${reussis} test(s) réussi(s), ${echecs} échec(s).`);
process.exit(echecs ? 1 : 0);
