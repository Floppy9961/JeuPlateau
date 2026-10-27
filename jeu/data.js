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
  carte('I', 'marron', 'Taille de roc', {}, { res: { pierre: 1 } }),
  carte('I', 'marron', 'Sentier forestier', { or: 1 }, { choix: ['bois', 'argile'] }),
  carte('I', 'marron', 'Éboulis', { or: 1 }, { choix: ['pierre', 'argile'] }),
  carte('I', 'gris', 'Souffleur', { or: 1 }, { res: { verre: 1 } }),
  carte('I', 'gris', 'Papeterie', { or: 1 }, { res: { papyrus: 1 } }),
  carte('I', 'rouge', 'Vigie', {}, { bat: 1 }),
  carte('I', 'rouge', 'Archers', { bois: 1 }, { bat: 1 }, ["Tour d'archers"]),
  carte('I', 'rouge', 'Fossé', { or: 2 }, { bat: 1, pv: 1 }),
  carte('I', 'rouge', 'Lanciers', { argile: 1, or: 1 }, { bat: 1 }, ['Caserne fortifiée']),
  carte('I', 'vert', 'Observatoire de fortune', { papyrus: 1 }, { sci: 'astre', pv: 1 }, ['Grand observatoire']),
  carte('I', 'vert', 'Herboristerie', { verre: 1 }, { sci: 'fiole', pv: 1 }, ['Hospice']),
  carte('I', 'vert', "Atelier d'horloger", { or: 2 }, { sci: 'engrenage' }, ['Fonderie savante']),
  carte('I', 'vert', 'Cartographe', { bois: 1, or: 1 }, { sci: 'compas' }, ['Académie']),
  carte('I', 'jaune', 'Comptoir de pierre', { or: 2 }, { effets: [{ type: 'commerce', res: ['pierre'] }] }),
  carte('I', 'jaune', 'Comptoir de bois', { or: 2 }, { effets: [{ type: 'commerce', res: ['bois'] }] }),
  carte('I', 'jaune', 'Halle aux argiles', { or: 2 }, { effets: [{ type: 'commerce', res: ['argile'] }] }),
  carte('I', 'jaune', 'Auberge', {}, { or: 3 }, ['Caravane']),
  carte('I', 'jaune', 'Échoppe', {}, { or: 2, pv: 1 }),
  carte('I', 'bleu', 'Fontaine', {}, { pv: 2 }, ['Thermes']),
  carte('I', 'bleu', 'Sanctuaire', { argile: 1 }, { pv: 3 }, ['Temple solaire']),
  carte('I', 'bleu', 'Amphithéâtre', { pierre: 1 }, { pv: 3 }, ['Colisée']),
];

const AGE_II = [
  carte('II', 'marron', 'Grande scierie', { argile: 1 }, { res: { bois: 2 } }),
  carte('II', 'marron', 'Fours à briques', { pierre: 1 }, { res: { argile: 2 } }),
  carte('II', 'marron', 'Carrière profonde', { bois: 1 }, { res: { pierre: 2 } }),
  carte('II', 'gris', 'Verrerie royale', { or: 2 }, { res: { verre: 1 } }),
  carte('II', 'gris', 'Atelier de copistes', { bois: 1 }, { res: { papyrus: 1 } }),
  carte('II', 'rouge', "Tour d'archers", { bois: 2, argile: 1 }, { bat: 2 }),
  carte('II', 'rouge', 'Caserne fortifiée', { pierre: 2 }, { bat: 2 }),
  carte('II', 'rouge', 'Cavaliers', { argile: 1, or: 3 }, { bat: 2 }),
  carte('II', 'rouge', 'Catapultes', { bois: 1, pierre: 1, verre: 1 }, { bat: 2 }, ['Machines de siège']),
  carte('II', 'vert', 'Grand observatoire', { pierre: 1, verre: 1, papyrus: 1 }, { sci: 'astre', pv: 2 }),
  carte('II', 'vert', 'Hospice', { argile: 2, verre: 1 }, { sci: 'fiole', pv: 2 }),
  carte('II', 'vert', 'Fonderie savante', { pierre: 2, bois: 1 }, { sci: 'engrenage', pv: 2 }),
  carte('II', 'vert', 'Bibliothèque des sables', { papyrus: 2, bois: 1 }, { sci: 'parchemin', pv: 2 }, ['Archives royales']),
  carte('II', 'vert', 'Tribunal des savants', { argile: 1, papyrus: 1 }, { sci: 'balance', pv: 1 }, ['Cour des sages']),
  carte('II', 'jaune', 'Caravane', { argile: 1, bois: 1 }, { or: 2, choix: ['bois', 'argile', 'pierre'] }),
  carte('II', 'jaune', 'Bazar', { or: 3 }, { choix: ['verre', 'papyrus'] }),
  carte('II', 'jaune', 'Port fluvial', { bois: 2 }, { effets: [{ type: 'orParCarte', couleurs: ['marron'], n: 2 }] }),
  carte('II', 'jaune', 'Grenier', {}, { or: 5 }),
  carte('II', 'bleu', 'Thermes', { pierre: 2 }, { pv: 5 }),
  carte('II', 'bleu', 'Temple solaire', { bois: 1, verre: 1 }, { pv: 4 }, ['Panthéon céleste']),
  carte('II', 'bleu', 'Colisée', { pierre: 2, argile: 1 }, { pv: 5 }),
  carte('II', 'bleu', 'Forum civique', { bois: 1, papyrus: 1 }, { pv: 4 }, ['Sénat']),
  carte('II', 'bleu', 'Jardins suspendus', { argile: 2, bois: 1 }, { pv: 5 }, ['Mausolée']),
];

