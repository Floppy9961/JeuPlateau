// Données du jeu : cartes, guildes, monuments, découvertes.
// Le format des cartes suit celui de cartes.json (cout / gain / liens).
// Les effets sont des objets typés pour que le moteur puisse les interpréter.

const RESSOURCES = ['bois', 'argile', 'pierre', 'verre', 'papyrus'];

const RESSOURCE_INFO = {
  bois:    { nom: 'Bois',    lettre: 'B' },
  argile:  { nom: 'Argile',  lettre: 'A' },
  pierre:  { nom: 'Pierre',  lettre: 'P' },
  verre:   { nom: 'Verre',   lettre: 'V' },
  papyrus: { nom: 'Papyrus', lettre: 'Py' },
};

const SYMBOLES = {
  astre: '☼', fiole: '⚗', engrenage: '⚙', compas: '⊕', parchemin: '✎', balance: '⚖',
};

const CATEGORIES = {
  marron: { nom: 'Matières premières',   glyphe: '⛏' },
  gris:   { nom: 'Produits manufacturés', glyphe: '⚱' },
  bleu:   { nom: 'Bâtiments civils',      glyphe: '⌂' },
  vert:   { nom: 'Bâtiments scientifiques', glyphe: '✺' },
  jaune:  { nom: 'Bâtiments commerciaux', glyphe: '◈' },
  rouge:  { nom: 'Bâtiments militaires',  glyphe: '⚔' },
  violet: { nom: 'Guildes',               glyphe: '♛' },
};

// Couleurs que les joueurs choisissent dans le livre des noms : vive pour le curseur et la palette, sombre pour le tapis de feutrine.
const COULEURS_JOUEURS = [
  { id: 'bleu',   nom: 'Bleu',   vive: '#3f7fd6', tapis: '#1e3452' },
  { id: 'rouge',  nom: 'Rouge',  vive: '#d6463b', tapis: '#4c1f25' },
  { id: 'vert',   nom: 'Vert',   vive: '#3fae5c', tapis: '#1d3d26' },
  { id: 'or',     nom: 'Or',     vive: '#e0b02f', tapis: '#4a3a14' },
  { id: 'violet', nom: 'Violet', vive: '#9659d1', tapis: '#33204a' },
  { id: 'orange', nom: 'Orange', vive: '#ec7f2c', tapis: '#4f2a12' },
  { id: 'cyan',   nom: 'Turquoise', vive: '#2fb8b4', tapis: '#163f40' },
  { id: 'rose',   nom: 'Rose',   vive: '#e0619c', tapis: '#4a1c34' },
];
const couleurJoueur = (id) => COULEURS_JOUEURS.find((c) => c.id === id) || null;

let _idCarte = 0;
// g : { res, choix, or, pv, bat, sci, effets }
function carte(age, categorie, name, cout, g = {}, liens = []) {
  return {
    id: 'c' + (++_idCarte),
    name, age, categorie, cout,
    gain: {
      ressources: g.res || {},
      choix: g.choix || [],          // produit UNE des ressources listées par tour
      or: g.or || 0,                 // pièces gagnées à la construction
      points: { victoire: g.pv || 0, bataille: g.bat || 0 },
      science: g.sci || null,
      effets: g.effets || [],
    },
    liens,                           // noms des cartes constructibles gratuitement ensuite
    modele3d: null,                  // emplacement du futur modèle lowpoly
  };
}

const AGE_I = [
  carte('I', 'marron', 'Bûcheronnage', {}, { res: { bois: 1 } }),
  carte('I', 'marron', 'Glaisière', {}, { res: { argile: 1 } }),
  carte('I', 'marron', 'Berge argileuse', { or: 1 }, { res: { argile: 1 } }),
  carte('I', 'marron', 'Taille de roc', {}, { res: { pierre: 1 } }),
  carte('I', 'marron', 'Sentier forestier', { or: 1 }, { res: { bois: 1 } }),
  carte('I', 'marron', 'Éboulis', { or: 1 }, { res: { pierre: 1 } }),
  carte('I', 'gris', 'Souffleur', { or: 1 }, { res: { verre: 1 } }),
  carte('I', 'gris', 'Papeterie', { or: 1 }, { res: { papyrus: 1 } }),
  carte('I', 'rouge', 'Vigie', {}, { bat: 1 }),
  carte('I', 'rouge', 'Archers', { bois: 1 }, { bat: 1 }, ["Tour d'archers"]),
  carte('I', 'rouge', 'Fossé', { or: 2 }, { bat: 1 }, ['Remparts']),
  carte('I', 'rouge', 'Lanciers', { argile: 1 }, { bat: 1 }, ['Caserne fortifiée']),
  carte('I', 'vert', 'Observatoire de fortune', { papyrus: 1 }, { pv: 1, sci: 'astre' }),
  carte('I', 'vert', 'Herboristerie', { verre: 1 }, { pv: 1, sci: 'engrenage' }),
  carte('I', 'vert', "Atelier d'horloger", { or: 2 }, { sci: 'parchemin' }, ['Bibliothèque des sables']),
  carte('I', 'vert', 'Cartographe', { or: 2 }, { sci: 'fiole' }, ['Hospice']),
  carte('I', 'jaune', 'Comptoir de pierre', { or: 3 }, { effets: [{ type: 'commerce', res: ['pierre'] }] }),
  carte('I', 'jaune', 'Comptoir de bois', { or: 3 }, { effets: [{ type: 'commerce', res: ['bois'] }] }),
  carte('I', 'jaune', 'Halle aux argiles', { or: 3 }, { effets: [{ type: 'commerce', res: ['argile'] }] }),
  carte('I', 'jaune', 'Auberge', {}, { or: 4 }, ['Grand marché']),
  carte('I', 'bleu', 'Fontaine', {}, { pv: 3 }, ['Thermes']),
  carte('I', 'bleu', 'Sanctuaire', {}, { pv: 3 }, ['Temple solaire']),
  carte('I', 'bleu', 'Amphithéâtre', { pierre: 1 }, { pv: 3 }, ['Colisée']),
];

