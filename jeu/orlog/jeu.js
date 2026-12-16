// Dés des Neuf Royaumes : duel de dés viking, sur la table du château de Cités rivales.
// Contre l'IA, à deux sur ce PC, ou en ligne avec le même système de code que Cités rivales (Reseau, reseau.js).
// En ligne, chaque navigateur fait tourner la même partie : l'hôte tire les dieux et le premier joueur,
// et seules les décisions voyagent (dés gardés, faveur choisie). Les lancers, eux, sont simulés chez celui
// qui lance : ses dés sont enregistrés pendant qu'ils roulent et rejoués à l'identique chez l'adversaire.
import { Table } from './table.js';
import { SFX } from './sfx.js';

const MAXHP = 15;
const DIE_FACES = ['axe', 'axe', 'arrow', 'helmet', 'shield', 'hand'];
const GILDED = [[2, 4], [3, 5], [0, 4], [2, 5], [1, 3], [4, 5]];
const FACE_NAME = { axe: 'Hache', arrow: 'Flèche', helmet: 'Casque', shield: 'Bouclier', hand: 'Main' };
// Faveurs : mêmes effets/coûts que le jeu d'origine, noms originaux
const FAV = {
  thrymr: { name: 'Larcin du géant', icon: '🌀', phase: 'pre0', prio: 1, lv: [[3, 1], [6, 2], [9, 3]], d: v => `Réduit de ${v} le niveau de la faveur adverse (avant qu'elle agisse).` },
  loki: { name: 'Masque du trompeur', icon: '🎭', phase: 'pre0', prio: 2, lv: [[3, 1], [6, 2], [9, 3]], d: v => `Neutralise ${v} dé(s) adverse(s) pour la manche.` },
  freyr: { name: 'Moisson abondante', icon: '🌾', phase: 'pre', prio: 3, lv: [[4, 2], [6, 3], [8, 4]], d: v => `+${v} à la face que tu as le plus.` },
  skadi: { name: 'Chasse d\'hiver', icon: '❄️', phase: 'pre', prio: 4, lv: [[6, 1], [10, 2], [14, 3]], d: v => `+${v} flèche(s) par dé Flèche.` },
  brunhild: { name: 'Furie de la walkyrie', icon: '⚔️', phase: 'pre', prio: 4, lv: [[6, 1.5], [10, 2], [18, 3]], d: v => `Multiplie tes haches par ${String(v).replace('.', ',')} (arrondi sup.).` },
  vidar: { name: 'Brise-heaume', icon: '🔨', phase: 'pre', prio: 4, lv: [[2, 2], [4, 4], [6, 6]], d: v => `Retire ${v} casque(s) adverse(s).` },
  ullr: { name: 'Œil de l\'archer', icon: '🎯', phase: 'pre', prio: 4, lv: [[2, 2], [3, 3], [4, 6]], d: v => `Tes flèches ignorent ${v} bouclier(s).` },
  baldr: { name: 'Peau d\'airain', icon: '🛡️', phase: 'pre', prio: 4, lv: [[3, 1], [6, 2], [9, 3]], d: v => `+${v} défense par dé Casque ou Bouclier.` },
  thor: { name: 'Colère de l\'orage', icon: '⚡', phase: 'post', prio: 5, lv: [[4, 2], [8, 5], [12, 8]], d: v => `Inflige ${v} dégâts après le combat.` },
  idun: { name: 'Pomme d\'or', icon: '🍎', phase: 'post', prio: 5, lv: [[4, 2], [7, 4], [10, 6]], d: v => `Soigne ${v} PV après le combat.` },
  heimdall: { name: 'Vigie du pont', icon: '👁️', phase: 'post', prio: 5, lv: [[4, 1], [7, 2], [10, 3]], d: v => `Soigne ${v} PV par attaque bloquée.` },
  hel: { name: 'Pacte des ombres', icon: '💀', phase: 'post', prio: 5, lv: [[6, 1], [12, 2], [18, 3]], d: v => `Soigne ${v} PV par dégât de hache infligé.` },
  mimir: { name: 'Source de savoir', icon: '🌊', phase: 'post', prio: 6, lv: [[3, 1], [5, 2], [7, 3]], d: v => `+${v} jeton(s) par dégât subi ce tour.` },
  bragi: { name: 'Chant du scalde', icon: '🎵', phase: 'post', prio: 5, lv: [[4, 2], [8, 3], [12, 4]], d: v => `+${v} jetons par dé Main.` },
  skuld: { name: 'Fil tranché', icon: '🧵', phase: 'post', prio: 5, lv: [[4, 2], [6, 3], [8, 4]], d: v => `Détruit ${v} jetons adverses par dé Flèche.` },
  var: { name: 'Serment juré', icon: '🤝', phase: 'post', prio: 9, lv: [[10, 1], [14, 2], [18, 3]], d: v => `+${v} jeton(s) par jeton dépensé par l'adversaire ce tour.` },
};
const FAV_IDS = Object.keys(FAV);
// Tirage au sort : 3 dieux chacun, aucun en commun
const drawGods = () => { const d = shuffle(FAV_IDS); return [d.slice(0, 3), d.slice(3, 6)]; };