const AGE_III = [
  carte('III', 'rouge', 'Machines de siège', { bois: 2, verre: 1 }, { bat: 3 }),
  carte('III', 'rouge', 'Citadelle', { pierre: 3, argile: 1 }, { bat: 3 }),
  carte('III', 'rouge', 'Légion', { or: 7 }, { bat: 3 }),
  carte('III', 'rouge', 'Remparts', { pierre: 2, argile: 2 }, { bat: 2, pv: 2 }),
  carte('III', 'vert', 'Académie', { pierre: 1, verre: 2, papyrus: 1 }, { sci: 'compas', pv: 3 }),
  carte('III', 'vert', 'Archives royales', { papyrus: 2, argile: 1, verre: 1 }, { sci: 'parchemin', pv: 3 }),
  carte('III', 'vert', 'Cour des sages', { bois: 2, papyrus: 1, pierre: 1 }, { sci: 'balance', pv: 3 }),
  carte('III', 'vert', 'Laboratoire alchimique', { verre: 2, argile: 2 }, { sci: 'fiole', pv: 2 }),
  carte('III', 'vert', 'Université', { bois: 1, argile: 1, papyrus: 2 }, { sci: 'astre', pv: 3 }),
  carte('III', 'jaune', 'Grand marché', { papyrus: 1, verre: 1, argile: 1 }, { pv: 3, effets: [{ type: 'orParCarte', couleurs: ['jaune'], n: 1 }] }),
  carte('III', 'jaune', 'Chantier naval', { bois: 2, pierre: 1 }, { pv: 2, effets: [{ type: 'orParCarte', couleurs: ['marron', 'gris'], n: 1 }] }),
  carte('III', 'jaune', 'Trésorerie', { pierre: 2, verre: 1 }, { pv: 4, effets: [{ type: 'orParEtape', n: 1 }] }),
  carte('III', 'jaune', 'Arsenal marchand', { argile: 2, papyrus: 1 }, { pv: 2, effets: [{ type: 'orParCarte', couleurs: ['rouge'], n: 2 }] }),
  carte('III', 'bleu', 'Sénat', { pierre: 2, papyrus: 1 }, { pv: 7 }),
  carte('III', 'bleu', 'Panthéon céleste', { argile: 2, verre: 1, papyrus: 1 }, { pv: 6 }),
  carte('III', 'bleu', 'Palais', { bois: 1, argile: 1, pierre: 1, verre: 1, papyrus: 1 }, { pv: 8 }),
  carte('III', 'bleu', 'Mausolée', { pierre: 3, bois: 1 }, { pv: 6 }),
  carte('III', 'bleu', 'Hôtel des cités', { argile: 3, bois: 2 }, { pv: 7 }),
];

// 3 guildes tirées au hasard rejoignent l'Âge III.
const GUILDES = [
  carte('III', 'violet', 'Guilde des bâtisseurs', { pierre: 2, argile: 1, bois: 1, verre: 1 },
    { effets: [{ type: 'pvParEtape', n: 2 }] }),
  carte('III', 'violet', 'Guilde des marchands', { argile: 1, bois: 1, papyrus: 1, verre: 1 },
    { effets: [{ type: 'orParCarte', couleurs: ['jaune'], n: 1 }, { type: 'pvParCarte', couleurs: ['jaune'], n: 1, cible: 'moi' }] }),
  carte('III', 'violet', 'Guilde des stratèges', { pierre: 2, argile: 1, papyrus: 1 },
    { effets: [{ type: 'pvParCarte', couleurs: ['rouge'], n: 1, cible: 'deux' }] }),
  carte('III', 'violet', 'Guilde des savants', { argile: 2, bois: 2 },
    { effets: [{ type: 'pvParCarte', couleurs: ['vert'], n: 1, cible: 'moi' }, { type: 'pvParDecouverte', n: 2 }] }),
  carte('III', 'violet', 'Guilde des artisans', { pierre: 1, argile: 1, verre: 1, papyrus: 1 },
    { effets: [{ type: 'orParCarte', couleurs: ['marron', 'gris'], n: 1 }, { type: 'pvParCarte', couleurs: ['marron', 'gris'], n: 1, cible: 'moi' }] }),
  carte('III', 'violet', 'Guilde des banquiers', { pierre: 2, bois: 2 },
    { effets: [{ type: 'pvParOr', par: 4 }] }),
  carte('III', 'violet', 'Guilde des magistrats', { bois: 2, argile: 1, papyrus: 1 },
    { effets: [{ type: 'pvParCarte', couleurs: ['bleu'], n: 1, cible: 'adv' }] }),
];