const AGE_II = [
  carte('II', 'marron', 'Grande scierie', { or: 2 }, { res: { bois: 2 } }),
  carte('II', 'marron', 'Fours à briques', { or: 2 }, { res: { argile: 2 } }),
  carte('II', 'marron', 'Carrière profonde', { or: 2 }, { res: { pierre: 2 } }),
  carte('II', 'gris', 'Verrerie royale', {}, { res: { verre: 1 } }),
  carte('II', 'gris', 'Atelier de copistes', {}, { res: { papyrus: 1 } }),
  carte('II', 'rouge', "Tour d'archers", { argile: 1, bois: 1 }, { bat: 1 }),
  carte('II', 'rouge', 'Caserne fortifiée', { or: 3 }, { bat: 1 }),
  carte('II', 'rouge', 'Cavaliers', { pierre: 2 }, { bat: 2 }),
  carte('II', 'rouge', 'Catapultes', { pierre: 1, bois: 1, papyrus: 1 }, { bat: 2 }, ['Machines de siège']),
  carte('II', 'rouge', "Place d'armes", { argile: 2, verre: 1 }, { bat: 2 }, ['Cirque']),
  carte('II', 'vert', 'Grand observatoire', { verre: 2, bois: 1 }, { pv: 1, sci: 'astre' }),
  carte('II', 'vert', 'Hospice', { argile: 2, pierre: 1 }, { pv: 2, sci: 'fiole' }),
  carte('II', 'vert', 'Fonderie savante', { bois: 1, papyrus: 2 }, { pv: 1, sci: 'engrenage' }),
  carte('II', 'vert', 'Bibliothèque des sables', { pierre: 1, bois: 1, verre: 1 }, { pv: 2, sci: 'parchemin' }),
  carte('II', 'jaune', 'Caravane', { or: 2, verre: 1, papyrus: 1 }, { choix: ['bois', 'argile', 'pierre'] }),
  carte('II', 'jaune', 'Bazar', { or: 3, argile: 1 }, { choix: ['verre', 'papyrus'] }),
  carte('II', 'jaune', 'Port fluvial', { or: 4 }, { effets: [{ type: 'commerce', res: ['papyrus'] }, { type: 'commerce', res: ['verre'] }] }),
  carte('II', 'jaune', 'Grenier', {}, { or: 6 }, ['Trésorerie']),
  carte('II', 'bleu', 'Thermes', { argile: 2 }, { pv: 4 }, ['Mausolée']),
  carte('II', 'bleu', 'Temple solaire', { bois: 1, papyrus: 1 }, { pv: 4 }, ['Panthéon céleste']),
  carte('II', 'bleu', 'Colisée', { pierre: 3 }, { pv: 5 }),
  carte('II', 'bleu', 'Forum civique', { pierre: 1, bois: 1 }, { pv: 4 }, ['Sénat']),
  carte('II', 'bleu', 'Jardins suspendus', { bois: 2, verre: 1 }, { pv: 5 }),
];