const $ = s => document.querySelector(s);
const esc = s => String(s).replace(/[<>&"]/g, '').trim().slice(0, 16);
let SPEED = 1;
try { SPEED = +localStorage.getItem('dnr-speed') || 1; } catch (e) { /* stockage indisponible */ }
// GEN change à chaque nouvelle partie : les animations de l'ancienne partie s'arrêtent net.
let GEN = 0;
const sleep = ms => { const g = GEN; return new Promise(r => setTimeout(() => { if (g === GEN) r(); }, ms / SPEED)); };
const rnd = n => Math.floor(Math.random() * n);
const shuffle = a => { a = [...a]; for (let i = a.length - 1; i > 0; i--) { const j = rnd(i + 1); [a[i], a[j]] = [a[j], a[i]]; } return a; };
const cost = c => FAV[c.id].lv[c.lvl][0];
const val = c => FAV[c.id].lv[c.lvl][1];
const favDesc = (id, l) => FAV[id].d(FAV[id].lv[l][1]);
const countFaces = list => { const c = { axe: 0, arrow: 0, helmet: 0, shield: 0, hand: 0 }; list.forEach(d => { if (d.face) c[d.face]++; }); return c; };
const lsGet = (k, d = '') => { try { return localStorage.getItem(k) ?? d; } catch (e) { return d; } };
const lsSet = (k, v) => { try { localStorage.setItem(k, v); } catch (e) { /* stockage indisponible */ } };

let T3 = null;
let S = null;
let lastSetup = null;
let modalResolve = null;
let actif = false;
let finJeu = null;
let titreAvant = null;
const enLigne = () => !!(S && S.mode === 'online');
const moi = () => (Reseau.enLigne() ? Reseau.moi() : 0);

// ---------- Messages de l'adversaire (en ligne) ----------
// Les décisions arrivent dans une boîte ; le jeu les y prend quand il en a besoin (une décision arrivée en avance attend).
const boite = { msgs: [], attentes: [], flux: new Map() };
function flux(k) {
  if (!boite.flux.has(k)) boite.flux.set(k, { frames: [], fin: false, faces: null });
  return boite.flux.get(k);
}
function attendreMsg(t, k) {
  const i = boite.msgs.findIndex(m => m.t === t && (k === undefined || m.k === k));
  if (i >= 0) return Promise.resolve(boite.msgs.splice(i, 1)[0]);
  return new Promise(res => boite.attentes.push({ t, k, res, gen: GEN }));
}
function recevoir(msg) {
  if (!msg || typeof msg.t !== 'string') return;
  if (!msg.t.startsWith('o-')) return mauvaisJeu();
  if (msg.t === 'o-traj') { const f = flux(msg.k); if (Array.isArray(msg.f)) f.frames.push(...msg.f); return; }
  if (msg.t === 'o-jet') { const f = flux(msg.k); f.fin = true; f.faces = msg.faces; return; }
  if (msg.t === 'o-sel') {
    if (!S || S.state !== 'busy' || S.cur !== 1 - moi()) return;
    const d = S.p[S.cur].dice[msg.i];
    if (d && !d.locked) { d.sel = !!msg.v; render(); }
    return;
  }
  if (msg.t === 'o-quitte') return adversaireParti();
  const i = boite.attentes.findIndex(a => a.t === msg.t && (a.k === undefined || a.k === msg.k));
  if (i >= 0) { const a = boite.attentes.splice(i, 1)[0]; a.res(msg); return; }
  boite.msgs.push(msg);
}
function envoyer(msg) { if (Reseau.enLigne()) Reseau.envoyer(msg); }

// L'adversaire joue à Cités rivales : mauvais code.
function mauvaisJeu() {
  if (!Reseau.enLigne()) return;
  Reseau.quitter();
  GEN++; S = null; modalResolve = null; boite.attentes = []; boite.msgs = [];
  T3.resetRound(); T3.setGods([[], []]);
  window.LivreDesNoms?.quitter();
  setupScreen('Ce code est celui d\'une partie de Cités rivales : retourne au choix du jeu pour la rejoindre.');
}

function adversaireParti() {
  if (!actif) return;
  const nom = S && enLigne() ? S.p[1 - moi()].name : 'Ton adversaire';
  // pendant le livre des noms : il se range, et le menu le dira (livreEnLigne)
  if (!S && window.LivreDesNoms?.ouvert) { Reseau.quitter(); window.LivreDesNoms.quitter(); return; }
  Reseau.quitter();
  if (!S || S.mode !== 'online') { if (!S) setupScreen(`${nom} a quitté la partie.`); return; }
  GEN++; modalResolve = null; boite.attentes = [];
  S.state = 'over'; setMsg(`${nom} a quitté la partie`); render();
  openModal(`<h2>${nom} a quitté la partie</h2><p>La liaison avec ton adversaire est terminée.</p>
    <div class="o-row"><button class="o-btn main" data-act="newgame">Retour au menu</button></div>`);
}

function mkPlayer(name, human, favors, local) {
  return {
    name, human, local, favors, hp: MAXHP, runes: 0, choice: null, revealed: false,
    dice: Array.from({ length: 6 }, (_, i) => ({ die: i, face: null, gilded: false, locked: false, sel: false, banned: false })),
  };
}

// ---------- Déroulement ----------
// cfg : { mode: 'ai' | '2p' | 'online', noms?, couleurs?, gods?, first? }
async function startGame(cfg) {
  GEN++; const g = GEN; modalResolve = null;
  boite.msgs = boite.msgs.filter(m => m.t === 'o-debut'); boite.attentes = []; boite.flux.clear();
  const mode = cfg.mode;
  const [f0, f1] = cfg.gods || drawGods();
  lastSetup = { mode };
  // couleurs choisies dans le livre des noms (data.js) ; contre l'IA, bleu et rouge
  const couleurs = (cfg.couleurs || []).map(c => couleurJoueur(c)).filter(Boolean).length === 2
    ? cfg.couleurs.map(c => couleurJoueur(c)) : [couleurJoueur('bleu'), couleurJoueur('rouge')];
  const ai = mode === 'ai', me = mode === 'online' ? moi() : 0;
  const noms = cfg.noms || (ai ? ['Toi', 'Le Jarl'] : ['Joueur 1', 'Joueur 2']);
  S = {
    mode, couleurs: couleurs.map(c => c.id), round: 0, first: cfg.first ?? rnd(2), log: [], state: 'busy', cur: -1,
    p: [mkPlayer(noms[0], true, f0, mode !== 'online' || me === 0), mkPlayer(noms[1], !ai, f1, mode === '2p' || (mode === 'online' && me === 1))],
  };
  closeModal();
  // en ligne, chacun voit le pointeur de l'autre sur la table (curseurs.js), à la couleur de son côté
  if (mode === 'online') {
    Curseurs.couleur(couleurs[me].vive); Curseurs.adverse({ couleur: couleurs[1 - me].vive, nom: noms[1 - me] });
  }
  setMsg('Installation de la table…'); render();
  T3.api.asseoir(mode === 'online' ? me : 0);
  await T3.installer([f0, f1], MAXHP, couleurs.map(c => c.tapis));
  if (g !== GEN) return;
  S.p.forEach(P => addLog(`Les dieux de ${P.name} : ${P.favors.map(id => FAV[id].icon + ' ' + FAV[id].name).join(', ')}.`, 'favor'));
  setMsg(`Pièce lancée : ${S.p[S.first].name} commence`); render();
  addLog(`Pièce lancée : ${S.p[S.first].name} commence.`);
  await sleep(1300);
  startRound(true);
}

function startRound(firstRound) {
  S.round++;
  if (!firstRound) S.first = 1 - S.first;
  S.order = [S.first, 1 - S.first]; S.rollNum = 1; S.turnPos = 0;
  S.p.forEach(P => {
    P.choice = null; P.revealed = false;
    P.dice.forEach(d => Object.assign(d, { face: null, gilded: false, locked: false, sel: false, banned: false }));
  });
  T3.resetRound(firstRound); SFX.play('round');
  addLog(`— Manche ${S.round} —`, 'round');
  nextTurn();
}

const cleLancer = pi => `${S.round}.${S.rollNum}.${pi}`;

function nextTurn() {
  if (S.turnPos >= 2) { S.turnPos = 0; S.rollNum++; }
  if (S.rollNum > 3) return favorPhase();
  const pi = S.order[S.turnPos], P = S.p[pi];
  S.cur = pi;
  if (P.dice.every(d => d.locked)) { S.turnPos++; return nextTurn(); }
  if (P.local) { S.state = 'await-roll'; setMsg(`${P.name} : lancer ${S.rollNum}/3`); render(); }
  else if (S.mode === 'online') { S.state = 'busy'; setMsg(`${P.name} lance… (${S.rollNum}/3)`); render(); remoteTurn(pi); }
  else { S.state = 'busy'; setMsg(`${P.name} lance… (${S.rollNum}/3)`); render(); aiTurn(pi); }
}

// Les dés sont vraiment lancés dans le bol : la face est celle que la physique laisse en haut.
// En ligne, le lancer de l'adversaire est rejoué tel qu'il l'a vu.
async function rollDice(pi) {
  const free = S.p[pi].dice.filter(d => !d.locked), g = GEN, k = cleLancer(pi);
  S.state = 'busy'; render();
  let res;
  if (S.mode === 'online' && !S.p[pi].local) res = await T3.playThrow(pi, free.map(d => d.die), flux(k));
  else if (S.mode === 'online') {
    res = await T3.throwDice(pi, free.map(d => d.die), f => envoyer({ t: 'o-traj', k, f }));
    if (res) envoyer({ t: 'o-jet', k, faces: res });
  } else res = await T3.throwDice(pi, free.map(d => d.die));
  if (g !== GEN || !res) return new Promise(() => {});   // partie abandonnée pendant le lancer
  free.forEach((d, j) => { d.face = DIE_FACES[res[j]]; d.gilded = GILDED[d.die].includes(res[j]); });
  render();
}

async function humanRoll() {
  const pi = S.cur;
  setMsg('Les dés roulent…');
  await rollDice(pi);
  if (S.rollNum === 3) { lockAll(pi); setMsg('Dernier lancer : tous les dés sont gardés'); render(); await sleep(700); endTurn(); }
  else { S.state = 'select'; setMsg(`${S.p[pi].name} : touche les dés à garder`); render(); }
}
// Garder des dés : ils sortent du bol et s'alignent devant lui
function keepDice(pi, list) {
  list.forEach(d => { d.locked = true; d.sel = false; });
  T3.keep(pi, list.map(d => d.die));
}
function lockAll(pi) { keepDice(pi, S.p[pi].dice.filter(d => !d.locked)); }
function confirmKeep() {
  const list = S.p[S.cur].dice.filter(d => d.sel);
  if (S.mode === 'online') envoyer({ t: 'o-garde', k: cleLancer(S.cur), list: list.map(d => d.die) });
  keepDice(S.cur, list); endTurn();
}
function endTurn() { S.turnPos++; nextTurn(); }

// ---------- Adversaire en ligne ----------
async function remoteTurn(pi) {
  const g = GEN, P = S.p[pi], k = cleLancer(pi);
  await rollDice(pi);
  if (g !== GEN) return;
  if (S.rollNum === 3) lockAll(pi);
  else {
    setMsg(`${P.name} choisit les dés à garder…`); render();
    const m = await attendreMsg('o-garde', k);
    if (g !== GEN) return;
    P.dice.forEach(d => { d.sel = false; });
    keepDice(pi, (Array.isArray(m.list) ? m.list : []).map(i => P.dice[i]).filter(d => d && !d.locked));
  }
  render(); await sleep(450); endTurn();
}

// ---------- IA ----------
async function aiTurn(pi) {
  await sleep(450);
  await rollDice(pi);
  await sleep(450);
  if (S.rollNum === 3) lockAll(pi);
  else { aiChooseKeep(pi); render(); await sleep(650); keepDice(pi, S.p[pi].dice.filter(d => d.sel)); }
  render(); await sleep(300); endTurn();
}

function aiChooseKeep(pi) {
  const P = S.p[pi], O = S.p[1 - pi];
  const oc = countFaces(O.dice), mc = countFaces(P.dice.filter(d => d.locked));
  const th = S.rollNum === 1 ? 3 : 2.5;
  P.dice.filter(d => !d.locked).forEach(d => {
    let s = 0;
    switch (d.face) {
      case 'axe': s = 3; break;
      case 'arrow': s = 2.2 + (oc.shield < 2 ? 0.7 : 0) + (P.favors.includes('skadi') || P.favors.includes('ullr') ? 0.6 : 0); break;
      case 'helmet': s = oc.axe > mc.helmet ? 3 : 1.3; break;
      case 'shield': s = oc.arrow > mc.shield ? 3 : 1.3; break;
      case 'hand': s = O.runes >= 3 ? 3 : 1.6; break;
    }
    if (d.gilded) s += 1.4;
    if (s >= th) { d.sel = true; mc[d.face]++; }
  });
}

function aiFavor(pi) {
  const P = S.p[pi], O = S.p[1 - pi];
  const runes = P.runes + P.dice.filter(d => d.gilded).length;
  const m = countFaces(P.dice), t = countFaces(O.dice);
  const myMelee = Math.max(0, m.axe - t.helmet), myRanged = Math.max(0, m.arrow - t.shield);
  const inMelee = Math.max(0, t.axe - m.helmet), inRanged = Math.max(0, t.arrow - m.shield);
  const incoming = inMelee + inRanged, missing = MAXHP - P.hp;
  let best = null, bestV = 0.6;
  for (const id of P.favors) {
    FAV[id].lv.forEach(([c, v], lvl) => {
      if (c > runes) return;
      let x = 0;
      switch (id) {
        case 'thor': x = v * 1.1; break;
        case 'idun': x = Math.min(v, missing + incoming) * (P.hp <= 7 ? 1.3 : 0.8); break;
        case 'heimdall': x = Math.min(v * (Math.min(t.axe, m.helmet) + Math.min(t.arrow, m.shield)), missing + incoming) * 0.9; break;
        case 'hel': x = Math.min(v * myMelee, missing + incoming) * 0.9; break;
        case 'vidar': x = Math.min(v, t.helmet, Math.max(0, m.axe - myMelee)); break;
        case 'ullr': x = Math.min(v, t.shield, Math.max(0, m.arrow - myRanged)); break;
        case 'baldr': x = Math.min(v * (m.helmet + m.shield), incoming); break;
        case 'brunhild': { const na = Math.ceil(m.axe * v); x = Math.max(0, na - t.helmet) - myMelee; break; }
        case 'skadi': { const na = m.arrow + v * m.arrow; x = Math.max(0, na - t.shield) - myRanged; break; }
        case 'freyr': { const f = majority(m); x = (f === 'axe' || f === 'arrow') ? v * 0.9 : (f === 'hand' ? Math.min(v, O.runes) * 0.4 : Math.min(v, incoming)); break; }
        case 'loki': x = Math.min(v, t.axe + t.arrow) * 0.9; break;
        case 'mimir': x = v * incoming * 0.35; break;
        case 'bragi': x = v * m.hand * 0.35; break;
        case 'skuld': x = Math.min(v * m.arrow, O.runes) * 0.3; break;
        case 'var': x = O.runes > 8 ? v * 3 * 0.3 : 0; break;
        case 'thrymr': x = O.runes >= 6 ? 1.5 * v : 0; break;
      }
      x -= c * 0.05;
      if (x > bestV) { bestV = x; best = { id, lvl }; }
    });
  }
  return best;
}
function majority(c) { let best = 'axe'; for (const f of ['axe', 'arrow', 'helmet', 'shield', 'hand']) if (c[f] > c[best]) best = f; return best; }

// ---------- Faveurs ----------
async function favorPhase() {
  const g = GEN;
  S.state = 'busy'; S.cur = -1; setMsg('Phase des faveurs'); render();
  if (S.mode === 'online') {
    // chacun choisit en même temps, en secret
    const me = moi(), o = 1 - me, round = S.round;
    const mien = humanFavor(me).then(c => {
      envoyer({ t: 'o-fav', k: round, choice: c });
      if (g === GEN && !S.p[o].choice) { setMsg(`En attente du choix de ${S.p[o].name}…`); render(); }
      return c;
    });
    const sien = attendreMsg('o-fav', round).then(m => {
      const c = m.choice;
      return c && FAV[c.id] && FAV[c.id].lv[c.lvl] ? { id: c.id, lvl: c.lvl } : null;
    });
    const [a, b] = await Promise.all([mien, sien]);
    if (g !== GEN) return;
    S.p[me].choice = a; S.p[o].choice = b;
  } else {
    for (const pi of S.order) {
      const P = S.p[pi];
      if (P.local) P.choice = await humanFavor(pi);
      else { setMsg(`${P.name} réfléchit…`); await sleep(700); P.choice = aiFavor(pi); }
    }
  }
  closeModal();
  await resolveRound();
}

function humanFavor(pi) {
  const P = S.p[pi];
  const pred = P.runes + P.dice.filter(d => d.gilded).length;
  let h = `<h2>${P.name} : choisis une faveur</h2>`;
  if (S.mode === '2p') h += `<p>🙈 L'autre joueur ne regarde pas !</p>`;
  h += `<p>Jetons disponibles à la résolution : <b style="color:var(--o-rune)">${pred} ◆</b> (avant vols). Le coût n'est payé que si tu as assez de jetons au moment où elle s'active.</p>`;
  for (const id of P.favors) {
    const F = FAV[id];
    h += `<div class="o-favbox"><div class="t"><b>${F.icon} ${F.name}</b> <small>${F.phase === 'post' ? 'après le combat' : 'avant le combat'}</small></div><div class="o-row">`;
    F.lv.forEach(([c], l) => { h += `<button class="o-btn" data-act="pickfav" data-id="${id}" data-lvl="${l}" ${c > pred ? 'disabled' : ''}>Niv ${l + 1} · ${c}◆<br><small>${favDesc(id, l)}</small></button>`; });
    h += `</div></div>`;
  }
  h += `<button class="o-btn main" style="width:100%" data-act="pickfav" data-id="">Aucune faveur</button>`;
  openModal(h); showDiceCols(pi);
  return new Promise(res => { modalResolve = res; });
}

// ---------- Résolution ----------
async function resolveRound() {
  const P = S.p, ord = S.order;
  S.state = 'busy'; setMsg('Résolution de la manche…'); render();
  const spent = [0, 0], dmgTaken = [0, 0];

  // 1. Faveurs : les faces dorées s'illuminent et rapportent chacune une pièce d'or
  setMsg('Faveurs'); render();
  for (const i of ord) {
    const gd = P[i].dice.filter(d => d.gilded);
    if (!gd.length) continue;
    await T3.revealGilded(i, gd.map(d => d.die));
    P[i].runes += gd.length; await step(`${P[i].name} gagne ${gd.length} ◆ (faces dorées)`, i, 'rune');
  }
  for (const i of ord) {
    if (P[i].choice) { P[i].revealed = true; T3.setGodGlow(i, P[i].choice.id, 1); SFX.play('favor'); await step(`${P[i].name} invoque ${FAV[P[i].choice.id].icon} ${FAV[P[i].choice.id].name} (niv ${P[i].choice.lvl + 1})`, i, 'favor'); }
  }

  const activate = async (i) => {
    const c = P[i].choice; c.done = true;
    const k = cost(c);
    if (P[i].runes < k) { T3.setGodGlow(i, c.id, 0); await step(`${FAV[c.id].icon} ${P[i].name} n'a que ${P[i].runes} ◆ sur ${k} pour ${FAV[c.id].name} : sans effet.`, i, null); return null; }
    P[i].runes -= k; spent[i] += k; T3.setGodGlow(i, c.id, 2); SFX.play('favor', { rate: 0.75, vol: 1.2 });
    await step(`${FAV[c.id].icon} ${P[i].name} paie ${k} ◆ : ${FAV[c.id].name} niv ${c.lvl + 1}`, i, 'favor');
    return val(c);
  };
  const queue = phase => ord.filter(i => P[i].choice && FAV[P[i].choice.id].phase === phase)
    .sort((a, b) => FAV[P[a].choice.id].prio - FAV[P[b].choice.id].prio);

  // Faveurs prioritaires (avant tout)
  for (const i of queue('pre0')) {
    if (!P[i].choice || P[i].choice.done) continue;
    const o = 1 - i, id = P[i].choice.id, v = await activate(i);
    if (v == null) continue;
    if (id === 'thrymr') {
      const oc = P[o].choice;
      if (oc && !oc.done) {
        oc.lvl -= v;
        if (oc.lvl < 0) { T3.setGodGlow(o, oc.id, 0); P[o].choice = null; P[o].revealed = false; await step(`${P[i].name} annule la faveur de ${P[o].name} !`, o, 'favor'); }
        else await step(`${P[i].name} réduit la faveur de ${P[o].name} au niveau ${oc.lvl + 1}.`, o, 'favor');
      } else await step(`${FAV[id].name} n'a aucune cible.`, i, null);
    } else if (id === 'loki') {
      const danger = { axe: 5, arrow: 4, hand: 3, helmet: 2, shield: 1 };
      const targets = P[o].dice.filter(d => !d.banned).sort((a, b) => danger[b.face] - danger[a.face] || a.die - b.die).slice(0, v);
      targets.forEach(d => { d.banned = true; });
      await step(`${P[i].name} neutralise ${targets.length} dé(s) de ${P[o].name} (${targets.map(d => FACE_NAME[d.face]).join(', ')}).`, o, 'favor');
    }
  }

  const base = [0, 1].map(i => countFaces(P[i].dice.filter(d => !d.banned)));
  const c = base.map(b => ({ ...b }));
  const ignore = [0, 0];

  for (const i of queue('pre')) {
    if (!P[i].choice || P[i].choice.done) continue;
    const o = 1 - i, id = P[i].choice.id, v = await activate(i);
    if (v == null) continue;
    let txt = '';
    switch (id) {
      case 'freyr': { const f = majority(c[i]); c[i][f] += v; txt = `+${v} ${FACE_NAME[f]}(s) pour ${P[i].name}.`; break; }
      case 'skadi': { const add = v * base[i].arrow; c[i].arrow += add; txt = `+${add} flèche(s) pour ${P[i].name}.`; break; }
      case 'brunhild': { const b = c[i].axe; c[i].axe = Math.ceil(b * v); txt = `Haches de ${P[i].name} : ${b} → ${c[i].axe}.`; break; }
      case 'vidar': { const r = Math.min(v, c[o].helmet); c[o].helmet -= r; txt = `${r} casque(s) de ${P[o].name} brisé(s).`; break; }
      case 'ullr': ignore[i] = v; txt = `Les flèches de ${P[i].name} ignorent ${v} bouclier(s).`; break;
      case 'baldr': { const a = v * base[i].helmet, b = v * base[i].shield; c[i].helmet += a; c[i].shield += b; txt = `${P[i].name} gagne +${a} casque(s) et +${b} bouclier(s).`; break; }
    }
    await step(`${FAV[id].icon} ${txt}`, i, 'favor');
  }

  // Combat : les vraies armes apparaissent au-dessus des dés et s'affrontent
  const res = [0, 1].map(i => {
    const o = 1 - i, effShield = Math.max(0, c[o].shield - ignore[i]);
    const melee = Math.max(0, c[i].axe - c[o].helmet), ranged = Math.max(0, c[i].arrow - effShield);
    return { melee, ranged, effShield, blocked: Math.min(c[i].axe, c[o].helmet) + Math.min(c[i].arrow, effShield) };
  });
  const live = (i, f) => P[i].dice.filter(d => !d.banned && d.face === f).map(d => d.die);
  // 2. Hache contre Casque
  for (const i of ord) {
    const o = 1 - i, dmg = res[i].melee;
    if (!c[i].axe) continue;
    setMsg('Hache contre Casque'); render();
    await T3.clash('melee', i, live(i, 'axe'), c[i].axe, live(o, 'helmet'), c[o].helmet);
    P[o].hp -= dmg; dmgTaken[o] += dmg;
    await step(`${P[i].name} : ${c[i].axe} hache(s) contre ${c[o].helmet} casque(s) → ${dmg} dégât(s) à ${P[o].name}.`, o, dmg ? 'hit' : null);
  }
  // 3. Flèche contre Bouclier
  for (const i of ord) {
    const o = 1 - i, dmg = res[i].ranged;
    if (!c[i].arrow) continue;
    setMsg('Flèche contre Bouclier'); render();
    await T3.clash('ranged', i, live(i, 'arrow'), c[i].arrow, live(o, 'shield'), res[i].effShield);
    P[o].hp -= dmg; dmgTaken[o] += dmg;
    await step(`${P[i].name} : ${c[i].arrow} flèche(s) contre ${res[i].effShield} bouclier(s) → ${dmg} dégât(s) à ${P[o].name}.`, o, dmg ? 'hit' : null);
  }
  for (const i of ord) if (!c[i].axe && !c[i].arrow) await step(`${P[i].name} n'attaque pas.`, null, null);

  // 4. Vol de faveurs : des mains vont prendre les pièces adverses.
  for (const i of ord) {
    if (!c[i].hand) continue;
    const o = 1 - i, s = Math.min(c[i].hand, P[o].runes);
    setMsg('Vol de faveurs'); render();
    await T3.steal(i, live(i, 'hand'), c[i].hand, s);
    P[o].runes -= s; P[i].runes += s;
    await step(`${P[i].name} vole ${s} ◆ à ${P[o].name}.`, i, 'rune');
  }

  // Faveurs après combat
  const heal = (i, n) => { const before = P[i].hp; P[i].hp = Math.min(MAXHP, P[i].hp + n); return P[i].hp - before; };
  for (const i of queue('post')) {
    if (!P[i].choice || P[i].choice.done) continue;
    const o = 1 - i, id = P[i].choice.id, v = await activate(i);
    if (v == null) continue;
    switch (id) {
      case 'thor': P[o].hp -= v; dmgTaken[o] += v; SFX.play('thunder'); await step(`⚡ La foudre frappe ${P[o].name} : ${v} dégâts !`, o, 'hit'); break;
      case 'idun': await step(`🍎 ${P[i].name} récupère ${heal(i, v)} PV.`, i, 'heal'); break;
      case 'heimdall': await step(`👁️ ${P[i].name} récupère ${heal(i, v * res[o].blocked)} PV (${res[o].blocked} attaque(s) bloquée(s)).`, i, 'heal'); break;
      case 'hel': await step(`💀 ${P[i].name} récupère ${heal(i, v * res[i].melee)} PV.`, i, 'heal'); break;
      case 'mimir': P[i].runes += v * dmgTaken[i]; await step(`🌊 ${P[i].name} gagne ${v * dmgTaken[i]} ◆ (${v} × ${dmgTaken[i]} dégât(s) subi(s)).`, i, 'rune'); break;
      case 'bragi': P[i].runes += v * base[i].hand; await step(`🎵 ${P[i].name} gagne ${v * base[i].hand} ◆.`, i, 'rune'); break;
      case 'skuld': { const n = Math.min(P[o].runes, v * base[i].arrow); P[o].runes -= n; await step(`🧵 ${n} ◆ de ${P[o].name} détruits.`, o, 'favor'); break; }
      case 'var': { const n = v * spent[o]; P[i].runes += n; await step(`🤝 ${P[i].name} gagne ${n} ◆ (${spent[o]} dépensés par l'adversaire).`, i, 'rune'); break; }
    }
  }

  const dead = P.map(p => p.hp <= 0);
  if (dead[0] || dead[1]) {
    S.state = 'over'; render();
    await sleep(500);
    let t, gagne;
    if (dead[0] && dead[1]) { t = 'Égalité ! Les deux guerriers tombent ensemble.'; gagne = true; }
    else {
      const w = dead[0] ? 1 : 0;
      if (S.mode === 'ai') t = w === 0 ? 'Victoire ! Le Valhalla t\'attend. 🏆' : 'Défaite… Le Jarl l\'emporte.';
      else if (S.mode === 'online') t = w === moi() ? 'Victoire ! Le Valhalla t\'attend. 🏆' : `Défaite… ${P[w].name} l'emporte.`;
      else t = `${P[w].name} remporte la partie ! 🏆`;
      gagne = S.mode === '2p' || (S.mode === 'ai' ? w === 0 : w === moi());
    }
    setMsg(t); addLog(t, 'round'); render();
    SFX.play(gagne ? 'win' : 'lose');
    if (S.mode === 'online' && moi() !== 0) {
      openModal(`<h2>${t}</h2><p>Manches jouées : ${S.round}</p><p class="o-attente">L'hôte peut relancer une revanche…</p>
        <div class="o-row"><button class="o-btn" data-act="newgame">Quitter</button></div>`);
      attendreRevanche();
    } else {
      openModal(`<h2>${t}</h2><p>Manches jouées : ${S.round}</p><div class="o-row"><button class="o-btn main" data-act="rematch">Revanche</button><button class="o-btn" data-act="newgame">${S.mode === 'online' ? 'Quitter' : 'Nouvelle partie'}</button></div>`);
    }
  } else {
    S.state = 'round-end'; S.cur = -1; setMsg('Fin de la manche'); render();
  }
}

// Invité : la revanche part quand l'hôte la lance.
async function attendreRevanche() {
  const g = GEN;
  const m = await attendreMsg('o-debut');
  if (g !== GEN || !actif) return;
  startGame({ mode: 'online', noms: m.noms, gods: m.gods, first: m.first });
}

async function step(text, target, kind) {
  if (kind === 'heal') SFX.play('heal');
  addLog(text, kind); setMsg(text); render();   // le texte s'affiche sur le bouton d'action
  await sleep(1000);
}

// ---------- Rendu ----------
function addLog(t, k) { S.log.push({ t, k }); if (S.log.length > 80) S.log.shift(); }
function setMsg(t) { if (S) S.msg = t; }

function updateDice(i) {
  S.p[i].dice.forEach((d, k) => { T3.setSelected(i, k, d.sel); T3.setBanned(i, k, d.banned); });
}

function render() {
  const a = $('#o-action');
  if (!S) { a.disabled = true; a.textContent = '…'; renderHud(); return; }
  [0, 1].forEach(updateDice);
  T3.syncTokens(S.p.map(P => Math.max(0, P.hp)), S.p.map(P => P.runes));
  renderHud();
  a.disabled = false;
  const online = S.mode === 'online';
  if (S.state === 'await-roll') a.textContent = S.mode === '2p' ? `${S.p[S.cur].name} · Lancer ${S.rollNum}/3` : `Lancer · ${S.rollNum}/3`;
  else if (S.state === 'select') { const n = S.p[S.cur].dice.filter(d => d.sel).length; a.textContent = n ? `Garder ${n} dé${n > 1 ? 's' : ''}` : 'Passer'; }
  else if (S.state === 'round-end') a.textContent = 'Manche suivante';
  else if (S.state === 'over' && !online) a.textContent = 'Rejouer';
  else { a.textContent = S.msg || '…'; a.disabled = true; }
}

// Bandeau des deux joueurs : nom, PV, jetons ; celui qui agit est mis en avant.
function renderHud() {
  const h = $('#o-hud');
  if (!S) { h.innerHTML = ''; return; }
  const bas = S.mode === 'online' ? moi() : 0;
  h.innerHTML = [1 - bas, bas].map(i => {
    const P = S.p[i];
    return `<div class="o-side ${S.cur === i ? 'actif' : ''} ${i === 1 - bas ? 'loin' : 'pres'}" style="--o-joueur:${couleurJoueur(S.couleurs[i])?.vive || 'currentColor'}">
      <b>${P.name}</b><span class="o-pv" title="Points de vie">❤ ${Math.max(0, P.hp)}</span><span class="o-jet" title="Jetons de faveur">◆ ${P.runes}</span></div>`;
  }).join('');
}

// ---------- Fiche d'un dieu (clic sur un jeton divin) ----------
function showGodTip(p, id, x, y) {
  const tip = $('#o-tip');
  if (p == null || !S) { tip.classList.remove('show'); return; }
  const F = FAV[id], P = S.p[p];
  const owner = S.mode === 'ai' ? (p === 0 ? 'Ton dieu' : 'Dieu du Jarl') : `Dieu de ${P.name}`;
  const pick = P.revealed && P.choice && P.choice.id === id ? P.choice.lvl : -1;
  tip.innerHTML = `<div class="gh"><div class="gi">${F.icon}</div><div><div class="gn">${F.name}</div>
      <div class="gp">${owner} · ${F.phase === 'post' ? 'après le combat' : 'avant le combat'}</div></div></div>
    <div class="gl">${F.lv.map(([c], l) => `<div class="lv ${l === pick ? 'on' : ''}"><b>${c} ◆</b><span>${favDesc(id, l)}</span></div>`).join('')}</div>`;
  tip.classList.add('show');
  const r = tip.getBoundingClientRect(), m = 16;
  let left = x - r.width / 2, top = y - r.height - 18;
  if (top < m) top = y + 18;
  left = Math.max(m, Math.min(window.innerWidth - r.width - m, left));
  top = Math.max(m, Math.min(window.innerHeight - r.height - m, top));
  tip.style.left = left + 'px'; tip.style.top = top + 'px';
}

// ---------- Modales ----------
function openModal(html) { showGodTip(null); showDiceCols(null); $('#o-modal').innerHTML = html; $('#o-overlay').classList.remove('hidden'); }
// Dés des deux joueurs de part et d'autre de la fenêtre : à gauche celui qui choisit, à droite l'adversaire
async function showDiceCols(pi) {
  const cols = [$('#o-dcolL'), $('#o-dcolR')];
  cols.forEach(c => { c.classList.remove('on'); c.innerHTML = ''; });
  if (pi == null || !S) return;
  const g = GEN, ids = [pi, 1 - pi], imgs = await Promise.all(ids.map(p => T3.diceImages(p)));
  if (g !== GEN || $('#o-overlay').classList.contains('hidden')) return;
  ids.forEach((p, k) => {
    const P = S.p[p];
    cols[k].innerHTML = `<div class="lbl">${P.name}</div>` + P.dice.map((d, i) => imgs[k][i]
      ? `<img src="${imgs[k][i]}" class="${d.gilded ? 'gild' : ''}" alt="${FACE_NAME[d.face] || ''}" title="${(FACE_NAME[d.face] || '') + (d.gilded ? ' (dorée)' : '')}">` : '').join('');
    cols[k].classList.add('on');
  });
}
function closeModal() { $('#o-overlay').classList.add('hidden'); }

// Menu du jeu : contre l'IA, à deux sur ce PC, ou en ligne (créer / rejoindre avec un code).
function setupScreen(message = '') {
  Reseau.quitter();
  openModal(`<h2>ᚱ Dés des Neuf Royaumes</h2>
    <p>Un duel de dés viking : réduis les 15 PV de ton adversaire à zéro.</p>
    ${message ? `<p class="o-erreur">${message}</p>` : ''}
    <div class="o-menu">
      <button class="tuile" data-act="mode" data-mode="ai"><b>⚔️ Contre l'IA</b><span>Le Jarl t'attend de l'autre côté de la table.</span></button>
      <button class="tuile" data-act="mode" data-mode="2p"><b>👥 Sur ce PC</b><span>Deux joueurs sur le même écran, chacun son tour.</span></button>
      <button class="tuile" data-act="online" data-mode="creer"><b>🌐 Créer une partie en ligne</b><span>Tu reçois un code à envoyer à ton adversaire.</span></button>
      <button class="tuile" data-act="online" data-mode="rejoindre"><b>🔑 Rejoindre une partie</b><span>Saisis le code que ton adversaire t'a envoyé.</span></button>
    </div>
    <div class="o-row">
      <button class="o-btn" data-act="rules">📜 Règles</button>
      <button class="o-btn" data-act="quitter">← Changer de jeu</button>
    </div>`);
}

// Le livre des noms de Cités rivales (ui.js), avec la couverture de ce jeu : chacun y écrit son nom et choisit sa couleur.
const TITRE_LIVRE = ['Dés des', 'Neuf Royaumes'];
async function livreLocal() {
  const g = ++GEN;
  closeModal();
  const r = await window.LivreDesNoms.ouvrir({ titre: TITRE_LIVRE });
  if (g !== GEN || !actif) return;
  if (!r) return setupScreen();
  startGame({ mode: '2p', noms: r.noms, couleurs: r.couleurs });
}

// En ligne, les deux navigateurs reliés : chacun écrit sur sa page du livre, puis l'hôte tire les dieux et donne le départ.
async function livreEnLigne(g) {
  closeModal();
  const r = await window.LivreDesNoms.ouvrir({ enLigne: true, titre: TITRE_LIVRE, jeu: 'orlog' });
  if (g !== GEN || !actif) return;
  if (!r) { Reseau.quitter(); return setupScreen('Ton adversaire a quitté la partie.'); }
  if (moi() === 0) {
    const gods = drawGods(), first = rnd(2);
    envoyer({ t: 'o-debut', noms: r.noms, couleurs: r.couleurs, gods, first });
    startGame({ mode: 'online', noms: r.noms, couleurs: r.couleurs, gods, first });
  } else {
    setMsg('L\'hôte installe la table…');
    const m = await attendreMsg('o-debut');
    if (g !== GEN) return;
    startGame({ mode: 'online', noms: m.noms, couleurs: m.couleurs, gods: m.gods, first: m.first });
  }
}

// En ligne : même service de connexion que Cités rivales (reseau.js). L'hôte reçoit un code ; l'invité le saisit.
function onlineScreen(mode) {
  const creer = mode === 'creer';
  openModal(`<h2>${creer ? 'Créer une partie en ligne' : 'Rejoindre une partie'}</h2>
    <form class="o-form">
      ${creer ? '<div class="o-code" role="status"></div>' : `<label>Code de la partie <input name="code" class="code" type="text" maxlength="${Reseau.LONGUEUR_CODE}" spellcheck="false" autocomplete="off" autocapitalize="characters" required></label>`}
      <p class="o-etat" role="status">${creer ? '<span class="o-attente">En attente de ton adversaire…</span>' : ''}</p>
      <div class="o-row">
        <button type="button" class="o-btn" data-act="menu">Retour</button>
        ${creer ? '' : '<button type="submit" class="o-btn main">Rejoindre</button>'}
      </div>
    </form>`);
  const form = $('#o-modal form'), etat = $('#o-modal .o-etat');
  const g = ++GEN;
  if (creer) {
    const zone = $('#o-modal .o-code');
    const afficher = () => {
      const code = Reseau.creer(() => {
        if (g !== GEN) return;
        // les deux jeux partagent le service : on se présente (un joueur de Cités rivales saura qu'il s'est trompé)
        envoyer({ t: 'o-salut' });
        livreEnLigne(g);
      });
      zone.innerHTML = `Envoie ce code à ton adversaire :
        <span class="o-code-partie">${code}</span>
        <button type="button" class="o-btn" data-copier>Copier le code</button>
        <small class="o-code-etat">Connexion au service…</small>`;
      zone.querySelector('[data-copier]').addEventListener('click', ev => {
        navigator.clipboard?.writeText(code).then(() => { ev.target.textContent = 'Copié !'; }, () => {});
      });
      const ce = zone.querySelector('.o-code-etat');
      Reseau.pret().then(() => { if (g === GEN) { ce.textContent = '✓ Prêt à recevoir ton adversaire'; ce.classList.add('ok'); } },
        err => {
          if (g !== GEN || err.type === 'abandon') return;
          ce.innerHTML = `<span class="o-erreur">${err.message}</span> <button type="button" class="o-btn" data-reessayer>Nouveau code</button>`;
          ce.querySelector('[data-reessayer]').addEventListener('click', () => { Reseau.quitter(); afficher(); });
        });
    };
    afficher();
    return;
  }
  form.code.focus();
  form.addEventListener('submit', async e => {
    e.preventDefault();
    const bouton = form.querySelector('[type=submit]');
    form.code.disabled = true; bouton.disabled = true;
    etat.classList.remove('o-erreur'); etat.textContent = 'Connexion…';
    try {
      await Reseau.rejoindre(form.code.value, () => { if (g === GEN) etat.textContent = 'Partie pas encore prête, nouvel essai…'; });
      if (g !== GEN) return;
      envoyer({ t: 'o-salut' });
      livreEnLigne(g);
    } catch (err) {
      if (g !== GEN) return;
      etat.classList.add('o-erreur'); etat.textContent = err.message;
      form.code.disabled = false; bouton.disabled = false; form.code.focus();
    }
  });
}

function rulesScreen() {
  openModal(`<div class="o-rules"><h2>📜 Règles</h2>
  <h3>But</h3><ul><li>Chaque joueur a 15 PV (les galets de jade). Le premier à 0 perd.</li></ul>
  <h3>Phase de lancer</h3><ul>
  <li>Chacun a 6 dés. Une pièce désigne le premier joueur, puis on alterne à chaque manche.</li>
  <li>Les joueurs lancent à tour de rôle, 3 fois maximum. Après chaque lancer, choisis les dés à garder : ils sont mis de côté et ne seront plus relancés.</li>
  <li>Au 3ᵉ lancer, tous les dés restants sont gardés.</li></ul>
  <h3>Les faces</h3><ul>
  <li>🪓 <b>Hache</b> : 1 dégât au corps à corps, bloquée par un <b>Casque</b>.</li>
  <li>🏹 <b>Flèche</b> : 1 dégât à distance, bloquée par un <b>Bouclier</b>.</li>
  <li>✋ <b>Main</b> : vole 1 jeton ◆ à l'adversaire.</li>
  <li>Faces <b style="color:var(--o-gold)">dorées</b> : +1 jeton ◆.</li></ul>
  <h3>Phase des faveurs</h3><ul>
  <li>En début de partie, chacun reçoit au hasard 3 dieux (jamais les mêmes que l'adversaire). Leurs jetons sont posés sur la table : touche-les pour lire leurs faveurs.</li>
  <li>Après les lancers, chacun peut choisir UNE faveur et son niveau. Elle ne s'active que si tu as assez de jetons au moment de la résolution (sinon rien n'est dépensé).</li></ul>
  <h3>Résolution (dans l'ordre)</h3><ol>
  <li>Gain des jetons des faces dorées.</li>
  <li>Faveurs « avant le combat ».</li>
  <li>Combat : haches contre casques, flèches contre boucliers.</li>
  <li>Les mains volent des jetons.</li>
  <li>Faveurs « après le combat ».</li></ol>
  <p>Clic droit maintenu : tourner autour de la table.</p></div>
  <button class="o-btn main" style="width:100%" data-act="close">OK</button>`);
}

// ---------- Interface (créée une fois) ----------
function construireUI() {
  if ($('#orlog')) return;
  const el = document.createElement('div');
  el.id = 'orlog'; el.hidden = true;
  el.innerHTML = `
    <div id="o-hud"></div>
    <div id="o-loading">Préparation de la table…</div>
    <button id="o-action" disabled>…</button>
    <div id="o-sons">
      <button class="o-btn" data-act="mute" id="o-mute" title="Couper tous les sons">🔊</button>
      <button class="o-btn" data-act="music" id="o-music" title="Couper l'ambiance de fond">🎵</button>
    </div>
    <div id="o-tip"></div>
    <div id="o-overlay" class="hidden"><div class="o-dcol" id="o-dcolL"></div><div class="o-modal" id="o-modal"></div><div class="o-dcol" id="o-dcolR"></div></div>`;
  document.body.append(el);

  el.addEventListener('click', e => {
    const b = e.target.closest('[data-act]'); if (!b || b.disabled) return;
    const act = b.dataset.act;
    SFX.play('click');
    switch (act) {
      case 'rules': rulesScreen(); break;
      case 'menu': GEN++; setupScreen(); break;
      case 'mute': SFX.setMuted(!SFX.muted); b.textContent = SFX.muted ? '🔇' : '🔊'; break;
      case 'music': SFX.setMusic(!SFX.music); b.classList.toggle('off', !SFX.music); break;
      case 'close': closeModal(); if (!S) setupScreen(); break;
      case 'quitter': quitter(); break;
      case 'newgame':
        if (S && S.mode === 'online' && Reseau.enLigne()) envoyer({ t: 'o-quitte' });
        nouvellePartie(); break;
      case 'rematch':
        if (!lastSetup) break;
        if (lastSetup.mode === 'online') {
          if (!Reseau.enLigne()) { nouvellePartie(); break; }
          const gods = drawGods(), first = rnd(2), noms = S.p.map(P => P.name), couleurs = S.couleurs;
          envoyer({ t: 'o-debut', noms, couleurs, gods, first });
          startGame({ mode: 'online', noms, couleurs, gods, first });
        } else startGame({ mode: lastSetup.mode, noms: S && S.p.map(P => P.name), couleurs: S && S.couleurs });
        break;
      case 'mode': if (b.dataset.mode === '2p') livreLocal(); else startGame({ mode: b.dataset.mode }); break;
      case 'online': onlineScreen(b.dataset.mode); break;
      case 'pickfav': {
        if (!modalResolve) return;
        const r = modalResolve; modalResolve = null;
        closeModal();
        r(b.dataset.id ? { id: b.dataset.id, lvl: +b.dataset.lvl } : null);
        break;
      }
    }
  });

  $('#o-action').addEventListener('click', () => {
    if (!S) return;
    SFX.play('click');
    if (S.state === 'await-roll') humanRoll();
    else if (S.state === 'select') confirmKeep();
    else if (S.state === 'round-end') startRound(false);
    else if (S.state === 'over' && S.mode !== 'online') nouvellePartie();
  });
  $('#o-mute').textContent = SFX.muted ? '🔇' : '🔊';
  $('#o-music').classList.toggle('off', !SFX.music);
}

function nouvellePartie() {
  GEN++; modalResolve = null; S = null;
  T3.resetRound(); T3.setGods([[], []]);
  render(); setupScreen();
}

// ---------- Entrée et sortie du jeu ----------
/** Ouvre le jeu sur la table du château. Résout quand le joueur revient au choix du jeu. */
async function jouer() {
  construireUI();
  actif = true;
  document.body.classList.add('orlog');
  const h1 = $('#entete h1');
  if (h1) { titreAvant = titreAvant ?? h1.textContent; h1.textContent = 'Dés des Neuf Royaumes'; }
  $('#orlog').hidden = false;
  SFX.activer(true);
  if (!T3) {
    T3 = new Table(Table3D.externe);
    T3.sfx = (n, o) => jouerSon(n, o);
    T3.onGodTap = showGodTip;
    // Toucher un dé dans le bol pour le garder / le relâcher
    T3.onTap = (pi, i) => {
      if (!S || S.state !== 'select') return;
      const d = S.p[pi].dice[i];
      if (pi !== S.cur || !d.face || d.locked || !S.p[pi].local) return;
      d.sel = !d.sel; render();
      if (S.mode === 'online') envoyer({ t: 'o-sel', i, v: d.sel });
    };
    T3.timeScale = SPEED > 1 ? 1.7 : 1;
  }
  $('#o-loading').hidden = false;
  try { await T3.ready; } catch (e) {
    $('#o-loading').textContent = 'Impossible de charger la table : ' + e.message;
    throw e;
  }
  $('#o-loading').hidden = true;
  await T3.entrer(0);
  Table3D.verrouiller(false);   // clic droit : tourner autour de la table
  S = null; render();
  setupScreen();
  return new Promise(res => { finJeu = res; });
}

// Bruitages propres à l'installation, pris parmi ceux de Cités rivales (sons.js) et de ce jeu
function jouerSon(n, o = {}) {
  if (n === 'bowl') { if (!SFX.muted) Sons.jouer('poser', 0, { volume: 1.6, vitesse: 0.62 }); return; }
  if (n === 'token') { if (!SFX.muted) Sons.jouer('poser', 0, { volume: 0.8, vitesse: 1.25 }); return; }
  if (n === 'pebble') { SFX.play('dice_hit', { vol: 0.35, rate: 1.7, gap: o.gap || 15 }); return; }
  SFX.play(n, o);
}

/** Retour au choix du jeu (ou partie arrêtée de l'extérieur). */
function quitter() {
  if (!actif) return;
  if (Reseau.enLigne()) { envoyer({ t: 'o-quitte' }); Reseau.quitter(); }
  GEN++; modalResolve = null; S = null; boite.msgs = []; boite.attentes = []; boite.flux.clear();
  actif = false;
  window.LivreDesNoms?.quitter();
  closeModal(); showGodTip(null);
  if (T3) T3.sortir();
  { Curseurs.adverse(null); Curseurs.couleur(null); }
  SFX.activer(false);
  $('#orlog').hidden = true;
  document.body.classList.remove('orlog');
  const h1 = $('#entete h1');
  if (h1 && titreAvant) h1.textContent = titreAvant;
  const f = finJeu; finJeu = null;
  if (f) f();
}

window.Orlog = {
  jouer, quitter, recevoir, adversaireParti,
  get actif() { return actif; },
  get enPartie() { return !!S; },
};