// Monuments : 3 étapes à construire dans l'ordre, chacune en glissant une carte du marché dessous.
function etape(cout, g = {}) {
  return { cout, gain: { or: g.or || 0, pv: g.pv || 0, bat: g.bat || 0, effets: g.effets || [] } };
}

const MONUMENTS = [
  { id: 'm1', nom: 'Phare des marées', modele3d: null, etapes: [
    etape({ pierre: 1, bois: 1 }, { or: 3 }),
    etape({ verre: 1, pierre: 2 }, { pv: 3 }),
    etape({ papyrus: 1, pierre: 2, verre: 1 }, { pv: 5, effets: [{ type: 'rejouer' }] }),
  ] },
  { id: 'm2', nom: 'Forteresse du col', modele3d: null, etapes: [
    etape({ pierre: 2 }, { bat: 1 }),
    etape({ argile: 2, bois: 1 }, { bat: 2 }),
    etape({ pierre: 3, verre: 1 }, { bat: 2, pv: 3 }),
  ] },
  { id: 'm3', nom: 'Grande bibliothèque', modele3d: null, etapes: [
    etape({ papyrus: 1, bois: 1 }, { pv: 2 }),
    etape({ papyrus: 2, verre: 1 }, { effets: [{ type: 'decouverte' }] }),
    etape({ papyrus: 2, pierre: 1, verre: 1 }, { pv: 6 }),
  ] },
  { id: 'm4', nom: 'Jardins flottants', modele3d: null, etapes: [
    etape({ argile: 1, bois: 1 }, { pv: 2, or: 2 }),
    etape({ argile: 2, verre: 1 }, { pv: 4 }),
    etape({ argile: 2, bois: 2, papyrus: 1 }, { pv: 7 }),
  ] },
  { id: 'm5', nom: 'Colosse de bronze', modele3d: null, etapes: [
    etape({ argile: 2 }, { bat: 1, pv: 1 }),
    etape({ pierre: 1, argile: 2 }, { or: 3, pv: 2 }),
    etape({ argile: 3, verre: 1 }, { bat: 1, pv: 5 }),
  ] },
  { id: 'm6', nom: 'Bazar éternel', modele3d: null, etapes: [
    etape({ bois: 1, verre: 1 }, { or: 5 }),
    etape({ papyrus: 1, argile: 1, bois: 1 }, { effets: [{ type: 'reductionCommerce' }] }),
    etape({ verre: 2, papyrus: 1, pierre: 1 }, { pv: 5 }),
  ] },
  { id: 'm7', nom: 'Nécropole', modele3d: null, etapes: [
    etape({ pierre: 2 }, { pv: 1, effets: [{ type: 'adversairePerd', n: 3 }] }),
    etape({ pierre: 1, argile: 1, papyrus: 1 }, { pv: 3 }),
    etape({ pierre: 3, argile: 1 }, { pv: 7 }),
  ] },
  { id: 'm8', nom: 'Tour astronomique', modele3d: null, etapes: [
    etape({ verre: 1, pierre: 1 }, { pv: 1, effets: [{ type: 'rejouer' }] }),
    etape({ verre: 2, bois: 1 }, { effets: [{ type: 'decouverte' }] }),
    etape({ verre: 1, papyrus: 2, bois: 1 }, { pv: 5 }),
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
  decouverte('d4', 'Bronze', '+2 boucliers pour l\'Âge en cours.', { bat: 2 }),
  decouverte('d5', 'Astronomie', '3 PV et tu rejoues immédiatement.', { pv: 3, effets: [{ type: 'rejouer' }] }),
  decouverte('d6', 'Routes', 'Chaque ressource achetée coûte 1 pièce de moins (minimum 1).',
    { effets: [{ type: 'reductionCommerce' }] }),
  decouverte('d7', 'Mécanique', 'Chaque nouvelle étape de monument rapporte 2 pièces.',
    { effets: [{ type: 'orParNouvelleEtape', n: 2 }] }),
  decouverte('d8', 'Démocratie', '6 PV.', { pv: 6 }),
];