const AGE_III = [
  carte('III', 'rouge', 'Machines de siège', { bois: 3, verre: 1 }, { bat: 2 }),
  carte('III', 'rouge', 'Citadelle', { argile: 3, bois: 2 }, { bat: 3 }),
  carte('III', 'rouge', 'Légion', { or: 8 }, { bat: 3 }),
  carte('III', 'rouge', 'Remparts', { pierre: 2, argile: 1, papyrus: 1 }, { bat: 2 }),
  carte('III', 'rouge', 'Cirque', { argile: 2, pierre: 2 }, { bat: 2 }),
  carte('III', 'vert', 'Académie', { pierre: 1, bois: 1, verre: 2 }, { pv: 3, sci: 'balance' }),
  carte('III', 'vert', 'Archives royales', { papyrus: 2, pierre: 1 }, { pv: 2, sci: 'compas' }),
  carte('III', 'vert', 'Cour des sages', { bois: 2, verre: 1, papyrus: 1 }, { pv: 3, sci: 'balance' }),
  carte('III', 'vert', 'Université', { argile: 1, verre: 1, papyrus: 1 }, { pv: 2, sci: 'compas' }),
  carte('III', 'jaune', 'Grand marché', { argile: 2, verre: 1 }, { pv: 3, effets: [{ type: 'orParCarte', couleurs: ['jaune'], n: 1 }] }),
  carte('III', 'jaune', 'Chantier naval', { bois: 1, verre: 1, papyrus: 1 }, { pv: 3, effets: [{ type: 'orParCarte', couleurs: ['marron'], n: 2 }] }),
  carte('III', 'jaune', 'Trésorerie', { bois: 1, argile: 1, pierre: 1 }, { pv: 3, effets: [{ type: 'orParEtape', n: 2 }] }),
  carte('III', 'jaune', 'Arsenal marchand', { pierre: 2, verre: 1 }, { pv: 3, effets: [{ type: 'orParCarte', couleurs: ['rouge'], n: 1 }] }),
  carte('III', 'jaune', 'Chambre de commerce', { papyrus: 2 }, { effets: [{ type: 'orParCarte', couleurs: ['gris'], n: 3 }, { type: 'pvParCarte', couleurs: ['gris'], n: 3, cible: 'moi' }] }),
  carte('III', 'bleu', 'Sénat', { argile: 2, pierre: 1, papyrus: 1 }, { pv: 6 }),
  carte('III', 'bleu', 'Panthéon céleste', { argile: 1, bois: 1, papyrus: 2 }, { pv: 6 }),
  carte('III', 'bleu', 'Palais', { argile: 1, pierre: 1, bois: 1, verre: 2 }, { pv: 7 }),
  carte('III', 'bleu', 'Mausolée', { argile: 2, bois: 2 }, { pv: 6 }),
  carte('III', 'bleu', 'Hôtel des cités', { pierre: 3, bois: 2 }, { pv: 7 }),
  carte('III', 'bleu', 'Obélisque', { pierre: 2, verre: 1 }, { pv: 5 }),
];

// 3 guildes tirées au hasard rejoignent l'Âge III.
const GUILDES = [
  carte('III', 'violet', 'Guilde des bâtisseurs', { pierre: 2, argile: 1, bois: 1, verre: 1 }, { effets: [{ type: 'pvParEtape', n: 3, cible: 'max' }] }),
  carte('III', 'violet', 'Guilde des marchands', { argile: 1, bois: 1, papyrus: 1, verre: 1 }, { effets: [{ type: 'orParCarte', couleurs: ['jaune'], n: 1, cible: 'max' }, { type: 'pvParCarte', couleurs: ['jaune'], n: 1, cible: 'max' }] }),
  carte('III', 'violet', 'Guilde des stratèges', { pierre: 2, argile: 1, papyrus: 1 }, { effets: [{ type: 'orParCarte', couleurs: ['rouge'], n: 1, cible: 'max' }, { type: 'pvParCarte', couleurs: ['rouge'], n: 1, cible: 'max' }] }),
  carte('III', 'violet', 'Guilde des savants', { argile: 2, bois: 2 }, { effets: [{ type: 'orParCarte', couleurs: ['vert'], n: 1, cible: 'max' }, { type: 'pvParCarte', couleurs: ['vert'], n: 1, cible: 'max' }] }),
  carte('III', 'violet', 'Guilde des artisans', { argile: 1, pierre: 1, verre: 1, papyrus: 1 }, { effets: [{ type: 'orParCarte', couleurs: ['marron', 'gris'], n: 1, cible: 'max' }, { type: 'pvParCarte', couleurs: ['marron', 'gris'], n: 1, cible: 'max' }] }),
  carte('III', 'violet', 'Guilde des banquiers', { pierre: 2, bois: 2 }, { effets: [{ type: 'pvParOr', par: 3, cible: 'max' }] }),
  carte('III', 'violet', 'Guilde des magistrats', { bois: 2, argile: 1, papyrus: 1 }, { effets: [{ type: 'orParCarte', couleurs: ['bleu'], n: 1, cible: 'max' }, { type: 'pvParCarte', couleurs: ['bleu'], n: 1, cible: 'max' }] }),
];

// Monuments : chacun se bâtit en une seule étape, en glissant une carte du marché dessous.
// (Le tableau etapes est gardé pour le moteur et l'affichage : il n'a qu'une entrée.)
function etape(cout, g = {}) {
  return { cout, gain: { or: g.or || 0, pv: g.pv || 0, bat: g.bat || 0, effets: g.effets || [] } };
}

const MONUMENTS = [
  { id: 'm1', nom: 'Phare des marées', modele3d: null, etapes: [
    etape({ pierre: 1, bois: 1, verre: 1 }, { or: 4, pv: 1, effets: [{ type: 'rejouer' }] }),
  ] },
  { id: 'm2', nom: 'Forteresse du col', modele3d: null, etapes: [
    etape({ pierre: 2, argile: 1, verre: 1 }, { bat: 2, pv: 2 }),
  ] },
  { id: 'm3', nom: 'Grande bibliothèque', modele3d: null, etapes: [
    etape({ papyrus: 2, bois: 1, verre: 1 }, { pv: 2, effets: [{ type: 'decouverte' }] }),
  ] },
  { id: 'm4', nom: 'Jardins flottants', modele3d: null, etapes: [
    etape({ argile: 2, bois: 1, papyrus: 1 }, { pv: 7 }),
  ] },
  { id: 'm5', nom: 'Colosse de bronze', modele3d: null, etapes: [
    etape({ argile: 3, verre: 1 }, { bat: 1, or: 3, pv: 3 }),
  ] },
  { id: 'm6', nom: 'Bazar éternel', modele3d: null, etapes: [
    etape({ bois: 1, verre: 1, papyrus: 1 }, { or: 4, effets: [{ type: 'reductionCommerce' }] }),
  ] },
  { id: 'm7', nom: 'Nécropole', modele3d: null, etapes: [
    etape({ pierre: 2, argile: 1, papyrus: 1 }, { pv: 4, effets: [{ type: 'adversairePerd', n: 3 }] }),
  ] },
  { id: 'm8', nom: 'Tour astronomique', modele3d: null, etapes: [
    etape({ verre: 2, pierre: 1, papyrus: 1 }, { pv: 3, effets: [{ type: 'rejouer' }] }),
  ] },
  { id: 'm9', nom: 'Arènes de sable', modele3d: null, etapes: [
    etape({ pierre: 2, argile: 1, bois: 1 }, { bat: 1, pv: 2, effets: [{ type: 'defausseAdverse', couleurs: ['marron', 'gris'] }] }),
  ] },
  { id: 'm10', nom: 'Aqueduc royal', modele3d: null, etapes: [
    etape({ pierre: 2, bois: 1, verre: 1 }, { pv: 2, effets: [{ type: 'choix', res: ['bois', 'argile', 'pierre'] }] }),
  ] },
  { id: 'm11', nom: 'Cale royale', modele3d: null, etapes: [
    etape({ bois: 2, argile: 1, verre: 1, papyrus: 1 }, { pv: 1, effets: [{ type: 'construireDefausse' }] }),
  ] },
  { id: 'm12', nom: 'Sanctuaire des oracles', modele3d: null, etapes: [
    etape({ pierre: 1, verre: 1, papyrus: 2 }, { effets: [{ type: 'pvParCarte', couleurs: ['bleu'], n: 1, cible: 'moi' }] }),
  ] },
];

// Découvertes : gagnées pour chaque paire de symboles scientifiques identiques.
function decouverte(id, nom, texte, g = {}) {
  return { id, nom, texte, or: g.or || 0, pv: g.pv || 0, bat: g.bat || 0, effets: g.effets || [] };
}

const DECOUVERTES = [
  decouverte('d1', 'Irrigation', 'Produit chaque tour 1 bois, argile ou pierre (au choix).',
    { effets: [{ type: 'choix', res: ['bois', 'argile', 'pierre'] }] }),
  decouverte('d2', 'Alphabet', 'Fin de partie : 1 PV par carte bleue de ta cité.',
    { effets: [{ type: 'pvParCarte', couleurs: ['bleu'], n: 1, cible: 'moi' }] }),
  decouverte('d3', 'Monnaie frappée', '+6 pièces. Chaque vente de carte rapporte 1 pièce de plus.',
    { or: 6, effets: [{ type: 'bonusVente', n: 1 }] }),
  decouverte('d4', 'Bronze', '+2 boucliers.', { bat: 2 }),
  decouverte('d5', 'Astronomie', '3 PV et tu rejoues immédiatement.', { pv: 3, effets: [{ type: 'rejouer' }] }),
  decouverte('d6', 'Routes', 'Chaque ressource achetée coûte 1 pièce de moins (minimum 1).',
    { effets: [{ type: 'reductionCommerce' }] }),
  decouverte('d7', 'Mécanique', 'Chaque nouveau monument bâti rapporte 3 pièces.',
    { effets: [{ type: 'orParNouvelleEtape', n: 3 }] }),
  decouverte('d8', 'Démocratie', '6 PV.', { pv: 6 }),
];
