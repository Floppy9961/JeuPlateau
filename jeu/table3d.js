// Table de jeu en 3D (Three.js) : plateau en bois, cartes en volume posées dessus.
// Clic droit maintenu + souris : la caméra tourne autour du plateau ; au relâchement elle revient en douceur.
// Au doigt (téléphone, tablette) : toucher choisit, un doigt qui glisse survole comme la souris,
// deux doigts tournent la caméra et zooment.
// Sur téléphone (window.MOBILE), ni table ni salle : le plateau et les quatre livres seulement.
// Chaque objet (carte, tuile) garde une position cible ; il y glisse tout seul, ce qui anime les déplacements.
const Table3D = (() => {
  const V = (x = 0, y = 0, z = 0) => new THREE.Vector3(x, y, z);
  // Une carte : 6,4 × 9 cm, 3 mm d'épaisseur (carton épais), coins arrondis comme ceux de son image.
  const CARTE = { l: 0.64, p: 0.9, e: 0.03, r: 0.05 };
  const PAS_X = 0.74;
  const PAS_RANGEE = 0.55;   // écart entre deux rangées de la pyramide : les cartes se chevauchent
  const CASE = 0.22;
  const COUL = { marron: '#7a4a26', gris: '#7d8088', bleu: '#2f6db5', vert: '#2f8f4e', jaune: '#c9971f', rouge: '#b8372f', violet: '#6e3fa0' };
  const RES_COUL = { bois: '#7b4f2a', argile: '#c0602f', pierre: '#7f858c', verre: '#3aa9bd', papyrus: '#d8c48a' };
  const ORDRE = ['marron', 'gris', 'jaune', 'rouge', 'vert', 'bleu', 'violet'];
  const AGE_NUM = { I: 1, II: 2, III: 3 };
  const POLAIRE = 0.8;          // inclinaison de la caméra de base (radians depuis la verticale)
  const POL_MIN = 0.02;         // vue presque à la verticale du plateau
  const POL_MAX = 1.45;         // vue rasante, juste au-dessus du bois
  const POLICE = 'system-ui, "Segoe UI", sans-serif';
  const MOBILE = !!window.MOBILE;
  const ZOOM = { min: 0.35, max: 1.25 };   // pincement : fraction de la distance de la vue

  let renderer, scene, camera, conteneur;
  const raycaster = new THREE.Raycaster();
  const pointeur = new THREE.Vector2();
  const entites = new Map();
  const ventes = new Map();     // uid d'une carte vendue -> joueur qui l'a vendue
  const cacheTex = new Map();
  let surClic = null;
  let surSurvolDoigt = null;   // (x, y) pendant un survol au doigt, (null) à la fin
  let survol = null;
  let marque = null;   // carte du marché choisie par un joueur : { cle, mat }, son halo prend la couleur du joueur
  let glisse = null;
  let appui = null;
  let avant = performance.now();
  let soleil, ciel, lustre;
  let pion, piste, plateauGroupe, jetons = [], pieces = [];
  const versCamera = new THREE.Vector3();
  let verrou = false;           // pendant l'animation de début de partie : aucune interaction

  // Points de vue, dans le repère du joueur assis devant (+z vers lui) : le joueur 2 voit la même chose en miroir.
  // zone : rectangle [x0, x1, z0, z1] du plateau qui doit tenir à l'écran ; vise : point regardé (z), sinon le centre de la zone.
  // portrait : zone plus étroite sur un téléphone tenu en hauteur (le marché seul, sans les découvertes, pour des cartes
  // assez grandes sous le doigt).
  const VUES = [
    { id: 'joueur', nom: 'Ma cité', pol: 0.72, zone: [-4.75, 4.75, 2.55, 5.75] },
    { id: 'centre', nom: 'Marché', pol: 0.62, zone: [-2.75, 4.3, -1.95, 1.95], portrait: [-2.7, 2.7, -2.05, 2.05] },
    { id: 'adversaire', nom: 'Cité adverse', pol: 0.62, zone: [-4.75, 4.75, -5.75, -2.55] },
    { id: 'globale', nom: 'Vue globale', pol: POLAIRE, zone: [-5.8, 5.8, -6.6, 6.6], vise: 0.6 },
  ];
  let vue = VUES.length - 1;

  const cam = { az: 0, pol: POLAIRE, R: 14, vise: V() };
  const voulu = { az: 0, dAz: 0, dPol: 0, zoom: 1, panX: 0, panZ: 0 };

  const clamp = (v, a, b) => Math.max(a, Math.min(b, v));
  const ecartAngle = (a, b) => ((a - b + Math.PI * 3) % (Math.PI * 2)) - Math.PI;

  // ---------- Dessin des textures (canvas 2D) ----------

  function toile(l, h) {
    const c = document.createElement('canvas');
    c.width = l;
    c.height = h;
    return [c, c.getContext('2d')];
  }

  function texture(c) {
    const t = new THREE.CanvasTexture(c);
    // Filtrage anisotrope au maximum : le bois et les tapis vus en biais restent nets au lieu de baver en stries.
    t.anisotropy = renderer ? renderer.capabilities.getMaxAnisotropy() : 8;
    return t;
  }

  function lignes(ctx, texte, largeur) {
    const out = [];
    let l = '';
    for (const m of texte.split(' ')) {
      const essai = l ? `${l} ${m}` : m;
      if (ctx.measureText(essai).width > largeur && l) { out.push(l); l = m; } else l = essai;
    }
    if (l) out.push(l);
    return out;
  }

  // Nombre blanc cerné de sombre, posé sur une icône.
  function chiffre(ctx, n, cx, cy, r, couleur = '#fff') {
    ctx.font = `900 ${Math.round(r * 1.25)}px ${POLICE}`;
    ctx.textAlign = 'center';
    ctx.textBaseline = 'middle';
    ctx.lineWidth = r * 0.4;
    ctx.strokeStyle = '#2a1a04';
    ctx.lineJoin = 'round';
    ctx.strokeText(n, cx, cy);
    ctx.fillStyle = couleur;
    ctx.fillText(n, cx, cy);
  }

  function dessinerPiece(ctx, cx, cy, r, n, couleur) {
    const icone = typeof Icones !== 'undefined' && Icones.rognee('or');
    if (icone) {
      // Icône de pièces avec le montant par-dessus, cerné de sombre pour rester lisible.
      const t = r * 2.5;
      ctx.drawImage(icone.canvas, cx - t / 2, cy - t / 2, t, t);
      chiffre(ctx, n, cx, cy + r * 0.15, r, couleur);
      return;
    }
    const g = ctx.createRadialGradient(cx - r * 0.3, cy - r * 0.3, r * 0.1, cx, cy, r);
    g.addColorStop(0, '#ffe08a');
    g.addColorStop(0.6, '#e3b341');
    g.addColorStop(1, '#a77d1c');
    ctx.fillStyle = g;
    ctx.beginPath();
    ctx.arc(cx, cy, r, 0, Math.PI * 2);
    ctx.fill();
    ctx.fillStyle = '#3a2a06';
    ctx.font = `bold ${Math.round(r * 1.1)}px ${POLICE}`;
    ctx.textAlign = 'center';
    ctx.textBaseline = 'middle';
    ctx.fillText(n, cx, cy + 1);
  }

  function dessinerRessource(ctx, x, y, t, r) {
    const icone = typeof Icones !== 'undefined' && Icones.rognee(r);
    if (icone) {
      // L'icône déborde un peu de sa case pour rester lisible en petit.
      ctx.drawImage(icone.canvas, x - t * 0.12, y - t * 0.12, t * 1.24, t * 1.24);
      return;
    }
    ctx.fillStyle = RES_COUL[r];
    ctx.beginPath();
    ctx.roundRect(x, y, t, t, 5);
    ctx.fill();
    ctx.fillStyle = 'rgba(0,0,0,.25)';
    ctx.fillRect(x, y + t - 4, t, 4);
    ctx.fillStyle = r === 'papyrus' ? '#4a3b1c' : '#fff';
    ctx.font = `bold ${Math.round(t * 0.5)}px ${POLICE}`;
    ctx.textAlign = 'center';
    ctx.textBaseline = 'middle';
    ctx.fillText(RESSOURCE_INFO[r].lettre, x + t / 2, y + t / 2);
  }

  // Cartouche « GRATUIT » : fond de parchemin, lettres vertes dégradées en léger relief.
  // vertical : le mot se lit de bas en haut (fanion de la carte).
  function etiquetteGratuit(ctx, cx, cy, l, h, st = null, vertical = false) {
    ctx.save();
    ctx.translate(cx, cy);
    if (vertical) ctx.rotate(-Math.PI / 2);
    ctx.fillStyle = '#f4ead3';
    ctx.beginPath(); ctx.roundRect(-l / 2, -h / 2, l, h, h / 2); ctx.fill();
    ctx.strokeStyle = st ? degradeMetal(ctx, st, -l / 2, -h / 2, l / 2, h / 2) : '#2f8f4e';
    ctx.lineWidth = Math.max(1.4, h * 0.07);
    ctx.stroke();

    let taille = h * 0.6;
    const police = () => { ctx.font = `900 ${taille}px ${SERIF}`; if ('letterSpacing' in ctx) ctx.letterSpacing = `${taille * 0.1}px`; };
    police();
    const largeur = ctx.measureText('GRATUIT').width;
    if (largeur > l * 0.82) { taille *= (l * 0.82) / largeur; police(); }
    ctx.textAlign = 'center';
    ctx.textBaseline = 'middle';
    ctx.fillStyle = 'rgba(255,255,255,.9)';
    ctx.fillText('GRATUIT', 0, taille * 0.08 + 0.8);
    const g = ctx.createLinearGradient(0, -taille / 2, 0, taille / 2);
    g.addColorStop(0, '#4cc46a');
    g.addColorStop(1, '#1d7638');
    ctx.fillStyle = g;
    ctx.fillText('GRATUIT', 0, taille * 0.08);
    ctx.restore();
  }

  function dessinerGratuit(ctx, x, y, t) {
    etiquetteGratuit(ctx, x + t, y + t / 2, t * 2, t * 0.8);
  }

  // Icône 3D quelconque (points, guerre, sciences). Les sciences reposent sur un disque vert ;
  // les points de victoire portent leur nombre au centre de la couronne.
  function dessinerIcone(ctx, x, y, t, j) {
    const icone = typeof Icones !== 'undefined' && Icones.rognee(j.id);
    const cx = x + t / 2;
    const cy = y + t / 2;
    if (j.disque) {
      const g = ctx.createRadialGradient(cx - t * 0.15, cy - t * 0.15, 1, cx, cy, t * 0.56);
      g.addColorStop(0, '#5fbf7a');
      g.addColorStop(1, '#23703b');
      ctx.fillStyle = g;
      ctx.beginPath(); ctx.arc(cx, cy, t * 0.56, 0, Math.PI * 2); ctx.fill();
      ctx.strokeStyle = 'rgba(255,255,255,.55)';
      ctx.lineWidth = 1.5;
      ctx.stroke();
    }
    if (!icone) {
      ctx.font = `bold ${Math.round(t * 0.7)}px ${POLICE}`;
      ctx.fillStyle = '#3a2e22';
      ctx.textAlign = 'center';
      ctx.textBaseline = 'middle';
      ctx.fillText(j.repli, cx, cy);
    } else {
      const k = j.disque ? 0.88 : 1.3;
      ctx.drawImage(icone.canvas, cx - (t * k) / 2, cy - (t * k) / 2, t * k, t * k);
    }
    if (j.n != null) chiffre(ctx, j.n, cx, cy - t * 0.02, t * 0.42);
  }

  // « Achats −1 » vaut pour toutes les ressources : son icône les fait défiler.
  // Les toiles qui la contiennent sont repeintes à chaque changement.
  let resDefile = 0;
  let dessinDefile = false;
  const toilesDefile = new Map();
  function suivreDefile(cle, repeindre) {
    dessinDefile = false;
    repeindre();
    if (dessinDefile) toilesDefile.set(cle, repeindre);
    else toilesDefile.delete(cle);
  }
  setInterval(() => {
    resDefile = (resDefile + 1) % RESSOURCES.length;
    toilesDefile.forEach((repeindre) => repeindre());
  }, 1400);

  // Effets composés de plusieurs icônes, dans une case t (débordant un peu comme les autres).
  function dessinerEffet(ctx, x, y, t, e) {
    const cx = x + t / 2;
    const cy = y + t / 2;
    const ic = (id) => typeof Icones !== 'undefined' && Icones.rognee(id);
    switch (e.type) {
      case 'pvParOr': { // pièce portant le seuil, petite couronne en bas à droite
        dessinerPiece(ctx, cx - t * 0.08, cy - t * 0.06, t / 2, e.par);
        const l = ic('pv');
        if (l) ctx.drawImage(l.canvas, cx + t * 0.06, cy + t * 0.06, t * 0.62, t * 0.62);
        break;
      }
      case 'reductionCommerce': { // ressource, et la pièce « 1 » de son nouveau prix en haut à gauche
        if (!e.res) dessinDefile = true;
        dessinerRessource(ctx, x + t * 0.14, y + t * 0.14, t * 0.86, e.res || RESSOURCES[resDefile]);
        dessinerPiece(ctx, x + t * 0.16, y + t * 0.16, t * 0.34, 1);
        break;
      }
      case 'adversairePerd':
        dessinerPiece(ctx, cx, cy, t / 2, `−${e.n}`, '#ff4a3a');
        break;
      case 'bonusVente': { // carte vendue, pièce « +n » en bas à droite
        ctx.save();
        ctx.translate(cx - t * 0.12, cy - t * 0.04);
        ctx.rotate(-0.18);
        ctx.fillStyle = '#f4ead3';
        ctx.strokeStyle = '#8a6a3a';
        ctx.lineWidth = Math.max(1, t * 0.05);
        ctx.beginPath(); ctx.roundRect(-t * 0.3, -t * 0.42, t * 0.6, t * 0.84, t * 0.08); ctx.fill(); ctx.stroke();
        ctx.fillStyle = '#c9a25a';
        ctx.fillRect(-t * 0.2, -t * 0.3, t * 0.4, t * 0.26);
        ctx.restore();
        dessinerPiece(ctx, cx + t * 0.26, cy + t * 0.22, t * 0.33, `+${e.n}`, '#7dff8a');
        break;
      }
    }
  }

  // Jeton(s) d'un effet qui a sa propre icône ; null s'il ne s'écrit qu'en texte.
  function jetonEffet(e) {
    if (e.type === 'rejouer') return { k: 'icone', id: 'rejouer', repli: '↻' };
    if (e.type === 'decouverte') return { k: 'icone', id: 'loupe', repli: '🔍' };
    if (['pvParOr', 'reductionCommerce', 'adversairePerd', 'bonusVente'].includes(e.type)) return { k: 'effet', e };
    return null;
  }

  // Image (data URL) du jeton d'un effet, pour l'interface HTML ; null tant que les icônes manquent.
  const imagesEffet = new Map();
  function imageEffet(e) {
    const j = jetonEffet(e);
    if (!j || typeof Icones === 'undefined' || !Icones.rognee('or')) return null;
    const cle = JSON.stringify(e);
    if (!imagesEffet.has(cle)) {
      const t = 48;
      const [cv, ctx] = toile(Math.ceil(t * 1.5), Math.ceil(t * 1.5));
      dessinerJetons(ctx, [j], cv.width / 2, (cv.height - t) / 2, t);
      imagesEffet.set(cle, cv.toDataURL('image/png'));
    }
    return imagesEffet.get(cle);
  }

  // Ligne d'icônes centrée : { k: 'res' | 'piece' | 'gratuit' | 'icone' | 'effet' | 'texte', ... }
  // Chaque jeton occupe sa largeur réellement dessinée (les icônes débordent de leur case t),
  // et l'écart entre jetons suit la taille : rien ne se touche, même en petit.
  // echelle : facteur appliqué au texte quand la ligne a été rétrécie.
  const ecartJetons = (t) => Math.max(3, t * 0.18);
  const policeJeton = (j, echelle) => `bold ${j.taille * echelle}px ${POLICE}`;

  function largeursJetons(ctx, jetons, t, echelle = 1) {
    return jetons.map((j) => {
      if (j.k === 'texte') { ctx.font = policeJeton(j, echelle); return ctx.measureText(j.t).width; }
      if (j.k === 'res' || j.k === 'piece') return t * 1.25;
      if (j.k === 'icone' || j.k === 'effet') return t * (j.disque ? 1.12 : 1.3);
      if (j.k === 'lien') return t * 1.12;
      if (j.k === 'gratuit') return t * 2;
      return t;
    });
  }

  function largeurLigne(ctx, jetons, t, echelle = 1) {
    return largeursJetons(ctx, jetons, t, echelle).reduce((a, b) => a + b, 0) + ecartJetons(t) * (jetons.length - 1);
  }

  function dessinerJetons(ctx, jetons, cx, y, t, echelle = 1) {
    const larg = largeursJetons(ctx, jetons, t, echelle);
    const ecart = ecartJetons(t);
    let x = cx - largeurLigne(ctx, jetons, t, echelle) / 2;
    jetons.forEach((j, i) => {
      const dx = (larg[i] - t) / 2; // centre la case t dans la largeur occupée
      if (j.k === 'gratuit') dessinerGratuit(ctx, x, y, t);
      else if (j.k === 'icone') dessinerIcone(ctx, x + dx, y, t, j);
      else if (j.k === 'effet') dessinerEffet(ctx, x + dx, y, t, j.e);
      else if (j.k === 'lien') Liens.dessiner(ctx, x + larg[i] / 2, y + t / 2, t * 0.56, j.cible);
      else if (j.k === 'res') dessinerRessource(ctx, x + dx, y, t, j.r);
      else if (j.k === 'piece') dessinerPiece(ctx, x + larg[i] / 2, y + t / 2, t / 2, j.n);
      else {
        ctx.font = policeJeton(j, echelle);
        ctx.fillStyle = j.couleur;
        ctx.textAlign = 'left';
        ctx.textBaseline = 'middle';
        ctx.fillText(j.t, x, y + t / 2 + 1);
      }
      x += larg[i] + ecart;
    });
  }

  const txt = (t, couleur = '#3a2e22', taille = 22) => ({ k: 'texte', t, couleur, taille });

  // Types dont le symbole est une icône 3D plutôt qu'un glyphe.
  const ICONE_CATEGORIE = { rouge: 'guerre' };
  const iconeCategorie = (cat) => ICONE_CATEGORIE[cat] && typeof Icones !== 'undefined' && Icones.rognee(ICONE_CATEGORIE[cat]);

  const jetonPV = (n) => ({ k: 'icone', id: 'pv', n, repli: '★' });
  const jetonsGuerre = (n) => Array.from({ length: n }, () => ({ k: 'icone', id: 'guerre', repli: '⚔' }));
  const jetonScience = (s) => ({ k: 'icone', id: 'sci_' + s, disque: true, repli: SYMBOLES[s] });

  function jetonsCout(cout) {
    const out = [];
    if (cout.or) out.push({ k: 'piece', n: cout.or });
    RESSOURCES.forEach((r) => { for (let i = 0; i < (cout[r] || 0); i++) out.push({ k: 'res', r }); });
    return out;
  }

  // Liens donnés par la carte (dans ses effets), et lien qui la rend gratuite (dans son prix,
  // seulement si elle coûte quelque chose).
  const jetonsLiens = (c) => c.liens.map((cible) => ({ k: 'lien', cible }));
  const lienPrix = (c) => (Liens.source(c.name) && jetonsCout(c.cout).length ? { k: 'lien', cible: c.name } : null);
  const avecLiens = (jetons, c) => {
    const jl = jetonsLiens(c);
    return jl.length ? [...jetons, ...(jetons.length ? [txt('·', '#6b5a45')] : []), ...jl] : jetons;
  };

  function jetonsGain(g) {
    const out = [];
    for (const r in g.ressources) for (let i = 0; i < g.ressources[r]; i++) out.push({ k: 'res', r });
    g.choix.forEach((r, i) => { if (i) out.push(txt('/')); out.push({ k: 'res', r }); });
    if (g.or) out.push(txt('+'), { k: 'piece', n: g.or });
    if (g.points.bataille) out.push(...jetonsGuerre(g.points.bataille));
    if (g.science) out.push(jetonScience(g.science));
    if (g.points.victoire) out.push(jetonPV(g.points.victoire));
    return out;
  }

  function texteEffet(e) {
    const coul = (l) => l.join('/');
    const res = (l) => l.map((r) => RESSOURCE_INFO[r].nom.toLowerCase()).join('/');
    switch (e.type) {
      case 'commerce': return `Achat ${res(e.res)} à 1`;
      case 'orParCarte': return `+${e.n} or par carte ${coul(e.couleurs)}${e.cible === 'max' ? ' (cité la plus fournie)' : ''}`;
      case 'orParEtape': return `+${e.n} or par monument bâti`;
      case 'pvParCarte': return `${e.n}★ par carte ${coul(e.couleurs)}${{ moi: '', adv: ' adverse', deux: ' (2 cités)', max: ' (cité la plus fournie)' }[e.cible]}`;
      case 'pvParEtape': return `${e.n}★ par monument bâti`;
      case 'pvParDecouverte': return `${e.n}★ par découverte`;
      case 'pvParOr': return `1★ par ${e.par} pièces`;
      case 'reductionCommerce': return 'Achats −1';
      case 'rejouer': return 'Rejoue';
      case 'decouverte': return 'Découverte';
      case 'adversairePerd': return `Adversaire −${e.n} or`;
      case 'bonusVente': return `Vente +${e.n}`;
      case 'orParNouvelleEtape': return `+${e.n} or par monument`;
      case 'defausseAdverse': return `Défausse ${coul(e.couleurs)} adverse`;
      case 'construireDefausse': return 'Construit depuis la défausse';
      case 'choix': return res(e.res);
      default: return '';
    }
  }

  // Ce qu'apporte une carte, en icônes seulement (étiquette flottant au-dessus des bâtiments).
  function jetonsApport(c) {
    const out = jetonsGain(c.gain);
    c.gain.effets.forEach((e) => {
      if (out.length) out.push(txt('·', '#6b5a45'));
      if (e.type === 'commerce') out.push(...e.res.map((r) => ({ k: 'res', r })), txt('→', '#6b5a45'), { k: 'piece', n: 1 });
      else if (e.type === 'choix') e.res.forEach((r, i) => { if (i) out.push(txt('/')); out.push({ k: 'res', r }); });
      else if (e.type === 'orParCarte' || e.type === 'orParEtape' || e.type === 'orParNouvelleEtape') out.push({ k: 'piece', n: e.n }, txt(e.type === 'orParCarte' ? '/carte' : '/monum.', '#3a2e22', 17));
      else if (e.type === 'pvParCarte' || e.type === 'pvParEtape' || e.type === 'pvParDecouverte') out.push(jetonPV(e.n), txt(e.type === 'pvParCarte' ? '/carte' : e.type === 'pvParEtape' ? '/monum.' : '/découv.', '#3a2e22', 17));
      else out.push(jetonEffet(e) || txt(texteEffet(e), '#3a2e22', 17));
    });
    return avecLiens(out, c);
  }

  function texApport(c) {
    const cle = 'apport|' + c.id;
    if (cacheTex.has(cle)) return cacheTex.get(cle);
    const jetons = jetonsApport(c);
    let t = null;
    if (jetons.length) {
      const T = 34;
      const H = 46;
      const k = 2;
      const mesure = toile(1, 1)[1];
      const l = Math.ceil(largeurLigne(mesure, jetons, T) + 26);
      const [cv, ctx] = toile(l * k, H * k);
      ctx.scale(k, k);
      t = texture(cv);
      t.userData = { ratio: l / H };
      suivreDefile(cle, () => {
        ctx.clearRect(0, 0, l, H);
        // Petit cartouche de parchemin translucide : discret sur le plateau, mais les icônes restent lisibles.
        ctx.fillStyle = 'rgba(244, 234, 211, .82)';
        ctx.beginPath(); ctx.roundRect(1, 1, l - 2, H - 2, (H - 2) / 2); ctx.fill();
        ctx.strokeStyle = 'rgba(58, 46, 34, .45)';
        ctx.lineWidth = 1.5;
        ctx.stroke();
        dessinerJetons(ctx, jetons, l / 2, (H - T) / 2, T);
        t.needsUpdate = true;
      });
    }
    cacheTex.set(cle, t);
    return t;
  }

  // Fiche résumée d'une carte (aperçu au survol d'un bâtiment) : nom, coût et effet, sans illustration.
  function imageFiche(c) {
    const L = 260;
    const k = 2;
    const coul = COUL[c.categorie];
    const cout = jetonsCout(c.cout);
    const lp = lienPrix(c);
    const rangs = [
      ['Coût', cout.length ? (lp ? [...cout, txt('ou', '#6b5a45', 17), lp] : cout) : [txt('Gratuit', '#2f8f4e', 20)]],
      ['Effet', jetonsApport(c)],
    ];
    const H = 52 + rangs.length * 62 + 8;
    const [cv, ctx] = toile(L * k, H * k);
    ctx.scale(k, k);

    ctx.fillStyle = '#f4ead3';
    ctx.beginPath(); ctx.roundRect(0, 0, L, H, 10); ctx.fill();
    // Bandeau du nom, à la couleur de la catégorie
    ctx.save();
    ctx.clip();
    ctx.fillStyle = coul;
    ctx.fillRect(0, 0, L, 44);
    ctx.restore();
    ctx.fillStyle = '#fff';
    ctx.textAlign = 'center';
    ctx.textBaseline = 'middle';
    let taille = 21;
    ctx.font = `bold ${taille}px ${SERIF}`;
    const largeurNom = ctx.measureText(c.name).width;
    if (largeurNom > L - 56) { taille *= (L - 56) / largeurNom; ctx.font = `bold ${taille}px ${SERIF}`; }
    ctx.fillText(c.name, L / 2, 23);
    ctx.font = `bold 12px ${POLICE}`;
    ctx.fillStyle = 'rgba(255,255,255,.75)';
    ctx.textAlign = 'right';
    ctx.fillText(c.age, L - 12, 23);

    rangs.forEach(([titre, jetons], i) => {
      const y = 52 + i * 62;
      ctx.font = `bold 11px ${POLICE}`;
      ctx.fillStyle = '#8a7556';
      ctx.textAlign = 'left';
      ctx.textBaseline = 'top';
      ctx.fillText(titre.toUpperCase(), 12, y);
      // Les icônes rétrécissent si la ligne est trop longue pour la fiche.
      // Icônes, écarts et texte rétrécissent ensemble pour garder les mêmes proportions.
      const total = largeurLigne(ctx, jetons, 32);
      const e = Math.min(1, (L - 28) / total);
      const t = 32 * e;
      dessinerJetons(ctx, jetons, L / 2, y + 16 + (32 - t) / 2, t, e);
    });

    ctx.strokeStyle = coul;
    ctx.lineWidth = 3;
    ctx.beginPath(); ctx.roundRect(1.5, 1.5, L - 3, H - 3, 9); ctx.stroke();
    return cv.toDataURL('image/png');
  }

  // ---------- Dessin des cartes ----------
  // Tout est dessiné dans un repère 256 × 360, agrandi ×2 pour la netteté.
  // La finition monte avec l'Âge : bronze et sobre (I), argent et ornements (II), or et filigranes (III).
  const CW = 256;
  const CH = 360;
  const ECHELLE = 2;
  const SERIF = 'Georgia, "Palatino Linotype", "Book Antiqua", serif';
  const ZONE_ART = { x: 22, y: 68, l: 212, h: 210 };
  const ZONE_MODELE = { x: 128 - 95, y: 78, l: 190, h: 190 }; // centré dans la fenêtre d'illustration
  const AGE_STYLE = {
    1: { metal: '#a8692f', clair: '#e6ab6c', fonce: '#6e3f17', lignes: 1 },
    2: { metal: '#9aa6b0', clair: '#f2f6f9', fonce: '#5c6670', lignes: 2 },
    3: { metal: '#d4a22a', clair: '#fff1a6', fonce: '#8a6210', lignes: 3 },
  };

  function rgba(hex, a) {
    const n = parseInt(hex.slice(1), 16);
    return `rgba(${n >> 16},${(n >> 8) & 255},${n & 255},${a})`;
  }

  // f > 0 éclaircit vers le blanc, f < 0 assombrit.
  function nuance(hex, f) {
    const n = parseInt(hex.slice(1), 16);
    const c = [n >> 16, (n >> 8) & 255, n & 255].map((v) => Math.round(f > 0 ? v + (255 - v) * f : v * (1 + f)));
    return `rgb(${c.join(',')})`;
  }

  function degradeMetal(ctx, st, x0, y0, x1, y1) {
    const g = ctx.createLinearGradient(x0, y0, x1, y1);
    g.addColorStop(0, st.fonce);
    g.addColorStop(0.35, st.clair);
    g.addColorStop(0.55, st.metal);
    g.addColorStop(1, st.fonce);
    return g;
  }

  function ligne(ctx, x0, y0, x1, y1) {
    ctx.beginPath();
    ctx.moveTo(x0, y0);
    ctx.lineTo(x1, y1);
    ctx.stroke();
  }

  // Motif discret propre à chaque type de bâtiment, en fond du parchemin.
  function motif(ctx, cat, alea) {
    const col = nuance(COUL[cat], -0.3);
    ctx.strokeStyle = col;
    ctx.fillStyle = col;
    ctx.lineWidth = 1.2;
    switch (cat) {
      case 'marron': // veines de bois
        for (let x = -20; x < CW + 20; x += 10) {
          ctx.beginPath();
          for (let y = 0; y <= CH; y += 12) ctx.lineTo(x + Math.sin(y * 0.03 + x) * 4, y);
          ctx.stroke();
        }
        break;
      case 'gris': // appareil de briques
        for (let y = 0, r = 0; y < CH; y += 12, r++) {
          ligne(ctx, 0, y, CW, y);
          for (let x = (r % 2) * 12; x < CW; x += 24) ligne(ctx, x, y, x, y + 12);
        }
        break;
      case 'bleu': // colonnade
        for (let x = 12; x < CW; x += 28) {
          ctx.strokeRect(x, 0, 8, CH);
          for (let y = 20; y < CH; y += 60) ctx.strokeRect(x - 3, y, 14, 4);
        }
        break;
      case 'vert': { // constellations
        const pts = Array.from({ length: 30 }, () => [alea() * CW, alea() * CH]);
        pts.forEach(([x, y], i) => {
          ctx.beginPath(); ctx.arc(x, y, 1.6, 0, Math.PI * 2); ctx.fill();
          const [nx, ny] = pts[(i + 1) % pts.length];
          if (Math.hypot(nx - x, ny - y) < 70) ligne(ctx, x, y, nx, ny);
        });
        break;
      }
      case 'jaune': // pièces
        for (let y = 12, r = 0; y < CH; y += 24, r++) {
          for (let x = (r % 2) * 12 + 6; x < CW; x += 24) {
            ctx.beginPath(); ctx.arc(x, y, 7, 0, Math.PI * 2); ctx.stroke();
            ctx.beginPath(); ctx.arc(x, y, 2.5, 0, Math.PI * 2); ctx.fill();
          }
        }
        break;
      case 'rouge': // chevrons
        for (let y = 0; y < CH + 16; y += 16) {
          ctx.beginPath();
          for (let x = 0, h = 0; x <= CW; x += 16, h ^= 1) ctx.lineTo(x, y + h * 8);
          ctx.stroke();
        }
        break;
      case 'violet': // treillis
        for (let i = -CH; i < CW + CH; i += 18) {
          ligne(ctx, i, 0, i + CH, CH);
          ligne(ctx, i, 0, i - CH, CH);
        }
        break;
      default:
    }
  }

  // Ornement d'angle : losange à partir de l'Âge II, volutes en plus à l'Âge III.
  function ornementCoin(ctx, x, y, sx, sy, st, age) {
    ctx.save();
    ctx.translate(x, y);
    ctx.scale(sx, sy);
    ctx.fillStyle = degradeMetal(ctx, st, -6, -6, 6, 6);
    ctx.beginPath();
    ctx.moveTo(0, -6); ctx.lineTo(6, 0); ctx.lineTo(0, 6); ctx.lineTo(-6, 0);
    ctx.closePath();
    ctx.fill();
    if (age === 3) {
      ctx.strokeStyle = st.metal;
      ctx.lineWidth = 1.5;
      ctx.beginPath(); ctx.arc(15, 2, 6, Math.PI * 0.9, Math.PI * 2.2); ctx.stroke();
      ctx.beginPath(); ctx.arc(2, 15, 6, Math.PI * 1.4, Math.PI * 2.7); ctx.stroke();
    }
    ctx.restore();
  }

  function banniere(ctx, c, st, age) {
    const col = COUL[c.categorie];
    const x0 = 20, x1 = 236, y0 = 16, y1 = 58;
    const encoche = age >= 2 ? 11 : 0;
    ctx.beginPath();
    if (encoche) {
      const ym = (y0 + y1) / 2;
      ctx.moveTo(x0, y0); ctx.lineTo(x1, y0); ctx.lineTo(x1 - encoche, ym);
      ctx.lineTo(x1, y1); ctx.lineTo(x0, y1); ctx.lineTo(x0 + encoche, ym);
      ctx.closePath();
    } else {
      ctx.roundRect(x0, y0, x1 - x0, y1 - y0, 6);
    }
    const g = ctx.createLinearGradient(0, y0, 0, y1);
    g.addColorStop(0, nuance(col, 0.22));
    g.addColorStop(1, nuance(col, -0.28));
    ctx.save();
    if (age === 3) { ctx.shadowColor = 'rgba(255, 205, 70, .75)'; ctx.shadowBlur = 12; }
    ctx.fillStyle = g;
    ctx.fill();
    ctx.restore();
    ctx.save();
    ctx.clip();
    ctx.fillStyle = 'rgba(255,255,255,.14)';
    ctx.fillRect(x0, y0, x1 - x0, (y1 - y0) * 0.4);
    ctx.restore();
    ctx.strokeStyle = degradeMetal(ctx, st, x0, y0, x1, y1);
    ctx.lineWidth = age === 1 ? 1.6 : 2.4;
    ctx.stroke();

    // Nom
    ctx.save();
    ctx.fillStyle = '#fff';
    ctx.textAlign = 'center';
    ctx.textBaseline = 'middle';
    ctx.shadowColor = 'rgba(0,0,0,.5)';
    ctx.shadowBlur = 3;
    ctx.shadowOffsetY = 1;
    const largeur = x1 - x0 - 2 * encoche - 14;
    ctx.font = `bold 22px ${SERIF}`;
    let ls = lignes(ctx, c.name, largeur);
    if (ls.length > 1) { ctx.font = `bold 17px ${SERIF}`; ls = lignes(ctx, c.name, largeur).slice(0, 2); }
    ls.forEach((l, i) => ctx.fillText(l, 128, (y0 + y1) / 2 + 1 + (i - (ls.length - 1) / 2) * 18));
    ctx.restore();
  }

  function fenetreArt(ctx, c, st, age, img, sansModele) {
    const { x, y, l, h } = ZONE_ART;
    const col = COUL[c.categorie];
    const forme = () => { ctx.beginPath(); ctx.roundRect(x, y, l, h, [40, 40, 6, 6]); };

    ctx.save();
    forme();
    ctx.fillStyle = '#f9f3e4';
    ctx.fill();
    ctx.clip();
    const g = ctx.createRadialGradient(128, y + h * 0.5, 20, 128, y + h * 0.5, h * 0.8);
    g.addColorStop(0, rgba(col, 0));
    g.addColorStop(1, rgba(col, 0.3));
    ctx.fillStyle = g;
    ctx.fillRect(x, y, l, h);
    if (img) ctx.drawImage(img, ZONE_MODELE.x, ZONE_MODELE.y, ZONE_MODELE.l, ZONE_MODELE.h);
    else if (!sansModele) {
      const icone = iconeCategorie(c.categorie);
      if (icone) {
        ctx.globalAlpha = 0.85;
        ctx.drawImage(icone.canvas, ZONE_MODELE.x + ZONE_MODELE.l / 2 - 60, y + h / 2 - 60, 120, 120);
        ctx.globalAlpha = 1;
      } else {
        ctx.font = `86px ${POLICE}`;
        ctx.fillStyle = rgba(col, 0.8);
        ctx.textAlign = 'center';
        ctx.textBaseline = 'middle';
        ctx.fillText(CATEGORIES[c.categorie].glyphe, ZONE_MODELE.x + ZONE_MODELE.l / 2, y + h / 2);
      }
    }
    // Ombre intérieure
    ctx.strokeStyle = 'rgba(0,0,0,.14)';
    ctx.lineWidth = 8;
    forme();
    ctx.stroke();
    ctx.restore();

    ctx.strokeStyle = degradeMetal(ctx, st, x, y, x + l, y + h);
    ctx.lineWidth = age === 1 ? 2 : 2.6;
    forme();
    ctx.stroke();
    if (age >= 2) {
      ctx.lineWidth = 1;
      ctx.beginPath();
      ctx.roundRect(x - 4, y - 4, l + 8, h + 8, [44, 44, 9, 9]);
      ctx.stroke();
    }
    if (age === 3) {
      // Joyau serti au sommet de l'arche, juste sous la bannière
      const jy = y + 4;
      ctx.fillStyle = degradeMetal(ctx, st, 118, jy - 9, 138, jy + 9);
      ctx.beginPath();
      ctx.moveTo(128, jy - 8); ctx.lineTo(137, jy); ctx.lineTo(128, jy + 8); ctx.lineTo(119, jy);
      ctx.closePath();
      ctx.fill();
      ctx.fillStyle = nuance(col, 0.1);
      ctx.beginPath(); ctx.arc(128, jy, 3.2, 0, Math.PI * 2); ctx.fill();
    }
  }

  // Médaillon du type de bâtiment, à cheval entre l'illustration et les gains.
  function medaillon(ctx, c, st) {
    const col = COUL[c.categorie];
    const cy = ZONE_ART.y + ZONE_ART.h;
    const g = ctx.createRadialGradient(124, cy - 5, 2, 128, cy, 16);
    g.addColorStop(0, nuance(col, 0.3));
    g.addColorStop(1, nuance(col, -0.3));
    ctx.fillStyle = g;
    ctx.beginPath(); ctx.arc(128, cy, 15, 0, Math.PI * 2); ctx.fill();
    ctx.strokeStyle = degradeMetal(ctx, st, 113, cy - 15, 143, cy + 15);
    ctx.lineWidth = 2.6;
    ctx.stroke();
    const icone = iconeCategorie(c.categorie);
    if (icone) {
      ctx.drawImage(icone.canvas, 128 - 11, cy - 11, 22, 22);
      return;
    }
    ctx.fillStyle = '#fff';
    ctx.font = `16px ${POLICE}`;
    ctx.textAlign = 'center';
    ctx.textBaseline = 'middle';
    ctx.fillText(CATEGORIES[c.categorie].glyphe, 128, cy + 1);
  }

  // Fanion de coût : bande d'étoffe à la couleur du type qui pend de la bannière,
  // avec les icônes du coût empilées verticalement et une pointe en bas.
  // Aligné sur le bord gauche de l'illustration, glissé sous la bannière (hors de son encoche).
  const FANION = { x0: 24, l: 38, haut: 54 };

  function fanionCout(ctx, c, st, age) {
    const jc = jetonsCout(c.cout);
    const col = COUL[c.categorie];
    const { x0, l } = FANION;
    const pas = 31;
    const y0 = FANION.haut;
    const y1 = 64 + casesFanion(c) * pas;
    const pointe = 11;

    const forme = () => {
      ctx.beginPath();
      ctx.moveTo(x0, y0);
      ctx.lineTo(x0 + l, y0);
      ctx.lineTo(x0 + l, y1);
      ctx.lineTo(x0 + l / 2, y1 + pointe);
      ctx.lineTo(x0, y1);
      ctx.closePath();
    };
    ctx.save();
    ctx.shadowColor = 'rgba(0,0,0,.35)';
    ctx.shadowBlur = 5;
    ctx.shadowOffsetX = 1.5;
    ctx.shadowOffsetY = 2;
    const g = ctx.createLinearGradient(x0, 0, x0 + l, 0);
    g.addColorStop(0, nuance(col, -0.38));
    g.addColorStop(0.5, nuance(col, -0.15));
    g.addColorStop(1, nuance(col, -0.4));
    ctx.fillStyle = g;
    forme();
    ctx.fill();
    ctx.restore();
    ctx.strokeStyle = degradeMetal(ctx, st, x0, y0, x0 + l, y1);
    ctx.lineWidth = age === 1 ? 1.4 : 2;
    forme();
    ctx.stroke();
    couture(ctx, retrecir([[x0, y0], [x0 + l, y0], [x0 + l, y1], [x0 + l / 2, y1 + pointe], [x0, y1]], 3.5));

    // Coût nul : le mot GRATUIT écrit le long du fanion.
    if (!jc.length) {
      etiquetteGratuit(ctx, x0 + l / 2, 76 + pas / 2, 2 * pas - 4, 25, st, true);
      return;
    }
    // Chaque icône sur une pastille de parchemin cerclée de métal, pour ressortir sur l'étoffe.
    jc.forEach((it, i) => {
      const cx = x0 + l / 2;
      const cy = 76 + i * pas;
      ctx.fillStyle = '#f4ead3';
      ctx.beginPath(); ctx.arc(cx, cy, 13.5, 0, Math.PI * 2); ctx.fill();
      ctx.strokeStyle = degradeMetal(ctx, st, cx - 13, cy - 13, cx + 13, cy + 13);
      ctx.lineWidth = 1.6;
      ctx.stroke();
      dessinerJetons(ctx, [it], cx, cy - 11, 22);
    });
    // Ou bien gratuit grâce au lien : son emblème ferme le fanion, sous un trait de séparation.
    const lp = lienPrix(c);
    if (lp) {
      const cx = x0 + l / 2;
      const cy = 76 + jc.length * pas;
      ctx.strokeStyle = degradeMetal(ctx, st, x0 + 8, 0, x0 + l - 8, 0);
      ctx.lineWidth = 1.4;
      ctx.beginPath(); ctx.moveTo(x0 + 9, cy - pas / 2); ctx.lineTo(x0 + l - 9, cy - pas / 2); ctx.stroke();
      Liens.dessiner(ctx, cx, cy, 13.5, lp.cible);
    }
  }

  // Polygone convexe rétréci de d vers l'intérieur (chaque côté décalé, puis côtés voisins recoupés).
  function retrecir(points, d) {
    const n = points.length;
    const cx = points.reduce((s, p) => s + p[0], 0) / n;
    const cy = points.reduce((s, p) => s + p[1], 0) / n;
    const cotes = points.map((p, i) => {
      const q = points[(i + 1) % n];
      let nx = q[1] - p[1];
      let ny = p[0] - q[0];
      const lg = Math.hypot(nx, ny);
      nx /= lg; ny /= lg;
      if ((cx - (p[0] + q[0]) / 2) * nx + (cy - (p[1] + q[1]) / 2) * ny < 0) { nx = -nx; ny = -ny; }
      return { x: p[0] + nx * d, y: p[1] + ny * d, dx: q[0] - p[0], dy: q[1] - p[1] };
    });
    return cotes.map((a, i) => {
      const b = cotes[(i + n - 1) % n];
      const t = ((b.x - a.x) * b.dy - (b.y - a.y) * b.dx) / (a.dx * b.dy - a.dy * b.dx);
      return [a.x + t * a.dx, a.y + t * a.dy];
    });
  }

  // Couture en pointillés qui suit le contour de l'étoffe, d'un seul trait fermé.
  function couture(ctx, points) {
    ctx.save();
    ctx.setLineDash([2.5, 2.5]);
    ctx.strokeStyle = 'rgba(255,255,255,.3)';
    ctx.lineWidth = 0.8;
    ctx.lineJoin = 'round';
    ctx.beginPath();
    points.forEach(([x, y], i) => (i ? ctx.lineTo(x, y) : ctx.moveTo(x, y)));
    ctx.closePath();
    ctx.stroke();
    ctx.restore();
  }

  // Barre de métal terminée par deux rivets : la barre s'arrête au centre des rivets, qui la coiffent.
  function barreRivetee(ctx, st, x1, y1, x2, y2) {
    const ep = 3.5;          // demi-épaisseur de la barre
    const r = 3.9;           // rayon des rivets, plus large que la barre
    const horizontale = y1 === y2;
    ctx.fillStyle = horizontale
      ? degradeMetal(ctx, st, 0, y1 - ep, 0, y1 + ep)
      : degradeMetal(ctx, st, x1 - ep, 0, x1 + ep, 0);
    if (horizontale) ctx.fillRect(x1, y1 - ep, x2 - x1, ep * 2);
    else ctx.fillRect(x1 - ep, y1, ep * 2, y2 - y1);
    [[x1, y1], [x2, y2]].forEach(([x, y]) => {
      ctx.fillStyle = degradeMetal(ctx, st, x - r, y - r, x + r, y + r);
      ctx.beginPath(); ctx.arc(x, y, r, 0, Math.PI * 2); ctx.fill();
      ctx.strokeStyle = st.fonce;
      ctx.lineWidth = 0.8;
      ctx.stroke();
    });
  }

  // Hauteur du fanion vertical (pointe comprise), en unités de carte.
  // Nombre de cases du fanion : une par icône (emblème de lien compris), deux pour le mot GRATUIT.
  const casesFanion = (c) => (jetonsCout(c.cout).length + (lienPrix(c) ? 1 : 0)) || 2;

  function hauteurFanion(c) {
    return 64 + casesFanion(c) * 31 + 11 - FANION.haut;
  }

  // Le même fanion couché à l'horizontale, en grand, pour la fenêtre d'action :
  // la tringle à gauche, la pointe à droite. Tourné d'un quart de tour, il retrouve la forme du fanion de la carte.
  function imageCout(c) {
    const jc = jetonsCout(c.cout);
    const age = AGE_NUM[c.age] || 1;
    const st = AGE_STYLE[age];
    const col = COUL[c.categorie];
    const pas = 34;
    const H = 46;
    const x0 = 9;
    const pointe = 16;
    const lp = lienPrix(c);
    const largeurItems = jc.length ? (jc.length + (lp ? 1 : 0)) * pas : 2 * pas + 10;
    const W = x0 + 10 + largeurItems + pointe + 6;
    const [cv, ctx] = toile(W * ECHELLE, H * ECHELLE);
    ctx.scale(ECHELLE, ECHELLE);
    const tx = x0 - 0.5;     // axe de la tringle
    const xf = tx + 3.9;     // l'étoffe commence au ras des rivets : rien ne dépasse de la tringle

    const contour = [[xf, 5], [W - pointe - 5, 5], [W - 5, H / 2], [W - pointe - 5, H - 5], [xf, H - 5]];
    const forme = () => {
      ctx.beginPath();
      contour.forEach(([x, y], i) => (i ? ctx.lineTo(x, y) : ctx.moveTo(x, y)));
      ctx.closePath();
    };
    const g = ctx.createLinearGradient(0, 5, 0, H - 5);
    g.addColorStop(0, nuance(col, -0.4));
    g.addColorStop(0.5, nuance(col, -0.15));
    g.addColorStop(1, nuance(col, -0.42));
    ctx.fillStyle = g;
    forme();
    ctx.fill();
    ctx.strokeStyle = degradeMetal(ctx, st, x0, 0, W, H);
    ctx.lineWidth = age === 1 ? 1.4 : 2;
    ctx.stroke();
    couture(ctx, retrecir(contour, 3.5));

    // Tringle verticale : la barre va d'un rivet à l'autre
    barreRivetee(ctx, st, tx, 5, tx, H - 5);

    if (!jc.length) etiquetteGratuit(ctx, x0 + 10 + largeurItems / 2, H / 2, largeurItems - 4, 28, st);
    jc.forEach((it, i) => {
      const cx = x0 + 10 + pas / 2 + i * pas;
      const cy = H / 2;
      ctx.fillStyle = '#f4ead3';
      ctx.beginPath(); ctx.arc(cx, cy, 15, 0, Math.PI * 2); ctx.fill();
      ctx.strokeStyle = degradeMetal(ctx, st, cx - 15, cy - 15, cx + 15, cy + 15);
      ctx.lineWidth = 1.8;
      ctx.stroke();
      dessinerJetons(ctx, [it], cx, cy - 12, 24);
    });
    if (lp) {
      const cx = x0 + 10 + pas / 2 + jc.length * pas;
      ctx.strokeStyle = degradeMetal(ctx, st, 0, 8, 0, H - 8);
      ctx.lineWidth = 1.4;
      ctx.beginPath(); ctx.moveTo(cx - pas / 2, 11); ctx.lineTo(cx - pas / 2, H - 11); ctx.stroke();
      Liens.dessiner(ctx, cx, H / 2, 15, lp.cible);
    }
    return {
      url: cv.toDataURL('image/png'),
      largeur: W,
      hauteur: H,
      // Pour l'animation : centre de la tringle, partie à garder visible (tringle + rivets), étoffe et couleur du rouleau.
      tringleX: tx,
      tringleLongueur: H - 10 + 7.8,
      tringleLargeur: xf, // bord droit des rivets : l'étoffe commence ici
      etoffe: { haut: 5, bas: H - 5, fin: W - 5 },
      couleurRouleau: [nuance(col, -0.45), nuance(col, 0.05), nuance(col, -0.45)],
    };
  }

  // Tringle de métal rivetée sous la bannière, à laquelle pend le fanion.
  function tringle(ctx, st) {
    const { x0, l } = FANION;
    const y = 55.5;
    ctx.save();
    ctx.shadowColor = 'rgba(0,0,0,.35)';
    ctx.shadowBlur = 3;
    ctx.shadowOffsetY = 1;
    barreRivetee(ctx, st, x0 - 1, y, x0 + l + 1, y);
    ctx.restore();
  }

  function peindreCarte(ctx, c, img, sansModele = false, sansCout = false) {
    const age = AGE_NUM[c.age] || 1;
    const st = AGE_STYLE[age];
    const col = COUL[c.categorie];
    let s = c.id.split('').reduce((a, ch) => a * 31 + ch.charCodeAt(0), 7) % 2147483647 || 1;
    const alea = () => ((s = (s * 16807) % 2147483647) - 1) / 2147483646;

    ctx.clearRect(0, 0, CW, CH);

    // Corps de la carte, couleur du type
    const fond = ctx.createLinearGradient(0, 0, 0, CH);
    fond.addColorStop(0, nuance(col, 0.12));
    fond.addColorStop(1, nuance(col, -0.35));
    ctx.fillStyle = fond;
    ctx.beginPath(); ctx.roundRect(0, 0, CW, CH, 16); ctx.fill();

    // Filets de métal : 1, 2 ou 3 selon l'Âge
    for (let i = 0; i < st.lignes; i++) {
      ctx.strokeStyle = degradeMetal(ctx, st, 0, 0, CW, CH);
      ctx.lineWidth = i === 0 ? 2 : 1;
      const m = 3.5 + i * 2.6;
      ctx.beginPath(); ctx.roundRect(m, m, CW - 2 * m, CH - 2 * m, 13 - i * 2); ctx.stroke();
    }

    // Parchemin
    ctx.save();
    ctx.beginPath(); ctx.roundRect(11, 11, CW - 22, CH - 22, 9);
    const parch = ctx.createRadialGradient(128, 170, 40, 128, 180, 230);
    parch.addColorStop(0, '#f7efdc');
    parch.addColorStop(1, '#e4d3ab');
    ctx.fillStyle = parch;
    ctx.fill();
    ctx.clip();
    ctx.globalAlpha = 0.09;
    motif(ctx, c.categorie, alea);
    ctx.globalAlpha = 1;
    for (let i = 0; i < 140; i++) {
      ctx.fillStyle = `rgba(110,80,40,${0.03 + alea() * 0.05})`;
      ctx.beginPath(); ctx.arc(alea() * CW, alea() * CH, 0.5 + alea() * 1.3, 0, Math.PI * 2); ctx.fill();
    }
    ctx.restore();

    if (age >= 2) {
      [[17, 17, 1, 1], [CW - 17, 17, -1, 1], [17, CH - 17, 1, -1], [CW - 17, CH - 17, -1, -1]]
        .forEach(([x, y, sx, sy]) => ornementCoin(ctx, x, y, sx, sy, st, age));
    }

    // L'illustration, puis le fanion de coût qui pend de la bannière par-dessus.
    fenetreArt(ctx, c, st, age, img, sansModele);
    if (!sansCout) fanionCout(ctx, c, st, age);
    banniere(ctx, c, st, age);
    if (!sansCout) tringle(ctx, st);

    // Panneau des gains, teinté du type
    const py = 292;
    ctx.fillStyle = rgba(col, 0.13);
    ctx.strokeStyle = rgba(col, 0.45);
    ctx.lineWidth = 1;
    ctx.beginPath(); ctx.roundRect(18, py, 220, 52, 8); ctx.fill(); ctx.stroke();
    medaillon(ctx, c, st);

    const effets = c.gain.effets.map(texteEffet);
    const je = c.gain.effets.map(jetonEffet);
    let jg = jetonsGain(c.gain);
    // Effets tous dessinables en icônes : ils rejoignent la ligne de jetons au lieu du texte.
    if (effets.length && je.every(Boolean)) {
      jg = je.reduce((l, j) => [...l, ...(l.length ? [txt('·', '#6b5a45')] : []), j], jg);
      effets.length = 0;
    }
    jg = avecLiens(jg, c);
    if (effets.length) {
      if (jg.length) dessinerJetons(ctx, jg, 128, py + 4, 20);
      ctx.font = `bold 12.5px ${POLICE}`;
      ctx.fillStyle = '#3a2e22';
      ctx.textAlign = 'center';
      ctx.textBaseline = 'middle';
      const ls = effets.flatMap((t) => lignes(ctx, t, 206)).slice(0, jg.length ? 2 : 3);
      const y0 = jg.length ? py + 33 : py + 14;
      ls.forEach((l, i) => ctx.fillText(l, 128, y0 + i * 14));
    } else if (jg.length === 1 && jg[0].k === 'effet') {
      dessinerJetons(ctx, jg, 128, py + 9, 34); // icône composée seule : plus grande pour rester lisible
    } else {
      dessinerJetons(ctx, jg, 128, py + 13, 26);
    }

    // Numéro d'Âge dans un sceau de métal
    ctx.fillStyle = degradeMetal(ctx, st, 222, 334, 242, 354);
    ctx.beginPath(); ctx.arc(232, 344, 10, 0, Math.PI * 2); ctx.fill();
    ctx.fillStyle = st.fonce;
    ctx.font = `bold 10px ${SERIF}`;
    ctx.textAlign = 'center';
    ctx.textBaseline = 'middle';
    ctx.fillText(['', 'I', 'II', 'III'][age], 232, 345);
  }

  function toileCarte(echelle = ECHELLE) {
    const [cv, ctx] = toile(CW * echelle, CH * echelle);
    ctx.scale(echelle, echelle);
    return [cv, ctx];
  }

  function texCarte(c) {
    const cle = 'carte|' + c.id;
    if (cacheTex.has(cle)) return cacheTex.get(cle);
    const [cv, ctx] = toileCarte();
    const tex = texture(cv);
    let illus = null;
    suivreDefile(cle, () => { peindreCarte(ctx, c, illus); tex.needsUpdate = true; });
    const url = typeof Modeles !== 'undefined' && Modeles.image(c);
    if (url) {
      const im = new Image();
      im.onload = () => { illus = im; peindreCarte(ctx, c, im); tex.needsUpdate = true; };
      im.src = url;
    }
    cacheTex.set(cle, tex);
    return tex;
  }

  // Face de la carte en image, pour la grande carte de la fenêtre d'action.
  // Avec sansModele, l'illustration est laissée vide pour y superposer le modèle animé ;
  // avec sansCout, le fanion est retiré (il est alors affiché à part, en grand).
  function imageCarte(c, { sansModele = false, sansCout = false } = {}) {
    const [cv, ctx] = toileCarte();
    peindreCarte(ctx, c, null, sansModele, sansCout);
    return cv.toDataURL('image/png');
  }

  // Face complète avec son modèle 3D (bibliothèque). Asynchrone : le modèle arrive sous forme d'image.
  function imageCarteComplete(c) {
    const url = typeof Modeles !== 'undefined' && Modeles.image(c);
    if (!url) return Promise.resolve(imageCarte(c));
    return new Promise((ok) => {
      const im = new Image();
      im.onload = () => {
        const [cv, ctx] = toileCarte();
        peindreCarte(ctx, c, im);
        ok(cv.toDataURL('image/png'));
      };
      im.src = url;
    });
  }

  // Dos des cartes : cuir teint selon l'Âge (brun, bleu nuit, bordeaux), qu'on reconnaît d'un coup d'œil dans
  // les rangées cachées du marché ; grain du cuir, double cadre de métal, treillis clouté, couronne de laurier
  // autour du sceau, et le nom du jeu en haut et en bas.
  const CUIR_DOS = {
    1: ['#5a3a22', '#2c1b0f'],
    2: ['#283a52', '#111a28'],
    3: ['#5e1d26', '#2a0a10'],
  };

  // glissee : variante des cartes glissées sous un monument, dont seul le bas dépasse vers le joueur : le nom du jeu
  // y est à l'endroit pour lui, avec un petit sceau de l'Âge juste au-dessus (le grand sceau est sous la tuile).
  function texDos(age, glissee = false) {
    const cle = 'dos|' + age + (glissee ? '|glissee' : '');
    if (cacheTex.has(cle)) return cacheTex.get(cle);
    const [cv, ctx] = toileCarte();
    const st = AGE_STYLE[age];
    const [clair, fonce] = CUIR_DOS[age];
    const cx = CW / 2;
    const cy = CH / 2;

    // Cuir : dégradé depuis le centre, puis un grain fin (hasard fixe : le même dos à chaque chargement).
    const fond = ctx.createRadialGradient(cx, cy * 0.9, 20, cx, cy, CH * 0.62);
    fond.addColorStop(0, clair);
    fond.addColorStop(1, fonce);
    ctx.fillStyle = fond;
    ctx.beginPath(); ctx.roundRect(0, 0, CW, CH, 16); ctx.fill();
    ctx.save();
    ctx.clip();
    let g = 12345 + age;
    const alea = () => ((g = (g * 16807) % 2147483647) / 2147483647);
    for (let i = 0; i < 2600; i++) {
      ctx.fillStyle = alea() < 0.5 ? 'rgba(0,0,0,.13)' : 'rgba(255,240,210,.05)';
      ctx.fillRect(alea() * CW, alea() * CH, 1 + alea() * 1.6, 1 + alea() * 1.6);
    }
    // Usure : les bords sont plus sombres.
    const ombre = ctx.createRadialGradient(cx, cy, CH * 0.3, cx, cy, CH * 0.7);
    ombre.addColorStop(0, 'rgba(0,0,0,0)');
    ombre.addColorStop(1, 'rgba(0,0,0,.45)');
    ctx.fillStyle = ombre;
    ctx.fillRect(0, 0, CW, CH);
    ctx.restore();

    // Cadres de métal : un trait fort, puis un ou deux filets selon l'Âge.
    for (let i = 0; i <= st.lignes; i++) {
      ctx.strokeStyle = degradeMetal(ctx, st, 0, 0, CW, CH);
      ctx.lineWidth = i === 0 ? 3 : 1;
      const m = 6 + i * 4;
      ctx.beginPath(); ctx.roundRect(m, m, CW - 2 * m, CH - 2 * m, Math.max(4, 12 - i * 2)); ctx.stroke();
    }

    // Treillis en losanges, clouté à chaque croisement, gaufré dans le cuir (un trait sombre, un reflet décalé).
    const bord = 22 + st.lignes * 4;
    ctx.save();
    ctx.beginPath(); ctx.roundRect(bord, bord + 22, CW - 2 * bord, CH - 2 * bord - 44, 6); ctx.clip();
    const pas = 24;
    for (const [coul, dx] of [['rgba(0,0,0,.35)', 0], [rgba(st.clair, 0.14), 1]]) {
      ctx.strokeStyle = coul;
      ctx.lineWidth = 1;
      for (let i = -CH; i < CW + CH; i += pas) {
        ligne(ctx, i + dx, 0, i + CH + dx, CH);
        ligne(ctx, i + dx, 0, i - CH + dx, CH);
      }
    }
    ctx.fillStyle = rgba(st.clair, 0.55);
    for (let y = 0; y <= CH; y += pas / 2) {
      for (let x = ((y / (pas / 2)) % 2) * (pas / 2); x <= CW; x += pas) {
        ctx.beginPath(); ctx.arc(x, y, 1.3, 0, Math.PI * 2); ctx.fill();
      }
    }
    ctx.restore();

    // Le nom du jeu, en petites capitales dorées, en haut et en bas (à l'endroit des deux côtés).
    ctx.fillStyle = degradeMetal(ctx, st, 0, 0, CW, 0);
    ctx.font = `bold 13px ${SERIF}`;
    ctx.textAlign = 'center';
    ctx.textBaseline = 'middle';
    const titre = 'C I T É S   R I V A L E S';
    ctx.fillText(titre, cx, bord + 9);
    ctx.save();
    ctx.translate(cx, CH - bord - 9);
    if (!glissee) ctx.rotate(Math.PI);
    ctx.fillText(titre, 0, 0);
    ctx.restore();

    if (age >= 2) {
      [[24, 24, 1, 1], [CW - 24, 24, -1, 1], [24, CH - 24, 1, -1], [CW - 24, CH - 24, -1, -1]]
        .forEach(([x, y, sx, sy]) => ornementCoin(ctx, x, y, sx, sy, st, age));
    }

    // Rayons derrière le sceau (Âge III), puis couronne de laurier.
    if (age === 3) {
      ctx.fillStyle = rgba(st.clair, 0.3);
      for (let i = 0; i < 24; i++) {
        const a = (i / 24) * Math.PI * 2;
        ctx.beginPath();
        ctx.moveTo(cx + Math.cos(a - 0.05) * 60, cy + Math.sin(a - 0.05) * 60);
        ctx.lineTo(cx + Math.cos(a) * 98, cy + Math.sin(a) * 98);
        ctx.lineTo(cx + Math.cos(a + 0.05) * 60, cy + Math.sin(a + 0.05) * 60);
        ctx.fill();
      }
    }
    const R = 64;
    [-1, 1].forEach((cote) => {
      for (let i = 0; i < 9; i++) {
        // De bas en haut, de chaque côté : les feuilles suivent le cercle et s'en écartent un peu.
        const a = Math.PI / 2 + cote * (0.35 + i * 0.27);
        const x = cx + Math.cos(a) * R;
        const y = cy + Math.sin(a) * R;
        ctx.save();
        ctx.translate(x, y);
        ctx.rotate(a + (cote > 0 ? Math.PI / 2 : -Math.PI / 2) + cote * 0.5);
        ctx.fillStyle = degradeMetal(ctx, st, -8, -4, 8, 4);
        ctx.beginPath(); ctx.ellipse(0, 0, 10, 4, 0, 0, Math.PI * 2); ctx.fill();
        ctx.strokeStyle = rgba(st.fonce, 0.8);
        ctx.lineWidth = 0.8;
        ligne(ctx, -9, 0, 9, 0);
        ctx.restore();
      }
    });

    // Sceau central, en relief : ombre portée, disque de métal, creux, Âge en chiffres romains.
    ctx.fillStyle = 'rgba(0,0,0,.45)';
    ctx.beginPath(); ctx.arc(cx + 2, cy + 3, 50, 0, Math.PI * 2); ctx.fill();
    ctx.fillStyle = degradeMetal(ctx, st, cx - 48, cy - 48, cx + 48, cy + 48);
    ctx.beginPath(); ctx.arc(cx, cy, 50, 0, Math.PI * 2); ctx.fill();
    const creux = ctx.createRadialGradient(cx - 10, cy - 12, 4, cx, cy, 42);
    creux.addColorStop(0, '#3a2c1f');
    creux.addColorStop(1, '#17100a');
    ctx.fillStyle = creux;
    ctx.beginPath(); ctx.arc(cx, cy, 41, 0, Math.PI * 2); ctx.fill();
    ctx.strokeStyle = rgba(st.clair, 0.7);
    ctx.lineWidth = 1;
    ctx.beginPath(); ctx.arc(cx, cy, 36, 0, Math.PI * 2); ctx.stroke();
    for (let i = 0; i < 24; i++) {
      const a = (i / 24) * Math.PI * 2;
      ligne(ctx, cx + Math.cos(a) * 43, cy + Math.sin(a) * 43, cx + Math.cos(a) * 48, cy + Math.sin(a) * 48);
    }
    ctx.font = `bold 40px ${SERIF}`;
    const chiffre = ['', 'I', 'II', 'III'][age];
    ctx.fillStyle = 'rgba(0,0,0,.6)';
    ctx.fillText(chiffre, cx + 1.5, cy + 4.5);
    ctx.fillStyle = degradeMetal(ctx, st, cx - 20, cy - 20, cx + 20, cy + 20);
    ctx.fillText(chiffre, cx, cy + 3);

    if (glissee) {
      const sy = CH - bord - 46;
      ctx.fillStyle = 'rgba(0,0,0,.45)';
      ctx.beginPath(); ctx.arc(cx + 1.5, sy + 2, 22, 0, Math.PI * 2); ctx.fill();
      ctx.fillStyle = degradeMetal(ctx, st, cx - 22, sy - 22, cx + 22, sy + 22);
      ctx.beginPath(); ctx.arc(cx, sy, 22, 0, Math.PI * 2); ctx.fill();
      const creuxPetit = ctx.createRadialGradient(cx - 4, sy - 5, 2, cx, sy, 17);
      creuxPetit.addColorStop(0, '#3a2c1f');
      creuxPetit.addColorStop(1, '#17100a');
      ctx.fillStyle = creuxPetit;
      ctx.beginPath(); ctx.arc(cx, sy, 17, 0, Math.PI * 2); ctx.fill();
      ctx.font = `bold 19px ${SERIF}`;
      ctx.fillStyle = degradeMetal(ctx, st, cx - 10, sy - 10, cx + 10, sy + 10);
      ctx.fillText(chiffre, cx, sy + 1.5);
    }

    const t = texture(cv);
    cacheTex.set(cle, t);
    return t;
  }

  function texBadge(texte, ok) {
    const cle = `badge|${texte}|${ok}`;
    if (cacheTex.has(cle)) return cacheTex.get(cle);
    if (texte === '0') {
      // Coût nul : cartouche allongé avec le mot GRATUIT, lisible même de loin
      const [cv, ctx] = toile(256, 96);
      ctx.fillStyle = '#1d2a20';
      ctx.beginPath(); ctx.roundRect(2, 2, 252, 92, 46); ctx.fill();
      etiquetteGratuit(ctx, 128, 48, 236, 76);
      const t = texture(cv);
      cacheTex.set(cle, t);
      return t;
    }
    const [cv, ctx] = toile(128, 128);
    ctx.fillStyle = '#1d2a20';
    ctx.beginPath(); ctx.arc(64, 64, 62, 0, Math.PI * 2); ctx.fill();
    ctx.fillStyle = ok ? '#3c8d4f' : '#8d3c3c';
    ctx.beginPath(); ctx.arc(64, 64, 54, 0, Math.PI * 2); ctx.fill();
    ctx.fillStyle = '#fff';
    ctx.font = `bold ${texte.length > 2 ? 30 : 58}px ${POLICE}`;
    ctx.textAlign = 'center';
    ctx.textBaseline = 'middle';
    ctx.fillText(texte, 64, 68);
    const t = texture(cv);
    cacheTex.set(cle, t);
    return t;
  }

  function peindreMonument(ctx, m) {
    ctx.clearRect(0, 0, 384, 260);
    const acheve = m.construites >= m.def.etapes.length;
    ctx.fillStyle = acheve ? '#c9971f' : '#9c7a3e';
    ctx.beginPath(); ctx.roundRect(0, 0, 384, 260, 16); ctx.fill();
    ctx.fillStyle = acheve ? '#f6e7b8' : '#e9dcc0';
    ctx.beginPath(); ctx.roundRect(8, 8, 368, 244, 11); ctx.fill();
    ctx.fillStyle = '#2a2118';
    ctx.font = `bold 30px ${POLICE}`;
    ctx.textAlign = 'center';
    ctx.textBaseline = 'middle';
    ctx.fillText(m.def.nom, 192, 42);
    // Losanges d'étapes
    const n = m.def.etapes.length;
    for (let i = 0; i < n; i++) {
      const cx = 192 + (i - (n - 1) / 2) * 30;
      ctx.save();
      ctx.translate(cx, 80);
      ctx.rotate(Math.PI / 4);
      ctx.fillStyle = i < m.construites ? '#e3b341' : 'rgba(0,0,0,0)';
      ctx.strokeStyle = '#8a6414';
      ctx.lineWidth = 3;
      ctx.fillRect(-9, -9, 18, 18);
      ctx.strokeRect(-9, -9, 18, 18);
      ctx.restore();
    }
    const e = m.def.etapes[m.construites];
    if (!e) {
      ctx.font = `bold 28px ${POLICE}`;
      ctx.fillStyle = '#7a5a10';
      ctx.fillText('Achevé', 192, 170);
      return;
    }
    ctx.font = `bold 20px ${POLICE}`;
    ctx.fillStyle = '#6a5a44';
    ctx.fillText(n > 1 ? `Étape ${m.construites + 1}` : 'À bâtir', 192, 118);
    dessinerJetons(ctx, jetonsCout(e.cout), 192, 140, 32);
    const gains = [];
    if (e.gain.or) gains.push(txt('+'), { k: 'piece', n: e.gain.or });
    if (e.gain.bat) gains.push(...jetonsGuerre(e.gain.bat));
    if (e.gain.pv) gains.push(jetonPV(e.gain.pv));
    e.gain.effets.forEach((x) => {
      if (x.type === 'choix') x.res.forEach((r, i) => { if (i) gains.push(txt('/')); gains.push({ k: 'res', r }); });
      else if (x.type === 'pvParCarte') gains.push(jetonPV(x.n), txt(`/${x.couleurs.join('/')}`, '#3a2e22', 20));
      else gains.push(jetonEffet(x) || txt(texteEffet(x), '#3a2e22', 20));
    });
    dessinerJetons(ctx, [txt('→', '#6a5a44', 26), ...gains], 192, 192, 30);
  }

  function texDecouverte(d) {
    const cle = 'dec|' + d.id;
    if (cacheTex.has(cle)) return cacheTex.get(cle);
    const [cv, ctx] = toile(320 * ECHELLE, 200 * ECHELLE);
    ctx.scale(ECHELLE, ECHELLE);
    peindreDecouverte(ctx, d);
    const t = texture(cv);
    cacheTex.set(cle, t);
    return t;
  }

  // Dos des tuiles : monument (pierre claire, fronton de temple doré dans un médaillon) et découverte (cuir vert,
  // astrolabe de bronze). Même famille que le dos des cartes : grain, cadres de métal, nom du jeu en haut et en bas.
  const DOS_TUILE = {
    monument: {
      l: 384, h: 260, clair: '#8f8676', fonce: '#4a4339', grain: ['rgba(0,0,0,.12)', 'rgba(255,250,235,.08)'],
      st: AGE_STYLE[3], nom: 'M O N U M E N T',
    },
    decouverte: {
      l: 320, h: 200, clair: '#2f6b45', fonce: '#11281a', grain: ['rgba(0,0,0,.14)', 'rgba(220,255,225,.05)'],
      st: { metal: '#b98a3c', clair: '#f3d39a', fonce: '#6b4a17', lignes: 2 }, nom: 'D É C O U V E R T E',
    },
  };

  function texDosTuile(sorte) {
    const cle = 'dosTuile|' + sorte;
    if (cacheTex.has(cle)) return cacheTex.get(cle);
    const d = DOS_TUILE[sorte];
    const { l: L, h: H, st } = d;
    const [cv, ctx] = toile(L * ECHELLE, H * ECHELLE);
    ctx.scale(ECHELLE, ECHELLE);
    const cx = L / 2;
    const cy = H / 2;

    const fond = ctx.createRadialGradient(cx, cy * 0.9, 16, cx, cy, L * 0.6);
    fond.addColorStop(0, d.clair);
    fond.addColorStop(1, d.fonce);
    ctx.fillStyle = fond;
    ctx.beginPath(); ctx.roundRect(0, 0, L, H, 16); ctx.fill();
    ctx.save();
    ctx.clip();
    let g = sorte === 'monument' ? 777 : 4242;
    const alea = () => ((g = (g * 16807) % 2147483647) / 2147483647);
    for (let i = 0; i < 2200; i++) {
      ctx.fillStyle = d.grain[alea() < 0.5 ? 0 : 1];
      ctx.fillRect(alea() * L, alea() * H, 1 + alea() * 1.6, 1 + alea() * 1.6);
    }
    if (sorte === 'monument') {
      // Appareil de pierre : assises décalées, joints creusés (un trait sombre, un reflet dessous).
      for (let y = 18, r = 0; y < H; y += 26, r++) {
        for (const [coul, dy] of [['rgba(0,0,0,.28)', 0], ['rgba(255,250,235,.12)', 1]]) {
          ctx.strokeStyle = coul;
          ctx.lineWidth = 1;
          ligne(ctx, 0, y + dy, L, y + dy);
          for (let x = (r % 2) * 32; x < L; x += 64) ligne(ctx, x, y - 26 + dy, x, y + dy);
        }
      }
    } else {
      // Carte du ciel : quelques étoiles semées dans le cuir.
      for (let i = 0; i < 60; i++) {
        ctx.fillStyle = rgba(st.clair, 0.15 + alea() * 0.35);
        ctx.beginPath(); ctx.arc(alea() * L, alea() * H, 0.6 + alea() * 1.1, 0, Math.PI * 2); ctx.fill();
      }
    }
    const ombre = ctx.createRadialGradient(cx, cy, H * 0.35, cx, cy, L * 0.62);
    ombre.addColorStop(0, 'rgba(0,0,0,0)');
    ombre.addColorStop(1, 'rgba(0,0,0,.5)');
    ctx.fillStyle = ombre;
    ctx.fillRect(0, 0, L, H);
    ctx.restore();

    for (let i = 0; i <= st.lignes; i++) {
      ctx.strokeStyle = degradeMetal(ctx, st, 0, 0, L, H);
      ctx.lineWidth = i === 0 ? 3 : 1;
      const m = 6 + i * 4;
      ctx.beginPath(); ctx.roundRect(m, m, L - 2 * m, H - 2 * m, Math.max(4, 12 - i * 2)); ctx.stroke();
    }
    [[24, 24, 1, 1], [L - 24, 24, -1, 1], [24, H - 24, 1, -1], [L - 24, H - 24, -1, -1]]
      .forEach(([x, y, sx, sy]) => ornementCoin(ctx, x, y, sx, sy, st, 3));

    ctx.fillStyle = degradeMetal(ctx, st, 0, 0, L, 0);
    ctx.font = `bold 12px ${SERIF}`;
    ctx.textAlign = 'center';
    ctx.textBaseline = 'middle';
    ctx.fillText('C I T É S   R I V A L E S', cx, 30);
    ctx.save();
    ctx.translate(cx, H - 30);
    ctx.rotate(Math.PI);
    ctx.fillText(d.nom, 0, 0);
    ctx.restore();

    // Médaillon central en relief.
    const R = Math.min(56, H * 0.25);
    ctx.fillStyle = 'rgba(0,0,0,.45)';
    ctx.beginPath(); ctx.arc(cx + 2, cy + 3, R, 0, Math.PI * 2); ctx.fill();
    ctx.fillStyle = degradeMetal(ctx, st, cx - R, cy - R, cx + R, cy + R);
    ctx.beginPath(); ctx.arc(cx, cy, R, 0, Math.PI * 2); ctx.fill();
    const creux = ctx.createRadialGradient(cx - 10, cy - 12, 4, cx, cy, R - 8);
    creux.addColorStop(0, sorte === 'monument' ? '#3a3127' : '#1d3a26');
    creux.addColorStop(1, sorte === 'monument' ? '#18120c' : '#0a170e');
    ctx.fillStyle = creux;
    ctx.beginPath(); ctx.arc(cx, cy, R - 8, 0, Math.PI * 2); ctx.fill();
    ctx.strokeStyle = rgba(st.clair, 0.7);
    ctx.lineWidth = 1;
    for (let i = 0; i < 24; i++) {
      const a = (i / 24) * Math.PI * 2;
      ligne(ctx, cx + Math.cos(a) * (R - 6), cy + Math.sin(a) * (R - 6), cx + Math.cos(a) * (R - 1), cy + Math.sin(a) * (R - 1));
    }

    const metal = degradeMetal(ctx, st, cx - 30, cy - 30, cx + 30, cy + 30);
    ctx.fillStyle = metal;
    ctx.strokeStyle = metal;
    if (sorte === 'monument') {
      // Temple : fronton, architrave, quatre colonnes, deux marches.
      ctx.beginPath(); ctx.moveTo(cx - 30, cy - 12); ctx.lineTo(cx, cy - 30); ctx.lineTo(cx + 30, cy - 12); ctx.closePath(); ctx.fill();
      ctx.fillRect(cx - 30, cy - 10, 60, 5);
      for (let i = 0; i < 4; i++) ctx.fillRect(cx - 25 + i * 15, cy - 3, 6, 25);
      ctx.fillRect(cx - 32, cy + 23, 64, 4);
      ctx.fillRect(cx - 36, cy + 28, 72, 4);
    } else {
      // Astrolabe : anneaux, alidade et rose des vents à huit branches.
      ctx.lineWidth = 2.5;
      ctx.beginPath(); ctx.arc(cx, cy, 30, 0, Math.PI * 2); ctx.stroke();
      ctx.lineWidth = 1.2;
      ctx.beginPath(); ctx.arc(cx, cy, 22, 0, Math.PI * 2); ctx.stroke();
      ctx.beginPath(); ctx.ellipse(cx, cy, 30, 11, -0.5, 0, Math.PI * 2); ctx.stroke();
      for (let i = 0; i < 8; i++) {
        const a = (i / 8) * Math.PI * 2 - Math.PI / 2;
        const r = i % 2 ? 13 : 21;
        ctx.beginPath();
        ctx.moveTo(cx + Math.cos(a) * r, cy + Math.sin(a) * r);
        ctx.lineTo(cx + Math.cos(a + 0.35) * 4, cy + Math.sin(a + 0.35) * 4);
        ctx.lineTo(cx + Math.cos(a - 0.35) * 4, cy + Math.sin(a - 0.35) * 4);
        ctx.fill();
      }
      ctx.lineWidth = 2;
      ligne(ctx, cx - 34, cy + 20, cx + 34, cy - 20);
      ctx.beginPath(); ctx.arc(cx, cy - 34, 4, 0, Math.PI * 2); ctx.stroke();
    }

    const t = texture(cv);
    cacheTex.set(cle, t);
    return t;
  }

  function peindreDecouverte(ctx, d) {
    ctx.fillStyle = '#2f8f4e';
    ctx.beginPath(); ctx.roundRect(0, 0, 320, 200, 16); ctx.fill();
    ctx.fillStyle = '#e3efe2';
    ctx.beginPath(); ctx.roundRect(7, 7, 306, 186, 11); ctx.fill();
    ctx.fillStyle = '#1f3324';
    ctx.font = `bold 30px ${POLICE}`;
    ctx.textAlign = 'center';
    ctx.textBaseline = 'middle';
    ctx.fillText(d.nom, 160, 38);
    ctx.font = `19px ${POLICE}`;
    ctx.fillStyle = '#3c5242';
    lignes(ctx, d.texte, 280).slice(0, 4).forEach((l, i) => ctx.fillText(l, 160, 84 + i * 26));
  }

  // Bois peint dans un contexte : lames, veines et nœuds.
  function peindreBois(ctx, l, h, base, graine, nLames = 8) {
    let s = graine;
    const alea = () => ((s = (s * 16807) % 2147483647) - 1) / 2147483646;
    ctx.fillStyle = base;
    ctx.fillRect(0, 0, l, h);
    // Lames de bois
    const lame = l / nLames;
    for (let i = 0; i < nLames; i++) {
      ctx.fillStyle = `rgba(${alea() < 0.5 ? '0,0,0' : '255,220,170'},${0.03 + alea() * 0.05})`;
      ctx.fillRect(i * lame, 0, lame, h);
      ctx.fillStyle = 'rgba(0,0,0,.35)';
      ctx.fillRect(i * lame, 0, 2, h);
    }
    // Veines
    const nVeines = Math.round(260 * Math.max(1, (l * h) / (1024 * 1024)));
    for (let i = 0; i < nVeines; i++) {
      const x0 = alea() * l;
      ctx.strokeStyle = `rgba(${alea() < 0.6 ? '40,20,5' : '255,215,160'},${0.05 + alea() * 0.12})`;
      ctx.lineWidth = 0.6 + alea() * 1.8;
      ctx.beginPath();
      const amp = 2 + alea() * 6;
      const f = 0.004 + alea() * 0.01;
      for (let y = 0; y <= h; y += 16) ctx.lineTo(x0 + Math.sin(y * f + i) * amp, y);
      ctx.stroke();
    }
    // Nœuds
    for (let i = 0; i < 6; i++) {
      const x = alea() * l, y = alea() * h;
      ctx.strokeStyle = 'rgba(50,25,8,.25)';
      for (let r = 3; r < 16; r += 3) {
        ctx.beginPath(); ctx.ellipse(x, y, r * 0.6, r * 1.6, 0, 0, Math.PI * 2); ctx.stroke();
      }
    }
    return alea;
  }

  function texBois(l, h, base, graine) {
    const [cv, ctx] = toile(l, h);
    peindreBois(ctx, l, h, base, graine);
    const t = texture(cv);
    t.wrapS = t.wrapT = THREE.RepeatWrapping;
    return t;
  }

  // Dessus du plateau : bois marqueté et rosaces. Les tapis de feutrine et les plaques des noms sont des objets à part,
  // posés dessus pendant l'animation de début de partie.
  const DESSUS = { l: 10.9, p: 12.5 };
  const OR_FILET = '#d9b25a';

  function texDessus() {
    const S = 190;
    const L = Math.round(DESSUS.l * S);
    const P = Math.round(DESSUS.p * S);
    const [cv, ctx] = toile(L, P);
    const alea = peindreBois(ctx, L, P, '#8b5a30', 42, 14);
    const X = (x) => (x + DESSUS.l / 2) * S;
    const Z = (z) => (z + DESSUS.p / 2) * S;

    // Frise marquetée le long du bord : bande sombre entre deux filets clairs
    const bord = (d, couleur, ep) => {
      ctx.strokeStyle = couleur;
      ctx.lineWidth = ep;
      ctx.strokeRect(d * S, d * S, L - 2 * d * S, P - 2 * d * S);
    };
    bord(0.16, 'rgba(40,20,6,.55)', 0.09 * S);
    bord(0.1, 'rgba(255,225,170,.35)', 3);
    bord(0.22, 'rgba(255,225,170,.35)', 3);

    // Rosaces dorées dans les quatre coins
    [[-1, -1], [1, -1], [-1, 1], [1, 1]].forEach(([sx, sz]) => {
      const cx = X(sx * (DESSUS.l / 2 - 0.42));
      const cz = Z(sz * (DESSUS.p / 2 - 0.42));
      ctx.strokeStyle = OR_FILET;
      ctx.fillStyle = OR_FILET;
      ctx.lineWidth = 2.5;
      for (let i = 0; i < 8; i++) {
        const a = (i / 8) * Math.PI * 2;
        ctx.beginPath();
        ctx.ellipse(cx + Math.cos(a) * 16, cz + Math.sin(a) * 16, 15, 5, a, 0, Math.PI * 2);
        ctx.stroke();
      }
      ctx.beginPath(); ctx.arc(cx, cz, 6, 0, Math.PI * 2); ctx.fill();
      ctx.beginPath(); ctx.arc(cx, cz, 38, 0, Math.PI * 2); ctx.stroke();
    });

    return texture(cv);
  }

  // Tapis de feutrine : grain, creux ombré, double filet doré, losanges aux coins.
  // La toile déborde de MARGE_TAPIS autour du feutre pour loger le filet.
  const MARGE_TAPIS = 0.16;
  // Partie visible de la toile au-delà du feutre : le filet extérieur et les losanges des coins (20 px à 190 px par unité).
  const BORD_TAPIS = 0.11;
  const S_TAPIS = 160;

  function texTapis(l, p, couleur, graine) {
    const S = S_TAPIS;
    const k = S / 190; // les épaisseurs ont été réglées pour 190 px par unité
    const L = Math.round((l + 2 * MARGE_TAPIS) * S);
    const P = Math.round((p + 2 * MARGE_TAPIS) * S);
    const [cv, ctx] = toile(L, P);
    let g0 = graine;
    const alea = () => ((g0 = (g0 * 16807) % 2147483647) - 1) / 2147483646;
    const x0 = MARGE_TAPIS * S, z0 = MARGE_TAPIS * S, w = l * S, h = p * S;
    const r = 0.12 * S;
    ctx.save();
    ctx.beginPath(); ctx.roundRect(x0, z0, w, h, r);
    ctx.fillStyle = couleur;
    ctx.fill();
    ctx.clip();
    for (let i = 0; i < (w * h) / 70; i++) {
      ctx.fillStyle = `rgba(${alea() < 0.5 ? '0,0,0' : '255,255,255'},${0.025 + alea() * 0.04})`;
      ctx.fillRect(x0 + alea() * w, z0 + alea() * h, 2, 2);
    }
    const cx = x0 + w / 2, cz = z0 + h / 2;
    const g = ctx.createRadialGradient(cx, cz, Math.min(w, h) * 0.25, cx, cz, Math.max(w, h) * 0.7);
    g.addColorStop(0, 'rgba(255,255,255,.04)');
    g.addColorStop(1, 'rgba(0,0,0,.3)');
    ctx.fillStyle = g;
    ctx.fillRect(x0, z0, w, h);
    ctx.shadowColor = 'rgba(0,0,0,.8)';
    ctx.shadowBlur = 16 * k;
    ctx.lineWidth = 12 * k;
    ctx.strokeStyle = 'rgba(0,0,0,.55)';
    ctx.beginPath(); ctx.roundRect(x0 - 6 * k, z0 - 6 * k, w + 12 * k, h + 12 * k, r); ctx.stroke();
    ctx.restore();

    ctx.strokeStyle = OR_FILET;
    ctx.lineWidth = 4 * k;
    ctx.beginPath(); ctx.roundRect(x0 - 7 * k, z0 - 7 * k, w + 14 * k, h + 14 * k, r + 7 * k); ctx.stroke();
    ctx.lineWidth = 1.5 * k;
    ctx.beginPath(); ctx.roundRect(x0 - 15 * k, z0 - 15 * k, w + 30 * k, h + 30 * k, r + 15 * k); ctx.stroke();
    ctx.fillStyle = OR_FILET;
    const d = 11 * k, c = 9 * k;
    [[x0 - d, z0 - d], [x0 + w + d, z0 - d], [x0 - d, z0 + h + d], [x0 + w + d, z0 + h + d]].forEach(([a, b]) => {
      ctx.beginPath(); ctx.moveTo(a, b - c); ctx.lineTo(a + c, b); ctx.lineTo(a, b + c); ctx.lineTo(a - c, b); ctx.fill();
    });
    return texture(cv);
  }

  // Tapis encore roulé : la feutrine, un liseré doré à chaque bout, et la spirale vue par les tranches.
  function texRouleau(couleur) {
    const [cv, ctx] = toile(64, 256);
    ctx.fillStyle = couleur;
    ctx.fillRect(0, 0, 64, 256);
    for (let y = 0; y < 256; y += 3) {
      ctx.fillStyle = `rgba(0,0,0,${0.04 + (y % 7) * 0.008})`;
      ctx.fillRect(0, y, 64, 1);
    }
    ctx.fillStyle = OR_FILET;
    [10, 240].forEach((y) => ctx.fillRect(0, y, 64, 5));
    const [cvT, ctxT] = toile(128, 128);
    ctxT.fillStyle = nuance(couleur, -0.3);
    ctxT.beginPath(); ctxT.arc(64, 64, 64, 0, Math.PI * 2); ctxT.fill();
    ctxT.strokeStyle = nuance(couleur, 0.25);
    ctxT.lineWidth = 3;
    ctxT.beginPath();
    for (let a = 0; a < Math.PI * 10; a += 0.1) ctxT.lineTo(64 + Math.cos(a) * (6 + a * 1.8), 64 + Math.sin(a) * (6 + a * 1.8));
    ctxT.stroke();
    ctxT.fillStyle = '#2a1a0c';
    ctxT.beginPath(); ctxT.arc(64, 64, 6, 0, Math.PI * 2); ctxT.fill();
    return { cote: texture(cv), tranche: texture(cvT) };
  }

  // Taille des plaques des noms (voir plaqueNom), pour le liseré de lumière quand elles se posent.
  const PLAQUE = { l: 2.6, p: 0.38 };

  // Tapis d'Orient sous le plateau. Seule sa bordure dépasse (~150 px de chaque côté), c'est donc là que
  // se concentrent les motifs : liseré marine à fleurettes, large bande garance à étoiles et rosaces
  // reliées par un rinceau doré, contre-bordure en dents de scie, puis le champ à croisillons.
  // Franges de laine écrue aux deux extrémités (hors du rectangle, découpées par alphaTest).
  function texNappe() {
    const W = 2048, H = 2304, F = 64;           // F : longueur des franges
    const [cv, ctx] = toile(W, H);
    let s = 9;
    const alea = () => ((s = (s * 16807) % 2147483647) - 1) / 2147483646;
    const corps = { x0: 0, y0: F, x1: W, y1: H - F };
    const rect = (d) => [corps.x0 + d, corps.y0 + d, corps.x1 - corps.x0 - 2 * d, corps.y1 - corps.y0 - 2 * d];
    const filet = (d, couleur = '#d4a64a', ep = 4) => {
      ctx.strokeStyle = couleur;
      ctx.lineWidth = ep;
      ctx.strokeRect(...rect(d));
    };
    // Appelle dessiner(x, y, rot) à intervalles réguliers le long des 4 côtés, au milieu d'une bande.
    const lelong = (d, pas, dessiner, marge = 0) => {
      const [x, y, w, h] = rect(d);
      for (let u = marge + pas / 2; u < w - marge; u += pas) { dessiner(x + u, y, 0); dessiner(x + u, y + h, 0); }
      for (let u = marge + pas / 2; u < h - marge; u += pas) { dessiner(x, y + u, Math.PI / 2); dessiner(x + w, y + u, Math.PI / 2); }
    };

    // Champ central à croisillons (on en voit un peu près des coins)
    ctx.save();
    ctx.beginPath(); ctx.rect(...rect(0)); ctx.clip();
    ctx.fillStyle = '#5e1a20';
    ctx.fillRect(...rect(0));
    ctx.strokeStyle = 'rgba(30,8,10,.35)';
    ctx.lineWidth = 3;
    for (let k = -H; k < W + H; k += 64) {
      ctx.beginPath(); ctx.moveTo(k, 0); ctx.lineTo(k + H, H); ctx.stroke();
      ctx.beginPath(); ctx.moveTo(k, H); ctx.lineTo(k + H, 0); ctx.stroke();
    }
    ctx.fillStyle = 'rgba(214,170,80,.35)';
    for (let x = 0; x < W; x += 64) for (let y = F; y < H - F; y += 64) ctx.fillRect(x - 3, y - 3, 6, 6);
    ctx.restore();

    // Bandes, de l'extérieur vers l'intérieur : [retrait depuis le bord, couleur].
    const BANDES = [[0, '#2a0c10'], [12, '#1c2347'], [50, '#7c2022'], [124, '#1c2347'], [152, '#5e1a20']];
    // Chaque bande est un cadre entre deux retraits, pour ne pas recouvrir le champ.
    const cadre = (d0, d1, couleur) => {
      ctx.fillStyle = couleur;
      ctx.beginPath();
      ctx.rect(...rect(d0));
      ctx.rect(...rect(d1));
      ctx.fill('evenodd');
    };
    for (let i = 0; i < BANDES.length - 1; i++) cadre(BANDES[i][0], BANDES[i + 1][0], BANDES[i][1]);
    [12, 50, 124, 152].forEach((d) => filet(d));
    filet(4, '#6a4a22', 2);

    // Liseré marine : fleurettes à 4 pétales crème et points dorés
    lelong(31, 38, (x, y) => {
      ctx.fillStyle = '#e8d9b4';
      for (let i = 0; i < 4; i++) {
        const a = (i * Math.PI) / 2;
        ctx.beginPath(); ctx.ellipse(x + Math.cos(a) * 6, y + Math.sin(a) * 6, 5, 3, a, 0, Math.PI * 2); ctx.fill();
      }
      ctx.fillStyle = '#d4a64a';
      ctx.beginPath(); ctx.arc(x, y, 3, 0, Math.PI * 2); ctx.fill();
    });

    // Bande principale : rinceau doré ondulant, puis étoiles et rosaces en alternance
    const PAS = 100;
    {
      const d = 87;
      const [x, y, w, h] = rect(d);
      ctx.strokeStyle = '#d4a64a';
      ctx.lineWidth = 3;
      const vague = (x0, y0, long, horiz) => {
        ctx.beginPath();
        for (let u = 0; u <= long; u += 4) {
          const o = Math.sin((u / PAS) * Math.PI * 2) * 18;
          if (horiz) ctx.lineTo(x0 + u, y0 + o); else ctx.lineTo(x0 + o, y0 + u);
        }
        ctx.stroke();
      };
      vague(x, y, w, true); vague(x, y + h, w, true); vague(x, y, h, false); vague(x + w, y, h, false);
    }
    let k = 0;
    lelong(87, PAS, (x, y, rot) => {
      ctx.save();
      ctx.translate(x, y);
      ctx.rotate(rot);
      if (k++ % 2 === 0) {
        // Étoile à 8 branches marine cernée d'or, cœur rouge
        ctx.beginPath();
        for (let i = 0; i < 16; i++) {
          const r = i % 2 ? 14 : 28, a = (i / 16) * Math.PI * 2;
          ctx.lineTo(Math.cos(a) * r, Math.sin(a) * r);
        }
        ctx.closePath();
        ctx.fillStyle = '#1c2347'; ctx.fill();
        ctx.strokeStyle = '#d4a64a'; ctx.lineWidth = 3; ctx.stroke();
        ctx.fillStyle = '#c4473a';
        ctx.beginPath(); ctx.arc(0, 0, 7, 0, Math.PI * 2); ctx.fill();
      } else {
        // Rosace : 8 pétales crème autour d'un bouton doré
        ctx.fillStyle = '#ecdcb6';
        for (let i = 0; i < 8; i++) {
          const a = (i / 8) * Math.PI * 2;
          ctx.beginPath(); ctx.ellipse(Math.cos(a) * 13, Math.sin(a) * 13, 11, 5, a, 0, Math.PI * 2); ctx.fill();
        }
        ctx.fillStyle = '#d4a64a';
        ctx.beginPath(); ctx.arc(0, 0, 8, 0, Math.PI * 2); ctx.fill();
        ctx.fillStyle = '#8f2a26';
        ctx.beginPath(); ctx.arc(0, 0, 3.5, 0, Math.PI * 2); ctx.fill();
      }
      ctx.restore();
    }, 90);
    // Grandes rosaces dans les coins de la bande principale
    {
      const [x, y, w, h] = rect(87);
      [[x, y], [x + w, y], [x, y + h], [x + w, y + h]].forEach(([cx, cy]) => {
        ctx.fillStyle = '#1c2347';
        ctx.fillRect(cx - 37, cy - 37, 74, 74);
        ctx.strokeStyle = '#d4a64a'; ctx.lineWidth = 3;
        ctx.strokeRect(cx - 37, cy - 37, 74, 74);
        ctx.fillStyle = '#ecdcb6';
        for (let i = 0; i < 12; i++) {
          const a = (i / 12) * Math.PI * 2;
          ctx.beginPath(); ctx.ellipse(cx + Math.cos(a) * 18, cy + Math.sin(a) * 18, 14, 5, a, 0, Math.PI * 2); ctx.fill();
        }
        ctx.fillStyle = '#c4473a';
        ctx.beginPath(); ctx.arc(cx, cy, 10, 0, Math.PI * 2); ctx.fill();
      });
    }

    // Contre-bordure : dents de scie dorées
    {
      const [x, y, w, h] = rect(138);
      ctx.fillStyle = '#c99a42';
      const dents = (x0, y0, long, horiz, sens) => {
        for (let u = 0; u < long; u += 18) {
          ctx.beginPath();
          if (horiz) { ctx.moveTo(x0 + u, y0 + 7 * sens); ctx.lineTo(x0 + u + 9, y0 - 7 * sens); ctx.lineTo(x0 + u + 18, y0 + 7 * sens); }
          else { ctx.moveTo(x0 + 7 * sens, y0 + u); ctx.lineTo(x0 - 7 * sens, y0 + u + 9); ctx.lineTo(x0 + 7 * sens, y0 + u + 18); }
          ctx.fill();
        }
      };
      dents(x, y, w, true, 1); dents(x, y + h, w, true, -1); dents(x, y, h, false, 1); dents(x + w, y, h, false, -1);
    }

    // Grain de laine : poils clairs et sombres, et légère usure
    for (let i = 0; i < 160000; i++) {
      ctx.fillStyle = `rgba(${alea() < 0.5 ? '0,0,0' : '255,220,200'},${0.03 + alea() * 0.05})`;
      ctx.fillRect(alea() * W, F + alea() * (H - 2 * F), 2, 3);
    }

    // Franges : brins de laine écrue noués par petits paquets
    for (const [bord, sens] of [[corps.y0, -1], [corps.y1, 1]]) {
      for (let x = 10; x < W - 6; x += 22) {
        ctx.fillStyle = '#d9cba8';
        ctx.fillRect(x - 5, bord + (sens < 0 ? -8 : 0), 10, 8);   // nœud
        for (let b = -4; b <= 4; b += 2) {
          ctx.strokeStyle = alea() < 0.5 ? '#e8dcc0' : '#cbbb95';
          ctx.lineWidth = 2;
          ctx.beginPath();
          ctx.moveTo(x + b * 0.6, bord + sens * 6);
          ctx.lineTo(x + b + (alea() - 0.5) * 5, bord + sens * (F - 4 - alea() * 10));
          ctx.stroke();
        }
      }
    }
    return texture(cv);
  }

  // ---------- Construction de la scène ----------

  // Tranche de la carte : carton crème, deux feuilles collées sur une âme plus sombre (une ligne au milieu).
  let texTrancheCarte = null;
  function matBordCarte() {
    if (!texTrancheCarte) {
      const [cv, ctx] = toile(4, 32);
      const g = ctx.createLinearGradient(0, 0, 0, 32);
      [[0, '#f4ead3'], [0.38, '#e3d4b2'], [0.46, '#8a7556'], [0.54, '#8a7556'], [0.62, '#e3d4b2'], [1, '#f4ead3']]
        .forEach(([k, c]) => g.addColorStop(k, c));
      ctx.fillStyle = g;
      ctx.fillRect(0, 0, 4, 32);
      texTrancheCarte = new THREE.CanvasTexture(cv);
    }
    return new THREE.MeshStandardMaterial({ map: texTrancheCarte, roughness: 0.92 });
  }
  let geoCarte, geoHalo, matHalo;

  // Volume d'une carte : rectangle à coins arrondis, extrudé, aux arêtes légèrement biseautées (elles accrochent
  // la lumière). Groupes de matériaux : face (dessus, +y), dos (dessous) et tranche, aux indices demandés ;
  // les images de la face et du dos couvrent la carte entière, comme sur une boîte. versZ : face tournée vers +z.
  function geometrieCarte(l, p, e, { face = 2, dos = 3, bord = 0, versZ = false, r = CARTE.r } = {}) {
    const b = Math.min(0.006, e * 0.3);
    const forme = rectArrondi(new THREE.Shape(), l / 2 - b, p / 2 - b, r - b);
    const brut = new THREE.ExtrudeGeometry(forme, {
      depth: e - 2 * b, bevelEnabled: true, bevelThickness: b, bevelSize: b, bevelSegments: 2, curveSegments: 5,
    });
    brut.translate(0, 0, -(e - 2 * b) / 2);
    brut.rotateX(-Math.PI / 2);   // l'extrusion (z) devient l'épaisseur (y)
    const pos = brut.attributes.position.array;
    const nor = brut.attributes.normal.array;
    // Triangles rangés par matériau (un groupe doit être d'un seul tenant) ; les UV sont recalculés.
    const tris = { face: [], dos: [], bord: [] };
    for (let t = 0; t < pos.length / 9; t++) {
      const ys = [1, 4, 7].map((i) => pos[t * 9 + i]);
      const sorte = ys.every((y) => y > e / 2 - 1e-5) ? 'face' : ys.every((y) => y < -e / 2 + 1e-5) ? 'dos' : 'bord';
      tris[sorte].push(t);
    }
    const P = [];
    const N = [];
    const U = [];
    const g = new THREE.BufferGeometry();
    let debut = 0;
    [['face', face], ['dos', dos], ['bord', bord]].forEach(([sorte, indice]) => {
      tris[sorte].forEach((t) => {
        for (let k = 0; k < 3; k++) {
          const i = t * 9 + k * 3;
          const [x, y, z] = [pos[i], pos[i + 1], pos[i + 2]];
          P.push(x, y, z);
          N.push(nor[i], nor[i + 1], nor[i + 2]);
          if (sorte === 'face') U.push(x / l + 0.5, 0.5 - z / p);
          else if (sorte === 'dos') U.push(x / l + 0.5, 0.5 + z / p);
          else U.push(0.5, (y + e / 2) / e);
        }
      });
      const n = tris[sorte].length * 3;
      g.addGroup(debut, n, indice);
      debut += n;
    });
    brut.dispose();
    g.setAttribute('position', new THREE.Float32BufferAttribute(P, 3));
    g.setAttribute('normal', new THREE.Float32BufferAttribute(N, 3));
    g.setAttribute('uv', new THREE.Float32BufferAttribute(U, 2));
    if (versZ) g.rotateX(Math.PI / 2);
    g.computeBoundingBox();
    g.computeBoundingSphere();
    return g;
  }

  function init(el, options = {}) {
    conteneur = el;
    surClic = options.onClic || null;
    surSurvolDoigt = options.onSurvolDoigt || null;
    // Sur un portable à deux cartes graphiques, on demande la plus puissante. Anticrénelage sur tout PC, même à écran
    // très fin et en mode léger : sans lui, les bords des cartes et du décor crénellent et scintillent de loin, surtout
    // en PCVR (l'image du casque le reprend du rendu, qui ne se choisit qu'à sa création).
    // Dans un casque, toujours : l'image du casque en dépend (voir vr.js) et la puce le fait presque sans frais.
    const casque = typeof VR !== 'undefined' && VR.casque;
    renderer = new THREE.WebGLRenderer({ antialias: casque || !MOBILE, powerPreference: 'high-performance' });
    renderer.xr.enabled = true;
    qualite.niveau = lireNiveauQualite();
    renderer.setPixelRatio(ratioQualite());
    renderer.shadowMap.enabled = true;
    renderer.shadowMap.type = MOBILE ? THREE.PCFShadowMap : THREE.PCFSoftShadowMap;
    // Les ombres ne sont recalculées que quand quelque chose bouge sur la table (voir boucle).
    renderer.shadowMap.autoUpdate = false;
    renderer.shadowMap.needsUpdate = true;
    leger.surAuto = options.surLegerAuto || null;
    el.append(renderer.domElement);
    apercu = { el: document.createElement('div'), img: new Image(), cle: null, place: null };
    apercu.el.id = 'apercu-carte';
    // Aperçu centré (au doigt) : sa hauteur n'est connue qu'une fois l'image chargée.
    apercu.img.addEventListener('load', () => {
      if (apercu.place) placerApercu(...apercu.place, renderer.domElement.getBoundingClientRect(), true);
    });
    apercu.el.append(apercu.img);
    el.append(apercu.el);

    scene = new THREE.Scene();
    // Le fond n'est presque jamais visible (la salle entoure la table). Une brume chaude commence juste
    // après le plateau : il reste net, le décor s'estompe doucement derrière.
    scene.background = new THREE.Color(0x0b0806);
    if (!MOBILE) scene.fog = new THREE.Fog(0x3a2c20, 26, 85);
    camera = new THREE.PerspectiveCamera(38, 1, 0.3, 200);

    // Sans la salle (téléphone), ni feu ni torches : le ciel et le lustre éclairent un peu plus (voir appliquerLeger).
    ciel = new THREE.HemisphereLight(0xfff1dc, 0x3a2a1c, 0.32);
    scene.add(ciel);
    // Grand cône de lumière chaude sur la table (comme sous un lustre) : le centre brille, la salle reste dans la pénombre.
    lustre = new THREE.SpotLight(0xffd9a8, 0.45, 0, 0.62, 0.6, 0);
    lustre.position.set(1, 30, 3);
    scene.add(lustre, lustre.target);
    soleil = new THREE.DirectionalLight(0xffe7c4, 0.6);
    soleil.position.set(4, 12, 6);
    soleil.castShadow = true;
    soleil.shadow.mapSize.setScalar(tailleOmbres());
    Object.assign(soleil.shadow.camera, { left: -8, right: 8, top: 8, bottom: -8, near: 1, far: 30 });
    soleil.shadow.bias = -0.0004;
    soleil.shadow.normalBias = 0.02;
    scene.add(soleil);
    const contre = new THREE.DirectionalLight(0x9fb8ff, 0.2);
    contre.position.set(-6, 5, -8);
    scene.add(contre);

    geoCarte = geometrieCarte(CARTE.l, CARTE.p, CARTE.e);
    // Liseré fin et discret autour des cartes jouables (un cadre, pas une plaque lumineuse).
    geoHalo = new THREE.ShapeGeometry(anneau([CARTE.l / 2 + 0.035, CARTE.p / 2 + 0.035, 0.05], [CARTE.l / 2 + 0.008, CARTE.p / 2 + 0.008, 0.025]), 4);
    matHalo = new THREE.MeshBasicMaterial({ color: 0xf2d27a, transparent: true, opacity: 0.6, depthWrite: false });

    construirePlateau();
    construirePiste();
    appliquerLeger();
    surRedimension();
    cam.R = VUES[vue].R;
    cam.vise.copy(viseVue(VUES[vue]));
    new ResizeObserver(surRedimension).observe(el);
    addEventListener('resize', surRedimension);   // changement d'écran ou de zoom, même à taille égale
    brancherSouris(renderer.domElement);
    // Boucle de three.js : celle de la page, ou celle du casque pendant une session de réalité virtuelle.
    renderer.setAnimationLoop(boucle);
    demarrerHorloge();
  }

  // Rectangle à coins arrondis, centré, dans un chemin Three.js.
  function rectArrondi(chemin, hx, hz, r) {
    chemin.moveTo(-hx + r, -hz);
    chemin.lineTo(hx - r, -hz);
    chemin.quadraticCurveTo(hx, -hz, hx, -hz + r);
    chemin.lineTo(hx, hz - r);
    chemin.quadraticCurveTo(hx, hz, hx - r, hz);
    chemin.lineTo(-hx + r, hz);
    chemin.quadraticCurveTo(-hx, hz, -hx, hz - r);
    chemin.lineTo(-hx, -hz + r);
    chemin.quadraticCurveTo(-hx, -hz, -hx + r, -hz);
    return chemin;
  }

  function anneau(ext, int) {
    const forme = rectArrondi(new THREE.Shape(), ...ext);
    forme.holes.push(rectArrondi(new THREE.Path(), ...int));
    return forme;
  }

  function construirePlateau() {
    const cote = new THREE.MeshStandardMaterial({ color: 0x3a2010, roughness: 0.8 });
    const dessus = new THREE.MeshStandardMaterial({ map: texDessus(), roughness: 0.78 });
    const plateau = new THREE.Mesh(new THREE.BoxGeometry(DESSUS.l, 0.4, DESSUS.p), [cote, cote, dessus, cote, cote, cote]);
    plateau.position.y = -0.2;
    plateau.receiveShadow = true;
    plateauGroupe = new THREE.Group();
    scene.add(plateauGroupe);
    plateauGroupe.add(plateau);

    // Cadre en bois sombre verni, biseauté, qui recouvre le bord du dessus
    const boisCadre = texBois(512, 512, '#4a2814', 7);
    boisCadre.repeat.set(0.14, 0.14);
    const cadre = new THREE.Mesh(
      new THREE.ExtrudeGeometry(anneau([5.75, 6.55, 0.35], [DESSUS.l / 2, DESSUS.p / 2, 0.1]), {
        depth: 0.5, bevelEnabled: true, bevelThickness: 0.05, bevelSize: 0.05, bevelSegments: 2, curveSegments: 6,
      }),
      new THREE.MeshStandardMaterial({ map: boisCadre, roughness: 0.45 }),
    );
    cadre.rotation.x = -Math.PI / 2;
    cadre.position.y = -0.4;
    cadre.castShadow = true;
    cadre.receiveShadow = true;
    plateauGroupe.add(cadre);

    // Filet de laiton incrusté sur le dessus du cadre
    const laiton = new THREE.MeshStandardMaterial({ color: 0xd9b25a, metalness: 0.55, roughness: 0.35 });
    const filet = new THREE.Mesh(new THREE.ShapeGeometry(anneau([5.64, 6.44, 0.28], [5.6, 6.4, 0.25]), 6), laiton);
    filet.rotation.x = -Math.PI / 2;
    filet.position.y = 0.152;
    plateauGroupe.add(filet);

    // Coins de laiton rivetés
    [[-1, -1], [1, -1], [-1, 1], [1, 1]].forEach(([sx, sz]) => {
      const coin = new THREE.Mesh(new THREE.CylinderGeometry(0.2, 0.24, 0.07, 8), laiton);
      coin.position.set(sx * 5.55, 0.18, sz * 6.35);
      coin.castShadow = true;
      plateauGroupe.add(coin);
      const rivet = new THREE.Mesh(new THREE.SphereGeometry(0.08, 8, 5, 0, Math.PI * 2, 0, Math.PI / 2), laiton);
      rivet.position.set(sx * 5.55, 0.215, sz * 6.35);
      plateauGroupe.add(rivet);
    });

    construireTapis();
    // Sur téléphone, pas de salle autour : les livres de la bibliothèque flottent seuls à la place de la cheminée.
    if (MOBILE) construireLivres();
    else construireDecor();
  }

  // ---------- Décor autour du plateau ----------

  const flammes = [];

  // Chandelles qui fondent au fil de la partie : p va de 0 (chandelle entière) à 1 (moignon), linéairement,
  // sur la durée fixée par allumerBougies (durée moyenne d'une partie × 1,2).
  const BOUGIE = { base: 0.3, h: 0.65, reste: 0.14 };   // bobèche, hauteur du fût entier, part du fût qui reste à la fin
  const bougies = [];
  const fonte = { debut: null, duree: 1, p: 0 };
  const hauteurFut = (p) => 1 - (1 - BOUGIE.reste) * p;
  const sommetBougie = (p) => BOUGIE.base + BOUGIE.h * hauteurFut(p);

  function majBougie(b, p) {
    const k = hauteurFut(p);
    const sommet = sommetBougie(p);
    b.fut.scale.y = k;
    // Mèche et flamme suivent le creux du sommet ; la lumière reste au-dessus de la flamme.
    const creux = BOUGIE.base + 0.62 * k;
    b.meche.position.y = creux + 0.03;
    b.flamme.position.y = creux + 0.05;
    b.lumiere.position.y = creux + 0.23;
    b.gouttes.forEach((c) => {
      // Une coulure naît au sommet, s'allonge en un instant, puis le sommet qui descend la ravale par le haut.
      const l = c.p0 < 0 ? c.l : c.l * clamp((p - c.p0) / 0.04, 0, 1);
      const bas = c.haut - l;
      const long = Math.min(c.haut, sommet - 0.008) - bas;
      // Dans le casque, pas de coulures : une vingtaine de petites pièces qui coûtent chacune deux appels de dessin.
      const visible = l > 0 && long > 0.004 && !profilVR;
      c.tige.visible = c.goutte.visible = visible;
      if (!visible) return;
      c.tige.position.y = bas + long / 2;
      c.tige.scale.y = long;
      c.goutte.position.y = bas;
    });
    // La cire fondue s'étale sur la bobèche.
    b.flaque.scale.set(0.13 + 0.05 * p, 0.025 + 0.02 * p, 0.12 + 0.05 * p);
  }

  function majFonte(maintenant) {
    if (fonte.debut === null) return;
    const p = clamp((maintenant - fonte.debut) / fonte.duree, 0, 1);
    if (Math.abs(p - fonte.p) < 2e-5 && p < 1) return;
    fonte.p = p;
    bougies.forEach((b) => majBougie(b, p));
    if (p >= 1) fonte.debut = null;
  }

  // Chandelles neuves, qui fondent en `duree` ms ; figer : elles s'arrêtent là où elles en sont (fin de partie).
  function allumerBougies(duree) {
    fonte.debut = performance.now();
    fonte.duree = Math.max(1, duree);
    fonte.p = 0;
    bougies.forEach((b) => majBougie(b, 0));
  }
  function figerBougies() { fonte.debut = null; }
  const anims = [];             // fonctions (t, dt) appelées à chaque image : feu, étincelles, poussière
  const matDecor = (color, o = {}) => new THREE.MeshStandardMaterial({ color, flatShading: true, roughness: 0.8, ...o });

  function objet(geo, m, x = 0, y = 0, z = 0) {
    const o = new THREE.Mesh(geo, m);
    o.position.set(x, y, z);
    o.castShadow = true;
    o.receiveShadow = true;
    return o;
  }

  // Matériaux lisses (pas de facettes) pour le métal, le verre et la cire.
  const matLisse = (color, o = {}) => new THREE.MeshStandardMaterial({ color, roughness: 0.5, ...o });
  const tour = (pts, seg = 24) => new THREE.LatheGeometry(pts.map(([r, y]) => new THREE.Vector2(r, y)), seg);
  const laitonDecor = () => matLisse(0xd2a24a, { metalness: 0.75, roughness: 0.28, emissive: 0x2a1800, emissiveIntensity: 0.3 });

  // Halo lumineux doux autour d'une flamme (sprite additif).
  let texLueur = null;
  function lueur(taille) {
    if (!texLueur) {
      const [cv, ctx] = toile(128, 128);
      const g = ctx.createRadialGradient(64, 64, 0, 64, 64, 64);
      g.addColorStop(0, 'rgba(255,220,150,.9)');
      g.addColorStop(0.25, 'rgba(255,170,70,.35)');
      g.addColorStop(1, 'rgba(255,140,40,0)');
      ctx.fillStyle = g;
      ctx.fillRect(0, 0, 128, 128);
      texLueur = texture(cv);
    }
    const s = new THREE.Sprite(new THREE.SpriteMaterial({ map: texLueur, blending: THREE.AdditiveBlending, depthWrite: false, transparent: true }));
    s.scale.setScalar(taille);
    return s;
  }

  // Bougeoir de laiton tourné, chandelle à moitié consumée avec coulures, flamme qui vacille et éclaire la table.
  function bougie(base) {
    const g = new THREE.Group();
    const laiton = laitonDecor();
    // Coupelle à rebord, tige à bagues, bobèche
    g.add(objet(tour([[0, 0], [0.36, 0], [0.4, 0.02], [0.41, 0.05], [0.38, 0.055], [0.33, 0.03], [0.12, 0.035], [0.1, 0.05],
      [0.06, 0.08], [0.075, 0.1], [0.05, 0.12], [0.05, 0.2], [0.08, 0.22], [0.05, 0.24], [0.06, 0.27], [0.15, 0.29], [0.16, 0.32], [0.13, 0.32], [0.11, 0.3], [0, 0.3]]), laiton));
    const anse = objet(new THREE.TorusGeometry(0.1, 0.022, 8, 16, Math.PI * 1.3), laiton, 0.44, 0.06, 0);
    anse.rotation.set(Math.PI / 2, 0, -Math.PI * 0.65);
    g.add(anse);
    // Chandelle : sommet creusé par la flamme, cire qui a coulé sur la bobèche.
    // Le fût est tracé depuis sa base (bobèche, y = 0.3) : il fond en s'écrasant vers elle (voir majBougie).
    const cire = matLisse(0xf3e8cc, { roughness: 0.55, emissive: 0x402a10, emissiveIntensity: 0.25 });
    const fut = objet(tour([[0, 0], [0.1, 0], [0.1, 0.62], [0.095, 0.65], [0.07, 0.64], [0.03, 0.625], [0, 0.62]], 20), cire, 0, BOUGIE.base, 0);
    g.add(fut);
    // Coulures : celles déjà figées sur le fût, puis d'autres qui naissent au sommet à mesure que la bougie fond.
    // Chacune descend le long du fût depuis `haut` ; le sommet qui s'abaisse la ravale.
    const coulures = [[0.1, 0.885, 0, 0.09, -1], [0.09, 0.79, 2.2, 0.14, -1], [0.1, 0.85, 4.1, 0.1, -1], [0.098, 0.68, 1.2, 0.2, -1]];
    for (let i = 0; i < 9; i++) {
      const p0 = 0.04 + i * 0.105 + Math.random() * 0.04;
      coulures.push([0.097 + Math.random() * 0.005, sommetBougie(p0) - 0.006, Math.random() * Math.PI * 2, 0.06 + Math.random() * 0.14, p0]);
    }
    const geoCoulure = new THREE.CylinderGeometry(0.016, 0.022, 1, 8);
    const geoGoutte = new THREE.SphereGeometry(0.022, 8, 6);
    const gouttes = coulures.map(([r, haut, a, l, p0]) => {
      const tige = objet(geoCoulure, cire, Math.cos(a) * r, 0, Math.sin(a) * r);
      const goutte = objet(geoGoutte, cire, Math.cos(a) * r, 0, Math.sin(a) * r);
      g.add(tige, goutte);
      // Une coulure ne descend pas plus bas que la bobèche.
      return { tige, goutte, haut, l: Math.min(l, haut - BOUGIE.base - 0.02), p0 };
    });
    const flaque = objet(new THREE.SphereGeometry(1, 16, 6, 0, Math.PI * 2, 0, Math.PI / 2), cire, 0.03, 0.315, 0.02);
    flaque.scale.set(0.13, 0.025, 0.12);
    g.add(flaque);
    const meche = objet(new THREE.CylinderGeometry(0.006, 0.008, 0.06, 5), matDecor(0x1a1410), 0, 0.95, 0);
    g.add(meche);
    const flamme = new THREE.Group();
    const ext = new THREE.Mesh(tour([[0, 0], [0.04, 0.04], [0.045, 0.08], [0.03, 0.14], [0, 0.22]], 12),
      new THREE.MeshBasicMaterial({ color: 0xffa83e, transparent: true, opacity: 0.85 }));
    const coeur = new THREE.Mesh(tour([[0, 0], [0.02, 0.03], [0.022, 0.06], [0, 0.12]], 10), new THREE.MeshBasicMaterial({ color: 0xfff6d0 }));
    const bleu = new THREE.Mesh(new THREE.SphereGeometry(0.018, 8, 6), new THREE.MeshBasicMaterial({ color: 0x5a7cff, transparent: true, opacity: 0.6 }));
    bleu.position.y = 0.015;
    const halo = lueur(0.75);
    halo.position.y = 0.09;
    flamme.add(ext, coeur, bleu, halo);
    flamme.position.y = 0.97;
    g.add(flamme);
    const lumiere = new THREE.PointLight(0xffa04a, base, 11, 2);
    lumiere.position.y = 1.15;
    g.add(lumiere);
    flammes.push({ flamme, lumiere, base, ph: Math.random() * 10 });
    bougies.push({ fut, gouttes, flaque, meche, flamme, lumiere });
    // Ce qui fond et vacille n'entre pas dans les blocs fusionnés du casque (voir statiques).
    [fut, flaque, meche, flamme, ...gouttes.flatMap((c) => [c.tige, c.goutte])].forEach((o) => { o.userData.vivant = true; });
    majBougie(bougies[bougies.length - 1], 0);
    return g;
  }

  // Pile de livres reliés : couvertures qui débordent des pages, dos arrondi à nerfs dorés,
  // titre doré, signet en ruban ; le dernier est posé de travers.
  function livre(l, p, e, couleur, fermoir = false) {
    const b = new THREE.Group();
    const cuir = matLisse(couleur, { roughness: 0.6 });
    const dore = laitonDecor();
    const pages = matLisse(0xece0c0, { roughness: 0.9 });
    const c = 0.014;   // épaisseur d'une couverture
    b.add(objet(new THREE.BoxGeometry(l, c, p), cuir, 0, e / 2 - c / 2, 0));
    b.add(objet(new THREE.BoxGeometry(l, c, p), cuir, 0, -e / 2 + c / 2, 0));
    b.add(objet(new THREE.BoxGeometry(l - 0.05, e - 2 * c, p - 0.04), pages, 0.015, 0, 0));
    // Dos arrondi (demi-cylindre) côté −x
    const dos = objet(new THREE.CylinderGeometry(e / 2, e / 2, p, 16, 1, false, Math.PI, Math.PI), cuir, -l / 2 + 0.01, 0, 0);
    dos.rotation.x = Math.PI / 2;
    b.add(dos);
    [-0.32, -0.12, 0.12, 0.32].forEach((f) => {
      const nerf = objet(new THREE.CylinderGeometry(e / 2 + 0.006, e / 2 + 0.006, 0.02, 16, 1, false, Math.PI, Math.PI), dore, -l / 2 + 0.01, 0, f * p);
      nerf.rotation.x = Math.PI / 2;
      b.add(nerf);
    });
    // Cartouche de titre et filet doré sur le plat
    b.add(objet(new THREE.BoxGeometry(l * 0.45, 0.003, p * 0.18), dore, 0.05, e / 2 + 0.001, 0));
    b.add(objet(new THREE.BoxGeometry(l * 0.8, 0.002, 0.012), dore, 0.03, e / 2 + 0.001, p * 0.36));
    b.add(objet(new THREE.BoxGeometry(l * 0.8, 0.002, 0.012), dore, 0.03, e / 2 + 0.001, -p * 0.36));
    // Tranche des pages : feuillets visibles sur les trois côtés
    const trait = matLisse(0xb9a97f, { roughness: 0.9 });
    const nf = Math.max(3, Math.round(e / 0.025));
    for (let i = 1; i < nf; i++) {
      const y = -e / 2 + c + ((e - 2 * c) * i) / nf;
      b.add(objet(new THREE.BoxGeometry(0.004, 0.0035, p - 0.045), trait, l / 2 - 0.0095, y, 0));
      for (const sz of [-1, 1]) b.add(objet(new THREE.BoxGeometry(l - 0.06, 0.0035, 0.004), trait, 0.015, y, sz * (p / 2 - 0.0215)));
    }
    // Cadre en relief sur le plat, coins de laiton, tranche des plats un peu arrondie
    const reliefs = matLisse(couleur, { roughness: 0.5 });
    b.add(objet(new THREE.BoxGeometry(l * 0.9, 0.006, 0.02), reliefs, 0.02, e / 2 + 0.004, p * 0.43));
    b.add(objet(new THREE.BoxGeometry(l * 0.9, 0.006, 0.02), reliefs, 0.02, e / 2 + 0.004, -p * 0.43));
    for (const sx of [-1, 1]) for (const sz of [-1, 1]) {
      b.add(objet(new THREE.BoxGeometry(0.1, 0.022, 0.1), dore, sx * (l / 2 - 0.04), e / 2 - 0.004, sz * (p / 2 - 0.04)));
      b.add(objet(new THREE.BoxGeometry(0.1, 0.022, 0.1), dore, sx * (l / 2 - 0.04), -e / 2 + 0.004, sz * (p / 2 - 0.04)));
    }
    // Sangle à boucle qui ferme le livre
    if (fermoir) {
      b.add(objet(new THREE.BoxGeometry(0.03, e + 0.012, 0.14), matLisse(0x2a160c, { roughness: 0.7 }), l / 2 + 0.003, 0, 0));
      b.add(objet(new THREE.BoxGeometry(0.02, Math.min(e * 0.5, 0.08), 0.08), dore, l / 2 + 0.02, 0, 0));
    }
    return b;
  }
  function livres() {
    const g = new THREE.Group();
    let y = 0;
    [[1.3, 0.95, 0.2, 0x6e1f22, 0], [1.15, 0.85, 0.17, 0x1f3a5c, 0.22], [1.05, 0.78, 0.22, 0x2f4d2a, -0.12], [0.9, 0.66, 0.14, 0x5a3418, 0.5]].forEach(([l, p, e, c, r]) => {
      const b = livre(l, p, e, c, c === 0x6e1f22 || c === 0x2f4d2a);
      b.position.y = y + e / 2;
      b.rotation.y = r;
      g.add(b);
      y += e;
    });
    // Signet qui pend du livre du bas
    const ruban = objet(new THREE.BoxGeometry(0.035, 0.003, 0.3), matLisse(0xb8372f), 0.3, 0.02, 0.6);
    ruban.rotation.x = 0.1;
    g.add(ruban);
    return g;
  }

  // Encrier en verre bleu nuit cerclé de laiton, plume d'oie courbée plantée dedans.
  function encrier() {
    const g = new THREE.Group();
    const verre = matLisse(0x1b2b4a, { roughness: 0.08, metalness: 0.3, transparent: true, opacity: 0.92 });
    const laiton = laitonDecor();
    g.add(objet(tour([[0, 0], [0.2, 0], [0.22, 0.02], [0.22, 0.16], [0.18, 0.22], [0.08, 0.25], [0.075, 0.3], [0.06, 0.3], [0.06, 0.22], [0, 0.2]]), verre));
    [[0.085, 0.015, 0.3], [0.22, 0.012, 0.02]].forEach(([r, ep, y]) => {
      const bague = objet(new THREE.TorusGeometry(r, ep, 8, 28), laiton, 0, y, 0);
      bague.rotation.x = Math.PI / 2;
      g.add(bague);
    });
    const encre = objet(new THREE.CircleGeometry(0.06, 16), matLisse(0x05070c, { roughness: 0.05 }), 0, 0.27, 0);
    encre.rotation.x = -Math.PI / 2;
    g.add(encre);
    // Plume : tige effilée + barbes (forme découpée, courbée en gouttière)
    const plume = new THREE.Group();
    plume.add(objet(new THREE.CylinderGeometry(0.004, 0.012, 1.0, 6), matLisse(0xe0d6bd), 0, 0.5, 0));
    const forme = new THREE.Shape();
    forme.moveTo(0, 0.25);
    forme.bezierCurveTo(0.09, 0.4, 0.11, 0.75, 0.02, 1.02);
    forme.lineTo(0, 1.0);
    forme.bezierCurveTo(-0.06, 0.8, -0.07, 0.45, 0, 0.25);
    const geoBarbes = new THREE.ShapeGeometry(forme, 16);
    const p = geoBarbes.attributes.position;
    for (let i = 0; i < p.count; i++) p.setZ(i, -Math.abs(p.getX(i)) * 0.6);
    geoBarbes.computeVertexNormals();
    plume.add(objet(geoBarbes, matLisse(0xf6f2e8, { side: THREE.DoubleSide, roughness: 0.8 })));
    plume.position.y = 0.18;
    plume.rotation.set(0.12, 0.4, -0.42);
    g.add(plume);
    return g;
  }

  // Sablier : deux plateaux de chêne tourné à moulures, trois colonnettes, bagues de laiton, double ampoule de verre,
  // un peu de sable renversé sur le plateau. Le sable s'écoule du haut vers le bas en 60 s pile ; le sablier se soulève
  // alors, se retourne en l'air (sans toucher la table) et se repose, puis tout recommence.
  // L'objet est symétrique haut/bas (colonnettes à 0°, 120°, 240° : symétriques aussi autour de l'axe du retournement) :
  // en fin de retournement, on remet sa rotation à zéro et on échange les deux ampoules sans que rien ne bouge à l'écran.
  const SABLIER = { duree: 60, levee: 0.45, rotation: 1.1, pose: 0.45, hauteur: 0.24 };

  function sablier() {
    const g = new THREE.Group();
    const pivot = new THREE.Group();   // centre du sablier : c'est lui qui se lève et se retourne
    pivot.position.y = 0.5;
    pivot.userData.vivant = true;
    g.add(pivot);
    const corps = new THREE.Group();
    corps.position.y = -0.5;
    pivot.add(corps);

    const grain = texBois(256, 256, '#5a3416', 11);
    grain.repeat.set(1.5, 1.5);
    const bois = new THREE.MeshStandardMaterial({ map: grain, roughness: 0.55 });
    const laiton = laitonDecor();
    // Plateau : disque épais, gorge, bandeau, chanfrein
    const plateau = [[0, 0], [0.32, 0], [0.345, 0.01], [0.35, 0.035], [0.33, 0.045], [0.33, 0.06], [0.355, 0.07], [0.35, 0.095], [0.3, 0.105],
      [0.27, 0.11], [0.24, 0.125], [0.2, 0.13], [0, 0.13]];
    corps.add(objet(tour(plateau, 32), bois));
    const haut = objet(tour(plateau, 32), bois, 0, 1.0, 0);
    haut.rotation.x = Math.PI;
    corps.add(haut);
    for (const y of [0.07, 0.93]) {      // bague de laiton contre chaque plateau
      const b = objet(new THREE.TorusGeometry(0.335, 0.01, 6, 36), laiton, 0, y, 0);
      b.rotation.x = Math.PI / 2;
      corps.add(b);
    }
    // Colonnettes tournées, symétriques, enfoncées autant dans chaque plateau (de 0.07 à 0.93)
    const colonne = tour([[0, 0], [0.03, 0], [0.04, 0.03], [0.026, 0.07], [0.03, 0.12], [0.05, 0.16], [0.03, 0.22], [0.027, 0.3], [0.036, 0.36], [0.045, 0.43],
      [0.036, 0.5], [0.027, 0.56], [0.03, 0.64], [0.05, 0.7], [0.03, 0.74], [0.026, 0.79], [0.04, 0.83], [0.03, 0.86], [0, 0.86]], 12);
    for (let i = 0; i < 3; i++) {
      const a = (i / 3) * Math.PI * 2;
      corps.add(objet(colonne, bois, Math.cos(a) * 0.255, 0.07, Math.sin(a) * 0.255));
    }
    // Verre : deux ampoules, goulot étroit à mi-hauteur (0.5), bords roulés
    const verre = new THREE.MeshStandardMaterial({ color: 0xdff0f3, transparent: true, opacity: 0.3, roughness: 0.04, metalness: 0.1, depthWrite: false, side: THREE.DoubleSide });
    const pro = [[0.05, 0.13], [0.12, 0.14], [0.17, 0.2], [0.195, 0.3], [0.19, 0.4], [0.15, 0.5], [0.09, 0.6], [0.04, 0.66], [0.028, 0.7], [0.04, 0.74],
      [0.09, 0.8], [0.15, 0.9], [0.19, 1.0], [0.195, 1.1], [0.17, 1.2], [0.12, 1.26], [0.05, 1.27]];
    const k = 0.74 / (1.27 - 0.13);
    const profil = pro.map(([r, y]) => [r, 0.13 + (y - 0.13) * k]);
    const verreMesh = objet(tour(profil, 28), verre);
    verreMesh.renderOrder = 2;
    corps.add(verreMesh);
    const rebord = (y) => { const t = objet(new THREE.TorusGeometry(0.052, 0.012, 6, 20), verre, 0, y, 0); t.rotation.x = Math.PI / 2; corps.add(t); };
    rebord(0.14); rebord(0.86);

    // Rayon intérieur de l'ampoule du bas à la hauteur y (de 0.14 au goulot, 0.5).
    const bas = profil.filter(([, y]) => y <= 0.5 + 1e-6);
    const rayon = (y) => {
      for (let i = 1; i < bas.length; i++) {
        const [r0, y0] = bas[i - 1], [r1, y1] = bas[i];
        if (y <= y1) return Math.max(0, (r0 + (r1 - r0) * (y - y0) / (y1 - y0)) * 0.9 - 0.006);
      }
      return bas[bas.length - 1][0] * 0.9 - 0.006;
    };
    // Volume cumulé depuis le fond, pour garder la même quantité de sable quelle que soit sa forme.
    const FOND = 0.15, GOULOT = 0.5, NV = 240;
    const cumul = [0];
    for (let i = 1; i <= NV; i++) {
      const y = FOND + ((GOULOT - FOND) * (i - 0.5)) / NV;
      cumul.push(cumul[i - 1] + Math.PI * rayon(y) ** 2 * ((GOULOT - FOND) / NV));
    }
    const vol = (y) => {
      const t = clamp((y - FOND) / (GOULOT - FOND), 0, 1) * NV;
      const i = Math.min(NV - 1, Math.floor(t));
      return cumul[i] + (cumul[i + 1] - cumul[i]) * (t - i);
    };
    const hauteurPour = (v) => {
      if (v <= 0) return FOND;
      let lo = FOND, hi = GOULOT;
      for (let i = 0; i < 30; i++) { const m = (lo + hi) / 2; if (vol(m) < v) lo = m; else hi = m; }
      return (lo + hi) / 2;
    };
    const V = vol(GOULOT) * 0.6;                     // quantité de sable
    const PLEIN_BAS = hauteurPour(V);                // niveau du tas quand tout est en bas

    // Sable d'une ampoule, dans le repère de l'ampoule du bas : tranche de y0 à y1, chaque face bombée vers +y de c0 / c1
    // (tas en cône dessus, cratère qui se creuse vers le goulot). L'ampoule du haut utilise le même repère, en miroir.
    const NP = 16;
    const sableMat = new THREE.MeshStandardMaterial({ color: 0xdcb261, roughness: 1, flatShading: true, side: THREE.DoubleSide });
    const masse = (miroir) => {
      const geo = tour(Array.from({ length: NP }, (_, i) => [0.01, FOND + i * 0.01]), 18);
      geo.attributes.position.setUsage(THREE.DynamicDrawUsage);
      const m = objet(geo, sableMat);
      if (miroir) { m.scale.y = -1; m.position.y = 1; }
      corps.add(m);
      return m;
    };
    const sableBas = masse(false);
    const sableHaut = masse(true);
    const pts = Array.from({ length: NP }, () => [0, 0]);
    const segs = 18;
    function formeSable(m, y0, c0, y1, c1) {
      m.visible = y1 - y0 > 0.004;
      if (!m.visible) return;
      pts[0] = [0, y0 + c0];
      for (let i = 1; i < NP - 1; i++) {
        const y = y0 + ((y1 - y0) * (i - 1)) / (NP - 3);
        pts[i] = [rayon(y), y];
      }
      pts[NP - 1] = [0, Math.min(GOULOT, y1 + c1)];
      const p = m.geometry.attributes.position;
      let n = 0;
      for (let s = 0; s <= segs; s++) {
        const a = (s / segs) * Math.PI * 2;
        const sin = Math.sin(a), cos = Math.cos(a);
        for (let i = 0; i < NP; i++) {
          const [r, y] = pts[i];
          p.setXYZ(n++, r * sin, y, r * cos);
        }
      }
      p.needsUpdate = true;
      m.geometry.computeBoundingSphere();
    }
    // Tas en bas : du fond jusqu'au niveau de volume v, cône dessus.
    const tas = (v) => {
      const y1 = hauteurPour(v);
      return [FOND, 0, y1, Math.min(0.07, (y1 - FOND) * 0.9, GOULOT - 0.02 - y1)];
    };
    // Réserve en haut (repère miroir) : du niveau jusqu'au goulot, cratère vers le goulot.
    const reserve = (v) => {
      const y0 = hauteurPour(vol(GOULOT) - v);
      return [y0, Math.min(0.05, (GOULOT - y0) * 0.6), GOULOT, 0];
    };

    // Filet de sable : du goulot au sommet du tas (repère du corps, ampoule du bas).
    const filet = objet(new THREE.CylinderGeometry(0.005, 0.005, 1, 5), sableMat);
    filet.castShadow = false;
    corps.add(filet);
    const placerFilet = (haut, bas) => {
      filet.visible = haut - bas > 0.003;
      filet.scale.y = Math.max(0.001, haut - bas);
      filet.position.y = (haut + bas) / 2;
    };

    // Grains renversés sur la table (hors du pivot : ils restent posés quand le sablier se lève)
    for (let i = 0; i < 9; i++) {
      const a = i * 2.4, r = 0.4 + (i % 3) * 0.04;
      g.add(objet(new THREE.IcosahedronGeometry(0.01 + (i % 2) * 0.005, 0), sableMat, Math.cos(a) * r, 0.01, Math.sin(a) * r));
    }

    const lisse = (t) => t * t * (3 - 2 * t);
    const S = SABLIER;
    const cycle = S.duree + S.levee + S.rotation + S.pose;
    const CHUTE = 0.18; // temps de chute du sable du goulot au tas
    let debut = null; // le premier cycle part d'un sablier plein, quel que soit le moment du chargement
    anims.push((t) => {
      if (debut === null) debut = t;
      const c = (t - debut) % cycle;
      if (c < S.duree) {
        // Écoulement : quantité en haut décroît linéairement de V à 0 en S.duree secondes.
        const f = 1 - c / S.duree;
        pivot.position.y = 0.5;
        pivot.rotation.x = 0;
        formeSable(sableHaut, ...reserve(f * V));
        const [y0, , y1, c1] = tas((1 - f) * V);
        formeSable(sableBas, y0, 0, y1, c1);
        const sommet = sableBas.visible ? y1 + c1 : FOND;
        // Le premier grain met un instant à tomber
        placerFilet(GOULOT, Math.max(sommet, GOULOT - (c / CHUTE) * (GOULOT - sommet)));
        return;
      }
      let d = c - S.duree;
      sableHaut.visible = false;
      // Les derniers grains finissent leur chute pendant que le sablier commence à se lever.
      const sommet = PLEIN_BAS + tas(V)[3];
      placerFilet(Math.max(sommet, GOULOT - (d / CHUTE) * (GOULOT - sommet)), sommet);
      if (d < S.levee) {
        pivot.position.y = 0.5 + S.hauteur * lisse(d / S.levee);
        pivot.rotation.x = 0;
        formeSable(sableBas, ...tas(V));
        return;
      }
      d -= S.levee;
      filet.visible = false;
      if (d < S.rotation) {
        const u = d / S.rotation;
        pivot.position.y = 0.5 + S.hauteur;
        pivot.rotation.x = Math.PI * lisse(u);
        // Passé l'horizontale, le sable glisse vers le goulot (volume constant).
        const m = lisse(clamp((u - 0.4) / 0.55, 0, 1));
        const [, , , cTas] = tas(V);
        const [yR, cR] = reserve(V);
        const y0 = FOND + (yR - FOND) * m;
        const y1 = m >= 1 ? GOULOT : hauteurPour(vol(y0) + V);
        formeSable(sableBas, y0, cR * m, y1, cTas * (1 - m));
        return;
      }
      d -= S.rotation;
      pivot.rotation.x = Math.PI;
      pivot.position.y = 0.5 + S.hauteur * (1 - lisse(Math.min(1, d / S.pose)));
      formeSable(sableBas, ...reserve(V));
    });
    return g;
  }

  // ---------- Rouleaux de parchemin ----------
  // Parchemin vieilli dessiné au canvas (taches, fibres, bords brunis), spirale du papier enroulé aux extrémités,
  // baguettes de bois tourné, ruban noué et sceau de cire. Le second rouleau est en partie déroulé : la feuille sort
  // du dessous du rouleau, s'étale sur la table, porte une écriture enluminée et se recourbe un peu au bout.

  function peindreParchemin(ctx, l, h, alea, bordure = true) {
    ctx.fillStyle = '#e7d3a1';
    ctx.fillRect(0, 0, l, h);
    for (let i = 0; i < 60; i++) {       // taches et nuances
      const x = alea() * l, y = alea() * h, r = 10 + alea() * 60;
      const g = ctx.createRadialGradient(x, y, 0, x, y, r);
      const sombre = alea() < 0.6;
      g.addColorStop(0, sombre ? `rgba(150,110,50,${0.05 + alea() * 0.1})` : `rgba(255,245,215,${0.08 + alea() * 0.1})`);
      g.addColorStop(1, 'rgba(150,110,50,0)');
      ctx.fillStyle = g;
      ctx.fillRect(x - r, y - r, 2 * r, 2 * r);
    }
    ctx.lineWidth = 1;
    for (let i = 0; i < 500; i++) {      // fibres
      const x = alea() * l, y = alea() * h, a = alea() * Math.PI, lg = 3 + alea() * 9;
      ctx.strokeStyle = `rgba(${alea() < 0.5 ? '120,85,40' : '255,248,225'},${0.06 + alea() * 0.08})`;
      ctx.beginPath(); ctx.moveTo(x, y); ctx.lineTo(x + Math.cos(a) * lg, y + Math.sin(a) * lg); ctx.stroke();
    }
    if (bordure) {                       // bords brunis
      const e = Math.min(l, h) * 0.14;
      [[0, 0, l, e, 0, 0, 0, e], [0, h - e, l, e, 0, h, 0, h - e], [0, 0, e, h, 0, 0, e, 0], [l - e, 0, e, h, l, 0, l - e, 0]].forEach(([x, y, w, hh, x0, y0, x1, y1]) => {
        const g = ctx.createLinearGradient(x0, y0, x1, y1);
        g.addColorStop(0, 'rgba(110,70,25,.45)');
        g.addColorStop(1, 'rgba(110,70,25,0)');
        ctx.fillStyle = g;
        ctx.fillRect(x, y, w, hh);
      });
    }
  }

  // Corps d'un rouleau : u fait le tour, v suit la longueur (bords brunis aux deux bouts, bord de la dernière feuille).
  function texRouleauParchemin() {
    const [cv, ctx] = toile(256, 512);
    peindreParchemin(ctx, 256, 512, generateur(71), false);
    const brun = (y0, y1) => {
      const g = ctx.createLinearGradient(0, y0, 0, y1);
      g.addColorStop(0, 'rgba(105,65,20,.55)');
      g.addColorStop(1, 'rgba(105,65,20,0)');
      ctx.fillStyle = g;
      ctx.fillRect(0, Math.min(y0, y1), 256, Math.abs(y1 - y0));
    };
    brun(0, 46); brun(512, 466);
    // Bord de la feuille extérieure : fine ombre le long du rouleau
    const g = ctx.createLinearGradient(0, 0, 14, 0);
    g.addColorStop(0, 'rgba(70,45,15,.55)');
    g.addColorStop(1, 'rgba(70,45,15,0)');
    ctx.fillStyle = g;
    ctx.fillRect(0, 0, 14, 512);
    const t = texture(cv);
    t.wrapS = THREE.RepeatWrapping;
    return t;
  }

  // Feuille déroulée : bords légèrement déchiquetés (transparence), titre rouge à lettrine dorée, lignes d'écriture
  // et une petite carte avec sa rose des vents.
  function texFeuille() {
    const L = 512, H = 400;
    const [cv, ctx] = toile(L, H);
    const alea = generateur(29);
    peindreParchemin(ctx, L, H, alea);
    // Bords déchiquetés : on efface un liseré irrégulier sur les côtés et le bout (pas du côté du rouleau, en haut)
    ctx.globalCompositeOperation = 'destination-out';
    ctx.beginPath();
    ctx.moveTo(0, 0);
    for (let y = 0; y <= H; y += 6) ctx.lineTo(1 + alea() * 4, y);
    for (let x = 0; x <= L; x += 6) ctx.lineTo(x, H - 1 - alea() * 6);
    for (let y = H; y >= 0; y -= 6) ctx.lineTo(L - 1 - alea() * 4, y);
    ctx.lineTo(L, 0); ctx.lineTo(L + 10, -10); ctx.lineTo(L + 10, H + 10); ctx.lineTo(-10, H + 10); ctx.lineTo(-10, -10);
    ctx.closePath();
    ctx.fill('evenodd');
    ctx.globalCompositeOperation = 'source-over';

    const encre = '#3b2414';
    // Lettrine dorée encadrée
    ctx.fillStyle = '#8c1d18';
    ctx.fillRect(44, 54, 54, 54);
    ctx.strokeStyle = '#d9b25a'; ctx.lineWidth = 3; ctx.strokeRect(47, 57, 48, 48);
    ctx.fillStyle = '#f2cf72';
    ctx.font = `bold 46px ${SERIF}`;
    ctx.textAlign = 'center'; ctx.textBaseline = 'middle';
    ctx.fillText('C', 71, 83);
    // Titre
    ctx.textAlign = 'left'; ctx.textBaseline = 'alphabetic';
    ctx.fillStyle = '#8c1d18';
    ctx.font = `italic bold 30px ${SERIF}`;
    ctx.fillText('hronique des Cités', 108, 92);
    // Lignes d'écriture
    ctx.fillStyle = encre;
    ctx.font = `italic 17px ${SERIF}`;
    const lignes = [
      'En l’an de grâce, deux cités se disputèrent',
      'le marché, les monuments et la gloire.',
      'Qui bâtit le plus haut, qui commerce le mieux,',
      'qui découvre les secrets des sages…',
      'Ainsi commença la longue rivalité.',
    ];
    lignes.forEach((t, i) => ctx.fillText(t, 44, 140 + i * 26, 270));
    // Petite carte à droite : côte, rivière, deux cités et rose des vents
    ctx.save();
    ctx.translate(340, 120);
    ctx.strokeStyle = encre; ctx.lineWidth = 1.6;
    ctx.strokeRect(0, 0, 130, 150);
    ctx.beginPath();
    ctx.moveTo(8, 30); ctx.bezierCurveTo(40, 10, 70, 60, 120, 40);
    ctx.moveTo(30, 145); ctx.bezierCurveTo(45, 110, 80, 100, 70, 60);
    ctx.stroke();
    ctx.fillStyle = 'rgba(60,110,150,.35)';
    ctx.beginPath(); ctx.moveTo(0, 0); ctx.lineTo(130, 0); ctx.lineTo(120, 40); ctx.bezierCurveTo(70, 60, 40, 10, 8, 30); ctx.lineTo(0, 30); ctx.fill();
    const cite = (x, y, c) => {
      ctx.fillStyle = c;
      ctx.fillRect(x - 6, y - 4, 12, 8);
      ctx.beginPath(); ctx.moveTo(x - 7, y - 4); ctx.lineTo(x, y - 11); ctx.lineTo(x + 7, y - 4); ctx.fill();
    };
    cite(40, 90, '#2f5f9a');
    cite(100, 120, '#9a2f2f');
    ctx.save();
    ctx.translate(104, 76);
    ctx.fillStyle = encre;
    for (let i = 0; i < 4; i++) {
      ctx.rotate(Math.PI / 2);
      ctx.beginPath(); ctx.moveTo(0, -14); ctx.lineTo(3, 0); ctx.lineTo(-3, 0); ctx.fill();
    }
    ctx.restore();
    ctx.restore();
    // Signature et petit cachet rouge
    ctx.font = `italic 16px ${SERIF}`;
    ctx.fillStyle = encre;
    ctx.fillText('Le scribe du roi', 300, 320);
    ctx.fillStyle = 'rgba(140,25,20,.85)';
    ctx.beginPath(); ctx.arc(440, 330, 18, 0, Math.PI * 2); ctx.fill();
    ctx.strokeStyle = 'rgba(255,200,170,.35)'; ctx.lineWidth = 2;
    ctx.beginPath(); ctx.arc(440, 330, 11, 0, Math.PI * 2); ctx.stroke();
    return texture(cv);
  }

  // Spirale du papier enroulé, vue au bout du rouleau (dans le plan YZ).
  function geoSpirale(r0, r1, tours, ep) {
    const n = Math.round(tours * 40);
    const pos = [];
    const idx = [];
    for (let i = 0; i <= n; i++) {
      const a = (i / n) * tours * Math.PI * 2;
      const r = r0 + ((r1 - r0) * i) / n;
      const ca = Math.cos(a), sa = Math.sin(a);
      pos.push(0, ca * r, sa * r, 0, ca * (r - ep), sa * (r - ep));
      if (i) idx.push(2 * i - 2, 2 * i - 1, 2 * i, 2 * i - 1, 2 * i + 1, 2 * i);
    }
    const geo = new THREE.BufferGeometry();
    geo.setAttribute('position', new THREE.Float32BufferAttribute(pos, 3));
    geo.setIndex(idx);
    geo.computeVertexNormals();
    return geo;
  }

  // Bande plate suivant une ligne brisée (points [x, y, z]), de largeur l le long de x : rubans.
  function geoBande(points, l) {
    const pos = [];
    const idx = [];
    points.forEach(([x, y, z], i) => {
      pos.push(x - l / 2, y, z, x + l / 2, y, z);
      if (i) idx.push(2 * i - 2, 2 * i - 1, 2 * i, 2 * i - 1, 2 * i + 1, 2 * i);
    });
    const geo = new THREE.BufferGeometry();
    geo.setAttribute('position', new THREE.Float32BufferAttribute(pos, 3));
    geo.setIndex(idx);
    geo.computeVertexNormals();
    return geo;
  }

  function rouleaux() {
    const racine = new THREE.Group();
    const g = new THREE.Group();
    // Posés sur le tapis, qui est surélevé et tiré vers la caméra en profondeur (polygonOffset) : on les monte franchement
    // au-dessus, et ce qui est à plat (feuille, pans du ruban) est tiré vers la caméra plus fort que le tapis.
    g.position.y = 0.012;
    racine.add(g);
    const texCorps = texRouleauParchemin();
    const bois = matLisse(0x4a2a12, { roughness: 0.38 });
    const tranche = matLisse(0xcfb47c, { roughness: 0.9, side: THREE.DoubleSide });
    const creux = matLisse(0x4a3418, { roughness: 1 });
    const AU_DESSUS = { polygonOffset: true, polygonOffsetFactor: -4, polygonOffsetUnits: -4 };
    const rouge = matLisse(0x9e2a24, { roughness: 0.55, side: THREE.DoubleSide, ...AU_DESSUS });
    const cire = matLisse(0x8e1712, { roughness: 0.28, metalness: 0.05 });
    const pommeau = tour([[0, 0], [0.026, 0], [0.034, 0.012], [0.024, 0.028], [0.022, 0.04], [0.04, 0.06], [0.046, 0.08], [0.036, 0.1], [0.014, 0.112], [0, 0.116]], 12);

    // Rouleau couché le long de x, posé sur la table (y = rayon). tour : nombre de tours de spirale visibles.
    const unRouleau = (l, r, teinte, tours = 5) => {
      const ro = new THREE.Group();
      const mat = new THREE.MeshStandardMaterial({ map: texCorps, color: teinte, roughness: 0.85 });
      const corps = objet(new THREE.CylinderGeometry(r, r, l, 28, 1, true), mat);
      corps.rotation.z = Math.PI / 2;
      ro.add(corps);
      const spirale = geoSpirale(r * 0.3, r * 0.99, tours, (r * 0.7) / tours * 0.45);
      const fond = new THREE.CircleGeometry(r * 0.995, 24);
      for (const sx of [-1, 1]) {
        const s = objet(spirale, tranche, sx * (l / 2 + 0.002), 0, 0);
        if (sx < 0) s.rotation.y = Math.PI;
        ro.add(s);
        const f = objet(fond, creux, sx * (l / 2 - 0.004), 0, 0);
        f.rotation.y = sx * Math.PI / 2;
        ro.add(f);
        // Baguette qui dépasse, terminée par un pommeau tourné
        const p = objet(pommeau, bois, sx * (l / 2 + 0.02), 0, 0);
        p.rotation.z = -sx * Math.PI / 2;
        ro.add(p);
      }
      const baguette = objet(new THREE.CylinderGeometry(r * 0.26, r * 0.26, l + 0.05, 10), bois);
      baguette.rotation.z = Math.PI / 2;
      ro.add(baguette);
      ro.position.y = r;
      return ro;
    };

    // Rouleau fermé, à l'arrière : ruban rouge, nœud dessus, pans qui retombent derrière, sceau de cire devant.
    const R = 0.105;
    const a = unRouleau(1.3, R, 0xffffff, 6);
    a.position.z = -0.2;
    const bandeau = objet(new THREE.CylinderGeometry(R + 0.004, R + 0.004, 0.05, 28, 1, true), rouge, 0.18, 0, 0);
    bandeau.rotation.z = Math.PI / 2;
    a.add(bandeau);
    const noeud = objet(new THREE.SphereGeometry(0.024, 10, 8), rouge, 0.18, R + 0.012, -0.01);
    noeud.scale.set(1.3, 0.75, 1);
    a.add(noeud);
    for (const s of [-1, 1]) {
      const boucle = objet(new THREE.TorusGeometry(0.028, 0.008, 6, 14), rouge, 0.18 + s * 0.035, R + 0.016, -0.01);
      boucle.scale.set(1.2, 0.6, 1);
      boucle.rotation.set(Math.PI / 2 - 0.25, 0, s * 0.35);
      a.add(boucle);
      // Pan : part du nœud, suit le dos du rouleau puis s'étale sur la table (repère du rouleau : table à y = −R)
      const pts = [];
      for (let i = 0; i <= 8; i++) {
        const ang = Math.PI / 2 + (i / 8) * Math.PI / 2 * 0.95;
        pts.push([0.18 + s * (0.01 + i * 0.004), Math.sin(ang) * (R + 0.006), Math.cos(ang) * (R + 0.006)]);
      }
      const [px, , pz] = pts[pts.length - 1];
      for (let i = 1; i <= 4; i++) pts.push([px + s * i * 0.012, -R + 0.003, pz - i * 0.04]);
      a.add(objet(geoBande(pts, 0.032), rouge));
    }
    // Sceau : galette de cire au bord irrégulier, empreinte en relief, posée sur le devant du rouleau
    const geoSceau = tour([[0, 0], [0.05, 0], [0.056, 0.006], [0.054, 0.013], [0.044, 0.017], [0.034, 0.016], [0.03, 0.02], [0, 0.021]], 22);
    const ps = geoSceau.attributes.position;
    for (let i = 0; i < ps.count; i++) {
      const x = ps.getX(i), z = ps.getZ(i);
      const f = 1 + 0.08 * Math.sin(Math.atan2(z, x) * 5 + 1) * Math.min(1, Math.hypot(x, z) / 0.05);
      ps.setX(i, x * f); ps.setZ(i, z * f);
    }
    geoSceau.computeVertexNormals();
    const sceau = new THREE.Group();
    sceau.add(objet(geoSceau, cire));
    const empreinte = objet(new THREE.TorusGeometry(0.018, 0.003, 4, 16), cire, 0, 0.021, 0);
    empreinte.rotation.x = Math.PI / 2;
    sceau.add(empreinte);
    sceau.add(objet(new THREE.CylinderGeometry(0.006, 0.006, 0.006, 6), cire, 0, 0.023, 0));
    const angSceau = 0.55; // depuis le haut, vers l'avant
    sceau.position.set(-0.25, Math.cos(angSceau) * (R - 0.002), Math.sin(angSceau) * (R - 0.002));
    sceau.rotation.x = angSceau;
    a.add(sceau);
    g.add(a);

    // Rouleau en partie déroulé, devant : la feuille sort du dessous et s'étale vers l'avant (+z).
    const r = 0.08, largeur = 0.92, long = 0.62, boucleFin = 0.06;
    const b = unRouleau(largeur, r, 0xf1e6cc, 4);
    b.position.z = 0.16;
    g.add(b);
    const geoF = new THREE.PlaneGeometry(largeur, long, 1, 36);
    const pf = geoF.attributes.position;
    const droit = long - boucleFin * 2.2;
    for (let i = 0; i < pf.count; i++) {
      const sLong = long / 2 - pf.getY(i);        // 0 sous le rouleau, long au bout
      let y = 0.002, z = sLong;
      if (sLong > droit) {                        // le bout se recourbe vers le haut
        const phi = (sLong - droit) / boucleFin;
        z = droit + Math.sin(phi) * boucleFin;
        y = 0.002 + (1 - Math.cos(phi)) * boucleFin;
      } else if (sLong > r * 1.2) {               // légère ondulation, jamais sous la table
        y += 0.004 * (1 - Math.cos(((sLong - r * 1.2) / (droit - r * 1.2)) * Math.PI * 2)) * 0.5;
      }
      pf.setXYZ(i, pf.getX(i), y, z);
    }
    geoF.computeVertexNormals();
    const feuille = objet(geoF, new THREE.MeshStandardMaterial({ map: texFeuille(), roughness: 0.9, side: THREE.DoubleSide, alphaTest: 0.5, ...AU_DESSUS }), 0, 0, 0.16);
    feuille.castShadow = true;
    g.add(feuille);
    return racine;
  }

  // Bourse en cuir froncée, cordon noué, quelques pièces échappées.
  function bourse() {
    const g = new THREE.Group();
    const cuir = matLisse(0x7a4526, { roughness: 0.75 });
    const geo = tour([[0, 0], [0.22, 0.01], [0.31, 0.1], [0.32, 0.2], [0.27, 0.32], [0.14, 0.41], [0.09, 0.44], [0.12, 0.48], [0.17, 0.55], [0.12, 0.57], [0.05, 0.53], [0, 0.52]], 28);
    const p = geo.attributes.position;
    for (let i = 0; i < p.count; i++) {
      const x = p.getX(i), y = p.getY(i), z = p.getZ(i);
      const f = 1 + (y > 0.42 ? 0.16 : 0.05 * Math.sin((Math.PI * y) / 0.42)) * Math.sin(Math.atan2(z, x) * 9);
      p.setX(i, x * f);
      p.setZ(i, z * f);
    }
    geo.computeVertexNormals();
    const sac = objet(geo, cuir);
    sac.rotation.z = 0.12;
    g.add(sac);
    const cordon = matLisse(0xc9a24c, { roughness: 0.6 });
    const lien = objet(new THREE.TorusGeometry(0.1, 0.018, 8, 20), cordon, 0.05, 0.445, 0);
    lien.rotation.x = Math.PI / 2;
    g.add(lien);
    const bout = objet(new THREE.CylinderGeometry(0.012, 0.012, 0.3, 6), cordon, 0.2, 0.32, 0.05);
    bout.rotation.z = 0.7;
    g.add(bout);
    const or = matLisse(0xf2c24e, { metalness: 0.5, roughness: 0.3, emissive: 0x4a3000, emissiveIntensity: 0.35 });
    [[0.45, 0.2, 0, 0], [0.55, -0.12, 0.4, 0.1], [0.36, 0.38, 0.3, 0], [0.48, 0.05, 1.2, 0.03]].forEach(([x, z, r, dy]) => {
      const piece = objet(new THREE.CylinderGeometry(0.1, 0.1, 0.022, 24), or, x, 0.012 + dy, z);
      piece.rotation.set(dy * 4, r, 0);
      g.add(piece);
    });
    return g;
  }

  function construireDecor() {
    const yTable = -0.4;

    // Grande table de chêne dans une salle de château, et tapis sous le plateau
    const debutTable = scene.children.length;
    construireTable(yTable);
    tableDecor = scene.children.slice(debutTable);
    // Tout ce qui est ajouté à partir d'ici, sauf la nappe, est du décor : le mode léger le cache.
    const debutDecor = scene.children.length;
    construireSalle();
    // Tapis légèrement surélevé et décalé en profondeur : plus de scintillement avec le bois de la table.
    const nappe = new THREE.Mesh(new THREE.PlaneGeometry(14.6, 16.4), new THREE.MeshStandardMaterial({
      map: texNappe(), roughness: 1, transparent: true, alphaTest: 0.5, polygonOffset: true, polygonOffsetFactor: -2, polygonOffsetUnits: -2,
    }));
    nappe.rotation.x = -Math.PI / 2;
    nappe.position.y = yTable + 0.01;
    nappe.receiveShadow = true;
    scene.add(nappe);

    // Les objets sont dessinés à l'échelle d'un objet d'une unité : on les grossit pour la salle (épées de 8 à 12).
    const poser = (o, x, z, r = 0, s = 2.1) => {
      o.position.set(x, yTable, z);
      o.rotation.y = r;
      o.scale.setScalar(s);
      scene.add(o);
    };
    poser(bougie(0.9), 7.2, -4.9);
    poser(bougie(0.75), -7.3, 4.7, 1.2);
    // Les objets immobiles sont fondus en quelques maillages : bien moins d'appels de dessin.
    const fige = (o) => { Modeles.fusionner(o); return o; };
    poser(fige(livres()), -7.6, -4.3, 0.35);
    poser(fige(encrier()), 7.1, 3.7, -0.4);
    poser(sablier(), -7.0, 0.4, 0); // retourné autour de x : il balaie seulement vers l'avant et l'arrière
    poser(fige(rouleaux()), 7.3, -0.4, 0.15);
    poser(fige(bourse()), -6.7, 7.4, 0.6);
    poser(fige(gobelet()), 5.2, 7.7, 0.5);

    // Épée oubliée à plat dans un coin du plateau, lame vers le centre, un peu de travers
    const lame = fige(epee(8));
    lame.rotation.set(-Math.PI / 2, 0, 0);
    const epeeCoin = new THREE.Group();
    epeeCoin.add(lame);
    lame.position.y = 0.16;   // garde et pommeau (les plus épais) posés sur le bois
    epeeCoin.scale.setScalar(0.8);
    epeeCoin.position.set(-11, yTable, -8.1);
    epeeCoin.rotation.y = -Math.PI / 2 + 0.08;
    scene.add(epeeCoin);

    // Petite épée plantée dans le bois près du coin opposé : la même épée, en réduction, pointe enfoncée d'un bon
    // tiers, garde penchée. Hauteur de la garde : les deux tiers de la lame (8 × 0,55), redressés par l'inclinaison.
    const poignard = fige(epee(8));
    poignard.scale.setScalar(0.55);
    poignard.rotation.set(Math.PI - 0.3, 0.5, 0.25);
    poignard.position.set(10.2, yTable + 0.62 * 8.15 * 0.55 * Math.cos(0.3) * Math.cos(0.25), 6.4);
    scene.add(poignard);
    leger.decor = scene.children.slice(debutDecor).filter((o) => o !== nappe);
  }

  // Gobelet d'étain sur pied : pied évasé, tige à nœud, coupe à bord roulé, bague gravée, un peu de vin, une bosse.
  function gobelet() {
    const g = new THREE.Group();
    const etain = matLisse(0xa7a9b0, { metalness: 0.8, roughness: 0.33 });
    const geo = tour([[0, 0], [0.2, 0], [0.22, 0.015], [0.21, 0.03], [0.12, 0.06], [0.05, 0.1], [0.04, 0.2], [0.065, 0.24], [0.065, 0.28], [0.04, 0.32],
      [0.04, 0.36], [0.12, 0.4], [0.19, 0.5], [0.22, 0.64], [0.23, 0.7], [0.215, 0.7], [0.2, 0.68], [0.17, 0.52], [0.1, 0.43], [0, 0.42]], 24);
    const p = geo.attributes.position;
    for (let i = 0; i < p.count; i++) {      // bosse sur la coupe
      const y = p.getY(i), d = Math.exp(-Math.pow((y - 0.55) / 0.08, 2)) * 0.012 * Math.max(0, p.getX(i) / 0.2);
      p.setX(i, p.getX(i) - d);
    }
    geo.computeVertexNormals();
    g.add(objet(geo, etain));
    const bague = objet(new THREE.TorusGeometry(0.2, 0.009, 6, 28), etain, 0, 0.58, 0);
    bague.rotation.x = Math.PI / 2;
    g.add(bague);
    const vin = objet(new THREE.CircleGeometry(0.19, 20), matLisse(0x4a0f18, { roughness: 0.08 }), 0, 0.6, 0);
    vin.rotation.x = -Math.PI / 2;
    g.add(vin);
    return g;
  }

  // ---------- La salle : table de chêne, dallage, murs de pierre et boiseries, cheminée, fenêtres ----------
  // Tout est dessiné au canvas, comme le reste. Les murs et le plafond ne sont visibles que de l'intérieur :
  // si la caméra recule au-delà (écran en hauteur), ils s'effacent au lieu de masquer la table.

  const TABLE = { l: 24, p: 19, e: 0.6 };
  // Le sol, sous le dessus de la table : 78 cm, la hauteur d'une vraie table (le casque cale ce sol sur le vrai).
  const Y_SOL = -7.8;
  const SALLE = { x: 34, z: 30, h: 40 };
  const H_LAMBRIS = 13;

  const generateur = (graine) => {
    let s = graine;
    return () => ((s = (s * 16807) % 2147483647) - 1) / 2147483646;
  };

  // Plateau de la table : neuf longues planches de chêne, ondes de croissance, nœuds, joints chevillés,
  // usure claire au centre, rayures, ronds de gobelets et gouttes de cire. Une seule image pour toute la table,
  // sans répétition visible.
  function texPlanches() {
    const W = 2048;
    const H = Math.round((W * TABLE.p) / TABLE.l);
    const [cv, ctx] = toile(W, H);
    const alea = generateur(31);
    const N = 9;
    const hp = H / N;
    for (let i = 0; i < N; i++) {
      const y0 = i * hp;
      ctx.save();
      ctx.beginPath(); ctx.rect(0, y0, W, hp); ctx.clip();
      ctx.fillStyle = `hsl(${23 + alea() * 6}, ${40 + alea() * 12}%, ${20 + alea() * 8}%)`;
      ctx.fillRect(0, y0, W, hp);
      // Ondes de croissance : arcs emboîtés étirés le long de la planche
      for (let c = 0; c < 3; c++) {
        const cx = alea() * W, cy = y0 + hp * (0.3 + alea() * 0.4);
        for (let j = 0; j < 9; j++) {
          ctx.strokeStyle = `rgba(30,14,4,${0.06 + alea() * 0.08})`;
          ctx.lineWidth = 1.5 + alea() * 2;
          ctx.beginPath(); ctx.ellipse(cx, cy, 120 + j * 55, 6 + j * 7, 0, 0, Math.PI * 2); ctx.stroke();
        }
      }
      // Veines fines sur toute la longueur
      for (let k = 0; k < 70; k++) {
        const y = y0 + alea() * hp, amp = 1 + alea() * 4, f = 0.002 + alea() * 0.004, ph = alea() * 6;
        ctx.strokeStyle = alea() < 0.7 ? `rgba(25,12,4,${0.05 + alea() * 0.12})` : `rgba(255,210,150,${0.03 + alea() * 0.06})`;
        ctx.lineWidth = 0.5 + alea() * 1.6;
        ctx.beginPath();
        for (let x = 0; x <= W; x += 24) ctx.lineTo(x, y + Math.sin(x * f + ph) * amp);
        ctx.stroke();
      }
      // Nœuds
      for (let k = 0; k < 2; k++) {
        if (alea() < 0.3) continue;
        const x = alea() * W, y = y0 + hp * (0.2 + alea() * 0.6), r = 8 + alea() * 14;
        const g = ctx.createRadialGradient(x, y, 0, x, y, r * 2.4);
        g.addColorStop(0, 'rgba(20,8,2,.85)');
        g.addColorStop(0.45, 'rgba(40,18,6,.35)');
        g.addColorStop(1, 'rgba(40,18,6,0)');
        ctx.fillStyle = g;
        ctx.beginPath(); ctx.ellipse(x, y, r * 2.4, r * 1.6, 0, 0, Math.PI * 2); ctx.fill();
        ctx.strokeStyle = 'rgba(25,10,3,.22)';
        ctx.lineWidth = 1.5;
        for (let j = 1; j < 6; j++) { ctx.beginPath(); ctx.ellipse(x, y, r * (1.2 + j * 0.9), r * (0.8 + j * 0.45), 0, 0, Math.PI * 2); ctx.stroke(); }
      }
      // Planche un peu bombée : bords plus sombres
      const g = ctx.createLinearGradient(0, y0, 0, y0 + hp);
      g.addColorStop(0, 'rgba(0,0,0,.25)');
      g.addColorStop(0.15, 'rgba(0,0,0,0)');
      g.addColorStop(0.85, 'rgba(0,0,0,0)');
      g.addColorStop(1, 'rgba(0,0,0,.3)');
      ctx.fillStyle = g;
      ctx.fillRect(0, y0, W, hp);
      ctx.restore();
    }
    // Patine : le centre, où l'on joue, est plus clair ; les bords plus sombres
    const u = ctx.createRadialGradient(W / 2, H / 2, H * 0.15, W / 2, H / 2, W * 0.62);
    u.addColorStop(0, 'rgba(255,215,160,.10)');
    u.addColorStop(0.6, 'rgba(0,0,0,0)');
    u.addColorStop(1, 'rgba(0,0,0,.35)');
    ctx.fillStyle = u;
    ctx.fillRect(0, 0, W, H);
    // Rayures, ronds de gobelets, gouttes de cire
    for (let i = 0; i < 500; i++) {
      const x = alea() * W, y = alea() * H, a = (alea() - 0.5) * 0.8, l = 10 + alea() * 60;
      ctx.strokeStyle = `rgba(${alea() < 0.6 ? '255,225,180' : '0,0,0'},${0.04 + alea() * 0.08})`;
      ctx.lineWidth = 0.8;
      ctx.beginPath(); ctx.moveTo(x, y); ctx.lineTo(x + Math.cos(a) * l, y + Math.sin(a) * l); ctx.stroke();
    }
    for (let i = 0; i < 6; i++) {
      const x = alea() * W, y = alea() * H, r = 28 + alea() * 16, a = alea() * 6;
      ctx.strokeStyle = `rgba(20,8,2,${0.12 + alea() * 0.12})`;
      ctx.lineWidth = 3 + alea() * 3;
      ctx.beginPath(); ctx.arc(x, y, r, a, a + 4 + alea() * 2); ctx.stroke();
    }
    for (let i = 0; i < 14; i++) {
      ctx.fillStyle = 'rgba(240,225,190,.45)';
      ctx.beginPath(); ctx.ellipse(alea() * W, alea() * H, 3 + alea() * 6, 3 + alea() * 5, alea() * 3, 0, Math.PI * 2); ctx.fill();
    }
    return texture(cv);
  }

  // Appareil de pierres (dallage ou mur) qui se répète sans couture : chaque rangée remplit toute la largeur.
  // Pierres patinées par les siècles, pas délabrées : coins ébréchés, arêtes usées, quelques pierres tachées,
  // piqûres ; sur les murs (coulures), de longues traînées d'humidité à peine visibles.
  function texMaconnerie(graine, rangs, teinte, lum, joint = '#15110d', { coulures = false } = {}) {
    const S = 1024;
    const [cv, ctx] = toile(S, S);
    const alea = generateur(graine);
    ctx.fillStyle = joint;
    ctx.fillRect(0, 0, S, S);
    const hr = S / rangs;
    for (let r = 0; r < rangs; r++) {
      let x = 0;
      while (x < S) {
        let l = hr * (1 + Math.floor(alea() * 3) * 0.5);
        if (S - x - l < hr * 0.6) l = S - x;
        const [x0, y0, w, h] = [x + 4, r * hr + 4, l - 8, hr - 8];
        ctx.fillStyle = `hsl(${teinte + alea() * 8}, ${8 + alea() * 8}%, ${lum + alea() * 9}%)`;
        ctx.beginPath(); ctx.roundRect(x0, y0, w, h, 10); ctx.fill();
        // Relief : arête haute claire, bas sombre
        const g = ctx.createLinearGradient(0, y0, 0, y0 + h);
        g.addColorStop(0, 'rgba(255,240,220,.10)');
        g.addColorStop(0.5, 'rgba(0,0,0,0)');
        g.addColorStop(1, 'rgba(0,0,0,.3)');
        ctx.fillStyle = g;
        ctx.beginPath(); ctx.roundRect(x0, y0, w, h, 10); ctx.fill();
        if (alea() < 0.25) {
          ctx.strokeStyle = 'rgba(0,0,0,.35)';
          ctx.lineWidth = 1.5;
          ctx.beginPath();
          let [cx, cy] = [x0 + alea() * w, y0 + 6];
          ctx.moveTo(cx, cy);
          while (cy < y0 + h - 6) { cx += (alea() - 0.5) * 18; cy += 8 + alea() * 12; ctx.lineTo(cx, cy); }
          ctx.stroke();
        }
        // Pierre plus sombre (suie, humidité) ou plus claire (lavée)
        if (alea() < 0.3) {
          ctx.fillStyle = alea() < 0.6 ? `rgba(20,12,6,${0.1 + alea() * 0.15})` : `rgba(255,240,210,${0.04 + alea() * 0.05})`;
          ctx.beginPath(); ctx.roundRect(x0, y0, w, h, 10); ctx.fill();
        }
        // Coin ébréché : un éclat irrégulier couleur de joint, bordé d'une cassure claire
        if (alea() < 0.35) {
          const [cx, cy] = [alea() < 0.5 ? x0 : x0 + w, alea() < 0.5 ? y0 : y0 + h];
          const [dx, dy] = [cx === x0 ? 1 : -1, cy === y0 ? 1 : -1];
          const t = 10 + alea() * 18;
          ctx.fillStyle = joint;
          ctx.beginPath();
          ctx.moveTo(cx - dx * 3, cy - dy * 3);
          ctx.lineTo(cx + dx * t, cy - dy * 3);
          ctx.lineTo(cx + dx * t * (0.4 + alea() * 0.3), cy + dy * t * (0.3 + alea() * 0.3));
          ctx.lineTo(cx - dx * 3, cy + dy * t * (0.8 + alea() * 0.4));
          ctx.fill();
          ctx.strokeStyle = 'rgba(255,240,215,.12)';
          ctx.lineWidth = 2;
          ctx.stroke();
        }
        // Arêtes usées : petites morsures le long des bords
        ctx.fillStyle = joint;
        for (let k = 0; k < 5; k++) {
          const bord = Math.floor(alea() * 4);
          const u = alea();
          const [bx, by] = [[x0 + u * w, y0], [x0 + u * w, y0 + h], [x0, y0 + u * h], [x0 + w, y0 + u * h]][bord];
          ctx.beginPath(); ctx.ellipse(bx, by, 3 + alea() * 6, 2 + alea() * 4, alea() * 3, 0, Math.PI * 2); ctx.fill();
        }
        // Piqûres
        for (let k = 0; k < 8; k++) {
          ctx.fillStyle = `rgba(0,0,0,${0.15 + alea() * 0.2})`;
          ctx.beginPath(); ctx.arc(x0 + 8 + alea() * (w - 16), y0 + 8 + alea() * (h - 16), 1 + alea() * 2.5, 0, Math.PI * 2); ctx.fill();
        }
        x += l;
      }
    }
    for (let i = 0; i < 60000; i++) {
      ctx.fillStyle = `rgba(${alea() < 0.5 ? '0,0,0' : '255,240,220'},${0.03 + alea() * 0.06})`;
      ctx.fillRect(alea() * S, alea() * S, 2, 2);
    }
    if (coulures) {
      for (let i = 0; i < 9; i++) {
        const x = alea() * S, y = alea() * S * 0.5, l = 20 + alea() * 50, h = 150 + alea() * 350;
        const g = ctx.createLinearGradient(0, y, 0, y + h);
        g.addColorStop(0, 'rgba(15,10,5,.16)');
        g.addColorStop(1, 'rgba(15,10,5,0)');
        ctx.fillStyle = g;
        ctx.beginPath(); ctx.ellipse(x, y + h / 2, l / 2, h / 2, 0, 0, Math.PI * 2); ctx.fill();
      }
    }
    const t = texture(cv);
    t.wrapS = t.wrapT = THREE.RepeatWrapping;
    return t;
  }

  // Lambris de chêne : un panneau à plates-bandes par motif, montants et traverses autour.
  function texLambris() {
    const [cv, ctx] = toile(512, 512);
    peindreBois(ctx, 512, 512, '#3b2415', 19, 1);
    const [m, t] = [44, 50];
    ctx.fillStyle = 'rgba(0,0,0,.25)';
    ctx.fillRect(0, 0, m, 512); ctx.fillRect(512 - m, 0, m, 512);
    ctx.fillRect(0, 0, 512, t); ctx.fillRect(0, 512 - t, 512, t);
    // Panneau en relief : chanfreins clairs en haut à gauche, sombres en bas à droite
    const [x0, y0, x1, y1] = [m + 14, t + 14, 512 - m - 14, 512 - t - 14];
    const chanfrein = (pts, c) => { ctx.fillStyle = c; ctx.beginPath(); pts.forEach(([x, y]) => ctx.lineTo(x, y)); ctx.fill(); };
    const d = 26;
    chanfrein([[x0, y0], [x1, y0], [x1 - d, y0 + d], [x0 + d, y0 + d]], 'rgba(255,220,170,.14)');
    chanfrein([[x0, y0], [x0 + d, y0 + d], [x0 + d, y1 - d], [x0, y1]], 'rgba(255,220,170,.08)');
    chanfrein([[x0, y1], [x0 + d, y1 - d], [x1 - d, y1 - d], [x1, y1]], 'rgba(0,0,0,.35)');
    chanfrein([[x1, y0], [x1, y1], [x1 - d, y1 - d], [x1 - d, y0 + d]], 'rgba(0,0,0,.25)');
    ctx.strokeStyle = 'rgba(0,0,0,.55)';
    ctx.lineWidth = 4;
    ctx.strokeRect(x0, y0, x1 - x0, y1 - y0);
    const tx = texture(cv);
    tx.wrapS = tx.wrapT = THREE.RepeatWrapping;
    return tx;
  }

  // Bannière de laine aux couleurs d'un joueur : bordure d'or, tour crénelée brodée, queue d'aronde.
  function texBanniere(fond) {
    const [cv, ctx] = toile(256, 640);
    ctx.beginPath();
    ctx.moveTo(0, 0); ctx.lineTo(256, 0); ctx.lineTo(256, 640); ctx.lineTo(128, 540); ctx.lineTo(0, 640); ctx.closePath();
    ctx.fillStyle = fond;
    ctx.fill();
    ctx.save();
    ctx.clip();
    for (let x = 0; x < 256; x += 32) {
      const g = ctx.createLinearGradient(x, 0, x + 32, 0);
      g.addColorStop(0, 'rgba(0,0,0,.25)'); g.addColorStop(0.5, 'rgba(255,255,255,.06)'); g.addColorStop(1, 'rgba(0,0,0,.25)');
      ctx.fillStyle = g;
      ctx.fillRect(x, 0, 32, 640);
    }
    ctx.restore();
    ctx.strokeStyle = '#d4a64a';
    ctx.lineWidth = 10;
    ctx.beginPath(); ctx.moveTo(14, 0); ctx.lineTo(14, 610); ctx.lineTo(128, 520); ctx.lineTo(242, 610); ctx.lineTo(242, 0); ctx.stroke();
    // Tour crénelée
    ctx.fillStyle = '#e2b95a';
    ctx.beginPath();
    ctx.moveTo(78, 380); ctx.lineTo(78, 210);
    for (let i = 0; i < 5; i++) { const x = 78 + i * 25; ctx.lineTo(x, 180); ctx.lineTo(x + 12.5, 180); ctx.lineTo(x + 12.5, 210); ctx.lineTo(x + 25, 210); }
    ctx.lineTo(178, 380); ctx.closePath();
    ctx.fill();
    ctx.fillStyle = fond;
    ctx.beginPath(); ctx.moveTo(112, 380); ctx.lineTo(112, 320); ctx.arc(128, 320, 16, Math.PI, 0); ctx.lineTo(144, 380); ctx.fill();
    ctx.fillRect(122, 240, 12, 30);
    ctx.fillStyle = '#e2b95a';
    ctx.fillRect(50, 400, 156, 10);
    return texture(cv);
  }

  // Vitrail de nuit : losanges sertis de plomb, ciel bleu nuit, lune pâle, arc en plein cintre.
  function texVitrail() {
    const [cv, ctx] = toile(256, 512);
    ctx.beginPath();
    ctx.moveTo(0, 512); ctx.lineTo(0, 128); ctx.arc(128, 128, 128, Math.PI, 0); ctx.lineTo(256, 512); ctx.closePath();
    ctx.clip();
    const g = ctx.createLinearGradient(0, 0, 0, 512);
    g.addColorStop(0, '#2c3f6e'); g.addColorStop(1, '#141c33');
    ctx.fillStyle = g;
    ctx.fillRect(0, 0, 256, 512);
    const lune = ctx.createRadialGradient(170, 110, 0, 170, 110, 90);
    lune.addColorStop(0, 'rgba(235,240,255,.95)'); lune.addColorStop(0.2, 'rgba(200,215,255,.5)'); lune.addColorStop(1, 'rgba(120,150,220,0)');
    ctx.fillStyle = lune;
    ctx.fillRect(0, 0, 256, 512);
    const alea = generateur(5);
    for (let i = 0; i < 40; i++) {
      ctx.fillStyle = `rgba(${alea() < 0.5 ? '255,255,255' : '0,0,30'},${0.04 + alea() * 0.08})`;
      ctx.fillRect(alea() * 256, alea() * 512, 30, 40);
    }
    ctx.strokeStyle = '#0c0c10';
    ctx.lineWidth = 4;
    for (let k = -512; k < 768; k += 42) {
      ctx.beginPath(); ctx.moveTo(k, 0); ctx.lineTo(k + 512, 512); ctx.stroke();
      ctx.beginPath(); ctx.moveTo(k + 512, 0); ctx.lineTo(k, 512); ctx.stroke();
    }
    ctx.lineWidth = 10;
    ctx.beginPath(); ctx.moveTo(128, 0); ctx.lineTo(128, 512); ctx.moveTo(0, 300); ctx.lineTo(256, 300); ctx.stroke();
    return texture(cv);
  }

  // Cuir des dos de livres : grain clair (teinté par la couleur de chaque livre), bords assombris.
  let texDosLivre = null;
  function texCuirDos() {
    if (texDosLivre) return texDosLivre;
    const [cv, ctx] = toile(64, 256);
    const alea = generateur(23);
    ctx.fillStyle = '#d8d8d8';
    ctx.fillRect(0, 0, 64, 256);
    for (let i = 0; i < 1500; i++) {
      ctx.fillStyle = `rgba(${alea() < 0.5 ? '0,0,0' : '255,255,255'},${0.04 + alea() * 0.08})`;
      ctx.fillRect(alea() * 64, alea() * 256, 2, 2);
    }
    const g = ctx.createLinearGradient(0, 0, 64, 0);
    g.addColorStop(0, 'rgba(0,0,0,.45)'); g.addColorStop(0.4, 'rgba(255,255,255,.1)'); g.addColorStop(1, 'rgba(0,0,0,.5)');
    ctx.fillStyle = g;
    ctx.fillRect(0, 0, 64, 256);
    texDosLivre = texture(cv);
    return texDosLivre;
  }

  // Bibliothèque en 3D : caisson, tablettes, et livres en instances (un seul appel de dessin pour tous
  // les livres d'un meuble, un autre pour leurs filets dorés). Certains livres dépassent du rayon,
  // d'autres sont poussés au fond, quelques-uns penchent contre leur voisin.
  // Repère local : largeur l en x, hauteur h en y (origine au centre), façade vers +z.
  function bibliotheque(l, h, p, matMeuble, graine) {
    const g = new THREE.Group();
    const alea = generateur(graine);
    const [ep, haut, socle, tab, fond] = [0.4, 0.5, 0.8, 0.25, 0.2];
    const matFond = new THREE.MeshStandardMaterial({ color: 0x1a0f08, roughness: 0.9 });
    g.add(objet(new THREE.BoxGeometry(l, h, fond), matFond, 0, 0, -p / 2 + fond / 2));
    [-1, 1].forEach((s) => g.add(objet(new THREE.BoxGeometry(ep, h, p), matMeuble, s * (l / 2 - ep / 2), 0, 0)));
    g.add(objet(new THREE.BoxGeometry(l + 0.3, haut, p + 0.3), matMeuble, 0, h / 2 - haut / 2, 0.05));
    g.add(objet(new THREE.BoxGeometry(l, socle, p + 0.1), matMeuble, 0, -h / 2 + socle / 2, 0.05));

    const rangs = 5;
    const yBas = -h / 2 + socle, yHaut = h / 2 - haut;
    const hr = (yHaut - yBas - (rangs - 1) * tab) / rangs;
    const xMin = -l / 2 + ep, xMax = l / 2 - ep;
    const zFond = -p / 2 + fond, zFace = p / 2;
    for (let r = 1; r < rangs; r++) {
      g.add(objet(new THREE.BoxGeometry(xMax - xMin, tab, zFace - zFond), matMeuble, 0, yBas + r * (hr + tab) - tab / 2, (zFace + zFond) / 2));
    }

    const teintes = [0x6b1f1c, 0x1f3d2b, 0x2a2f52, 0x5a3a1c, 0x3d1f3a, 0x7a5a2a, 0x24201c, 0x4a1512, 0x2c4a3a].map((c) => new THREE.Color(c));
    const livres = [], filets = [];
    const m = new THREE.Matrix4(), q = new THREE.Quaternion(), axeZ = new THREE.Vector3(0, 0, 1);
    for (let r = 0; r < rangs; r++) {
      const y0 = yBas + r * (hr + tab);
      let x = xMin + 0.03, hPrec = 0;
      while (x < xMax - 0.15) {
        const e = Math.min(xMax - x, 0.18 + alea() * 0.24);
        if (e < 0.12) break;
        const hl = hr * (0.66 + alea() * 0.28);
        // De temps en temps un trou : le livre suivant s'y effondre, la tête appuyée contre son voisin de gauche.
        const a = hPrec > 0 && x > xMin + 1 && x < xMax - 1.5 && alea() < 0.06 ? 0.2 + alea() * 0.15 : 0;
        // Pivot au coin bas gauche, qui reste posé sur la tablette ; le flanc touche le haut du voisin.
        const px = x + Math.min(hl * Math.cos(a), hPrec) * Math.tan(a);
        if (px + e / Math.cos(a) > xMax) break;
        // Profondeur de rangement : la plupart alignés, quelques-uns sortis, d'autres enfoncés.
        const t = alea();
        const avant = zFace - 0.18 + (t < 0.16 ? 0.12 + alea() * 0.16 : t < 0.34 ? -(0.2 + alea() * 0.25) : (alea() - 0.5) * 0.08);
        const pl = Math.min(1.4 + alea() * 0.4, avant - zFond - 0.02);
        const c = teintes[Math.floor(alea() * teintes.length)].clone().multiplyScalar(0.8 + alea() * 0.4);
        const cx = px + (e / 2) * Math.cos(a) - (hl / 2) * Math.sin(a);
        const cy = y0 + (e / 2) * Math.sin(a) + (hl / 2) * Math.cos(a);
        q.setFromAxisAngle(axeZ, a);
        livres.push({ m: m.clone().compose(new THREE.Vector3(cx, cy, avant - pl / 2), q, new THREE.Vector3(e, hl, pl)), c });
        [0.34, -0.34].forEach((k) => {
          const dy = k * hl;
          filets.push(m.clone().compose(new THREE.Vector3(cx - dy * Math.sin(a), cy + dy * Math.cos(a), avant + 0.006), q, new THREE.Vector3(e * 0.82, 0.045, 0.01)));
        });
        x = px + e / Math.cos(a) + 0.005;
        hPrec = a ? 0 : hl;
      }
    }
    const instLivres = new THREE.InstancedMesh(new THREE.BoxGeometry(1, 1, 1),
      new THREE.MeshStandardMaterial({ map: texCuirDos(), roughness: 0.75 }), livres.length);
    livres.forEach(({ m: mi, c }, i) => { instLivres.setMatrixAt(i, mi); instLivres.setColorAt(i, c); });
    instLivres.receiveShadow = true;
    const instFilets = new THREE.InstancedMesh(new THREE.BoxGeometry(1, 1, 1),
      new THREE.MeshStandardMaterial({ color: 0xd4a64a, metalness: 0.7, roughness: 0.4 }), filets.length);
    filets.forEach((mi, i) => instFilets.setMatrixAt(i, mi));
    g.add(instLivres, instFilets);
    return g;
  }

  // Tapis de laine au sol, sous la table : champ garance, médaillon central, larges bordures.
  function texTapisSol() {
    const [cv, ctx] = toile(1024, 768);
    const bandes = [[0, '#1b1d38'], [30, '#6e1d20'], [90, '#1b1d38'], [110, '#5a171b']];
    bandes.forEach(([d, c]) => { ctx.fillStyle = c; ctx.fillRect(d, d, 1024 - 2 * d, 768 - 2 * d); });
    ctx.strokeStyle = '#c99a42';
    ctx.lineWidth = 4;
    [30, 90, 110].forEach((d) => ctx.strokeRect(d, d, 1024 - 2 * d, 768 - 2 * d));
    ctx.fillStyle = '#c99a42';
    for (let x = 70; x < 960; x += 40) { ctx.beginPath(); ctx.arc(x, 60, 7, 0, Math.PI * 2); ctx.arc(x, 708, 7, 0, Math.PI * 2); ctx.fill(); }
    ctx.save();
    ctx.translate(512, 384);
    [[300, '#1b1d38'], [250, '#c99a42'], [240, '#7c2022']].forEach(([r, c]) => {
      ctx.fillStyle = c;
      ctx.beginPath(); ctx.moveTo(-r, 0); ctx.lineTo(0, -r * 0.62); ctx.lineTo(r, 0); ctx.lineTo(0, r * 0.62); ctx.closePath(); ctx.fill();
    });
    ctx.restore();
    const alea = generateur(4);
    for (let i = 0; i < 90000; i++) {
      ctx.fillStyle = `rgba(${alea() < 0.5 ? '0,0,0' : '255,220,200'},${0.03 + alea() * 0.05})`;
      ctx.fillRect(alea() * 1024, alea() * 768, 2, 3);
    }
    return texture(cv);
  }

  // Flamme générique (cheminée, torches) : enveloppe orange, cœur clair, halo additif.
  function flammeSimple(echelle, halo = 1.6) {
    const f = new THREE.Group();
    const ext = new THREE.Mesh(tour([[0, 0], [0.04, 0.04], [0.045, 0.08], [0.03, 0.14], [0, 0.22]], 12),
      new THREE.MeshBasicMaterial({ color: 0xff8a2e, transparent: true, opacity: 0.85, blending: THREE.AdditiveBlending, depthWrite: false }));
    const coeur = new THREE.Mesh(tour([[0, 0], [0.022, 0.03], [0.024, 0.06], [0, 0.12]], 10), new THREE.MeshBasicMaterial({ color: 0xfff1c0 }));
    const h = lueur(halo);
    h.position.y = 0.1;
    h.scale.setScalar(halo / echelle);
    f.add(ext, coeur, h);
    f.scale.setScalar(echelle);
    return f;
  }

  function construireTable(yTable) {
    // Plateau à bords arrondis et chanfreinés. Les UV du dessus sont en unités du monde :
    // on les ramène à [0, 1] pour étaler l'image des planches sur toute la table.
    const planches = texPlanches();
    planches.repeat.set(1 / TABLE.l, 1 / TABLE.p);
    planches.offset.set(0.5, 0.5);
    const flanc = texBois(512, 512, '#3a2214', 5);
    flanc.repeat.set(0.3, 0.3);
    const matFlanc = new THREE.MeshStandardMaterial({ map: flanc, roughness: 0.55 });
    // Chant du plateau : le fil du bois court le long du bord, pas en travers.
    const chant = texBois(512, 512, '#3a2214', 6);
    chant.rotation = Math.PI / 2;
    chant.repeat.set(0.12, 0.5);
    const matChant = new THREE.MeshStandardMaterial({ map: chant, roughness: 0.5 });
    // Plateau : vraies planches séparées, chacune sa forme (bords qui ondulent, coins et arêtes ébréchés, joint
    // en bout décalé d'une rangée à l'autre), son niveau un peu différent et un jour sombre entre deux.
    const bt = 0.045, jour = 0.05;
    const alea = generateur(907);
    const mats = [new THREE.MeshStandardMaterial({ map: planches, bumpMap: planches, bumpScale: 0.015, roughness: 0.62 }), matChant];
    const N = 9, w = TABLE.p / N, hx = TABLE.l / 2;
    const vague = (x0, x1, y, signe) => {
      // bord long : points tous les ~1,2 unités, légèrement décalés ; renvoie la liste de x vers y
      const pts = [];
      const n = Math.max(2, Math.round(Math.abs(x1 - x0) / 1.2));
      for (let k = 0; k <= n; k++) pts.push([x0 + ((x1 - x0) * k) / n, y + (k === 0 || k === n ? 0 : (alea() - 0.5) * 0.05)]);
      return signe ? pts : pts.reverse();
    };
    const planche = (xa, xb, z0, z1) => {
      // contour sens antihoraire dans le plan (x, y = -z)
      const ya = -z1 + jour / 2, yb = -z0 - jour / 2;
      const c = 0.12 + alea() * 0.16;        // coins légèrement cassés
      const rG = xa < -hx + 1 ? 0.6 : c, rD = xb > hx - 1 ? 0.6 : c;   // bouts du plateau : coins arrondis
      const liste = [];
      liste.push(...vague(xa + rG, xb - rD, ya, true));
      liste.push([xb, ya + rD], [xb + (alea() - 0.5) * 0.04, (ya + yb) / 2], [xb, yb - rD]);
      liste.push(...vague(xa + rG, xb - rD, yb, false));
      liste.push([xa, yb - rG], [xa + (alea() - 0.5) * 0.04, (ya + yb) / 2], [xa, ya + rG]);
      // éclats : quelques entailles dans les arêtes (petits triangles retirés)
      const eclats = [];
      liste.forEach((p, i) => {
        eclats.push(p);
        const q = liste[(i + 1) % liste.length];
        const long = Math.hypot(q[0] - p[0], q[1] - p[1]);
        if (long > 0.8 && alea() < 0.3) {
          const t = 0.25 + alea() * 0.5, e = 0.07 + alea() * 0.14, l = 0.12 + alea() * 0.3;
          const nx = -(q[1] - p[1]) / long, ny = (q[0] - p[0]) / long;     // vers l'intérieur (antihoraire)
          const mx = p[0] + (q[0] - p[0]) * t, my = p[1] + (q[1] - p[1]) * t;
          const ux = (q[0] - p[0]) / long, uy = (q[1] - p[1]) / long;
          eclats.push([mx - ux * l, my - uy * l], [mx - ux * l * 0.2 + nx * e, my - uy * l * 0.2 + ny * e], [mx + ux * l * 0.6, my + uy * l * 0.6]);
        }
      });
      const f = new THREE.Shape(eclats.map(([x, y]) => new THREE.Vector2(x, y)));
      const prof = TABLE.e - 2 * bt - alea() * 0.035;     // certaines planches un peu plus basses
      const g = new THREE.ExtrudeGeometry(f, { depth: prof, bevelEnabled: true, bevelThickness: bt, bevelSize: 0.03, bevelSegments: 2, curveSegments: 4 });
      const m = new THREE.Mesh(g, mats);
      m.rotation.x = -Math.PI / 2;
      m.position.y = yTable - TABLE.e + bt + (TABLE.e - 2 * bt - prof);
      m.rotation.z = (alea() - 0.5) * 0.0012;
      m.castShadow = true;
      m.receiveShadow = true;
      return m;
    };
    const dessus = new THREE.Group();
    for (let i = 0; i < N; i++) {
      const z0 = -TABLE.p / 2 + i * w;
      dessus.add(planche(-hx, hx, z0, z0 + w));
    }
    scene.add(dessus);
    // Fond sombre qu'on devine dans les jours entre les planches
    scene.add(objet(new THREE.BoxGeometry(TABLE.l - 0.4, 0.2, TABLE.p - 0.4), matDecor(0x0a0502), 0, yTable - 0.45, 0));

    // Ceinture sous le plateau, pieds tournés, entretoises près du sol
    const sousPlateau = yTable - TABLE.e;
    const ceinture = objet(new THREE.BoxGeometry(TABLE.l - 2.4, 1.6, TABLE.p - 2.4), matFlanc, 0, sousPlateau - 0.8, 0);
    scene.add(ceinture);
    const h = sousPlateau - Y_SOL;
    // Profil tourné dessiné pour un pied de 11 unités, ramené à la hauteur réelle.
    const k = h / 11;
    const profil = [[0, 0], [0.95, 0], [0.95, 0.7], [0.7, 1], [0.62, 2.4], [0.9, 3.1], [0.9, 3.5], [0.6, 4.1], [0.52, 6.6],
      [0.82, 7.4], [0.82, 7.8], [0.62, 8.3], [0.66, 9.1], [0.88, 9.4], [0.88, 11], [0, 11]].map(([r, y]) => [r, y * k]);
    const geoPied = tour(profil, 20);
    const [px, pz] = [TABLE.l / 2 - 1.6, TABLE.p / 2 - 1.6];
    [[-1, -1], [1, -1], [-1, 1], [1, 1]].forEach(([sx, sz]) => scene.add(objet(geoPied, matFlanc, sx * px, Y_SOL, sz * pz)));
    const yEntre = Y_SOL + 1.6;
    [-1, 1].forEach((sz) => scene.add(objet(new THREE.BoxGeometry(2 * px, 0.7, 0.6), matFlanc, 0, yEntre, sz * pz)));
    scene.add(objet(new THREE.BoxGeometry(0.7, 0.7, 2 * pz), matFlanc, 0, yEntre, 0));
  }

  function construireSalle() {
    const { x: X, z: Z, h: H } = SALLE;
    // Sol dallé et tapis sous la table
    const dalles = texMaconnerie(77, 4, 28, 20);
    dalles.repeat.set((2 * X) / 16, (2 * Z) / 16);
    const sol = new THREE.Mesh(new THREE.PlaneGeometry(2 * X, 2 * Z), new THREE.MeshStandardMaterial({ map: dalles, bumpMap: dalles, bumpScale: 0.05, roughness: 0.9 }));
    sol.rotation.x = -Math.PI / 2;
    sol.position.y = Y_SOL;
    sol.receiveShadow = true;
    scene.add(sol);
    const tapis = new THREE.Mesh(new THREE.PlaneGeometry(38, 30), new THREE.MeshStandardMaterial({ map: texTapisSol(), roughness: 1 }));
    tapis.rotation.x = -Math.PI / 2;
    tapis.position.y = Y_SOL + 0.03;
    scene.add(tapis);

    // Murs : lambris en bas, pierre au-dessus, cimaise entre les deux ; plafond sombre.
    const pierre = texMaconnerie(13, 6, 30, 24, '#1a1510', { coulures: true });
    const lambris = texLambris();
    const matCimaise = new THREE.MeshStandardMaterial({ color: 0x2e1a0e, roughness: 0.6 });
    const mur = (long, x, z, rotY) => {
      const g = new THREE.Group();
      const p = pierre.clone();
      p.needsUpdate = true;
      p.repeat.set(long / 13, (H - H_LAMBRIS) / 13);
      const haut = new THREE.Mesh(new THREE.PlaneGeometry(long, H - H_LAMBRIS), new THREE.MeshStandardMaterial({ map: p, bumpMap: p, bumpScale: 0.08, roughness: 0.95 }));
      haut.position.y = H_LAMBRIS + (H - H_LAMBRIS) / 2;
      const l = lambris.clone();
      l.needsUpdate = true;
      l.repeat.set(long / 6, 1);
      const bas = new THREE.Mesh(new THREE.PlaneGeometry(long, H_LAMBRIS), new THREE.MeshStandardMaterial({ map: l, roughness: 0.6 }));
      bas.position.set(0, H_LAMBRIS / 2, 0.3);
      const cimaise = new THREE.Mesh(new THREE.BoxGeometry(long, 0.6, 0.9), matCimaise);
      cimaise.position.set(0, H_LAMBRIS, 0.35);
      const plinthe = new THREE.Mesh(new THREE.BoxGeometry(long, 0.9, 0.8), matCimaise);
      plinthe.position.set(0, 0.45, 0.3);
      g.add(haut, bas, cimaise, plinthe);
      g.position.set(x, Y_SOL, z);
      g.rotation.y = rotY;
      scene.add(g);
    };
    mur(2 * X, 0, -Z, 0);              // derrière le joueur 2 : la cheminée
    mur(2 * X, 0, Z, Math.PI);         // derrière le joueur 1 : les fenêtres
    mur(2 * Z, X, 0, -Math.PI / 2);
    mur(2 * Z, -X, 0, Math.PI / 2);
    const plafond = new THREE.Mesh(new THREE.PlaneGeometry(2 * X, 2 * Z), new THREE.MeshStandardMaterial({ color: 0x140d08, roughness: 1 }));
    plafond.rotation.x = Math.PI / 2;
    plafond.position.y = Y_SOL + H;
    scene.add(plafond);

    // Cheminée monumentale au fond, feu qui crépite et éclaire la salle
    const matPierre = new THREE.MeshStandardMaterial({ map: texMaconnerie(51, 3, 32, 30, '#221b14'), roughness: 0.95 });
    const bois = new THREE.MeshStandardMaterial({ map: flancBois(), roughness: 0.6 });
    const ch = cheminee(bois);
    ch.position.set(0, Y_SOL, -Z);
    scene.add(ch);
    construireLivres();

    // Fenêtres à vitraux derrière le joueur 1, avec une lueur de lune
    const vitrail = new THREE.MeshBasicMaterial({ map: texVitrail(), transparent: true });
    [-9, 9].forEach((x) => {
      const f = new THREE.Group();
      f.add(new THREE.Mesh(new THREE.PlaneGeometry(7, 14), vitrail));
      const cadre = (l, h, dx, dy) => f.add(objet(new THREE.BoxGeometry(l, h, 1.2), matPierre, dx, dy, 0));
      cadre(9, 1, 0, -7.4);
      cadre(1, 15, -4, 0.2);
      cadre(1, 15, 4, 0.2);
      f.position.set(x, Y_SOL + H_LAMBRIS + 10, Z - 0.5);
      f.rotation.y = Math.PI;
      scene.add(f);
    });
    const lune = new THREE.SpotLight(0x8fa8ff, 0.5, 80, 0.5, 0.8, 1);
    lune.position.set(0, Y_SOL + H_LAMBRIS + 12, Z - 1);
    lune.target.position.set(0, Y_SOL, 8);
    scene.add(lune, lune.target);

    // Bannières des deux joueurs : rouges près de la cheminée, bleues entre les fenêtres
    const banniere = (couleur, x, z, rotY) => {
      const b = new THREE.Group();
      const geo = new THREE.PlaneGeometry(4, 10, 6, 1);
      const pos = geo.attributes.position;
      for (let i = 0; i < pos.count; i++) pos.setZ(i, Math.sin((pos.getX(i) / 4) * Math.PI * 3) * 0.12);
      geo.computeVertexNormals();
      const toileB = new THREE.Mesh(geo, new THREE.MeshStandardMaterial({ map: texBanniere(couleur), transparent: true, alphaTest: 0.5, side: THREE.DoubleSide, roughness: 1 }));
      toileB.position.y = -5;
      const tringle = objet(new THREE.CylinderGeometry(0.12, 0.12, 5, 8), laitonDecor(), 0, 0.1, 0);
      tringle.rotation.z = Math.PI / 2;
      b.add(toileB, tringle);
      b.position.set(x, Y_SOL + H - 8, z);
      b.rotation.y = rotY;
      scene.add(b);
    };
    [-16, 16].forEach((x) => banniere('#7a1f22', x, -Z + 0.6, 0));
    [-19, 0, 19].forEach((x) => banniere('#1f3a6b', x, Z - 0.6, Math.PI));

    // Bibliothèques et torches sur les murs latéraux
    const matMeuble = new THREE.MeshStandardMaterial({ map: flancBois(), roughness: 0.6 });
    [[X, -Math.PI / 2], [-X, Math.PI / 2]].forEach(([x, r]) => {
      [-15, 15].forEach((z) => {
        const m = bibliotheque(11, 17, 2.4, matMeuble, Math.round(500 + x * 7 + z * 3));
        m.position.set(x - Math.sign(x) * 1.3, Y_SOL + 8.5, z);
        m.rotation.y = r;
        scene.add(m);
      });
      const torche = new THREE.Group();
      const fer = matDecor(0x1c1814, { metalness: 0.6, roughness: 0.5 });
      torche.add(objet(new THREE.BoxGeometry(0.8, 1.6, 0.3), fer, 0, 0, 0));
      const bras = objet(new THREE.CylinderGeometry(0.1, 0.1, 1.6, 6), fer, 0, 0.3, 0.7);
      bras.rotation.x = Math.PI / 3;
      torche.add(bras);
      torche.add(objet(tour([[0, 0], [0.18, 0.05], [0.4, 0.6], [0.36, 0.7], [0, 0.65]], 10), fer, 0, 0.8, 1.3));
      // La boucle d'animation fait vaciller l'échelle du groupe : la flamme, plus grande, est dedans.
      const f = new THREE.Group();
      f.add(flammeSimple(5, 2.5));
      f.position.set(0, 1.35, 1.3);
      f.userData.vivant = true;
      torche.add(f);
      const lum = new THREE.PointLight(0xff9440, 0.8, 30, 1.5);
      lum.position.set(0, 2.2, 2.2);
      torche.add(lum);
      flammes.push({ flamme: f, lumiere: lum, base: 0.8, ph: x });
      torche.position.set(x - Math.sign(x) * 0.2, Y_SOL + 18, zTorche(x));
      torche.rotation.y = r;
      scene.add(torche);
    });
    detailsSalle();
  }

  // ---------- Détails de la salle : cheminée et feu, blason, armes, toiles d'araignée, brume ----------

  // Langue de feu : goutte étirée, cœur presque blanc à la base, bords rouges qui s'évanouissent.
  let texFeu = null;
  function texFlammeFeu() {
    if (texFeu) return texFeu;
    const [cv, ctx] = toile(128, 256);
    ctx.filter = 'blur(6px)';
    const g = ctx.createRadialGradient(64, 205, 4, 64, 175, 130);
    g.addColorStop(0, 'rgba(255,250,225,1)');
    g.addColorStop(0.22, 'rgba(255,205,95,.95)');
    g.addColorStop(0.55, 'rgba(255,110,30,.6)');
    g.addColorStop(1, 'rgba(170,35,8,0)');
    ctx.fillStyle = g;
    ctx.beginPath();
    ctx.moveTo(64, 8);
    ctx.bezierCurveTo(78, 70, 118, 130, 112, 190);
    ctx.bezierCurveTo(106, 238, 22, 238, 16, 190);
    ctx.bezierCurveTo(10, 130, 50, 70, 64, 8);
    ctx.fill();
    texFeu = texture(cv);
    return texFeu;
  }

  // Tache ronde et douce (fumée, poussière, suie) : blanche, teintée par le matériau.
  let texDoux = null;
  function texTache() {
    if (texDoux) return texDoux;
    const [cv, ctx] = toile(128, 128);
    const g = ctx.createRadialGradient(64, 64, 0, 64, 64, 64);
    g.addColorStop(0, 'rgba(255,255,255,1)');
    g.addColorStop(0.4, 'rgba(255,255,255,.5)');
    g.addColorStop(1, 'rgba(255,255,255,0)');
    ctx.fillStyle = g;
    ctx.fillRect(0, 0, 128, 128);
    texDoux = texture(cv);
    return texDoux;
  }

  // Lit de braises : charbons rougeoyants, cendre grise sur les bords.
  function texBraises() {
    const [cv, ctx] = toile(512, 192);
    const alea = generateur(61);
    ctx.save();
    ctx.beginPath(); ctx.ellipse(256, 96, 250, 92, 0, 0, Math.PI * 2); ctx.clip();
    ctx.fillStyle = '#2a2420';
    ctx.fillRect(0, 0, 512, 192);
    for (let i = 0; i < 260; i++) {
      const x = 256 + (alea() - 0.5) * 460, y = 96 + (alea() - 0.5) * 160;
      const d = Math.hypot((x - 256) / 250, (y - 96) / 92);
      const r = 5 + alea() * 14;
      const chaud = Math.max(0, 1 - d) * (0.5 + alea() * 0.5);
      const g = ctx.createRadialGradient(x, y, 0, x, y, r);
      g.addColorStop(0, chaud > 0.4 ? 'rgba(255,190,80,1)' : chaud > 0.15 ? 'rgba(230,80,20,1)' : 'rgba(70,60,55,1)');
      g.addColorStop(0.7, chaud > 0.15 ? 'rgba(140,30,8,.9)' : 'rgba(40,35,32,.9)');
      g.addColorStop(1, 'rgba(20,10,5,0)');
      ctx.fillStyle = g;
      ctx.beginPath(); ctx.arc(x, y, r, 0, Math.PI * 2); ctx.fill();
    }
    ctx.restore();
    return texture(cv);
  }

  // Briques du foyer, noircies par la suie vers le haut et au centre.
  function texFoyer() {
    const t = texMaconnerie(88, 14, 12, 22, '#1a120d');
    const ctx = t.image.getContext('2d');
    const g = ctx.createRadialGradient(512, 300, 50, 512, 300, 700);
    g.addColorStop(0, 'rgba(5,3,2,.92)');
    g.addColorStop(0.6, 'rgba(5,3,2,.6)');
    g.addColorStop(1, 'rgba(5,3,2,.25)');
    ctx.fillStyle = g;
    ctx.fillRect(0, 0, 1024, 1024);
    t.needsUpdate = true;
    t.repeat.set(1, 1);
    return t;
  }

  // Blason écartelé : 1 et 4 d'azur à la tour d'or, 2 et 3 de gueules à trois besants d'or, bordure d'or.
  // L'image couvre le rectangle de l'écu ; le bas en pointe est découpé par la géométrie.
  function texBlason() {
    const [W, H] = [512, 640];
    const [cv, ctx] = toile(W, H);
    const ecu = () => {
      ctx.beginPath();
      ctx.moveTo(0, 0); ctx.lineTo(W, 0); ctx.lineTo(W, H / 2);
      ctx.quadraticCurveTo(W, H * 0.85, W / 2, H);
      ctx.quadraticCurveTo(0, H * 0.85, 0, H / 2);
      ctx.closePath();
    };
    const AZUR = '#1f3a6b', GUEULES = '#7a1f22', OR = '#d4a64a';
    const [mx, my] = [W / 2, 300];
    [[0, 0, AZUR], [mx, 0, GUEULES], [0, my, GUEULES], [mx, my, AZUR]].forEach(([x, y, c]) => { ctx.fillStyle = c; ctx.fillRect(x, y, mx, H - y); });
    const tourOr = (cx, cy, k) => {
      ctx.save();
      ctx.translate(cx, cy);
      ctx.scale(k, k);
      ctx.fillStyle = OR;
      ctx.beginPath();
      ctx.moveTo(-50, 80); ctx.lineTo(-50, -40);
      for (let i = 0; i < 4; i++) { const x = -50 + i * 25; ctx.lineTo(x, -70); ctx.lineTo(x + 12.5, -70); ctx.lineTo(x + 12.5, -40); ctx.lineTo(x + 25, -40); }
      ctx.lineTo(50, 80); ctx.closePath();
      ctx.fill();
      ctx.fillStyle = AZUR;
      ctx.beginPath(); ctx.moveTo(-14, 80); ctx.lineTo(-14, 40); ctx.arc(0, 40, 14, Math.PI, 0); ctx.lineTo(14, 80); ctx.fill();
      ctx.fillRect(-6, -20, 12, 26);
      ctx.restore();
    };
    const besants = (cx, cy) => {
      ctx.fillStyle = OR;
      [[-38, -30], [38, -30], [0, 38]].forEach(([dx, dy]) => { ctx.beginPath(); ctx.arc(cx + dx, cy + dy, 27, 0, Math.PI * 2); ctx.fill(); });
    };
    tourOr(mx / 2, 150, 1);
    tourOr(mx * 1.5, 430, 0.85);
    besants(mx * 1.5, 150);
    besants(mx / 2, 410);
    // Patine : vernis assombri sur les bords, éraflures
    const alea = generateur(17);
    const v = ctx.createRadialGradient(W / 2, H * 0.4, 80, W / 2, H * 0.45, 380);
    v.addColorStop(0, 'rgba(0,0,0,0)');
    v.addColorStop(1, 'rgba(0,0,0,.45)');
    ctx.fillStyle = v;
    ctx.fillRect(0, 0, W, H);
    for (let i = 0; i < 70; i++) {
      const [x, y, a] = [alea() * W, alea() * H, alea() * Math.PI];
      ctx.strokeStyle = `rgba(255,235,200,${0.05 + alea() * 0.1})`;
      ctx.lineWidth = 1;
      ctx.beginPath(); ctx.moveTo(x, y); ctx.lineTo(x + Math.cos(a) * 25, y + Math.sin(a) * 25); ctx.stroke();
    }
    ecu();
    ctx.strokeStyle = OR;
    ctx.lineWidth = 44;
    ctx.stroke();
    ctx.strokeStyle = 'rgba(60,35,10,.8)';
    ctx.lineWidth = 3;
    ctx.save(); ctx.scale(0.915, 0.93); ctx.translate(W * 0.0465, H * 0.035); ecu(); ctx.restore();
    ctx.stroke();
    return texture(cv);
  }

  // Toile d'araignée : rayons tendus vers les bords, spirale lâche, quelques fils cassés.
  let texToile = null;
  function texToileAraignee() {
    if (texToile) return texToile;
    const [cv, ctx] = toile(512, 512);
    const alea = generateur(8);
    const [hx, hy] = [230, 160];
    const ancres = [];
    for (let i = 0; i < 15; i++) {
      const a = (i / 15) * Math.PI * 2 + (alea() - 0.5) * 0.25;
      // Le rayon part jusqu'au bord de l'image, dans cette direction
      const [dx, dy] = [Math.cos(a), Math.sin(a)];
      const t = Math.min(dx > 0 ? (510 - hx) / dx : dx < 0 ? -hx / dx : 1e9, dy > 0 ? (510 - hy) / dy : dy < 0 ? -hy / dy : 1e9);
      ancres.push([hx + dx * t * (dy > 0.3 ? 0.55 + alea() * 0.3 : 1), hy + dy * t * (dy > 0.3 ? 0.55 + alea() * 0.3 : 1)]);
    }
    ctx.strokeStyle = 'rgba(255,255,255,.85)';
    ctx.lineWidth = 1.4;
    ancres.forEach(([x, y]) => { ctx.beginPath(); ctx.moveTo(hx, hy); ctx.lineTo(x, y); ctx.stroke(); });
    ctx.lineWidth = 1;
    for (let k = 1; k <= 16; k++) {
      const f = (k / 17) ** 1.2;
      for (let i = 0; i < ancres.length; i++) {
        if (alea() < 0.12) continue;
        const [a, b] = [ancres[i], ancres[(i + 1) % ancres.length]];
        const [x1, y1, x2, y2] = [hx + (a[0] - hx) * f, hy + (a[1] - hy) * f, hx + (b[0] - hx) * f, hy + (b[1] - hy) * f];
        ctx.beginPath();
        ctx.moveTo(x1, y1);
        ctx.quadraticCurveTo((x1 + x2) / 2 + (hx - (x1 + x2) / 2) * 0.12, (y1 + y2) / 2 + (hy - (y1 + y2) / 2) * 0.12 + 4, x2, y2);
        ctx.stroke();
      }
    }
    // Fils qui pendent
    for (let i = 0; i < 4; i++) {
      const x = 80 + alea() * 350;
      ctx.beginPath(); ctx.moveTo(x, 0); ctx.quadraticCurveTo(x + 20, 150, x + (alea() - 0.5) * 60, 200 + alea() * 200); ctx.stroke();
    }
    texToile = texture(cv);
    return texToile;
  }

  // Rayon de lumière dans la brume : bords doux, s'efface en s'éloignant de la fenêtre.
  function texRayon() {
    const [cv, ctx] = toile(128, 256);
    const v = ctx.createLinearGradient(0, 0, 0, 256);
    v.addColorStop(0, 'rgba(255,255,255,1)');
    v.addColorStop(0.5, 'rgba(255,255,255,.45)');
    v.addColorStop(1, 'rgba(255,255,255,0)');
    ctx.fillStyle = v;
    ctx.fillRect(0, 0, 128, 256);
    ctx.globalCompositeOperation = 'destination-in';
    const h = ctx.createLinearGradient(0, 0, 128, 0);
    h.addColorStop(0, 'rgba(0,0,0,0)');
    h.addColorStop(0.5, 'rgba(0,0,0,1)');
    h.addColorStop(1, 'rgba(0,0,0,0)');
    ctx.fillStyle = h;
    ctx.fillRect(0, 0, 128, 256);
    return texture(cv);
  }

  // Décalque sombre posé sur un mur (suie au-dessus d'un feu).
  function suie(l, h, opacite) {
    const m = new THREE.Mesh(new THREE.PlaneGeometry(l, h), new THREE.MeshBasicMaterial({
      map: texTache(), color: 0x000000, transparent: true, opacity: opacite, depthWrite: false,
      polygonOffset: true, polygonOffsetFactor: -4, polygonOffsetUnits: -4,
    }));
    return m;
  }

  // Tapis de feutrine sous les zones du plateau. Chacun se déroule dans le sens indiqué (axe et sens).
  const TAPIS = [
    { x: 0.05, z: 4.25, l: 10.4, p: 2.8, couleur: '#1e3452', axe: 'x', sens: 1 },    // cité du joueur 1 (bleu)
    { x: -0.05, z: -4.25, l: 10.4, p: 2.8, couleur: '#4c1f25', axe: 'x', sens: -1 }, // cité du joueur 2 (rouge)
    { x: 0, z: 0, l: 5.1, p: 3.5, couleur: '#1f4a35', axe: 'x', sens: 1 },          // marché
    { x: 3.55, z: 0, l: 1.25, p: 3.5, couleur: '#22463f', axe: 'z', sens: 1 },      // découvertes
    { x: -4.6, z: 0, l: 0.72, p: 5.1, couleur: '#2b1a10', axe: 'z', sens: -1 },     // rainure de la piste militaire
  ];

  function construireTapis() {
    TAPIS.forEach(fabriquerTapis);
  }

  // Un tapis et son rouleau (caché) : t = { x, z, l, p, couleur, axe, sens, y? }. Sert aussi aux autres jeux de la table.
  function fabriquerTapis(t, i) {
    {
      const W = t.l + 2 * MARGE_TAPIS;
      const P = t.p + 2 * MARGE_TAPIS;
      const map = texTapis(t.l, t.p, t.couleur, 42 + i * 7);
      const m = new THREE.Mesh(new THREE.PlaneGeometry(W, P), new THREE.MeshStandardMaterial({
        map, transparent: true, depthWrite: false, roughness: 0.95,
        // Décalage fixe seulement : un décalage proportionnel à la pente passerait devant les cartes en vue rasante.
        polygonOffset: true, polygonOffsetFactor: 0, polygonOffsetUnits: -2,
      }));
      m.rotation.x = -Math.PI / 2;
      m.position.set(t.x, t.y ?? 0.002, t.z);
      m.receiveShadow = true;
      scene.add(m);
      // Le rouleau : un cylindre couché perpendiculairement au sens du déroulé.
      const tex = texRouleau(t.couleur);
      const cote = new THREE.MeshStandardMaterial({ map: tex.cote, roughness: 0.9 });
      const tranche = new THREE.MeshStandardMaterial({ map: tex.tranche, roughness: 0.9 });
      // Aussi large que le tapis visible (feutre et filets), pas que la toile et sa marge transparente.
      const largeur = (t.axe === 'x' ? t.p : t.l) + 2 * BORD_TAPIS;
      const cyl = new THREE.Mesh(new THREE.CylinderGeometry(1, 1, largeur, 28), [cote, tranche, tranche]);
      cyl.castShadow = true;
      if (t.axe === 'x') cyl.rotation.x = Math.PI / 2; else cyl.rotation.z = Math.PI / 2;
      const rouleau = new THREE.Group();
      rouleau.add(cyl);
      rouleau.visible = false;
      scene.add(rouleau);
      Object.assign(t, { mesh: m, rouleau, cyl, W, P, r0: 0.07 + 0.012 * (t.axe === 'x' ? W : P) });
    }
    return t;
  }

  // p : part déroulée (0 → rien, 1 → tapis entier).
  function derouler(t, p) {
    const long = t.axe === 'x' ? t.W : t.P;
    const vu = p * long;
    const m = t.mesh;
    m.visible = p > 0.001;
    const q = Math.max(p, 1e-4);
    const debut = (t.axe === 'x' ? t.x : t.z) - t.sens * long / 2;
    const centre = debut + t.sens * vu / 2;
    const map = m.material.map;
    if (t.axe === 'x') {
      m.scale.set(q, 1, 1);
      m.position.x = centre;
      map.repeat.x = q;
      map.offset.x = t.sens > 0 ? 0 : 1 - q;
    } else {
      // Axe z : le haut de la toile (v = 1) est du côté −z.
      m.scale.set(1, q, 1);
      m.position.z = centre;
      map.repeat.y = q;
      map.offset.y = t.sens > 0 ? 1 - q : 0;
    }
    return debut + t.sens * vu;
  }

  // Épée longue, garde vers l'origine, lame vers +y : lame lenticulaire à gouttière qui s'efface vers la pointe,
  // pointe en ogive fermée, garde à quillons tournés et écusson, poignée de cuir ligaturée entre deux viroles,
  // pommeau en roue serti d'un cabochon.
  function epee(lame = 8) {
    const g = new THREE.Group();
    const acier = matLisse(0xd5dae2, { metalness: 0.45, roughness: 0.26, emissive: 0x1c2026, emissiveIntensity: 0.6, flatShading: true, side: THREE.DoubleSide });
    const laiton = laitonDecor();
    const cuir = matLisse(0x3a2214, { roughness: 0.85 });
    const lien = matLisse(0x24150b, { roughness: 0.9 });
    const gemme = matLisse(0x8e1b22, { metalness: 0.2, roughness: 0.15, emissive: 0x2a0508, emissiveIntensity: 0.8 });

    // Lame : anneaux de section (tranchants, flancs bombés, gouttière au milieu), du talon à la pointe.
    const w0 = Math.min(0.34, 0.12 + lame * 0.028);
    const ep = Math.min(0.06, 0.02 + lame * 0.005);
    const xs = [-1, -0.55, -0.3, -0.13, 0.13, 0.3, 0.55, 1];
    const anneau = (y, w, h, f) => {
      const haut = xs.map((x) => [x * w, y, h * (1 - x * x) ** 0.7 * (Math.abs(x) < 0.2 ? 1 - 0.5 * f : 1)]);
      return [...haut, ...haut.slice(1, -1).reverse().map(([x, yy, z]) => [x, yy, -z])];
    };
    const debut = 0.15;
    const corps = 0.8 * lame;
    const anneaux = [];
    const nCorps = 10;
    for (let i = 0; i <= nCorps; i++) {
      const t = i / nCorps;
      // Gouttière pleine sur les deux tiers, puis qui s'efface
      const f = clamp(1 - (t - 0.62) / 0.2, 0, 1);
      anneaux.push(anneau(debut + t * corps, w0 * (1 - 0.22 * t), ep * (1 - 0.3 * t), f));
    }
    const wB = w0 * 0.78;
    const hB = ep * 0.7;
    const nPointe = 6;
    for (let j = 1; j < nPointe; j++) {
      const u = j / nPointe;
      anneaux.push(anneau(debut + corps + u * (lame - corps), wB * (1 - u * u) ** 0.6, hB * (1 - u) ** 0.8, 0));
    }
    const pointe = [0, debut + lame, 0];
    const pos = [];
    for (let i = 0; i < anneaux.length - 1; i++) {
      const A = anneaux[i];
      const B = anneaux[i + 1];
      for (let k = 0; k < A.length; k++) {
        const k2 = (k + 1) % A.length;
        pos.push(...A[k], ...B[k], ...B[k2], ...A[k], ...B[k2], ...A[k2]);
      }
    }
    const fin = anneaux[anneaux.length - 1];
    for (let k = 0; k < fin.length; k++) pos.push(...fin[k], ...pointe, ...fin[(k + 1) % fin.length]);
    const geoLame = new THREE.BufferGeometry();
    geoLame.setAttribute('position', new THREE.Float32BufferAttribute(pos, 3));
    geoLame.computeVertexNormals();
    g.add(objet(geoLame, acier));

    // Garde : barre centrale à huit pans, un peu plus large que la lame
    const barre = objet(new THREE.CylinderGeometry(0.22, 0.22, 0.3, 8), laiton, 0, 0.08, 0);
    barre.rotation.x = Math.PI / 2;
    barre.scale.set((w0 + 0.1) / 0.22, 1, 0.62);
    g.add(barre);
    // Écusson de chaque côté, en losange, qui remonte sur le talon de la lame
    [-1, 1].forEach((sz) => {
      const e = objet(new THREE.OctahedronGeometry(0.16), laiton, 0, 0.26, sz * 0.13);
      e.scale.set(1.1, 1.7, 0.3);
      g.add(e);
    });
    // Quillons tournés : fins vers le milieu, un bouton au bout, à peine relevés vers la lame
    const quillon = tour([[0, 0], [0.105, 0], [0.095, 0.25], [0.07, 0.8], [0.065, 1.0], [0.1, 1.1], [0.115, 1.2], [0.085, 1.3], [0, 1.33]], 14);
    [-1, 1].forEach((sx) => {
      const q = objet(quillon, laiton, sx * (w0 + 0.02), 0.08, 0);
      q.rotation.z = -sx * (Math.PI / 2 - 0.12);
      g.add(q);
    });

    // Poignée de cuir renflée au milieu, ligatures régulières, viroles de laiton aux deux bouts
    g.add(objet(tour([[0, -1.46], [0.13, -1.46], [0.148, -1.25], [0.163, -0.8], [0.15, -0.35], [0.13, -0.12], [0, -0.12]], 18), cuir));
    for (let i = 0; i < 7; i++) {
      const y = -0.27 - i * 0.165;
      const r = 0.13 + 0.034 * Math.sin((Math.PI * (-0.12 - y)) / 1.34);
      const l = objet(new THREE.TorusGeometry(r, 0.016, 6, 22), lien, 0, y, 0);
      l.rotation.x = Math.PI / 2;
      g.add(l);
    }
    g.add(objet(new THREE.CylinderGeometry(0.17, 0.145, 0.12, 18), laiton, 0, -0.1, 0));
    g.add(objet(new THREE.CylinderGeometry(0.14, 0.165, 0.1, 18), laiton, 0, -1.49, 0));
    // Pommeau en roue (face vers l'avant) : jante, moyeu bombé, cabochon des deux côtés, bouton de rivure dessous
    g.add(objet(new THREE.CylinderGeometry(0.075, 0.11, 0.1, 12), laiton, 0, -1.58, 0));
    const roue = objet(tour([[0, -0.1], [0.12, -0.1], [0.15, -0.06], [0.26, -0.075], [0.3, -0.04], [0.3, 0.04], [0.26, 0.075], [0.15, 0.06], [0.12, 0.1], [0, 0.1]], 28), laiton, 0, -1.9, 0);
    roue.rotation.x = Math.PI / 2;
    g.add(roue);
    [-1, 1].forEach((sz) => {
      const c = objet(new THREE.SphereGeometry(0.075, 14, 8), gemme, 0, -1.9, sz * 0.095);
      c.scale.z = 0.5;
      g.add(c);
    });
    g.add(objet(new THREE.SphereGeometry(0.06, 10, 8), laiton, 0, -2.22, 0));
    return g;
  }

  // Écu en relief : face peinte (blason), tranche et bord en laiton.
  function ecu(l, h, carte) {
    const forme = new THREE.Shape();
    forme.moveTo(-l / 2, h / 2); forme.lineTo(l / 2, h / 2); forme.lineTo(l / 2, 0);
    forme.quadraticCurveTo(l / 2, -h * 0.35, 0, -h / 2);
    forme.quadraticCurveTo(-l / 2, -h * 0.35, -l / 2, 0);
    forme.closePath();
    carte.repeat.set(1 / l, 1 / h);
    carte.offset.set(0.5, 0.5);
    const e = objet(new THREE.ExtrudeGeometry(forme, { depth: 0.25, bevelEnabled: true, bevelThickness: 0.1, bevelSize: 0.16, bevelSegments: 2, curveSegments: 16 }),
      [new THREE.MeshStandardMaterial({ map: carte, roughness: 0.55, metalness: 0.1 }), laitonDecor()]);
    return e;
  }

  // Cheminée : manteau de pierre en arc surbaissé, consoles et tablette de chêne, hotte jusqu'au plafond,
  // foyer de briques noircies, chenets, bûches, lit de braises, flammes qui dansent, étincelles et fumée.
  // Repère : x le long du mur, y depuis le sol, z vers la salle.
  function cheminee(bois) {
    const H = SALLE.h;
    const ch = new THREE.Group();
    const pierreCh = texMaconnerie(51, 3, 32, 30, '#221b14');
    pierreCh.repeat.set(1 / 7, 1 / 7);
    const matCh = new THREE.MeshStandardMaterial({ map: pierreCh, bumpMap: pierreCh, bumpScale: 0.06, roughness: 0.95 });
    // Boîte dont les UV sont en unités monde, comme l'extrusion du manteau : même échelle de pierres partout.
    const boite = (l, h, p) => {
      const geo = new THREE.BoxGeometry(l, h, p);
      const uv = geo.attributes.uv;
      // Faces dans l'ordre +x, -x, +y, -y, +z, -z ; 4 sommets chacune
      [[p, h], [p, h], [l, p], [l, p], [l, h], [l, h]].forEach(([su, sv], f) => {
        for (let i = f * 4; i < f * 4 + 4; i++) uv.setXY(i, uv.getX(i) * su, uv.getY(i) * sv);
      });
      return geo;
    };

    const contour = new THREE.Shape();
    contour.moveTo(-10, 0); contour.lineTo(-6.5, 0); contour.lineTo(-6.5, 8);
    contour.quadraticCurveTo(-6.3, 10.2, 0, 10.5);
    contour.quadraticCurveTo(6.3, 10.2, 6.5, 8);
    contour.lineTo(6.5, 0); contour.lineTo(10, 0); contour.lineTo(10, 14); contour.lineTo(-10, 14); contour.closePath();
    const manteau = objet(new THREE.ExtrudeGeometry(contour, { depth: 2.6, bevelEnabled: true, bevelThickness: 0.15, bevelSize: 0.15, bevelSegments: 2, curveSegments: 16 }), matCh, 0, 0, 0.15);
    ch.add(manteau);
    // Frise moulurée, consoles et tablette
    ch.add(objet(boite(20.6, 1, 0.5), matCh, 0, 12.6, 3));
    [-8.6, 8.6].forEach((x) => {
      ch.add(objet(boite(1.3, 1.8, 1.4), matCh, x, 13.1, 3.5));
      ch.add(objet(boite(1.3, 0.6, 1.9), matCh, x, 13.8, 3.6));
    });
    ch.add(objet(new THREE.BoxGeometry(22, 0.8, 4.8), bois, 0, 14.4, 2.4));
    // Hotte, légèrement en retrait
    ch.add(objet(boite(16, H - 14.8, 2.8), matCh, 0, 14.8 + (H - 14.8) / 2, 1.4));

    // Foyer : fond et joues en briques noircies, sole de briques, âtre de pierre devant
    const matFoyer = new THREE.MeshStandardMaterial({ map: texFoyer(), roughness: 1 });
    const fondFoyer = new THREE.Mesh(new THREE.PlaneGeometry(13, 10.6), matFoyer);
    fondFoyer.position.set(0, 5.3, 0.2);
    ch.add(fondFoyer);
    [-1, 1].forEach((sx) => {
      const joue = new THREE.Mesh(new THREE.PlaneGeometry(2.8, 8), matFoyer);
      joue.position.set(sx * 6.49, 4, 1.5);
      joue.rotation.y = -sx * Math.PI / 2;
      ch.add(joue);
    });
    const sole = new THREE.Mesh(new THREE.PlaneGeometry(13, 2.8), matFoyer);
    sole.rotation.x = -Math.PI / 2;
    sole.position.set(0, 0.02, 1.5);
    ch.add(sole);
    ch.add(objet(boite(23, 0.5, 5), matCh, 0, 0.25, 5.4));
    // Suie au-dessus de l'ouverture et sur la hotte
    const s1 = suie(12, 5, 0.6);
    s1.position.set(0, 11.6, 2.92);
    const s2 = suie(9, 6, 0.35);
    s2.position.set(0, 16.5, 2.83);
    ch.add(s1, s2);

    // Chenets de fer à pommeaux de laiton
    const fer = matDecor(0x1a1612, { metalness: 0.6, roughness: 0.5 });
    [-3.2, 3.2].forEach((x) => {
      ch.add(objet(new THREE.CylinderGeometry(0.16, 0.2, 2.4, 8), fer, x, 1.2, 3.6));
      ch.add(objet(new THREE.SphereGeometry(0.34, 10, 8), laitonDecor(), x, 2.55, 3.6));
      ch.add(objet(new THREE.BoxGeometry(0.7, 0.2, 0.7), fer, x, 0.1, 3.6));
      ch.add(objet(new THREE.BoxGeometry(0.22, 0.22, 3.2), fer, x, 0.9, 2.1));
    });
    // Bûches écorcées, charbonneuses dessous
    const ecorce = new THREE.MeshStandardMaterial({ color: 0x2c1c12, roughness: 1, emissive: 0x3a0f02, emissiveIntensity: 0.6, flatShading: true });
    [[0, 1.45, 1.6, 0, 0.05], [0.3, 1.5, 2.7, 0, -0.06], [-0.4, 2.35, 2.15, 0.12, 0.1]].forEach(([x, y, z, rz, ry]) => {
      const b = objet(new THREE.CylinderGeometry(0.58, 0.62, 8, 9), ecorce, x, y, z);
      b.rotation.set(0, ry, Math.PI / 2 + rz);
      ch.add(b);
      [-1, 1].forEach((sx) => {
        const bout = new THREE.Mesh(new THREE.CircleGeometry(0.58, 9), new THREE.MeshBasicMaterial({ color: 0x5a2a12 }));
        bout.position.set(x + sx * 4.01, y, z);
        bout.rotation.y = sx * Math.PI / 2;
        ch.add(bout);
      });
    });
    const matBraises = new THREE.MeshBasicMaterial({ map: texBraises(), transparent: true });
    const braises = new THREE.Mesh(new THREE.PlaneGeometry(10, 3.6), matBraises);
    braises.rotation.x = -Math.PI / 2;
    braises.position.set(0, 0.06, 2.1);
    ch.add(braises);

    // Flammes : sprites qui s'étirent et se balancent chacun à son rythme
    const langues = [];
    const alea = generateur(99);
    for (let i = 0; i < 18; i++) {
      const coeur = i >= 12;
      const m = new THREE.SpriteMaterial({ map: texFlammeFeu(), color: coeur ? 0xfff0c0 : 0xff9a50, blending: THREE.AdditiveBlending, depthWrite: false, transparent: true });
      const sp = new THREE.Sprite(m);
      sp.center.set(0.5, 0.1);
      const x0 = (alea() - 0.5) * (coeur ? 5 : 7.5);
      const y0 = coeur ? 1.6 + alea() * 0.6 : 1.3 + alea() * 1.1;
      const z0 = 1.5 + alea() * 1.4;
      const [w, h] = coeur ? [0.9 + alea() * 0.5, 1.8 + alea() * 1.4] : [1.4 + alea() * 0.9, 3 + alea() * 2.8 - Math.abs(x0) * 0.3];
      sp.position.set(x0, y0, z0);
      // Dans le casque, une langue sur deux suffit (chaque sprite est un appel de dessin, et deux fois : un par œil).
      if (i % 2) sp.userData.horsVR = true;
      ch.add(sp);
      langues.push({ sp, x0, w, h, ph: alea() * 10, v: 5 + alea() * 5 });
    }
    // Étincelles qui montent en tourbillonnant
    const N = 70;
    const pos = new Float32Array(N * 3);
    const etin = [];
    const naitre = (e, i, t0) => {
      e.x = (alea() - 0.5) * 6; e.y = 1.6 + alea(); e.z = 1.6 + alea() * 1.2;
      e.vy = 2 + alea() * 3; e.vie = 0.8 + alea() * 2.2; e.age = t0; e.ph = alea() * 10;
      pos.set([e.x, e.y, e.z], i * 3);
    };
    for (let i = 0; i < N; i++) { const e = {}; naitre(e, i, alea() * 2.5); etin.push(e); }
    const geoEtin = new THREE.BufferGeometry();
    geoEtin.setAttribute('position', new THREE.BufferAttribute(pos, 3));
    const points = new THREE.Points(geoEtin, new THREE.PointsMaterial({
      map: texTache(), color: 0xffb050, size: 0.22, transparent: true, blending: THREE.AdditiveBlending, depthWrite: false,
    }));
    ch.add(points);
    // Fumée : volutes grises qui montent dans la hotte
    const fumees = [];
    for (let i = 0; i < 6; i++) {
      const sp = new THREE.Sprite(new THREE.SpriteMaterial({ map: texTache(), color: 0x6a625a, transparent: true, opacity: 0, depthWrite: false }));
      sp.userData.horsVR = true;   // à peine visible : pas dans le casque
      ch.add(sp);
      fumees.push({ sp, t: i / 6, x: (alea() - 0.5) * 3 });
    }
    // Lumière du feu : une grande pour la salle, une petite qui fait rougeoyer le foyer
    const lumFeu = new THREE.PointLight(0xff7a30, 1.7, 80, 1.4);
    lumFeu.position.set(0, 4, 7);
    const lumFoyer = new THREE.PointLight(0xff6020, 1.2, 14, 2);
    lumFoyer.position.set(0, 3, 2.5);
    ch.add(lumFeu, lumFoyer);

    anims.push((t, dt) => {
      langues.forEach((l) => {
        const n = Math.sin(t * l.v + l.ph) * 0.5 + Math.sin(t * l.v * 2.3 + l.ph * 1.7) * 0.3 + Math.sin(t * l.v * 5.1 + l.ph) * 0.2;
        l.sp.scale.set(l.w * (1 - n * 0.12), l.h * (1 + n * 0.32), 1);
        l.sp.position.x = l.x0 + Math.sin(t * l.v * 0.6 + l.ph) * 0.18;
        l.sp.material.opacity = 0.7 + n * 0.25;
      });
      etin.forEach((e, i) => {
        e.age += dt;
        if (e.age > e.vie) { naitre(e, i, 0); return; }
        e.y += e.vy * dt;
        e.x += Math.sin(t * 3 + e.ph) * dt * 0.8;
        e.z += Math.cos(t * 2.3 + e.ph) * dt * 0.4;
        pos.set([e.x, e.y, e.z], i * 3);
      });
      geoEtin.attributes.position.needsUpdate = true;
      fumees.forEach((f) => {
        f.t = (f.t + dt * 0.12) % 1;
        f.sp.position.set(f.x + Math.sin(t * 0.7 + f.x) * 0.6, 5 + f.t * 9, 1.2);
        f.sp.scale.setScalar(2 + f.t * 4);
        f.sp.material.opacity = Math.sin(f.t * Math.PI) * 0.14;
      });
      const n = Math.sin(t * 7.3) * 0.5 + Math.sin(t * 13.1 + 1) * 0.3 + Math.sin(t * 23 + 2) * 0.2;
      lumFeu.intensity = 1.7 * (1 + n * 0.15);
      lumFoyer.intensity = 1.2 * (1 + n * 0.25);
      matBraises.color.setScalar(0.85 + Math.sin(t * 1.7) * 0.1 + n * 0.05);
    });

    // Blason de la maison au-dessus du manteau, deux épées croisées derrière
    const blason = ecu(5, 6.2, texBlason());
    blason.position.set(0, 21, 2.95);
    ch.add(blason);
    [-1, 1].forEach((sx) => {
      // Garde de chaque côté sous l'écu, lames croisées derrière lui, pointes qui dépassent en haut
      const e = epee(12);
      e.position.set(sx * 3.4, 16.9, 2.88);
      e.rotation.z = sx * 0.62;
      ch.add(e);
    });
    return ch;
  }

  // Porte-épées : deux montants, une traverse à encoches où pendent trois épées, une auge pour les pointes.
  function porteEpees(bois) {
    const g = new THREE.Group();
    [-4.3, 4.3].forEach((x) => g.add(objet(new THREE.BoxGeometry(0.6, 11.5, 0.7), bois, x, 5.75, 0.5)));
    g.add(objet(new THREE.BoxGeometry(9.6, 0.7, 0.9), bois, 0, 10.6, 0.6));
    g.add(objet(new THREE.BoxGeometry(9.6, 0.5, 1.8), bois, 0, 1.2, 1));
    g.add(objet(new THREE.BoxGeometry(9.6, 0.7, 0.3), bois, 0, 1.6, 1.85));
    [-2.6, 0, 2.6].forEach((x, i) => {
      const e = epee(8.6 - i * 0.4);
      e.rotation.z = Math.PI;
      e.position.set(x, 11.15, 1.25);
      g.add(e);
    });
    return g;
  }

  // Bouclier rond de bois peint, cerclé de fer, umbo de laiton.
  function bouclierRond() {
    const [cv, ctx] = toile(256, 256);
    ctx.fillStyle = '#e3d6b0';
    ctx.fillRect(0, 0, 256, 256);
    ctx.fillStyle = '#7a1f22';
    for (let i = 0; i < 8; i += 2) { ctx.beginPath(); ctx.moveTo(128, 128); ctx.arc(128, 128, 130, (i / 8) * Math.PI * 2, ((i + 1) / 8) * Math.PI * 2); ctx.fill(); }
    const alea = generateur(3);
    for (let i = 0; i < 400; i++) {
      ctx.fillStyle = `rgba(${alea() < 0.5 ? '0,0,0' : '255,255,255'},${0.05 + alea() * 0.1})`;
      ctx.fillRect(alea() * 256, alea() * 256, 2 + alea() * 6, 1.5);
    }
    const g = new THREE.Group();
    const disque = objet(new THREE.CylinderGeometry(2.2, 2.2, 0.25, 32), [matLisse(0x3a2416), new THREE.MeshStandardMaterial({ map: texture(cv), roughness: 0.8 }), matLisse(0x3a2416)]);
    disque.rotation.x = Math.PI / 2;
    g.add(disque);
    g.add(objet(new THREE.TorusGeometry(2.2, 0.1, 6, 32), matDecor(0x2a2622, { metalness: 0.6 }), 0, 0, 0.12));
    const umbo = objet(new THREE.SphereGeometry(0.55, 16, 8, 0, Math.PI * 2, 0, Math.PI / 2), laitonDecor(), 0, 0, 0.12);
    umbo.rotation.x = Math.PI / 2;
    g.add(umbo);
    return g;
  }

  // Coffre de chêne bardé de fer.
  function coffre(bois) {
    const g = new THREE.Group();
    const fer = matDecor(0x1e1b18, { metalness: 0.6, roughness: 0.5 });
    g.add(objet(new THREE.BoxGeometry(7, 3.2, 3.6), bois, 0, 1.6, 0));
    const couvercle = objet(new THREE.CylinderGeometry(1.8, 1.8, 7, 16, 1, false, 0, Math.PI), bois, 0, 3.2, 0);
    couvercle.rotation.z = Math.PI / 2;
    couvercle.scale.set(0.45, 1, 1);
    g.add(couvercle);
    [-2.6, 0, 2.6].forEach((x) => {
      g.add(objet(new THREE.BoxGeometry(0.35, 3.25, 3.66), fer, x, 1.6, 0));
      const arc = objet(new THREE.CylinderGeometry(1.83, 1.83, 0.35, 16, 1, true, 0, Math.PI), fer, x, 3.2, 0);
      arc.rotation.z = Math.PI / 2;
      arc.scale.set(0.46, 1, 1);
      g.add(arc);
    });
    g.add(objet(new THREE.BoxGeometry(0.8, 1, 0.15), laitonDecor(), 0, 2.8, 1.85));
    return g;
  }

  // Toile d'araignée tendue dans un angle : centre, direction vers laquelle elle regarde, taille.
  function toileAraignee(centre, normale, l, h) {
    const m = new THREE.Mesh(new THREE.PlaneGeometry(l, h), new THREE.MeshBasicMaterial({
      map: texToileAraignee(), color: 0x8a8278, transparent: true, opacity: 0.45, side: THREE.DoubleSide, depthWrite: false,
    }));
    m.position.copy(centre);
    m.lookAt(centre.clone().add(normale));
    m.userData.horsVR = true;   // une seize de toiles, chacune son image : pas dans le casque
    scene.add(m);
  }

  function detailsSalle() {
    const { x: X, z: Z } = SALLE;
    const bois = new THREE.MeshStandardMaterial({ map: flancBois(), roughness: 0.6 });

    // Mur de gauche : porte-épées accroché au-dessus des boiseries, bouclier rond ; mur de droite : coffre
    const rack = porteEpees(bois);
    rack.position.set(-X + 0.05, Y_SOL + H_LAMBRIS - 0.6, 0);
    rack.rotation.y = Math.PI / 2;
    scene.add(rack);
    const bouclier = bouclierRond();
    bouclier.position.set(-X + 0.2, Y_SOL + 20, 7.2);
    bouclier.rotation.y = Math.PI / 2;
    scene.add(bouclier);
    const c = coffre(bois);
    c.position.set(X - 2.3, Y_SOL, 0);
    c.rotation.y = -Math.PI / 2;
    scene.add(c);

    // Suie au-dessus des torches
    [[X, -Math.PI / 2], [-X, Math.PI / 2]].forEach(([x, r]) => {
      const s = suie(3.5, 8, 0.45);
      s.position.set(x - Math.sign(x) * 0.06, Y_SOL + 23, zTorche(x));
      s.rotation.y = r;
      scene.add(s);
    });

    // Toiles d'araignée discrètes : angles de la salle, dessus des bibliothèques, coin du manteau
    const r2 = Math.SQRT1_2;
    [[1, 1], [1, -1], [-1, 1], [-1, -1]].forEach(([sx, sz]) => {
      [[Y_SOL + 17, 5], [Y_SOL + 31, 7]].forEach(([y, l]) => {
        const a = l / (2 * Math.SQRT2);
        toileAraignee(V(sx * (X - a), y, sz * (Z - a)), V(-sx * r2, 0, -sz * r2), l, l * 0.9);
      });
    });
    [X, -X].forEach((x) => [-15, 15].forEach((z) => {
      toileAraignee(V(x - Math.sign(x) * 0.7, Y_SOL + 17.6, z + 3), V(-Math.sign(x), 1, 0).normalize(), 4, 1.8);
    }));
    toileAraignee(V(-9.7, Y_SOL + 12.6, -Z + 3.4), V(1, -0.3, 1).normalize(), 2.4, 2);

    // Rayons de lune dans la brume, depuis les vitraux
    const matRayon = new THREE.MeshBasicMaterial({
      map: texRayon(), color: 0x7a90d0, transparent: true, opacity: 0.3, blending: THREE.AdditiveBlending,
      depthWrite: false, side: THREE.DoubleSide, fog: false,
    });
    [-9, 9].forEach((x) => {
      const haut = V(x, Y_SOL + H_LAMBRIS + 11, Z - 1);
      const bas = V(x * 0.55, Y_SOL, 9);
      const long = haut.distanceTo(bas);
      const g = new THREE.Group();
      [0, Math.PI / 2].forEach((ry) => {
        const p = new THREE.Mesh(new THREE.PlaneGeometry(6.5, long), matRayon);
        p.rotation.y = ry;
        g.add(p);
      });
      g.position.copy(haut).add(bas).multiplyScalar(0.5);
      g.quaternion.setFromUnitVectors(V(0, 1, 0), haut.clone().sub(bas).normalize());
      scene.add(g);
    });

    // Poussière en suspension dans la lumière au-dessus de la table
    const N = 240;
    const alea = generateur(12);
    const pos = new Float32Array(N * 3);
    for (let i = 0; i < N; i++) pos.set([(alea() - 0.5) * 26, -0.3 + alea() * 11, (alea() - 0.5) * 22], i * 3);
    const geo = new THREE.BufferGeometry();
    geo.setAttribute('position', new THREE.BufferAttribute(pos, 3));
    const poussiere = new THREE.Points(geo, new THREE.PointsMaterial({
      map: texTache(), color: 0xffe2b8, size: 0.07, transparent: true, opacity: 0.55, blending: THREE.AdditiveBlending, depthWrite: false,
    }));
    scene.add(poussiere);
    anims.push((t, dt) => {
      for (let i = 0; i < N; i++) {
        let y = pos[i * 3 + 1] + dt * (0.05 + (i % 7) * 0.01);
        if (y > 10.7) y = -0.3;
        pos[i * 3 + 1] = y;
        pos[i * 3] += Math.sin(t * 0.3 + i) * dt * 0.06;
        pos[i * 3 + 2] += Math.cos(t * 0.23 + i * 1.3) * dt * 0.06;
      }
      geo.attributes.position.needsUpdate = true;
    });
  }

  // À gauche, la torche laisse le centre du mur au porte-épées.
  const zTorche = (x) => (x < 0 ? -7 : 0);

  function flancBois() {
    const t = texBois(512, 512, '#33200f', 29);
    t.repeat.set(0.15, 0.15);
    return t;
  }

  // Plaque de nom en or, en relief : biseautée, filet gravé, deux rivets, nom gravé dessus.
  function texGravure(texte) {
    const [cv, ctx] = toile(1024, 160);
    ctx.font = 'bold 92px Georgia, "Times New Roman", serif';
    ctx.textAlign = 'center';
    ctx.textBaseline = 'middle';
    // Gravure : reflet clair en bas, creux sombre au-dessus.
    ctx.fillStyle = 'rgba(255,240,200,.55)';
    ctx.fillText(texte, 512, 84);
    ctx.fillStyle = '#4a2f0c';
    ctx.fillText(texte, 512, 80);
    return texture(cv);
  }
  const matOrPlaque = () => new THREE.MeshStandardMaterial({ color: 0xf4c65a, metalness: 0.35, roughness: 0.28, emissive: 0x6a4500, emissiveIntensity: 0.45 });

  function plaqueNom(ji, nom) {
    const g = new THREE.Group();
    const or = matOrPlaque();
    const L = 1.3, H = 0.19, e = 0.045;
    const plaque = new THREE.Mesh(new THREE.ExtrudeGeometry(rectArrondi(new THREE.Shape(), L, H, H), {
      depth: e, bevelEnabled: true, bevelThickness: 0.018, bevelSize: 0.022, bevelSegments: 3, curveSegments: 12,
    }), or);
    plaque.rotation.x = -Math.PI / 2;
    plaque.castShadow = true;
    plaque.receiveShadow = true;
    g.add(plaque);
    const dessus = e + 0.018;
    const filet = new THREE.Mesh(new THREE.ShapeGeometry(anneau([L - 0.07, H - 0.05, H - 0.05], [L - 0.09, H - 0.07, H - 0.07]), 10),
      new THREE.MeshStandardMaterial({ color: 0x7a5418, metalness: 0.4, roughness: 0.5 }));
    filet.rotation.x = -Math.PI / 2;
    filet.position.y = dessus + 0.001;
    g.add(filet);
    const nomMesh = new THREE.Mesh(new THREE.PlaneGeometry(2.05, 0.32),
      new THREE.MeshStandardMaterial({ map: texGravure(nom), transparent: true, metalness: 0.3, roughness: 0.5 }));
    nomMesh.rotation.x = -Math.PI / 2;
    nomMesh.position.y = dessus + 0.002;
    g.add(nomMesh);
    for (const sx of [-1, 1]) {
      const rivet = new THREE.Mesh(new THREE.SphereGeometry(0.035, 12, 6, 0, Math.PI * 2, 0, Math.PI / 2), or);
      rivet.position.set(sx * (L - 0.1), dessus, 0);
      rivet.castShadow = true;
      g.add(rivet);
    }
    g.position.set(0, 0.018, ji === 0 ? 5.98 : -5.98);
    if (ji === 1) g.rotation.y = Math.PI;
    scene.add(g);
    return g;
  }

  // Piste militaire : socle en bois verni cerclé de laiton, 19 cases qui se teintent vers la capitale
  // menacée (bleu côté joueur 1, rouge côté joueur 2), filets dorés entre les zones,
  // une tour fortifiée à chaque bout et un pion rouge tourné.
  const PISTE_X = -4.6;
  function construirePiste() {
    const g = new THREE.Group();
    piste = g;
    const x = PISTE_X;
    const demi = 9.5 * CASE;               // bout des cases
    const hz = demi + 0.38;                // le socle porte aussi les tours
    const bois = new THREE.MeshStandardMaterial({ map: texBois(256, 512, '#3a2212', 21), roughness: 0.5 });
    const laiton = matOrPlaque();
    const socle = new THREE.Mesh(new THREE.ExtrudeGeometry(rectArrondi(new THREE.Shape(), 0.27, hz, 0.12), {
      depth: 0.05, bevelEnabled: true, bevelThickness: 0.015, bevelSize: 0.015, bevelSegments: 2, curveSegments: 8,
    }), bois);
    socle.rotation.x = -Math.PI / 2;
    socle.position.set(x, 0.005, 0);
    socle.castShadow = true;
    socle.receiveShadow = true;
    g.add(socle);
    const yDessus = 0.07;
    const filet = new THREE.Mesh(new THREE.ShapeGeometry(anneau([0.235, hz - 0.035, 0.09], [0.22, hz - 0.05, 0.08]), 8), laiton);
    filet.rotation.x = -Math.PI / 2;
    filet.position.set(x, yDessus + 0.001, 0);
    g.add(filet);

    const bleu = new THREE.Color(0x2f5d9c), rouge = new THREE.Color(0xa8342b), neutre = new THREE.Color(0x8a6a48);
    const geoCase = new THREE.ExtrudeGeometry(rectArrondi(new THREE.Shape(), 0.17, CASE / 2 - 0.018, 0.025), {
      depth: 0.012, bevelEnabled: true, bevelThickness: 0.006, bevelSize: 0.006, bevelSegments: 1, curveSegments: 4,
    });
    for (let pos = -9; pos <= 9; pos++) {
      const a = Math.abs(pos);
      // pos > 0 : le pion avance vers la capitale du joueur 2 (côté −z, rouge).
      const couleur = pos === 0 ? new THREE.Color(0xd8c08a) : neutre.clone().lerp(pos > 0 ? rouge : bleu, a === 9 ? 0.9 : 0.12 + (a / 9) * 0.5);
      const c = new THREE.Mesh(geoCase, new THREE.MeshStandardMaterial({ color: couleur, roughness: 0.55 }));
      c.rotation.x = -Math.PI / 2;
      c.position.set(x, yDessus, -pos * CASE);
      c.receiveShadow = true;
      g.add(c);
      const pillage = Jeu.PILLAGES.find((p) => p.seuil === a);
      if (pillage && pos !== 0) {
        // Jeton de pillage : pièce d'or cerclée, plus grosse pour la plus forte perte.
        const j = new THREE.Group();
        const r = pillage.perte >= 5 ? 0.085 : 0.07;
        j.add(Object.assign(new THREE.Mesh(new THREE.CylinderGeometry(r, r, 0.025, 20), laiton), { castShadow: true }));
        const rebord = new THREE.Mesh(new THREE.TorusGeometry(r - 0.012, 0.006, 4, 20), laiton);
        rebord.rotation.x = Math.PI / 2;
        rebord.position.y = 0.0135;
        j.add(rebord);
        j.position.set(x, yDessus + 0.035, -pos * CASE);
        j.userData.cle = `${pos > 0 ? '+' : '-'}${a}`;
        g.add(j);
        jetons.push(j);
      }
    }
    // Filets dorés entre les zones : centre | 1-2 | 3-5 | 6-8 | capitale
    [0.5, 2.5, 5.5, 8.5].forEach((s) => [-1, 1].forEach((sens) => {
      const f = new THREE.Mesh(new THREE.BoxGeometry(0.36, 0.006, 0.012), laiton);
      f.position.set(x, yDessus + 0.019, sens * s * CASE);
      g.add(f);
    }));

    // Tours des capitales : fût de pierre, chemin de ronde crénelé, toit pointu et fanion.
    const pierre = new THREE.MeshStandardMaterial({ color: 0xd9cdb4, roughness: 0.85 });
    [[9, 1], [-9, 0]].forEach(([pos, ji]) => {
      const coul = new THREE.MeshStandardMaterial({ color: ji === 0 ? 0x3f74c9 : 0xc4473a, roughness: 0.5 });
      const tour = new THREE.Group();
      const ajout = (geo, mat, px, py, pz) => {
        const m = new THREE.Mesh(geo, mat);
        m.position.set(px, py, pz);
        m.castShadow = true;
        tour.add(m);
        return m;
      };
      ajout(new THREE.CylinderGeometry(0.13, 0.155, 0.34, 12), pierre, 0, 0.17, 0);
      ajout(new THREE.CylinderGeometry(0.165, 0.165, 0.05, 12), pierre, 0, 0.36, 0);
      for (let i = 0; i < 8; i++) {
        const a = (i / 8) * Math.PI * 2;
        ajout(new THREE.BoxGeometry(0.05, 0.05, 0.035), pierre, Math.sin(a) * 0.145, 0.405, Math.cos(a) * 0.145).rotation.y = a;
      }
      ajout(new THREE.ConeGeometry(0.13, 0.26, 12), coul, 0, 0.52, 0);
      ajout(new THREE.CylinderGeometry(0.006, 0.006, 0.16, 4), laiton, 0, 0.71, 0);
      const fanion = ajout(new THREE.PlaneGeometry(0.09, 0.055), new THREE.MeshStandardMaterial({ color: coul.color, side: THREE.DoubleSide }), 0.045, 0.76, 0);
      fanion.rotation.y = Math.PI / 2;
      // Porte, tournée vers la piste
      ajout(new THREE.BoxGeometry(0.06, 0.1, 0.02), new THREE.MeshStandardMaterial({ color: 0x3a2412 }), 0, 0.05, Math.sign(pos) * 0.145);
      // Affinée et recentrée pour tenir dans le filet doré sans allonger le socle (qui toucherait les zones des joueurs).
      tour.scale.set(0.78, 0.9, 0.78);
      tour.position.set(x, yDessus, -Math.sign(pos) * (demi + 0.19));
      g.add(tour);
    });

    // Pion de conflit : pion tourné rouge, bague dorée au col.
    pion = new THREE.Group();
    const rougePion = new THREE.MeshStandardMaterial({ color: 0xd2362c, roughness: 0.32, metalness: 0.1 });
    const corps = new THREE.Mesh(new THREE.LatheGeometry([
      [0, 0], [0.105, 0], [0.105, 0.025], [0.085, 0.04], [0.06, 0.09], [0.042, 0.19], [0.075, 0.215], [0.075, 0.23], [0.038, 0.245], [0, 0.245],
    ].map(([r, y]) => new THREE.Vector2(r, y)), 20), rougePion);
    const bague = new THREE.Mesh(new THREE.TorusGeometry(0.075, 0.008, 6, 20), laiton);
    bague.rotation.x = Math.PI / 2;
    bague.position.y = 0.222;
    const tete = new THREE.Mesh(new THREE.SphereGeometry(0.065, 16, 12), rougePion);
    tete.position.y = 0.3;
    [corps, bague, tete].forEach((m) => { m.castShadow = true; pion.add(m); });
    pion.position.set(x, yDessus + 0.018, 0);
    g.add(pion);
    scene.add(g);
  }

  // ---------- Entités (objets qui glissent vers leur cible) ----------

  function obtenir(cle, creer) {
    let e = entites.get(cle);
    if (!e) {
      e = { cle, obj: creer(), cible: null, lift: 0, pop: 0 };
      e.obj.userData.cle = cle;
      entites.set(cle, e);
      scene.add(e.obj);
    }
    e.vivant = true;
    return e;
  }

  function entiteCarte(c, age) {
    const face = new THREE.MeshStandardMaterial({ map: texCarte(c), roughness: 0.75 });
    const dosTex = texDos(age);
    const dos = new THREE.MeshStandardMaterial({ map: dosTex, roughness: 0.75 });
    const bord = matBordCarte();
    const g = new THREE.Group();
    const m = new THREE.Mesh(geoCarte, [bord, bord, face, dos, bord, bord]);
    m.castShadow = true;
    m.receiveShadow = true;
    g.add(m);
    const halo = new THREE.Mesh(geoHalo, matHalo);
    halo.rotation.x = -Math.PI / 2;
    halo.position.y = -CARTE.e / 2 + 0.003;
    halo.visible = false;
    g.add(halo);
    const badge = new THREE.Sprite(new THREE.SpriteMaterial({ depthTest: false }));
    badge.scale.set(0.24, 0.24, 1);
    badge.position.set(CARTE.l / 2 - 0.02, 0.08, -CARTE.p / 2 + 0.02);
    badge.renderOrder = 10;
    badge.visible = false;
    g.add(badge);
    // def : la carte, pour la réalité virtuelle (pas « carte », qui donne un aperçu même face cachée).
    g.userData = { face, halo, badge, maillage: m, def: c, dos: dosTex };
    m.userData.entite = g;
    return g;
  }

  // Tuile (monument, découverte) : même volume que les cartes, coins arrondis et arêtes biseautées. Le coin de la
  // forme est un peu plus rond que celui dessiné sur l'image : aucun coin transparent (noir) ne déborde.
  const TUILE = { e: 0.03, r: 0.05 };
  function entiteTuile(l, p, tex, sorte = 'monument') {
    const g = new THREE.Group();
    const mat = new THREE.MeshStandardMaterial({ map: tex, roughness: 0.8 });
    const bord = new THREE.MeshStandardMaterial({ color: sorte === 'monument' ? 0x9c7a3e : 0x2f8f4e, roughness: 0.7 });
    const dosTex = texDosTuile(sorte);
    const dos = new THREE.MeshStandardMaterial({ map: dosTex, roughness: 0.75 });
    const m = new THREE.Mesh(geometrieCarte(l, p, TUILE.e, { r: TUILE.r }), [bord, bord, mat, dos]);
    m.castShadow = true;
    m.receiveShadow = true;
    g.add(m);
    g.userData = { mat, dos: dosTex };
    return g;
  }

  // Bâtiment construit : le modèle 3D de la carte, mis à l'échelle de la grille de la cité.
  function entiteModele(c) {
    const g = new THREE.Group();
    const interieur = Modeles.objet(c);
    g.add(interieur);
    const hauteur = new THREE.Box3().setFromObject(interieur).max.y;
    let apport = null;
    const tex = texApport(c);
    if (tex) {
      apport = new THREE.Sprite(new THREE.SpriteMaterial({ map: tex, depthTest: false, depthWrite: false }));
      apport.renderOrder = 5;
      g.add(apport);
    }
    // Morceaux du décor (tout sauf le socle), avec leur pose finale : la construction les amène là.
    const pieces = interieur.children.slice(1).map((o) => ({
      o, pos: o.position.clone(), quat: o.quaternion.clone(), visible: o.visible,
      bas: new THREE.Box3().setFromObject(o).min.y,
    }));
    g.userData = { interieur, k: 0, carte: c, hauteur, apport, pieces };
    return g;
  }

  // Construction d'un bâtiment acheté : le socle surgit, puis les morceaux du décor arrivent
  // de tous côtés en tournoyant et s'emboîtent, du bas vers le haut.
  const CONSTRUCTION = { socle: 280, etalement: 380, piece: 300 };

  function lancerConstruction(e) {
    const u = e.obj.userData;
    const pieces = [...u.pieces].sort((a, b) => a.bas - b.bas);
    const n = pieces.length;
    pieces.forEach((p, i) => {
      const a = Math.random() * Math.PI * 2;
      const r = 2.5 + Math.random() * 1.5;
      p.ecart = V(Math.cos(a) * r, 2 + Math.random() * 2.5, Math.sin(a) * r);
      p.quatDepart = p.quat.clone().multiply(new THREE.Quaternion().setFromEuler(new THREE.Euler(
        (Math.random() - 0.5) * 2, (Math.random() - 0.5) * 4, (Math.random() - 0.5) * 2)));
      p.delai = n > 1 ? (i / (n - 1)) * CONSTRUCTION.etalement : 0;
      p.o.visible = false;
    });
    u.interieur.children[0].scale.setScalar(0.001);
    // Les morceaux n'arrivent qu'une fois le socle posé à sa place (et fini de surgir).
    const t0 = Math.max(e.t0 + e.duree, e.t0 + CONSTRUCTION.socle);
    u.construction = { debut: e.t0, t0, pieces };
    const maintenant = performance.now();
    // « Ding » de l'achat tout de suite ; « toc » quand le socle touche la table, au bout de son trajet ;
    // puis scie et marteau pendant que les morceaux s'assemblent, coupés en fondu à la fin de l'assemblage.
    Sons.jouer('achat');
    const pose = e.t0 + e.duree - maintenant;
    const fini = t0 + CONSTRUCTION.etalement + CONSTRUCTION.piece - maintenant + 150;
    Sons.jouer('poser', pose, { volume: 0.8 });
    Sons.jouer('scie', pose + 120, { duree: fini - pose - 120 });
    Sons.jouer('marteau', pose + 300, { duree: fini - pose - 300 });
    finPlacements = Math.max(finPlacements, t0 + CONSTRUCTION.etalement + CONSTRUCTION.piece);
  }

  function animerConstruction(u, maintenant) {
    const c = u.construction;
    const ts = clamp((maintenant - c.debut) / CONSTRUCTION.socle, 0, 1);
    // Montée avec léger dépassement (easeOutBack)
    const s = 1 + 2.70158 * (ts - 1) ** 3 + 1.70158 * (ts - 1) ** 2;
    u.interieur.children[0].scale.setScalar(Math.max(0.001, s));
    let fini = ts >= 1;
    for (const p of c.pieces) {
      const t = (maintenant - c.t0 - p.delai) / CONSTRUCTION.piece;
      if (t < 0) { fini = false; continue; }
      const q = Math.min(1, t);
      const ease = 1 - (1 - q) ** 3;
      p.o.visible = p.visible;
      p.o.position.copy(p.pos).addScaledVector(p.ecart, 1 - ease);
      p.o.quaternion.slerpQuaternions(p.quatDepart, p.quat, ease);
      if (q < 1) fini = false;
    }
    if (fini) u.construction = null;
  }

  // Un bâtiment compte des dizaines de petits morceaux, autant d'appels de dessin (et autant d'ombres).
  // Une fois bâti, il ne bouge plus que d'un bloc : ses morceaux sont fondus en un maillage par matériau.
  function fusionnerBatiment(u) {
    Modeles.fusionner(u.interieur);
    u.fusionne = true;
    u.pieces = [];
  }

  // Zone des bâtiments dans la cité (repère du joueur 1 ; celle du joueur 2 est en miroir).
  // À gauche des pièces, à droite des monuments et découvertes.
  const GRILLE = { x0: -3.4, x1: 1.1, z0: 2.95, z1: 5.5, pasMax: 0.85 };

  // Les bâtiments s'enchaînent ligne par ligne, avec un petit espace entre deux couleurs.
  // Une couleur n'est jamais coupée en deux : si elle ne tient pas au bout de la ligne, elle passe
  // entière à la ligne suivante (seule une couleur plus longue qu'une ligne en occupe plusieurs, à la suite).
  // On garde la plus grande case carrée pour laquelle tout loge dans la zone.
  const ECART_COULEUR = 0.4;    // en fraction de case

  function grilleCite(groupes) {
    for (let pas = GRILLE.pasMax; ; pas *= 0.97) {
      const pos = rangerCite(groupes, pas);
      if (pos.lignes <= Math.floor((GRILLE.z1 - GRILLE.z0) / pas + 1e-6) || pas < 0.2) return { pas, pos };
    }
  }

  function rangerCite(groupes, pas) {
    const L = GRILLE.x1 - GRILLE.x0;
    const pos = [];
    let x = 0;
    let ligne = 0;
    for (const n of groupes) {
      if (x > 0) {
        x += pas * ECART_COULEUR;
        if (x + n * pas > L + 1e-6) { x = 0; ligne++; }
      }
      for (let i = 0; i < n; i++) {
        if (x + pas > L + 1e-6) { x = 0; ligne++; }
        pos.push({ x: GRILLE.x0 + x + pas / 2, z: GRILLE.z0 + pas * (ligne + 0.5) });
        x += pas;
      }
    }
    pos.lignes = ligne + 1;
    return pos;
  }

  function placer(e, pos, rotY, flip, opts = {}) {
    const c = e.cible;
    const memeAngle = (a, b) => Math.abs(ecartAngle(a, b)) < 1e-3;
    if (c && c.pos.distanceTo(pos) < 1e-4 && memeAngle(c.rotY, rotY) && Math.abs(c.flip - flip) < 1e-3) return;
    const maintenant = performance.now();
    if (!c) e.actuel = { pos: opts.depuis ? opts.depuis.clone() : pos.clone().add(V(0, opts.chute || 0, 0)), rotY, flip };
    const rotDepart = e.actuel.rotY;
    e.depart = { pos: e.actuel.pos.clone(), rotY: rotDepart, flip: e.actuel.flip };
    e.cible = { pos: pos.clone(), rotY: rotDepart + ecartAngle(rotY, rotDepart), flip };
    const d = e.depart.pos.distanceTo(pos);
    e.t0 = maintenant + (opts.delai || 0);
    e.duree = opts.duree || 420 + d * 55;
    e.arc = opts.arc ?? (d > 1 ? Math.min(1.8, 0.4 + d * 0.14) : 0.22);
    e.fin = opts.fin || null;
    finPlacements = Math.max(finPlacements, e.t0 + e.duree);
    // Cartes et tuiles distribuées : un son de carte à chaque arrivée, les sons se chevauchent en cascade.
    const u = e.obj.userData;
    if (opts.chute && !u.interieur && !u.monument) Sons.jouer('carte', (opts.delai || 0) + e.duree * 0.9);
  }

  // Halo doré des cartes libres ; plus large, plein, à la couleur du joueur, sur la carte qu'il a choisie.
  function majHalo(e) {
    const u = e.obj.userData;
    if (!u.halo) return;
    const marquee = !!marque && e.cle === marque.cle;
    u.halo.material = marquee ? marque.mat : matHalo;
    u.halo.scale.setScalar(marquee ? 1.12 : 1);
    u.halo.visible = marquee || !!e.accessible;
  }

  // uid de la carte choisie (null : aucune) et couleur du joueur qui l'a choisie.
  function marquer(uid, couleur) {
    const avant = marque && entites.get(marque.cle);
    if (marque) marque.mat.dispose();
    marque = uid ? { cle: uid, mat: new THREE.MeshBasicMaterial({ color: couleur || 0xf2d27a, transparent: true, opacity: 0.95, depthWrite: false }) } : null;
    if (avant) majHalo(avant);
    const e = uid && entites.get(uid);
    if (e) majHalo(e);
  }

  function retirer(e) {
    scene.remove(e.obj);
    entites.delete(e.cle);
  }

  function majApparence(e, accessible, cout, dansMarche) {
    const u = e.obj.userData;
    e.accessible = accessible;
    majHalo(e);
    u.face.color.setHex(dansMarche && !accessible ? 0x8a8a8a : 0xffffff);
    if (accessible && cout) {
      const texte = cout.gratuit ? '0' : cout.introuvable ? '✕' : String(cout.total);
      u.badge.material.map = texBadge(texte, cout.possible);
      u.badge.material.needsUpdate = true;
      // Le cartouche GRATUIT est plus large que la pastille ronde : il déborde vers l'intérieur de la carte
      const large = texte === '0';
      u.badge.scale.set(large ? 0.56 : 0.24, large ? 0.21 : 0.24, 1);
      u.badge.position.x = CARTE.l / 2 - 0.02 - (large ? 0.16 : 0);
      u.badge.visible = true;
    } else {
      u.badge.visible = false;
    }
  }

  // Trésor du joueur (voir tresor.js), tourné pour que le coffre s'ouvre face à lui.
  function majPieces(ji, n, origine, sens, intro = false) {
    let groupe = pieces[ji];
    if (!groupe) {
      groupe = new THREE.Group();
      groupe.userData.n = -1;
      scene.add(groupe);
      pieces[ji] = groupe;
    }
    groupe.position.copy(origine);
    groupe.rotation.y = sens === 1 ? 0 : Math.PI;
    groupe.scale.setScalar(0.85);
    if (groupe.userData.n === n) return;
    groupe.userData.n = n;
    groupe.clear();
    const tresor = Tresor.construire(n);
    groupe.add(tresor);
    if (intro) attentes.push(chute(tresor, 300));
  }

  // Bandeau de production posé entre la cité et le marché : or, puis bois argile pierre, puis verre papyrus.
  // Chaque case porte le petit modèle 3D (fixe) de la ressource, et par-dessus, en HTML, ce qu'a (or) ou produit
  // (ressources) le joueur. Une ressource non produite est estompée.
  const GROUPES_PROD = [['or'], ['bois', 'argile', 'pierre'], ['verre', 'papyrus']];
  const PROD = { ecart: 0.5, l: 5.4, z: 2.3, taille: 0.62 };
  const bandeaux = [];

  function creerBandeau(ji) {
    const g = new THREE.Group();
    g.position.set(0, 0, ji === 0 ? PROD.z : -PROD.z);
    g.rotation.y = ji === 0 ? 0 : Math.PI;
    const nCases = GROUPES_PROD.flat().length + PROD.ecart * (GROUPES_PROD.length - 1);
    const pas = PROD.l / nCases;
    const cases = {};
    let x = -PROD.l / 2;
    GROUPES_PROD.forEach((groupe, gi) => {
      if (gi) x += PROD.ecart * pas;
      for (const r of groupe) {
        const modele = Icones.objet(r);
        // Mis à l'échelle sur sa plus grande dimension, posé sur le plateau.
        const boite = new THREE.Box3().setFromObject(modele);
        const dim = boite.getSize(V(0, 0, 0));
        const k = PROD.taille / Math.max(dim.x, dim.y, dim.z);
        const support = new THREE.Group();
        modele.scale.setScalar(k);
        modele.position.y = -boite.min.y * k;
        support.add(modele);
        support.position.set(x + pas / 2, 0, 0);
        const materiaux = [];
        modele.traverse((o) => {
          if (!o.isMesh) return;
          o.castShadow = true;
          o.material = Array.isArray(o.material) ? o.material.map((m) => m.clone()) : o.material.clone();
          materiaux.push(...[].concat(o.material));
        });
        materiaux.forEach((m) => { m.userData.opacite = m.opacity; m.userData.transparent = m.transparent; });
        g.add(support);
        const etiquette = document.createElement('span');
        etiquette.className = 'compte-prod';
        conteneur.append(etiquette);
        cases[r] = { r, support, modele, materiaux, etiquette, hauteur: dim.y * k, n: null };
        x += pas;
      }
    });
    g.userData = { cases, pas };
    scene.add(g);
    return g;
  }

  function majProduction(ji, j, intro = false) {
    if (typeof Icones === 'undefined' || !Icones.objet) return;
    const valeurs = { or: j.or, ...Jeu.production(j).fixe };
    let g = bandeaux[ji];
    if (!g) {
      g = bandeaux[ji] = creerBandeau(ji);
      if (intro) attentes.push(chute(g, 300));
    }
    for (const [r, c] of Object.entries(g.userData.cases)) {
      const n = valeurs[r] || 0;
      if (c.n === n) continue;
      c.n = n;
      c.etiquette.textContent = n;
      c.etiquette.classList.toggle('nul', !n);
      c.materiaux.forEach((m) => {
        m.transparent = n ? m.userData.transparent : true;
        m.opacity = n ? m.userData.opacite : m.userData.opacite * 0.4;
        m.needsUpdate = true;
      });
      if (compteursVR && !c.plaque) { creerCompteVR(c, g.userData.pas); orienterCompteursVR(); }
      if (c.plaque) dessinerCompteVR(c);
    }
  }

  // Dans le casque, les étiquettes de la page ne se voient pas : chaque case garde son modèle 3D fixe, comme
  // ailleurs, et porte son chiffre sur une petite plaque immobile, dressée face au joueur (tournée vers sa place,
  // jamais vers ses yeux : elle ne bouge pas). Les modèles sont fusionnés par vr.js (voir statiques).
  let compteursVR = false;
  let faceVR = 0;   // côté de la table où est assis le joueur du casque (0 : +z)
  function majCompteursVR(xr) {
    if (xr === compteursVR) return;
    compteursVR = xr;
    bandeaux.forEach((g) => g && Object.values(g.userData.cases).forEach((c) => {
      if (xr && !c.plaque) creerCompteVR(c, g.userData.pas);
      if (c.plaque) c.plaque.visible = xr;
    }));
    orienterCompteursVR();
  }

  // Les plaques des deux bandeaux se lisent depuis la place du joueur du casque.
  function orienterCompteursVR() {
    bandeaux.forEach((g, ji) => g && Object.values(g.userData.cases).forEach((c) => {
      if (c.plaque) c.plaque.rotation.y = (faceVR === 1 ? Math.PI : 0) - (ji === 0 ? 0 : Math.PI);
    }));
  }

  function creerCompteVR(c, pas) {
    const [cv, ctx] = toile(128, 128);
    // Sans test de profondeur : le chiffre reste lisible par-dessus le modèle de la ressource et ses voisins.
    const plaque = new THREE.Mesh(new THREE.PlaneGeometry(1, 1), new THREE.MeshBasicMaterial({ map: texture(cv), transparent: true, depthWrite: false, depthTest: false }));
    plaque.scale.setScalar(pas * 0.5);
    // Au pied du modèle, un peu devant et sur le côté : le chiffre ne cache pas l'icône.
    plaque.position.set(pas * 0.28, pas * 0.22, pas * 0.3);
    plaque.renderOrder = 12;
    plaque.userData.vivant = true;   // son image change : pas dans les blocs fusionnés
    c.plaque = plaque;
    c.ctxVR = ctx;
    c.support.add(plaque);
    dessinerCompteVR(c);
  }

  function dessinerCompteVR(c) {
    const ctx = c.ctxVR;
    ctx.clearRect(0, 0, 128, 128);
    ctx.globalAlpha = c.n ? 1 : 0.6;
    chiffre(ctx, String(c.n || 0), 64, 68, 48);
    ctx.globalAlpha = 1;
    c.plaque.material.map.needsUpdate = true;
  }

  // À chaque image : les chiffres suivent leur modèle à l'écran.
  const pointEcran = new THREE.Vector3();
  function majBandeaux() {
    const larg = conteneur.clientWidth;
    const haut = conteneur.clientHeight;
    const cache = biblio.k > 0.05 || !plateauGroupe.visible;
    bandeaux.forEach((g) => {
      if (!g) return;
      const { cases, pas } = g.userData;
      // Taille du chiffre : suit la taille d'une case à l'écran.
      camera.updateMatrixWorld();
      g.updateMatrixWorld();
      const a = pointEcran.set(0, 0, 0).applyMatrix4(g.matrixWorld).project(camera).clone();
      const b = pointEcran.set(pas, 0, 0).applyMatrix4(g.matrixWorld).project(camera);
      const px = Math.hypot((b.x - a.x) * larg / 2, (b.y - a.y) * haut / 2);
      const police = `${clamp(px * 0.42, 10, 30).toFixed(1)}px`;
      for (const c of Object.values(cases)) {
        const e = c.etiquette;
        pointEcran.set(0, c.hauteur * 0.5, 0).applyMatrix4(c.support.matrixWorld).project(camera);
        const visible = !cache && g.visible && pointEcran.z < 1 && Math.abs(pointEcran.x) < 1.05 && Math.abs(pointEcran.y) < 1.05;
        // On n'écrit dans la page que ce qui a changé : sinon le navigateur recalcule les styles à chaque image.
        const st = visible
          ? `translate(${((pointEcran.x + 1) / 2 * larg).toFixed(1)}px, ${((1 - pointEcran.y) / 2 * haut).toFixed(1)}px) translate(-50%, -50%)|${police}`
          : 'cache';
        if (e._st === st) continue;
        e._st = st;
        e.style.display = visible ? '' : 'none';
        if (!visible) continue;
        const [tr, fs] = st.split('|');
        e.style.transform = tr;
        e.style.fontSize = fs;
      }
    });
  }

  // ---------- Synchronisation avec l'état du jeu ----------

  // devant : joueur assis côté caméra (0 = côté +z, 1 = côté −z).
  // intro : premier dressage de la table, tout tombe d'en haut en cascade (une cascade par zone).
  function sync(s, { devant, intro = false }) {
    ombresSales = true;
    assis = devant;
    voulu.az = devant === 1 ? Math.PI : 0;
    const versLui = devant === 1 ? Math.PI : 0;
    for (const e of entites.values()) if (!e.sortie) e.vivant = false;

    // Marché
    let n = 0;
    let revelees = 0;
    // Pyramide : la rangée libre au départ côté +z, chaque rangée chevauche à moitié la précédente et repose dessus.
    // Les rangées se resserrent quand il y en a plus de 5, pour tenir sur le tapis.
    const pasRangee = Math.min(PAS_RANGEE, (4 * PAS_RANGEE) / (s.pyramide.length - 1));
    s.pyramide.forEach((rangee, r) => rangee.forEach((en, k) => {
      if (!en) return;
      const c = en.carte;
      const e = obtenir(c.uid, () => entiteCarte(c, AGE_NUM[c.age]));
      const acc = s.phase === 'jeu' && Jeu.estAccessible(r, k);
      const nouvelle = !e.cible;
      // Carte qui se retourne face visible : elle se soulève un peu en pivotant, les unes après les autres.
      const revelee = !nouvelle && en.visible && e.cible.flip > 1;
      placer(e, V(en.x * PAS_X, CARTE.e / 2 + r * (CARTE.e + 0.004), (r - (s.pyramide.length - 1) / 2) * pasRangee), versLui, en.visible ? 0 : Math.PI,
        revelee ? { delai: revelees++ * 70, duree: 600, arc: 0.35 }
          : !nouvelle ? {} : intro ? { chute: 11, delai: n++ * 70, duree: 900, arc: 0 } : { chute: 3.5, delai: n++ * 45, duree: 650, arc: 0 });
      e.marche = { r, k };
      // Carte face visible : son aperçu s'affiche au survol, même si elle n'est pas encore libre.
      e.apercu = en.visible ? apercuCarte(c) : null;
      majApparence(e, acc, acc ? Jeu.calculerCout(s.courant, c.cout, c) : null, true);
    }));

    // Cités
    s.joueurs.forEach((j, ji) => {
      const sens = ji === 0 ? 1 : -1;
      const rot = ji === 0 ? 0 : Math.PI;
      const P = (x, y, z) => V(x * sens, y, z * sens);

      // Bâtiments : rangés par catégorie, ligne par ligne, depuis le centre du plateau.
      // Recalculé à chaque achat : le nouveau bâtiment s'insère à sa place et les autres glissent pour lui faire de la place.
      const cite = [...j.cartes].sort((a, b) => ORDRE.indexOf(a.categorie) - ORDRE.indexOf(b.categorie)
        || AGE_NUM[a.age] - AGE_NUM[b.age] || a.name.localeCompare(b.name));
      const groupes = ORDRE.map((cat) => cite.filter((c) => c.categorie === cat).length).filter((n) => n);
      const { pas, pos } = grilleCite(groupes);
      const k = (pas * 0.46) / Modeles.RAYON_MAX;
      cite.forEach((c, i) => {
        const e = obtenir('mod|' + c.uid, () => entiteModele(c));
        // La carte qui vient d'être construite cède sa place au modèle, qui part de là où elle était.
        const carte = entites.get(c.uid);
        const depuis = !e.cible && carte && !carte.sortie ? carte.actuel.pos : null;
        if (carte) {
          if (survol === carte) survol = null;
          retirer(carte);
        }
        const { x, z } = pos[i];
        placer(e, P(x, 0, z), rot, 0, depuis ? { depuis } : e.cible ? {} : { chute: 2 });
        if (depuis) lancerConstruction(e);
        const u = e.obj.userData;
        if (!u.k) u.interieur.scale.setScalar(k);
        u.k = k;
        // L'étiquette suit la taille de la grille, sans devenir illisible quand la cité se remplit.
        if (u.apport) {
          const h = clamp(pas * 0.26, 0.15, 0.21);
          u.apport.scale.set(h * u.apport.material.map.userData.ratio, h, 1);
        }
      });

      // Monuments : le modèle 3D côté marché, la tuile de l'étape suivante devant lui, côté joueur.
      j.monuments.forEach((m, mi) => {
        // 4 monuments côte à côte, entre la cité et le bord du tapis.
        const x = 1.75 + mi * 1.0;
        const z = 4.15;
        const modele = obtenir(`monmod|${ji}|${mi}`, () => {
          const g = new THREE.Group();
          const interieur = Modeles.monument(m.def);
          interieur.scale.setScalar(0.98 / Modeles.MONUMENT.l);
          g.add(interieur);
          g.userData.monument = interieur;
          return g;
        });
        if (modele.obj.userData.construites !== m.construites) {
          if (modele.obj.userData.construites !== undefined) {
            modele.pop = 1;
            Sons.jouer('achat');
            // Dernière étape bâtie : petit feu d'artifice au-dessus du monument, une fois qu'il est retombé.
            if (m.construites === m.def.etapes.length) feuArtifice(P(x, 0, 3.35), 450);
          }
          modele.obj.userData.construites = m.construites;
          // Le modèle a ses propres parties : un monument achevé les montre toutes.
          modele.obj.userData.monument.userData.majEtapes(m.construites >= m.def.etapes.length ? Infinity : m.construites);
        }
        placer(modele, P(x, 0, 3.35), rot, 0, modele.cible ? {} : { chute: 2 });
        modele.apercu = apercuMonument(m);
        const t = obtenir(`mon|${ji}|${mi}`, () => {
          const [cv, ctx] = toile(384 * ECHELLE, 260 * ECHELLE);
          ctx.scale(ECHELLE, ECHELLE);
          const g = entiteTuile(0.96, 0.645, texture(cv));
          g.userData.ctx = ctx;
          return g;
        });
        const cle = `${m.def.id}|${m.construites}`;
        if (t.obj.userData.etat !== cle) {
          if (t.obj.userData.etat) t.pop = 1;
          t.obj.userData.etat = cle;
          suivreDefile(t.obj, () => {
            peindreMonument(t.obj.userData.ctx, m);
            t.obj.userData.mat.map.needsUpdate = true;
          });
        }
        placer(t, P(x, 0.045, z), rot, 0, t.cible ? {} : { chute: 2 });
        t.apercu = modele.apercu;
        // Cartes glissées sous la tuile, qui dépassent vers le joueur
        m.cartes.forEach((c, i) => {
          const e = obtenir(c.uid, () => entiteCarte(c, AGE_NUM[c.age]));
          placer(e, P(x + (i - (m.cartes.length - 1) / 2) * 0.34, CARTE.e / 2, z + 0.3), rot, Math.PI);
          e.obj.userData.maillage.material[3].map = texDos(AGE_NUM[c.age], true);
          e.marche = null;
          e.apercu = null;
          majApparence(e, false, null, false);
        });
      });

      j.decouvertes.forEach((d, i) => {
        const e = obtenir('dec|' + d.id, () => entiteTuile(0.9, 0.56, texDecouverte(d), 'decouverte'));
        placer(e, P(1.75 + i * 0.98, 0.02, 5.2), rot, 0);
        e.apercu = apercuDecouverte(d);
      });

      majPieces(ji, j.or, P(-3.98, 0, 4.3), sens, intro);
      majProduction(ji, j, intro);
      if (!plaques[ji] || plaques[ji].userData.nom !== j.nom) {
        if (plaques[ji]) scene.remove(plaques[ji]);
        plaques[ji] = plaqueNom(ji, j.nom);
      }
    });

    // Découvertes disponibles
    s.decouvertesVisibles.forEach((d, i) => {
      const e = obtenir('dec|' + d.id, () => entiteTuile(0.9, 0.56, texDecouverte(d), 'decouverte'));
      placer(e, V(3.55, 0.02, (i - 1.5) * 0.8), versLui, 0,
        e.cible ? {} : intro ? { chute: 11, delai: i * 180, duree: 900, arc: 0 } : { chute: 2 });
      e.apercu = apercuDecouverte(d);
    });

    // Piste militaire
    pion.userData.cible = -s.militaire.pos * CASE;
    jetons.forEach((j) => { j.userData.pris = !!s.militaire.pillages[j.userData.cle]; });

    // Ce qui a quitté le jeu : carte vendue (vers les pièces du vendeur) ou retirée.
    for (const e of [...entites.values()]) {
      if (e.vivant || e.sortie) continue;
      e.sortie = true;
      const vendeur = ventes.get(e.cle);
      ventes.delete(e.cle);
      if (survol === e) survol = null;
      if (e.obj.userData.halo) majApparence(e, false, null, false);
      const dest = vendeur !== undefined ? pieces[vendeur].position.clone().add(V(0, 0.4, 0)) : e.actuel.pos.clone().add(V(0, 3, 0));
      placer(e, dest, e.actuel.rotY, 0, { fin: retirer, arc: 1.2, duree: 650 });
      if (vendeur !== undefined) Sons.jouer('vente', 550);
    }
  }
  const plaques = [];

  // Feu d'artifice : trois bouquets en boule éclatent au-dessus de `pos`, l'un après l'autre ;
  // leurs étincelles filent vers l'extérieur, ralenties par l'air, puis retombent en s'éteignant.
  const COULEURS_FEU = [0xffc21a, 0xff3b2e, 0x2fb4ff, 0x4be04b, 0xff3fc8];

  function feuArtifice(pos, delai = 0) {
    const couleurs = [...COULEURS_FEU].sort(() => Math.random() - 0.5);
    for (let b = 0; b < 3; b++) {
      const n = 110;
      const centre = pos.clone().add(V((Math.random() - 0.5) * 1.2, 2.3 + Math.random() * 0.7, (Math.random() - 0.5) * 1.2));
      const vitesses = [];
      for (let i = 0; i < n; i++) {
        // Directions réparties sur la sphère, vitesse presque égale : le bouquet reste rond.
        const y = Math.random() * 2 - 1;
        const a = Math.random() * Math.PI * 2;
        const r = Math.sqrt(1 - y * y);
        vitesses.push(V(Math.cos(a) * r, y, Math.sin(a) * r).multiplyScalar(3.2 + Math.random() * 0.4));
      }
      const geo = new THREE.BufferGeometry();
      const positions = new Float32Array(n * 3);
      geo.setAttribute('position', new THREE.BufferAttribute(positions, 3));
      const mat = new THREE.PointsMaterial({
        // Mélange normal : en mode additif les couleurs blanchissent sur le bois clair.
        map: texTache(), color: couleurs[b], size: 0.34, transparent: true, opacity: 0, depthWrite: false,
      });
      const points = new THREE.Points(geo, mat);
      points.frustumCulled = false;
      scene.add(points);
      const duree = 1700;
      anim(duree, (t) => {
        const s = (t * duree) / 1000;
        const elan = (1 - Math.exp(-s * 3.5)) / 3.5;   // l'air freine l'étincelle
        const chute = 0.55 * s * s;
        vitesses.forEach((v, i) => {
          positions[i * 3] = centre.x + v.x * elan;
          positions[i * 3 + 1] = centre.y + v.y * elan - chute;
          positions[i * 3 + 2] = centre.z + v.z * elan;
        });
        geo.attributes.position.needsUpdate = true;
        mat.opacity = t < 0.04 ? t / 0.04 : 1 - Math.max(0, (t - 0.45) / 0.55) ** 1.5;
        mat.size = 0.34 * (1 - t * 0.55);
      }, delai + b * 380).then(() => {
        scene.remove(points);
        geo.dispose();
        mat.dispose();
      });
    }
  }

  function vente(uid, ji) { ventes.set(uid, ji); }

  // ---------- Animation de début de partie ----------

  // Petites animations à durée fixe, menées par la boucle de rendu : maj(t) reçoit t de 0 à 1.
  const tweens = new Set();
  const attentes = [];          // chutes en cours pendant le dressage de la table
  let finPlacements = 0;        // fin du dernier déplacement d'entité lancé

  function anim(duree, maj, delai = 0) {
    return new Promise((fin) => tweens.add({ t0: performance.now() + delai, duree: Math.max(1, duree), maj, fin }));
  }
  const attendre = (ms) => anim(ms, () => {});
  const sortie3 = (t) => 1 - (1 - t) ** 3;
  const douce = (t) => (t < 0.5 ? 4 * t * t * t : 1 - ((-2 * t + 2) ** 3) / 2);

  // L'objet tombe de `haut` au-dessus de sa place (hors du champ), touche le plateau et rebondit à peine.
  function chute(obj, delai, haut = 11, duree = 800) {
    const y = obj.position.y;
    obj.position.y = y + haut;
    return anim(duree, (t) => {
      obj.position.y = t < 0.72 ? y + haut * (1 - (t / 0.72) ** 2) : y + 0.12 * Math.sin(((t - 0.72) / 0.28) * Math.PI);
    }, delai);
  }

  // Table vide : plus de plateau, de tapis, de noms, de pièces ni de bandeaux de production ; la caméra revient en vue globale côté joueur 1.
  function introPreparer() {
    verrou = true;
    glisse = null;
    appui = null;
    survol = null;
    doigts.clear();
    deux = null;
    clearTimeout(minuteurSurvol);
    if (survolDoigt) finSurvolDoigt();
    renderer.domElement.style.cursor = '';
    for (const e of [...entites.values()]) retirer(e);
    ventes.clear();
    plaques.forEach((p) => p && scene.remove(p));
    plaques.length = 0;
    pieces.forEach((g) => g && scene.remove(g));
    pieces.length = 0;
    // Bandeaux de production : les modèles 3D des ressources et leurs chiffres partent avec la table ; ils retombent à l'intro.
    bandeaux.forEach((g) => {
      if (!g) return;
      scene.remove(g);
      Object.values(g.userData.cases).forEach((c) => {
        c.etiquette.remove();
        c.materiaux.forEach((m) => m.dispose());   // matériaux clonés pour ce bandeau
      });
    });
    bandeaux.length = 0;
    // Chandelles neuves pour la nouvelle partie : elles ne fondront qu'une fois le jeu ouvert.
    figerBougies();
    fonte.p = 0;
    bougies.forEach((b) => majBougie(b, 0));
    plateauGroupe.visible = false;
    TAPIS.forEach((t) => { derouler(t, 0); t.rouleau.visible = false; });
    piste.visible = false;
    pion.userData.cible = undefined;
    pion.position.z = 0;
    jetons.forEach((j) => { j.userData.pris = false; j.scale.setScalar(1); });
    vue = VUES.findIndex((v) => v.id === 'globale');
    Object.assign(voulu, { az: 0, dAz: 0, dPol: 0, zoom: 1, panX: 0, panZ: 0 });
  }

  // Place la caméra d'emblée du côté du joueur `devant`, sans faire le tour de la table.
  function asseoir(devant) {
    voulu.az = devant === 1 ? Math.PI : 0;
    cam.az = voulu.az;
  }

  // Le plateau nu descend doucement sur la nappe en apparaissant.
  function introPlateau() {
    const mats = new Set();
    plateauGroupe.traverse((o) => { if (o.material) [].concat(o.material).forEach((m) => mats.add(m)); });
    mats.forEach((m) => { m.transparent = true; m.opacity = 0; m.needsUpdate = true; });
    plateauGroupe.visible = true;
    Sons.jouer('poser', 700, { volume: 1.4, vitesse: 0.8 });   // plateau : plus lourd et plus grave
    return anim(1100, (t) => {
      plateauGroupe.position.y = 1.5 * (1 - sortie3(t));
      mats.forEach((m) => { m.opacity = Math.min(1, t * 1.6); });
    }).then(() => mats.forEach((m) => { m.transparent = false; m.opacity = 1; m.needsUpdate = true; }));
  }

  // Les plaques dorées glissent depuis la gauche de chaque joueur (−x pour le joueur 1, +x pour celui d'en face),
  // flottent un instant au-dessus de leur place puis tombent sur le plateau.
  function introBandeaux(noms) {
    return Promise.all(noms.map((nom, ji) => {
      const p = plaqueNom(ji, nom);
      p.userData.nom = nom;
      plaques[ji] = p;
      const x0 = ji === 0 ? -16 : 16;
      const h = 2.2;
      const y = p.position.y;
      p.position.set(x0, h, p.position.z);
      return anim(1400, (t) => {
        const q = sortie3(t);
        p.position.x = x0 * (1 - q);
        p.position.y = h + Math.sin(t * Math.PI * 3) * 0.12 * (1 - q);
        p.rotation.x = Math.sin(t * Math.PI * 4) * 0.12 * (1 - q);
      }, ji * 250)
        .then(() => anim(380, (t) => { p.position.y = y + h * (1 - t * t); p.rotation.x = 0; }))
        .then(() => {
          impact(p.position);
          Sons.jouer('poser');
          return anim(300, (t) => { p.position.y = y + Math.sin(t * Math.PI) * 0.06; });
        });
    }));
  }

  let texLisere = null;

  // Contact d'une plaque : un liseré de lumière s'élargit autour d'elle et un peu de poussière s'envole.
  function impact(pos) {
    if (!texLisere) {
      const [cv, ctx] = toile(512, 128);
      ctx.shadowColor = '#ffd77a';
      ctx.shadowBlur = 30;
      ctx.strokeStyle = '#ffe18c';
      ctx.lineWidth = 10;
      ctx.beginPath(); ctx.roundRect(40, 34, 432, 60, 30); ctx.stroke();
      texLisere = texture(cv);
    }
    const lueur = new THREE.Mesh(
      new THREE.PlaneGeometry(PLAQUE.l * 512 / 432, PLAQUE.p * 128 / 60),
      new THREE.MeshBasicMaterial({ map: texLisere, transparent: true, blending: THREE.AdditiveBlending, depthWrite: false }),
    );
    lueur.rotation.x = -Math.PI / 2;
    lueur.position.set(pos.x, 0.05, pos.z);
    scene.add(lueur);

    const geo = new THREE.SphereGeometry(0.03, 6, 4);
    const mat = new THREE.MeshBasicMaterial({ color: 0xeadcb4, transparent: true, depthWrite: false });
    const grains = Array.from({ length: 22 }, (_, i) => {
      const a = (i / 22) * Math.PI * 2;
      const d = new THREE.Mesh(geo, mat);
      d.userData = { x: pos.x + Math.cos(a) * PLAQUE.l * 0.5, z: pos.z + Math.sin(a) * PLAQUE.p * 0.6, vx: Math.cos(a) * 0.5, vz: Math.sin(a) * 0.35, vy: 0.25 + (i % 3) * 0.1 };
      scene.add(d);
      return d;
    });
    anim(650, (t) => {
      lueur.scale.setScalar(1 + sortie3(t) * 0.35);
      lueur.material.opacity = 1 - t;
      mat.opacity = 0.8 * (1 - t);
      grains.forEach((d) => {
        const u = d.userData;
        d.position.set(u.x + u.vx * sortie3(t), 0.04 + u.vy * Math.sin(t * Math.PI), u.z + u.vz * sortie3(t));
      });
    }).then(() => {
      [lueur, ...grains].forEach((o) => scene.remove(o));
      lueur.geometry.dispose();
      lueur.material.dispose();
      geo.dispose();
      mat.dispose();
    });
  }

  // Feutrine d'une autre couleur pour le tapis i (les cités prennent la couleur choisie par leur joueur).
  function teindreTapis(i, couleur) {
    const t = TAPIS[i];
    if (!couleur || t.couleur === couleur) return;
    t.couleur = couleur;
    const ancienne = t.mesh.material.map;
    t.mesh.material.map = texTapis(t.l, t.p, couleur, 42 + i * 7);
    ancienne.dispose();
    const tex = texRouleau(couleur);
    const [cote, tranche] = t.cyl.material;
    cote.map.dispose();
    tranche.map.dispose();
    cote.map = tex.cote;
    tranche.map = tex.tranche;
  }

  // Chaque tapis arrive roulé, se pose au bord de sa zone et se déroule ; le rouleau maigrit à mesure qu'il avance.
  // couleurs : feutrine des deux cités (joueur 1, joueur 2).
  function introTapis(couleurs = []) {
    couleurs.forEach((c, i) => teindreTapis(i, c));
    return deroulerTapis(TAPIS);
  }

  // Chaque tapis de la liste tombe roulé au bord de sa zone puis se déroule, l'un après l'autre (pas de 200 ms).
  function deroulerTapis(liste, pas = 200) {
    return Promise.all(liste.map((t, i) => {
      const long = t.axe === 'x' ? t.W : t.P;
      // Le rouleau ne parcourt que la partie visible de la toile : il s'épuise pile au bout du tapis, sans le dépasser.
      const vide = MARGE_TAPIS - BORD_TAPIS;
      const course = long - 2 * vide;
      const rc = 0.012;
      const r = t.rouleau;
      const poser = (p, y = 0) => {
        const bord = derouler(t, (vide + p * course) / long);
        const rr = Math.sqrt(t.r0 * t.r0 * (1 - p) + rc * rc);
        t.cyl.scale.set(rr, 1, rr);
        // Le rouleau reste entre les deux bouts du tapis : il part en s'appuyant sur le début,
        // et finit son bord avant aligné sur la fin, sans la dépasser.
        const c = bord + t.sens * rr * (1 - 2 * p);
        const y0 = t.y ?? 0.002;
        if (t.axe === 'x') r.position.set(c, rr + y0 + y, t.z);
        else r.position.set(t.x, rr + y0 + y, c);
        const angle = (p * course) / ((t.r0 + rc) / 2);
        if (t.axe === 'x') r.rotation.set(0, 0, -t.sens * angle);
        else r.rotation.set(t.sens * angle, 0, 0);
      };
      const h = 3.5;
      poser(0, h);
      Sons.jouer('tapisTombe', i * pas + 650 * 0.75);
      Sons.jouer('tapisDeroule', i * pas + 650);
      return anim(650, (k) => {
        r.visible = true;
        poser(0, k < 0.75 ? h * (1 - (k / 0.75) ** 2) : 0.08 * Math.sin(((k - 0.75) / 0.25) * Math.PI));
      }, i * pas)
        .then(() => anim(1300 + long * 60, (k) => poser(douce(k))))
        .then(() => anim(160, (k) => r.scale.setScalar(1 - k)))
        .then(() => { r.visible = false; r.scale.setScalar(1); });
    }));
  }

  // Les derniers éléments tombent en même temps, chaque zone en cascade : marché, découvertes, piste, pièces.
  function introDetails(s, devant = 0) {
    attentes.length = 0;
    finPlacements = 0;
    piste.visible = true;
    piste.children.forEach((o, i) => attentes.push(chute(o, i * 45)));
    sync(s, { devant, intro: true });
    return Promise.all([...attentes.splice(0), attendre(finPlacements - performance.now())]);
  }

  // ---------- Bibliothèque : quatre livres sur la tablette de la cheminée ----------
  // La caméra quitte la table pour la cheminée ; le livre choisi glisse de la tablette, vient devant la caméra
  // et s'ouvre. Chaque couleur de cartes est un chapitre qui commence sur une nouvelle page ; les pages se tournent.
  // Repère d'un livre : dos en x = 0 (pages de droite en x > 0), y le long du dos, z vers le lecteur.

  const LIVRE = { l: 3, h: 4, c: 0.07, t: 0.3, deb: 0.09 };   // page, hauteur, plat, bloc de pages d'un côté, débord des plats
  LIVRE.e = 2 * LIVRE.c + 2 * LIVRE.t;                         // épaisseur du livre fermé
  const PAGE = { l: 1024, h: 1365 };
  const LIVRES = [
    { id: 'I', titre: 'Âge I', sous: 'Les cartes du premier Âge', cuir: '#5e3119', metal: AGE_STYLE[1] },
    { id: 'II', titre: 'Âge II', sous: 'Les cartes du deuxième Âge', cuir: '#1f2e44', metal: AGE_STYLE[2] },
    { id: 'III', titre: 'Âge III', sous: 'Les cartes du troisième Âge', cuir: '#561a20', metal: AGE_STYLE[3] },
    { id: 'X', titre: 'Guildes & monuments', sous: 'Guildes, monuments et découvertes', cuir: '#21152b', metal: AGE_STYLE[3], gemme: true },
  ];
  // Disposition des pages : colonnes, rangées, rapport largeur / hauteur de chaque vignette.
  const GRILLES = {
    carte: { cols: 3, rangs: 2, ratio: CW / CH, nom: ['carte', 'cartes'] },
    monument: { cols: 2, rangs: 2, ratio: 384 / 500, nom: ['monument', 'monuments'] },
    decouverte: { cols: 2, rangs: 3, ratio: 320 / 200, nom: ['découverte', 'découvertes'] },
  };
  const TABLETTE = { y: Y_SOL + 14.8, z: -SALLE.z + 2.8 };    // dessus de la tablette, devant de la hotte
  const LIVRES_HAUT = LIVRE.h + 0.7;                          // téléphone : hauteur de la rangée du haut

  const biblio = {
    actif: false, retour: false, k: 0,   // k : 0 à la table, 1 devant la cheminée
    livres: [], ouvert: null, ouverture: false, mouvement: false, tours: 0,
    file: Promise.resolve(), survol: null, carte: null, cote: 0, lampe: null, surChangement: null,
  };
  const poses = { cheminee: { pos: V(), quat: new THREE.Quaternion() }, lecture: { pos: V(), quat: new THREE.Quaternion(), haut: V() } };
  const visee = new THREE.PerspectiveCamera();   // une caméra vise avec -z, comme celle de la scène
  const tmpV = V();
  const tmpQ = new THREE.Quaternion();
  const penche = new THREE.Quaternion().setFromAxisAngle(V(1, 0, 0), -0.16);

  function contenuLivre(id) {
    if (id === 'X') {
      return [
        { titre: 'Guildes', coul: COUL.violet, type: 'carte', items: GUILDES },
        { titre: 'Monuments', coul: '#a7781f', type: 'monument', items: MONUMENTS },
        { titre: 'Découvertes', coul: COUL.vert, type: 'decouverte', items: DECOUVERTES },
      ];
    }
    const cartes = { I: AGE_I, II: AGE_II, III: AGE_III }[id];
    return ORDRE.map((k) => ({ titre: CATEGORIES[k].nom, coul: COUL[k], type: 'carte', items: cartes.filter((c) => c.categorie === k) }))
      .filter((s) => s.items.length);
  }

  // Page de titre, puis chaque chapitre sur des pages neuves ; une page blanche complète la dernière double page.
  function pagesLivre(id) {
    const sections = contenuLivre(id);
    const pages = [{ type: 'titre' }];
    for (const s of sections) {
      const n = GRILLES[s.type].cols * GRILLES[s.type].rangs;
      s.page = pages.length;
      for (let i = 0; i < s.items.length; i += n) {
        pages.push({ type: 'section', s, premier: i === 0, items: s.items.slice(i, i + n).map((item) => ({ type: s.type, item })) });
      }
    }
    if (pages.length % 2) pages.push({ type: 'blanche' });
    return { pages, sections };
  }

  // ----- Textures : cuir, dorures, chiffres -----

  function peindreCuir(ctx, l, h, couleur, graine) {
    ctx.fillStyle = couleur;
    ctx.fillRect(0, 0, l, h);
    const alea = generateur(graine);
    for (let i = 0; i < (l * h) / 90; i++) {
      ctx.fillStyle = alea() < 0.55 ? `rgba(0,0,0,${0.04 + alea() * 0.09})` : `rgba(255,230,200,${0.02 + alea() * 0.05})`;
      const r = 0.6 + alea() * 2.2;
      ctx.fillRect(alea() * l, alea() * h, r, r);
    }
    // Patine : centre un peu plus clair, bords usés
    const g = ctx.createRadialGradient(l / 2, h * 0.45, Math.min(l, h) * 0.1, l / 2, h / 2, Math.max(l, h) * 0.72);
    g.addColorStop(0, 'rgba(255,220,180,0.1)');
    g.addColorStop(1, 'rgba(0,0,0,0.5)');
    ctx.fillStyle = g;
    ctx.fillRect(0, 0, l, h);
  }

  // Remplissages des chiffres : métal poli (bronze, argent, or) ou gemme taillée violette.
  const matiereMetal = (st) => (o, l, h) => {
    o.fillStyle = degradeMetal(o, st, 0, 0, l * 0.5, h);
    o.fillRect(0, 0, l, h);
    const g = o.createLinearGradient(0, h * 0.2, 0, h * 0.55);
    g.addColorStop(0, 'rgba(255,255,255,0)');
    g.addColorStop(0.5, rgba(st.clair, 0.6));
    g.addColorStop(1, 'rgba(255,255,255,0)');
    o.fillStyle = g;
    o.fillRect(0, 0, l, h);
  };
  const matiereGemme = (o, l, h) => {
    const g = o.createLinearGradient(0, 0, l, h);
    g.addColorStop(0, '#f3dcff');
    g.addColorStop(0.3, '#b56cf0');
    g.addColorStop(0.62, '#5b1a9c');
    g.addColorStop(1, '#250842');
    o.fillStyle = g;
    o.fillRect(0, 0, l, h);
    // Facettes : éventail de triangles depuis le centre, tour à tour clairs et sombres, arêtes brillantes
    const cx = l / 2;
    const cy = h / 2;
    const n = 16;
    for (let i = 0; i < n; i++) {
      const a0 = (i / n) * Math.PI * 2;
      const a1 = ((i + 1) / n) * Math.PI * 2;
      o.fillStyle = i % 2 ? 'rgba(255,255,255,0.17)' : 'rgba(25,0,45,0.25)';
      o.beginPath();
      o.moveTo(cx, cy);
      o.lineTo(cx + Math.cos(a0) * l, cy + Math.sin(a0) * l);
      o.lineTo(cx + Math.cos(a1) * l, cy + Math.sin(a1) * l);
      o.fill();
      o.strokeStyle = 'rgba(250,235,255,0.35)';
      o.lineWidth = Math.max(1, h * 0.006);
      ligne(o, cx, cy, cx + Math.cos(a0) * l, cy + Math.sin(a0) * l);
    }
    const t = o.createRadialGradient(cx, cy, 0, cx, cy, h * 0.22);
    t.addColorStop(0, 'rgba(255,245,255,0.6)');
    t.addColorStop(1, 'rgba(255,245,255,0)');
    o.fillStyle = t;
    o.fillRect(0, 0, l, h);
  };

  // Chiffre en relief : la matière est peinte à l'intérieur des lettres, puis posée avec une ombre portée.
  function peindreChiffre(ctx, texte, cx, cy, taille, matiere, contour = 'rgba(0,0,0,0.45)') {
    const police = `bold ${taille}px ${SERIF}`;
    ctx.font = police;
    const l = Math.ceil(ctx.measureText(texte).width + taille * 0.3);
    const h = Math.ceil(taille * 1.3);
    const [cv, o] = toile(l, h);
    o.font = police;
    o.textAlign = 'center';
    o.textBaseline = 'middle';
    o.fillStyle = '#fff';
    o.fillText(texte, l / 2, h / 2);
    o.globalCompositeOperation = 'source-atop';
    matiere(o, l, h);
    o.globalCompositeOperation = 'source-over';
    o.lineWidth = Math.max(1.5, taille * 0.014);
    o.strokeStyle = contour;
    o.strokeText(texte, l / 2, h / 2);
    ctx.save();
    ctx.shadowColor = 'rgba(0,0,0,0.65)';
    ctx.shadowBlur = taille * 0.05;
    ctx.shadowOffsetY = taille * 0.03;
    ctx.drawImage(cv, cx - l / 2, cy - h / 2);
    ctx.restore();
  }

  function peindreEmbleme(ctx, def, cx, cy, taille) {
    if (!def.gemme) return peindreChiffre(ctx, def.id, cx, cy, taille, matiereMetal(def.metal), rgba(def.metal.fonce, 0.8));
    peindreChiffre(ctx, def.id, cx, cy, taille, matiereGemme, '#d9ad3c');
    // Éclats de lumière autour de la pierre
    ctx.save();
    ctx.globalCompositeOperation = 'lighter';
    [[-0.32, -0.3, 0.09], [0.36, -0.12, 0.06], [0.22, 0.34, 0.05], [-0.4, 0.22, 0.04]].forEach(([dx, dy, r]) => {
      const x = cx + dx * taille;
      const y = cy + dy * taille;
      const R = r * taille;
      ctx.fillStyle = 'rgba(240,215,255,0.9)';
      ctx.beginPath();
      ctx.moveTo(x, y - R);
      ctx.quadraticCurveTo(x, y, x + R, y);
      ctx.quadraticCurveTo(x, y, x, y + R);
      ctx.quadraticCurveTo(x, y, x - R, y);
      ctx.quadraticCurveTo(x, y, x, y - R);
      ctx.fill();
    });
    ctx.restore();
  }

  function fleuronCoin(ctx, x, y, st, r = 13) {
    ctx.save();
    ctx.translate(x, y);
    ctx.rotate(Math.PI / 4);
    ctx.fillStyle = degradeMetal(ctx, st, -r, -r, r, r);
    ctx.fillRect(-r, -r, 2 * r, 2 * r);
    ctx.restore();
    ctx.fillStyle = st.clair;
    [[1, 0], [-1, 0], [0, 1], [0, -1]].forEach(([dx, dy]) => {
      ctx.beginPath(); ctx.arc(x + dx * r * 2.1, y + dy * r * 2.1, r * 0.32, 0, Math.PI * 2); ctx.fill();
    });
  }

  // Texte qui tient dans une largeur : la police rétrécit s'il le faut.
  function texteAjuste(ctx, texte, x, y, largeur, taille, style = 'bold') {
    let t = taille;
    do { ctx.font = `${style} ${t}px ${SERIF}`; t -= 2; } while (ctx.measureText(texte).width > largeur && t > 12);
    ctx.fillText(texte, x, y);
  }

  function texCouverture(def, i) {
    const L = 780;
    const H = 1050;
    const [cv, ctx] = toile(L, H);
    peindreCuir(ctx, L, H, def.cuir, 300 + i * 17);
    const st = def.metal;
    // Filets à froid repoussés dans le cuir, puis double cadre doré et fleurons
    ctx.strokeStyle = 'rgba(0,0,0,0.4)';
    ctx.lineWidth = 3;
    ctx.strokeRect(34, 34, L - 68, H - 68);
    ctx.strokeStyle = 'rgba(255,230,200,0.08)';
    ctx.lineWidth = 1;
    ctx.strokeRect(37, 37, L - 68, H - 68);
    ctx.strokeStyle = degradeMetal(ctx, st, 0, 0, L, H);
    ctx.lineWidth = 7;
    ctx.strokeRect(62, 62, L - 124, H - 124);
    ctx.lineWidth = 2;
    ctx.strokeRect(82, 82, L - 164, H - 164);
    [[82, 82], [L - 82, 82], [82, H - 82], [L - 82, H - 82]].forEach(([x, y]) => fleuronCoin(ctx, x, y, st));
    // Médaillon et chiffre
    ctx.strokeStyle = degradeMetal(ctx, st, L / 2 - 200, 200, L / 2 + 200, 660);
    ctx.lineWidth = 4;
    ctx.beginPath(); ctx.ellipse(L / 2, 430, 215, 235, 0, 0, Math.PI * 2); ctx.stroke();
    ctx.lineWidth = 1.5;
    ctx.beginPath(); ctx.ellipse(L / 2, 430, 200, 220, 0, 0, Math.PI * 2); ctx.stroke();
    peindreEmbleme(ctx, def, L / 2, 440, def.id.length > 2 ? 250 : 300);
    // Titre doré
    ctx.textAlign = 'center';
    ctx.textBaseline = 'middle';
    ctx.save();
    ctx.shadowColor = 'rgba(0,0,0,0.7)';
    ctx.shadowBlur = 4;
    ctx.shadowOffsetY = 2;
    ctx.fillStyle = degradeMetal(ctx, st, L / 2 - 220, 750, L / 2 + 220, 830);
    texteAjuste(ctx, def.titre, L / 2, 790, L - 220, 66);
    ctx.fillStyle = rgba(st.clair, 0.75);
    texteAjuste(ctx, def.sous, L / 2, 862, L - 240, 30, 'italic');
    ctx.restore();
    ctx.fillStyle = degradeMetal(ctx, st, L / 2 - 120, 0, L / 2 + 120, 0);
    ctx.fillRect(L / 2 - 120, 905, 240, 3);
    fleuronCoin(ctx, L / 2, 906, st, 7);
    return texture(cv);
  }

  // Dos arrondi : nerfs dorés et chiffre au milieu (le milieu de la texture est le sommet de l'arrondi).
  function texDosBiblio(def, i) {
    const [cv, ctx] = toile(256, 1024);
    peindreCuir(ctx, 256, 1024, def.cuir, 700 + i * 13);
    const st = def.metal;
    [110, 250, 774, 914].forEach((y) => {
      ctx.fillStyle = 'rgba(0,0,0,0.35)';
      ctx.fillRect(0, y + 6, 256, 6);
      ctx.fillStyle = degradeMetal(ctx, st, 0, y - 8, 0, y + 8);
      ctx.fillRect(0, y - 6, 256, 12);
      ctx.fillRect(0, y - 20, 256, 2);
      ctx.fillRect(0, y + 18, 256, 2);
    });
    peindreEmbleme(ctx, def, 128, 512, def.id.length > 2 ? 64 : 84);
    return texture(cv);
  }

  // Tranche des pages : fines lignes crème (verticales pour la gouttière, horizontales en tête et en queue).
  function texTranche(verticale) {
    const cle = 'tranche|' + verticale;
    if (cacheTex.has(cle)) return cacheTex.get(cle);
    const [cv, ctx] = toile(128, 128);
    ctx.fillStyle = '#e4d6b4';
    ctx.fillRect(0, 0, 128, 128);
    const alea = generateur(77);
    for (let i = 0; i < 128; i += 2) {
      ctx.fillStyle = `rgba(110,80,40,${0.05 + alea() * 0.18})`;
      if (verticale) ctx.fillRect(i, 0, 1, 128); else ctx.fillRect(0, i, 128, 1);
    }
    const t = texture(cv);
    cacheTex.set(cle, t);
    return t;
  }

  // ----- Pages -----

  // Parchemin d'une page (dessiné une fois par côté) : grain, taches, ombre de la reliure, double filet.
  const fondsPage = {};
  function fondPage(droite) {
    if (fondsPage[droite]) return fondsPage[droite];
    const { l: L, h: H } = PAGE;
    const [cv, ctx] = toile(L, H);
    ctx.fillStyle = '#ecdfbf';
    ctx.fillRect(0, 0, L, H);
    const v = ctx.createRadialGradient(L / 2, H / 2, H * 0.2, L / 2, H / 2, H * 0.78);
    v.addColorStop(0, 'rgba(255,250,232,0.55)');
    v.addColorStop(1, 'rgba(130,85,35,0.32)');
    ctx.fillStyle = v;
    ctx.fillRect(0, 0, L, H);
    const alea = generateur(droite ? 911 : 577);
    for (let i = 0; i < 2600; i++) {
      ctx.fillStyle = `rgba(110,70,30,${0.03 + alea() * 0.07})`;
      const r = 0.6 + alea() * 1.8;
      ctx.fillRect(alea() * L, alea() * H, r, r);
    }
    for (let i = 0; i < 7; i++) {
      const x = alea() * L;
      const y = alea() * H;
      const t = ctx.createRadialGradient(x, y, 0, x, y, 20 + alea() * 60);
      t.addColorStop(0, 'rgba(150,100,40,0.09)');
      t.addColorStop(1, 'rgba(150,100,40,0)');
      ctx.fillStyle = t;
      ctx.fillRect(0, 0, L, H);
    }
    const xDos = droite ? 0 : L;
    const o = ctx.createLinearGradient(xDos, 0, droite ? 170 : L - 170, 0);
    o.addColorStop(0, 'rgba(60,35,10,0.5)');
    o.addColorStop(0.3, 'rgba(60,35,10,0.13)');
    o.addColorStop(1, 'rgba(60,35,10,0)');
    ctx.fillStyle = o;
    ctx.fillRect(0, 0, L, H);
    ctx.strokeStyle = 'rgba(105,68,28,0.55)';
    ctx.lineWidth = 3;
    ctx.strokeRect(46, 46, L - 92, H - 92);
    ctx.lineWidth = 1;
    ctx.strokeRect(56, 56, L - 112, H - 112);
    fondsPage[droite] = cv;
    return cv;
  }

  function losange(ctx, x, y, r, couleur) {
    ctx.fillStyle = couleur;
    ctx.beginPath();
    ctx.moveTo(x, y - r); ctx.lineTo(x + r, y); ctx.lineTo(x, y + r); ctx.lineTo(x - r, y);
    ctx.fill();
  }

  // Filet décoratif : deux traits qui s'amincissent de part et d'autre d'un losange.
  function filet(ctx, x0, x1, y, couleur) {
    const m = (x0 + x1) / 2;
    [[x0, m - 22], [m + 22, x1]].forEach(([a, b]) => {
      const g = ctx.createLinearGradient(a, 0, b, 0);
      const c0 = a < m ? 'rgba(0,0,0,0)' : couleur;
      const c1 = a < m ? couleur : 'rgba(0,0,0,0)';
      g.addColorStop(0, c0);
      g.addColorStop(1, c1);
      ctx.fillStyle = g;
      ctx.fillRect(a, y - 1.5, b - a, 3);
    });
    losange(ctx, m, y, 11, couleur);
  }

  function pageTitre(ctx, l) {
    const { l: L, h: H } = PAGE;
    peindreEmbleme(ctx, l.def, L / 2, 330, l.def.id.length > 2 ? 230 : 270);
    ctx.textAlign = 'center';
    ctx.textBaseline = 'middle';
    ctx.fillStyle = '#3a2614';
    texteAjuste(ctx, l.def.titre, L / 2, 560, L - 220, 80);
    ctx.fillStyle = '#6a5034';
    texteAjuste(ctx, l.def.sous, L / 2, 625, L - 240, 34, 'italic');
    filet(ctx, 180, L - 180, 685, '#7a5428');
    ctx.font = `italic 40px ${SERIF}`;
    ctx.fillStyle = '#4a321b';
    ctx.fillText('Sommaire', L / 2, 760);
    l.sections.forEach((s, k) => {
      const y = 845 + k * 66;
      losange(ctx, 170, y, 13, s.coul);
      ctx.textAlign = 'left';
      ctx.fillStyle = '#3a2614';
      ctx.font = `34px ${SERIF}`;
      ctx.fillText(s.titre, 200, y);
      const fin = 200 + ctx.measureText(s.titre).width + 14;
      ctx.textAlign = 'right';
      ctx.fillText(String(s.page), L - 160, y);
      // Points de conduite jusqu'au numéro de page
      ctx.fillStyle = 'rgba(80,55,30,0.6)';
      for (let x = fin; x < L - 215; x += 16) { ctx.beginPath(); ctx.arc(x, y + 8, 2.2, 0, Math.PI * 2); ctx.fill(); }
    });
    ctx.textAlign = 'center';
    ctx.font = `italic 30px ${SERIF}`;
    ctx.fillStyle = '#6a5034';
    const total = l.sections.reduce((n, s) => n + s.items.length, 0);
    ctx.fillText(l.def.id === 'X' ? `${l.sections.map((s) => s.items.length + ' ' + s.titre.toLowerCase()).join(' · ')}` : `${total} cartes`, L / 2, H - 150);
  }

  // En-tête de chapitre : lettrine enluminée à la couleur des cartes, titre et nombre de cartes.
  function enTeteSection(ctx, s) {
    const { l: L } = PAGE;
    const x = 100;
    const y = 104;
    const c = 150;
    ctx.fillStyle = s.coul;
    ctx.fillRect(x, y, c, c);
    const g = ctx.createRadialGradient(x + c * 0.35, y + c * 0.3, 0, x + c / 2, y + c / 2, c * 0.8);
    g.addColorStop(0, 'rgba(255,255,255,0.25)');
    g.addColorStop(1, 'rgba(0,0,0,0.3)');
    ctx.fillStyle = g;
    ctx.fillRect(x, y, c, c);
    ctx.strokeStyle = degradeMetal(ctx, AGE_STYLE[3], x, y, x + c, y + c);
    ctx.lineWidth = 7;
    ctx.strokeRect(x + 3.5, y + 3.5, c - 7, c - 7);
    ctx.strokeStyle = 'rgba(255,240,210,0.6)';
    ctx.lineWidth = 1.5;
    ctx.strokeRect(x + 14, y + 14, c - 28, c - 28);
    [[x + 14, y + 14], [x + c - 14, y + 14], [x + 14, y + c - 14], [x + c - 14, y + c - 14]].forEach(([a, b]) => losange(ctx, a, b, 6, '#e8c46a'));
    ctx.textAlign = 'center';
    ctx.textBaseline = 'middle';
    ctx.save();
    ctx.shadowColor = 'rgba(0,0,0,0.5)';
    ctx.shadowBlur = 6;
    ctx.shadowOffsetY = 3;
    ctx.fillStyle = '#fbefd2';
    ctx.font = `bold 108px ${SERIF}`;
    ctx.fillText(s.titre[0].toUpperCase(), x + c / 2, y + c / 2 + 6);
    ctx.restore();
    ctx.textAlign = 'left';
    ctx.fillStyle = '#3a2614';
    texteAjuste(ctx, s.titre, x + c + 34, y + 58, L - (x + c + 34) - 100, 58);
    ctx.fillStyle = '#6a5034';
    const nom = GRILLES[s.type].nom;
    ctx.font = `italic 32px ${SERIF}`;
    ctx.fillText(`${s.items.length} ${s.items.length > 1 ? nom[1] : nom[0]}`, x + c + 34, y + 116);
    filet(ctx, 100, L - 100, 300, s.coul);
  }

  // Vignette d'une entrée (carte, monument, découverte), en toile prête à poser sur la page.
  const toilesBiblio = new Map();
  function toileItem(it) {
    const cle = it.type + '|' + (it.item.id);
    let e = toilesBiblio.get(cle);
    if (e) return e;
    if (it.type === 'carte') {
      const [cv, ctx] = toileCarte();
      peindreCarte(ctx, it.item, null);
      e = { cv, complet: !(typeof Modeles !== 'undefined' && Modeles.aModele(it.item)) };
    } else if (it.type === 'monument') {
      const [cv, ctx] = toile(384, 500);
      ctx.translate(0, 240);
      peindreMonument(ctx, { def: it.item, construites: 0 });
      e = { cv, complet: typeof Modeles === 'undefined' };
    } else {
      e = { cv: texDecouverte(it.item).image, complet: true };
    }
    toilesBiblio.set(cle, e);
    return e;
  }

  const chargerImage = (url) => new Promise((ok) => {
    const im = new Image();
    im.onload = () => ok(im);
    im.onerror = () => ok(null);
    im.src = url;
  });

  // Remplace la vignette provisoire par celle qui porte le modèle 3D (rendu à la demande, une entrée à la fois).
  async function completerItem(it) {
    const e = toileItem(it);
    if (e.complet) return false;
    e.complet = true;
    const url = it.type === 'carte' ? Modeles.image(it.item) : Modeles.imageMonument(it.item);
    const im = url && await chargerImage(url);
    if (!im) return false;
    const ctx = e.cv.getContext('2d');
    if (it.type === 'carte') {
      ctx.save();
      ctx.setTransform(1, 0, 0, 1, 0, 0);
      ctx.clearRect(0, 0, e.cv.width, e.cv.height);
      ctx.restore();
      peindreCarte(ctx, it.item, im);
    } else {
      // Le monument se dresse au-dessus de sa tuile
      ctx.save();
      ctx.setTransform(1, 0, 0, 1, 0, 0);
      const k = Math.min(384 / im.width, 236 / im.height);
      ctx.drawImage(im, 192 - (im.width * k) / 2, 236 - im.height * k, im.width * k, im.height * k);
      ctx.restore();
    }
    e.url = null;
    return true;
  }

  function pageSection(ctx, l, p) {
    const { l: L, h: H } = PAGE;
    const s = p.s;
    const g = GRILLES[s.type];
    let y0 = 128;
    if (p.premier) {
      enTeteSection(ctx, s);
      y0 = 340;
    } else {
      ctx.textAlign = 'center';
      ctx.textBaseline = 'middle';
      ctx.fillStyle = 'rgba(90,62,32,0.75)';
      ctx.font = `italic 28px ${SERIF}`;
      ctx.fillText(s.titre, L / 2, 96);
      y0 = 150;
    }
    const x0 = 100;
    const x1 = L - 100;
    const y1 = H - 140;
    const gx = 32;
    const gy = 44;
    const w = Math.min((x1 - x0 - gx * (g.cols - 1)) / g.cols, ((y1 - y0 - gy * (g.rangs - 1)) / g.rangs) * g.ratio);
    const h = w / g.ratio;
    p.cases = [];
    p.complet = true;
    p.items.forEach((it, k) => {
      const r = Math.floor(k / g.cols);
      const m = Math.min(g.cols, p.items.length - r * g.cols);   // entrées sur cette rangée : la dernière est centrée
      const x = (x0 + x1) / 2 - (m * w + (m - 1) * gx) / 2 + (k % g.cols) * (w + gx);
      const y = y0 + r * (h + gy);
      const e = toileItem(it);
      if (!e.complet) p.complet = false;
      ctx.save();
      ctx.shadowColor = 'rgba(50,30,10,0.45)';
      ctx.shadowBlur = 16;
      ctx.shadowOffsetY = 7;
      ctx.drawImage(e.cv, x, y, w, h);
      ctx.restore();
      // Coins photo qui tiennent la vignette sur la page
      ctx.fillStyle = 'rgba(70,45,20,0.85)';
      const c = Math.min(w, h) * 0.09;
      [[x, y, 1, 1], [x + w, y, -1, 1], [x, y + h, 1, -1], [x + w, y + h, -1, -1]].forEach(([a, b, sx, sy]) => {
        ctx.beginPath();
        ctx.moveTo(a - sx * 4, b - sy * 4);
        ctx.lineTo(a + sx * c, b - sy * 4);
        ctx.lineTo(a - sx * 4, b + sy * c);
        ctx.fill();
      });
      p.cases.push({ x, y, w, h, it });
    });
  }

  function dessinerPage(l, i) {
    const p = l.pages[i];
    const { l: L, h: H } = PAGE;
    const cv = l.toiles[i] || (l.toiles[i] = toile(L, H)[0]);
    const ctx = cv.getContext('2d');
    ctx.drawImage(fondPage(i % 2 === 1), 0, 0);
    if (p.type === 'titre') pageTitre(ctx, l);
    else if (p.type === 'section') pageSection(ctx, l, p);
    else {
      filet(ctx, L / 2 - 120, L / 2 + 120, H / 2, 'rgba(110,75,35,0.5)');
      fleuronCoin(ctx, L / 2, H / 2, AGE_STYLE[1], 8);
    }
    if (i > 0) {
      ctx.textAlign = 'center';
      ctx.textBaseline = 'middle';
      ctx.fillStyle = '#5a3e20';
      ctx.font = `italic 30px ${SERIF}`;
      ctx.fillText(`— ${i} —`, L / 2, H - 88);
    }
  }

  function texPage(l, i) {
    if (i < 0 || i >= l.pages.length) return null;
    if (!l.tex[i]) {
      dessinerPage(l, i);
      l.tex[i] = texture(l.toiles[i]);
    }
    return l.tex[i];
  }

  function poserTexture(mat, t) {
    // Dans le casque, la page porte une copie simplifiée de son matériau (vr.js) : l'image va à l'original,
    // que la copie suit ; sinon la copie reprendrait aussitôt l'ancienne image (une page vide).
    const m = mat.userData.original || mat;
    m.map = t;
    m.emissiveMap = t;
    if (m !== mat) mat.map = t;
  }

  // Les modèles 3D arrivent page après page, en commençant par la double page ouverte.
  async function preparerImages(l) {
    if (l.prepa) return;
    l.prepa = true;
    const n = l.pages.length;
    const ordre = [...Array(n).keys()].sort((a, b) => Math.abs((a >> 1) - l.planche) - Math.abs((b >> 1) - l.planche));
    for (const i of ordre) {
      const p = l.pages[i];
      if (!p.items || p.complet) continue;
      for (const it of p.items) {
        await completerItem(it);
        await new Promise((r) => setTimeout(r, 0));   // laisse la page respirer entre deux rendus
        if (biblio.ouvert !== l) { l.prepa = false; return; }
      }
      if (l.tex[i]) { dessinerPage(l, i); l.tex[i].needsUpdate = true; }
    }
    l.prepa = false;
  }

  // ----- Les livres en 3D -----

  function matPage() {
    const m = new THREE.MeshStandardMaterial({ map: fondTex(), emissive: 0xffffff, emissiveMap: fondTex(), emissiveIntensity: 0.16, roughness: 0.95 });
    m.userData.page = true;   // dans le casque : rendue sans éclairage (vr.js)
    return m;
  }
  let texFondVide = null;
  const fondTex = () => texFondVide || (texFondVide = texture(fondPage(true)));

  // Couverture, plats, blocs de pages, deux pages et dos arrondi d'un livre de la bibliothèque (ouvert à plat).
  function corpsLivre(def, i) {
    const { l: W, h: H, c, t, deb } = LIVRE;
    const T = LIVRE.e;
    const g = new THREE.Group();
    const cuir = (() => { const [cv, ctx] = toile(256, 256); peindreCuir(ctx, 256, 256, def.cuir, 40 + i); return texture(cv); })();
    const matCuir = new THREE.MeshStandardMaterial({ map: cuir, roughness: 0.62, metalness: 0.05 });
    const matGarde = new THREE.MeshStandardMaterial({ color: 0xd8c59a, roughness: 0.9 });
    const matCouv = new THREE.MeshStandardMaterial({ map: texCouverture(def, i), roughness: 0.5, metalness: 0.12 });
    const tv = new THREE.MeshStandardMaterial({ map: texTranche(true), roughness: 0.9 });
    const th = new THREE.MeshStandardMaterial({ map: texTranche(false), roughness: 0.9 });
    const matBloc = [tv, tv, th, th, matGarde, matGarde];
    const mesh = (geo, m, x, y, z) => { const o = new THREE.Mesh(geo, m); o.position.set(x, y, z); return o; };

    // Moitié droite (fixe) : plat arrière, bloc de pages, page de droite
    g.add(mesh(new THREE.BoxGeometry(W + deb, H + 2 * deb, c), [matCuir, matCuir, matCuir, matCuir, matGarde, matCuir], (W + deb) / 2, 0, c / 2));
    g.add(mesh(new THREE.BoxGeometry(W, H, t), matBloc, W / 2, 0, c + t / 2));
    const pageD = mesh(new THREE.PlaneGeometry(W, H), matPage(), W / 2, 0, T / 2 + 0.003);
    g.add(pageD);

    // Moitié gauche : tourne autour du dos, à mi-épaisseur ; construite ouverte (à plat, à gauche).
    const plat = new THREE.Group();
    plat.position.z = T / 2;
    plat.add(mesh(new THREE.BoxGeometry(W + deb, H + 2 * deb, c), [matCuir, matCuir, matCuir, matCuir, matGarde, matCouv], -(W + deb) / 2, 0, -T / 2 + c / 2));
    plat.add(mesh(new THREE.BoxGeometry(W, H, t), matBloc, -W / 2, 0, -T / 2 + c + t / 2));
    const pageG = mesh(new THREE.PlaneGeometry(W, H), matPage(), -W / 2, 0, 0.003);
    plat.add(pageG);
    g.add(plat);

    // Dos arrondi : il pivote de moitié moins que le plat, pour rester entre les deux plats.
    const dos = new THREE.Group();
    dos.position.z = T / 2;
    const matDos = new THREE.MeshStandardMaterial({ map: texDosBiblio(def, i), roughness: 0.6, side: THREE.DoubleSide });
    dos.add(new THREE.Mesh(new THREE.CylinderGeometry(T / 2, T / 2, H + 2 * deb, 20, 1, true, Math.PI, Math.PI), matDos));
    g.add(dos);
    return { g, plat, dos, pageD, pageG };
  }

  function construireLivre(def, i) {
    const { l: W, h: H, deb } = LIVRE;
    const T = LIVRE.e;
    const { g, plat, dos, pageD, pageG } = corpsLivre(def, i);

    // Feuille qui se tourne : recto et verso, courbés à chaque image.
    const geoR = new THREE.PlaneGeometry(W, H, 28, 2);
    geoR.translate(W / 2, 0, 0);
    const geoV = geoR.clone();
    const uv = geoV.attributes.uv;
    for (let k = 0; k < uv.count; k++) uv.setX(k, 1 - uv.getX(k));
    const recto = new THREE.Mesh(geoR, matPage());
    const verso = new THREE.Mesh(geoV, matPage());
    verso.material.side = THREE.BackSide;
    const feuille = new THREE.Group();
    feuille.position.z = T / 2 + 0.006;
    feuille.add(recto, verso);
    feuille.visible = false;
    g.add(feuille);
    const u0 = Float32Array.from({ length: geoR.attributes.position.count }, (_, k) => geoR.attributes.position.getX(k));

    g.userData.livre = true;
    const { pages, sections } = pagesLivre(def.id);
    // Sur la tablette, côte à côte ; sur téléphone (écran étroit, sans cheminée), en carré de deux sur deux.
    const x = MOBILE ? (i % 2 - 0.5) * 3.75 : (i - 1.5) * 3.75;
    const y = MOBILE && i < 2 ? LIVRES_HAUT : 0;
    return {
      def, g, plat, dos, pageD, pageG, feuille, recto, verso, u0, pages, sections,
      toiles: [], tex: [], planche: 0, prepa: false,
      vol: 0, ouv: 0, leve: 0, arc: 0.6,
      repos: V(x - (W + deb) / 2, TABLETTE.y + H / 2 + deb + 0.02 + y, TABLETTE.z + 0.62),
    };
  }

  function construireLivres() {
    biblio.livres = LIVRES.map((def, i) => {
      const l = construireLivre(def, i);
      scene.add(l.g);
      return l;
    });
    // Lampe de lecture : éteinte à la table, elle s'allume quand la caméra arrive à la cheminée.
    biblio.lampe = new THREE.PointLight(0xffe2b4, 0, 45, 1.2);
    scene.add(biblio.lampe);
  }

  // Abscisse u le long de la feuille -> point (x, z) : l'angle de la feuille croît de th au dos à th + k·u au bord,
  // sans dépasser la page d'en face (0 ou π), où la feuille se couche à plat.
  function courbe(u, th, k) {
    if (Math.abs(k) < 1e-5) return [u * Math.cos(th), u * Math.sin(th)];
    const lim = k > 0 ? Math.PI : 0;
    const v = Math.min(u, Math.max(0, (lim - th) / k));
    const a = th + k * v;
    const r = u - v;
    return [(Math.sin(a) - Math.sin(th)) / k + r * Math.cos(lim), (Math.cos(th) - Math.cos(a)) / k + r * Math.sin(lim)];
  }

  function plierFeuille(l, th, k) {
    const pr = l.recto.geometry.attributes.position;
    const pv = l.verso.geometry.attributes.position;
    for (let i = 0; i < pr.count; i++) {
      // Le coin du haut mène un peu : la feuille se tord légèrement en tournant.
      const [x, z] = courbe(l.u0[i], th, k * (1 + 0.25 * (pr.getY(i) / (LIVRE.h / 2))));
      pr.setX(i, x); pr.setZ(i, z);
      pv.setX(i, x); pv.setZ(i, z);
    }
    pr.needsUpdate = true;
    pv.needsUpdate = true;
    l.recto.geometry.computeVertexNormals();
    l.verso.geometry.computeVertexNormals();
  }

  // ----- Points de vue et placement, à chaque image -----

  function calculerPoses() {
    const tg = Math.tan(THREE.MathUtils.degToRad(camera.fov / 2));
    const pc = poses.cheminee;
    const cible = tmpV.set(0, TABLETTE.y + 2.3 + (MOBILE ? LIVRES_HAUT / 2 : 0), TABLETTE.z + 0.8);
    const d = MOBILE
      ? clamp(Math.max(4.3 / (tg * camera.aspect), 5.3 / tg), 9, 40)
      : clamp(Math.max(9.3 / (tg * camera.aspect), 4.2 / tg), 9, 21);
    pc.pos.set(0, cible.y + d * 0.14, cible.z + d);
    visee.position.copy(pc.pos);
    visee.lookAt(cible);
    pc.quat.copy(visee.quaternion);
    // Livre ouvert : devant la caméra, assez loin pour tenir dans l'écran avec la place des boutons autour
    const pl = poses.lecture;
    const Lo = 2 * (LIVRE.l + LIVRE.deb);
    const Ho = LIVRE.h + 2 * LIVRE.deb;
    // Téléphone : le livre prend presque toute la largeur (les boutons sont au-dessus et en dessous).
    const dl = MOBILE
      ? Math.max(Ho / (2 * tg * 0.74), Lo / (2 * tg * camera.aspect * 0.97))
      : Math.max(Ho / (2 * tg * 0.7), Lo / (2 * tg * camera.aspect * 0.62));
    pl.haut.set(0, 1, 0).applyQuaternion(pc.quat);
    pl.pos.set(0, 0, -dl).applyQuaternion(pc.quat).add(pc.pos).addScaledVector(pl.haut, -Ho * 0.03);
    pl.quat.copy(pc.quat).multiply(penche);
  }

  const qRepos = new THREE.Quaternion();
  const euler = new THREE.Euler();
  function placerLivres(dt) {
    calculerPoses();
    const pl = poses.lecture;
    for (const l of biblio.livres) {
      const leve = biblio.survol === l ? 1 : 0;
      l.leve += (leve - l.leve) * (1 - Math.exp(-dt / 90));
      tmpV.copy(l.repos).add(V(0, 0.15 * l.leve, 0.55 * l.leve));
      qRepos.setFromEuler(euler.set(-0.09 + 0.07 * l.leve, 0, 0));
      const e = l.vol;
      l.g.position.lerpVectors(tmpV, pl.pos, e).addScaledVector(pl.haut, Math.sin(Math.PI * e) * l.arc);
      l.g.quaternion.copy(qRepos).slerp(pl.quat, e);
      const b = Math.PI * (1 - l.ouv);
      l.plat.rotation.y = b;
      l.dos.rotation.y = (b - Math.PI) / 2;
    }
    const pc = poses.cheminee;
    biblio.lampe.position.copy(pc.pos).add(V(1.5, 2.5, -2));
    biblio.lampe.intensity = (MOBILE ? 0.85 : 0.4) * biblio.k;   // sans le feu de la cheminée, la lampe éclaire seule
  }

  // La caméra quitte sa place à la table pour la cheminée : position et orientation glissent ensemble.
  function cameraBiblio() {
    const e = biblio.k;
    const pc = poses.cheminee;
    tmpV.copy(camera.position);
    tmpQ.copy(camera.quaternion);
    camera.position.lerpVectors(tmpV, pc.pos, e);
    camera.position.y += Math.sin(Math.PI * e) * 2.5;
    camera.quaternion.copy(tmpQ).slerp(pc.quat, Math.min(1, e * 1.15));
  }

  // ----- Enchaînement des animations -----

  const etatBiblio = () => {
    const l = biblio.ouvert;
    return {
      actif: biblio.actif, retour: biblio.retour, ouvert: l ? l.def.id : null,
      pret: !!l && l.ouv >= 1 && !biblio.mouvement, planche: l ? l.planche : 0, planches: l ? l.pages.length / 2 : 0,
    };
  };
  function notifier() { if (biblio.surChangement) biblio.surChangement(etatBiblio()); }

  // Chaque demande attend la fin de la précédente : un clic pendant un mouvement est joué ensuite.
  function enchainer(f) {
    const p = biblio.file.then(f);
    biblio.file = p.catch(() => {});
    return p;
  }

  async function bouger(f) {
    biblio.mouvement = true;
    notifier();
    try { await f(); } finally { biblio.mouvement = false; notifier(); }
  }

  function afficherPlanche(l, p) {
    l.planche = p;
    poserTexture(l.pageG.material, texPage(l, 2 * p));
    poserTexture(l.pageD.material, texPage(l, 2 * p + 1));
  }

  const volVersLecteur = (l) => {
    l.arc = 0.5;
    Sons.jouer('carte');
    return anim(950, (t) => { l.vol = douce(t); });
  };
  const retourTablette = (l) => {
    l.arc = 1.4;
    return anim(900, (t) => { l.vol = 1 - douce(t); }).then(() => Sons.jouer('poser', 0, { volume: 0.35 }));
  };
  const ouvrirCouverture = (l) => {
    Sons.jouer('livreOuvre', 120);
    return anim(800, (t) => { l.ouv = douce(t); });
  };
  const fermerCouverture = (l) => {
    Sons.jouer('livreFerme', 380);
    return anim(600, (t) => { l.ouv = 1 - douce(t); });
  };

  // Une seule ouverture à la fois : les clics répétés pendant qu'un livre s'ouvre sont ignorés.
  function ouvrirLivre(id) {
    if (biblio.ouverture) return Promise.resolve();
    biblio.ouverture = true;
    return enchainer(() => {
      const l = biblio.livres.find((x) => x.def.id === id);
      const ancien = biblio.ouvert;
      if (!biblio.actif || biblio.retour || !l || ancien === l) return null;
      biblio.carte = null;
      return bouger(async () => {
        if (ancien) await fermerCouverture(ancien);
        biblio.ouvert = l;
        afficherPlanche(l, 0);
        preparerImages(l);
        // Le livre rangé n'est pas encore sur la tablette que le suivant en sort déjà.
        await Promise.all([ancien && retourTablette(ancien), attendre(ancien ? 380 : 0).then(() => volVersLecteur(l))]);
        await ouvrirCouverture(l);
      });
    }).finally(() => { biblio.ouverture = false; });
  }

  async function rangerLivre() {
    const l = biblio.ouvert;
    if (!l) return;
    biblio.carte = null;
    await bouger(async () => {
      await fermerCouverture(l);
      biblio.ouvert = null;
      await retourTablette(l);
    });
  }

  function tournerPage(sens) {
    const l = biblio.ouvert;
    if (!l || biblio.tours > 1) return Promise.resolve();
    biblio.tours++;
    return enchainer(() => bouger(async () => {
      const p = l.planche;
      const q = p + sens;
      if (biblio.ouvert !== l || q < 0 || q >= l.pages.length / 2) return;
      // En avant : la feuille porte la page de droite et, au verso, la future page de gauche ; dessous, la nouvelle page de droite.
      if (sens > 0) {
        poserTexture(l.recto.material, texPage(l, 2 * p + 1));
        poserTexture(l.verso.material, texPage(l, 2 * q));
        poserTexture(l.pageD.material, texPage(l, 2 * q + 1));
      } else {
        poserTexture(l.recto.material, texPage(l, 2 * q + 1));
        poserTexture(l.verso.material, texPage(l, 2 * p));
        poserTexture(l.pageG.material, texPage(l, 2 * q));
      }
      plierFeuille(l, sens > 0 ? 0 : Math.PI, 0);
      l.feuille.visible = true;
      biblio.carte = null;
      Sons.jouer('livreOuvre', 0, { volume: 0.8, vitesse: 1.1 });
      await anim(720, (t) => {
        const e = douce(t);
        plierFeuille(l, sens > 0 ? Math.PI * e : Math.PI * (1 - e), (sens * 1.5 * Math.sin(Math.PI * t)) / LIVRE.l);
      });
      afficherPlanche(l, q);
      l.feuille.visible = false;
      preparerImages(l);
    })).finally(() => { biblio.tours--; });
  }

  function entrerBiblio() {
    return enchainer(async () => {
      if (biblio.actif) return;
      biblio.actif = true;
      survol = null;
      glisse = null;
      renderer.domElement.style.cursor = '';
      await bouger(() => anim(1700, (t) => { biblio.k = douce(t); }));
    });
  }

  async function quitter() {
    if (!biblio.actif) return;
    await rangerLivre();
    biblio.retour = true;
    biblio.survol = null;
    notifier();
    await anim(1500, (t) => { biblio.k = 1 - douce(t); });
    biblio.actif = false;
    biblio.retour = false;
    notifier();
  }

  // Retour : le livre ouvert retourne sur la tablette ; sans livre ouvert, la caméra revient à la table.
  const retourBiblio = () => enchainer(() => (biblio.ouvert ? rangerLivre() : quitter()));

  // ----- Souris dans la bibliothèque -----

  function viserBiblio(e, doigt = false) {
    const r = renderer.domElement.getBoundingClientRect();
    pointeur.set(((e.clientX - r.left) / r.width) * 2 - 1, -((e.clientY - r.top) / r.height) * 2 + 1);
    raycaster.setFromCamera(pointeur, camera);
    viserBiblioRayon(raycaster);
    renderer.domElement.style.cursor = biblio.survol || biblio.cote ? 'pointer' : '';
    if (!biblio.carte) return;
    if (doigt) majApercu();
    placerApercu(doigt ? r.width / 2 : e.clientX - r.left, doigt ? r.height / 2 : e.clientY - r.top, r, doigt);
  }

  // Livre de la tablette, côté de page ou carte d'une page sous le rayon. Renvoie le point touché (ou null).
  function viserBiblioRayon(rc) {
    biblio.survol = null;
    biblio.carte = null;
    biblio.cote = 0;
    const l = biblio.ouvert;
    // Tant qu'un livre est ouvert (ou en train de s'ouvrir), ceux de la tablette ne se choisissent pas.
    const cibles = biblio.retour || l || biblio.ouverture ? [] : biblio.livres.filter((x) => x.vol === 0).map((x) => x.g);
    const lisible = l && l.ouv >= 1 && !l.feuille.visible;
    if (lisible) cibles.push(l.pageD, l.pageG);
    const hit = rc.intersectObjects(cibles, true)[0];
    if (hit && lisible && (hit.object === l.pageD || hit.object === l.pageG)) {
      const droite = hit.object === l.pageD;
      const q = l.planche + (droite ? 1 : -1);
      if (q >= 0 && q < l.pages.length / 2) biblio.cote = droite ? 1 : -1;
      const p = l.pages[2 * l.planche + (droite ? 1 : 0)];
      const x = hit.uv.x * PAGE.l;
      const y = (1 - hit.uv.y) * PAGE.h;
      const cas = (p.cases || []).find((c) => x >= c.x && x <= c.x + c.w && y >= c.y && y <= c.y + c.h);
      if (cas && cas.it.type === 'carte') biblio.carte = cas.it.item;
    } else if (hit) {
      let o = hit.object;
      while (o && !o.userData.livre) o = o.parent;
      biblio.survol = biblio.livres.find((x) => x.g === o) || null;
    }
    return hit ? hit.point : null;
  }

  function clicBiblio() {
    if (biblio.survol && !biblio.ouvert && !biblio.ouverture) ouvrirLivre(biblio.survol.def.id);
    else if (biblio.cote) tournerPage(biblio.cote);
  }

  // Grande image de la carte survolée dans un livre (avec son modèle s'il est prêt).
  function imageBiblio(c) {
    const e = toileItem({ type: 'carte', item: c });
    if (!e.url) e.url = e.cv.toDataURL('image/png');
    return e.url;
  }

  // ---------- Souris et caméra ----------

  function brancherSouris(cv) {
    cv.addEventListener('contextmenu', (e) => e.preventDefault());
    cv.addEventListener('pointerdown', (e) => {
      if (verrou) return;
      if (e.pointerType === 'touch') return poserDoigt(e, cv);
      if (biblio.actif) {
        if (e.button === 0) appui = { x: e.clientX, y: e.clientY };
        return;
      }
      if (e.button === 2) {
        prendreCamera(e.clientX, e.clientY);
        try { cv.setPointerCapture(e.pointerId); } catch { /* pointeur déjà relâché */ }
        cv.style.cursor = 'grabbing';
      } else if (e.button === 0) {
        appui = { x: e.clientX, y: e.clientY };
      }
    });
    cv.addEventListener('pointermove', (e) => {
      if (verrou) return;
      if (e.pointerType === 'touch') return bougerDoigt(e);
      if (biblio.actif) return viserBiblio(e);
      if (glisse) return tournerCamera(e.clientX, e.clientY);
      // Une souris rapide envoie bien plus d'événements que d'images : on ne vise qu'une fois par image.
      aViser = e;
    });
    const relacher = (e) => {
      if (e.pointerType === 'touch') return leverDoigt(e);
      if (e.button === 2 && glisse) lacherCamera();
      if (e.button === 0 && appui) {
        const bouge = Math.hypot(e.clientX - appui.x, e.clientY - appui.y);
        appui = null;
        if (biblio.actif) {
          viserBiblio(e);
          if (bouge < 6) clicBiblio();
          return;
        }
        viser(e);
        if (bouge < 6 && survol && survol.marche && survol.accessible && surClic) surClic(survol.marche.r, survol.marche.k);
      }
    };
    cv.addEventListener('pointerup', relacher);
    cv.addEventListener('pointercancel', relacher);
    cv.addEventListener('pointerleave', (e) => {
      // Un doigt qui se lève quitte aussi la toile : l'aperçu qu'il a ouvert reste affiché.
      if (e.pointerType === 'touch') return;
      aViser = null;
      if (!glisse) survol = null;
      biblio.survol = null;
      biblio.carte = null;
    });
  }

  let aViser = null;   // dernier mouvement de la souris, pas encore traité

  // ----- Au doigt -----
  // Un doigt : toucher une carte libre du marché la choisit ; toucher une autre carte, un bâtiment, un monument ou une
  // découverte en montre l'aperçu, jusqu'au toucher suivant ; deux touchers rapides dans le vide recentrent la vue.
  // Un doigt qui glisse (ou qui reste appuyé) survole, comme la souris qui passe sur la table : carte soulevée, aperçu
  // au-dessus du doigt ; le lever termine le survol, sans rien choisir.
  // Deux doigts qui glissent ensemble tournent la caméra (elle revient en place quand ils se lèvent, comme au clic droit) ;
  // les écarter ou les rapprocher zoome vers l'endroit pincé.
  // Dans un livre : un doigt survole les cartes, toucher une carte l'agrandit, toucher le reste de la page la tourne,
  // deux doigts qui glissent vers la gauche ou la droite tournent la page.
  const doigts = new Map();   // pointerId -> { x, y }
  let deux = null;            // deux doigts posés : { d, zoom, mx, my, mx0 } ; gardé jusqu'à ce que tous se lèvent
  let toucherVide = 0;        // heure du dernier toucher tombé dans le vide (double toucher : recentrer)
  const SEUIL_DOIGT = 10;     // px : au-delà, le doigt glisse au lieu de toucher
  const DELAI_SURVOL = 350;   // ms d'appui immobile avant le survol
  let minuteurSurvol = null;
  let survolDoigt = false;

  const milieu = () => {
    const [a, b] = [...doigts.values()];
    return { d: Math.hypot(a.x - b.x, a.y - b.y) || 1, mx: (a.x + b.x) / 2, my: (a.y + b.y) / 2 };
  };

  function poserDoigt(e, cv) {
    try { cv.setPointerCapture(e.pointerId); } catch { /* pointeur déjà relâché */ }
    doigts.set(e.pointerId, { x: e.clientX, y: e.clientY });
    clearTimeout(minuteurSurvol);
    if (doigts.size === 1 && !deux) {
      appui = { x: e.clientX, y: e.clientY };
      minuteurSurvol = setTimeout(() => entrerSurvolDoigt(e.pointerId), DELAI_SURVOL);
      return;
    }
    // Deuxième doigt : ni toucher ni survol, la caméra suit les deux doigts.
    appui = null;
    if (survolDoigt) finSurvolDoigt();
    survol = null;   // l'aperçu ouvert se referme
    if (doigts.size !== 2) return;
    const m = milieu();
    deux = { ...m, zoom: voulu.zoom, mx0: m.mx };
    if (!biblio.actif) prendreCamera(m.mx, m.my);
  }

  function bougerDoigt(e) {
    const d = doigts.get(e.pointerId);
    if (!d) return;
    d.x = e.clientX;
    d.y = e.clientY;
    if (deux) {
      if (doigts.size < 2) return;
      const m = milieu();
      deux.mx = m.mx;
      deux.my = m.my;
      if (biblio.actif) return;
      zoomerVers(deux.zoom * deux.d / m.d, m.mx, m.my);
      if (glisse) tournerCamera(m.mx, m.my);
      return;
    }
    if (survolDoigt) return survolerDoigt(d);
    if (appui && Math.hypot(d.x - appui.x, d.y - appui.y) > SEUIL_DOIGT) {
      clearTimeout(minuteurSurvol);
      entrerSurvolDoigt(e.pointerId);
    }
  }

  function leverDoigt(e) {
    const d = doigts.get(e.pointerId);
    doigts.delete(e.pointerId);
    if (!d) return;
    clearTimeout(minuteurSurvol);
    if (survolDoigt) return finSurvolDoigt();
    if (deux) {
      if (glisse) lacherCamera();
      if (doigts.size) return;   // les doigts restants ne font plus rien jusqu'à ce qu'ils se lèvent tous
      const dx = deux.mx - deux.mx0;
      deux = null;
      if (biblio.actif && Math.abs(dx) > 40) tournerPage(dx < 0 ? 1 : -1);
      return;
    }
    const touche = appui && !doigts.size && e.type === 'pointerup';
    appui = null;
    if (!touche) return;
    if (biblio.actif) return toucherBiblio(e);
    toucherTable(e);
  }

  // Le doigt glisse, ou l'appui long a tenu : il survole. Un petit tic de vibration le signale (Android).
  function entrerSurvolDoigt(id) {
    const d = doigts.get(id);
    if (!d || !appui || doigts.size !== 1 || verrou) return;
    appui = null;
    survolDoigt = true;
    try { navigator.vibrate?.(10); } catch { /* vibreur indisponible */ }
    survolerDoigt(d);
  }

  function survolerDoigt(d) {
    const ev = { clientX: d.x, clientY: d.y };
    // Sur la table, ce qui est visé est cherché une fois par image, comme pour la souris.
    if (biblio.actif) viserBiblio(ev);
    else aViser = ev;
    if (surSurvolDoigt) surSurvolDoigt(d.x, d.y);
  }

  function finSurvolDoigt() {
    survolDoigt = false;
    aViser = null;
    survol = null;
    biblio.survol = null;
    biblio.carte = null;
    if (surSurvolDoigt) surSurvolDoigt(null);
  }

  // Les cartes sont petites sous le doigt : si rien n'est touché pile, on cherche autour du point touché.
  const AUTOUR = [[0, 0], [12, 0], [-12, 0], [0, 12], [0, -12], [9, 9], [-9, 9], [9, -9], [-9, -9], [22, 0], [-22, 0], [0, 22], [0, -22]];
  function toucherTable(e) {
    const r = renderer.domElement.getBoundingClientRect();
    let vise = null;
    for (const [dx, dy] of AUTOUR) {
      viser({ clientX: e.clientX + dx, clientY: e.clientY + dy });
      if (survol && (survol.accessible || apercuSurvole())) { vise = survol; break; }
    }
    const avant = apercu.cle;
    survol = vise;
    if (vise && vise.marche && vise.accessible && surClic) {
      survol = null;
      surClic(vise.marche.r, vise.marche.k);
      return;
    }
    const a = apercuSurvole();
    if (a && a.cle === avant) survol = null;   // la même carte touchée deux fois : l'aperçu se referme
    else if (a) {
      // Aperçu dans la moitié de l'écran où n'est pas le doigt.
      majApercu();
      placerApercu(r.width / 2, e.clientY - r.top < r.height / 2 ? r.height * 0.75 : r.height * 0.25, r, true);
    }
    if (a) return;
    const maintenant = performance.now();
    if (maintenant - toucherVide < 350) {
      toucherVide = 0;
      recentrer();
    } else toucherVide = maintenant;
  }

  function toucherBiblio(e) {
    const avant = biblio.carte;
    viserBiblio(e, true);
    if (biblio.survol && !biblio.ouvert && !biblio.ouverture) return ouvrirLivre(biblio.survol.def.id);
    if (biblio.carte && biblio.carte === avant) { biblio.carte = null; return; }
    if (biblio.carte || avant) return;   // une carte agrandie (ou refermée) : la page ne tourne pas
    if (biblio.cote) tournerPage(biblio.cote);
  }

  // Pincement : zoom vers le point du plateau sous les doigts (il reste sous eux), sans sortir du plateau.
  function zoomerVers(zoom, x, y) {
    const z0 = voulu.zoom;
    const z = clamp(zoom, ZOOM.min, ZOOM.max);
    if (Math.abs(z - z0) < 1e-4) return;
    voulu.zoom = z;
    const r = renderer.domElement.getBoundingClientRect();
    ndcCurseur.set(((x - r.left) / r.width) * 2 - 1, -((y - r.top) / r.height) * 2 + 1);
    rayonCurseur.setFromCamera(ndcCurseur, camera);
    if (!rayonCurseur.ray.intersectPlane(planTable, pointPlan)) return;
    // Point pincé dans le repère du joueur (celui des vues).
    const [co, si] = [Math.cos(voulu.az), Math.sin(voulu.az)];
    const px = pointPlan.x * co - pointPlan.z * si;
    const pz = pointPlan.x * si + pointPlan.z * co;
    const centre = viseVue(VUES[vue]);
    const k = z / z0;
    voulu.panX = clamp(px + (centre.x + voulu.panX - px) * k - centre.x, -5.4 - centre.x, 5.4 - centre.x);
    voulu.panZ = clamp(pz + (centre.z + voulu.panZ - pz) * k - centre.z, -6.4 - centre.z, 6.4 - centre.z);
  }

  function recentrer() {
    voulu.zoom = 1;
    voulu.panX = 0;
    voulu.panZ = 0;
  }

  // Rotation de la caméra (clic droit maintenu, ou deux doigts qui glissent).
  function prendreCamera(x, y) {
    // On repart de l'endroit où se trouve la caméra, même si elle revenait encore à sa place.
    voulu.dAz = ecartAngle(cam.az, voulu.az);
    voulu.dPol = cam.pol - (externe.actif ? externe.pol : polaireBase());
    cam.az = voulu.az + voulu.dAz;
    glisse = { x, y, az: voulu.dAz, pol: voulu.dPol };
    survol = null;
  }
  function tournerCamera(x, y) {
    voulu.dAz = glisse.az - (x - glisse.x) * 0.008;
    const pb = externe.actif ? externe.pol : polaireBase();
    voulu.dPol = clamp(glisse.pol - (y - glisse.y) * 0.005, POL_MIN - pb, POL_MAX - pb);
  }
  function lacherCamera() {
    glisse = null;
    voulu.dAz = 0;      // la caméra revient doucement à sa place
    voulu.dPol = 0;
    renderer.domElement.style.cursor = '';
  }

  // Cartes accessibles du marché (cliquables), cartes face visible et bâtiments des deux cités (survol : aperçu de la carte).
  function viser(e) {
    const r = renderer.domElement.getBoundingClientRect();
    pointeur.set(((e.clientX - r.left) / r.width) * 2 - 1, -((e.clientY - r.top) / r.height) * 2 + 1);
    raycaster.setFromCamera(pointeur, camera);
    survol = toucher(raycaster)?.e || null;
    renderer.domElement.style.cursor = survol && survol.marche && survol.accessible ? 'pointer' : '';
    if (apercuSurvole()) placerApercu(e.clientX - r.left, e.clientY - r.top, r);
  }

  // Ce que touche un rayon parmi ce qui se vise : { e, point, distance } ou null.
  // garder : la cible visée juste avant, qui garde la main tant que le laser reste près d'elle.
  function toucher(rc, garder = null) {
    const cibles = [];
    // Dans le casque, les cartes et les tuiles à plat se visent à leur place de repos (voir toucherRepos).
    const repos = enVR();
    let plat = null;
    for (const en of entites.values()) {
      if (en.sortie || !en.obj.visible) continue;
      const u = en.obj.userData;
      if (u.interieur) cibles.push(u.interieur);
      else if (en.accessible || en.apercu) {
        if (!repos) cibles.push(u.maillage || en.obj);
        else {
          const h = toucherRepos(rc, en, en === garder);
          // Laser dans deux cartes qui se chevauchent : celle du dessus (la plus proche).
          if (h && (!plat || (h.dedans && plat.dedans ? h.distance < plat.distance : h.ecart < plat.ecart))) plat = h;
        }
      }
    }
    const hit = rc.intersectObjects(cibles, true)[0];
    let o = hit && hit.object;
    while (o && !o.userData.cle) o = o.parent;
    const e = o && entites.get(o.userData.cle);
    const modele = e ? { e, point: hit.point, distance: hit.distance } : null;
    return plat && (!modele || plat.distance < modele.distance) ? plat : modele;
  }

  // Une carte survolée se soulève : au laser, qui arrive en biais, elle s'écarterait du rayon, retomberait,
  // se soulèverait à nouveau… On vise donc le dessus de la carte posée à sa place (sans soulèvement), calculé
  // directement : un rectangle tourné sur la table.
  // Visée tolérante : une marge qui grandit avec la distance (le même petit angle de bras couvre plus loin), et
  // entre deux cartes candidates, celle dont le laser est le plus près (dedans, le plus près du centre).
  const pRepos = new THREE.Vector3();
  function toucherRepos(rc, en, gardee = false) {
    const m = en.obj.userData.maillage || en.obj.children.find((c) => c.isMesh);
    if (!m) return null;
    if (!m.geometry.boundingBox) m.geometry.computeBoundingBox();
    const b = m.geometry.boundingBox;
    const { origin: o, direction: d } = rc.ray;
    const y = en.actuel.pos.y + b.max.y;
    if (Math.abs(d.y) < 1e-4) return null;
    const dist = (y - o.y) / d.y;
    if (dist <= 0 || dist > rc.far) return null;
    pRepos.copy(o).addScaledVector(d, dist);
    const dx = pRepos.x - en.actuel.pos.x;
    const dz = pRepos.z - en.actuel.pos.z;
    const [co, si] = [Math.cos(en.actuel.rotY), Math.sin(en.actuel.rotY)];
    const lx = dx * co - dz * si;
    const lz = dx * si + dz * co;
    const hx = (b.max.x - b.min.x) / 2;
    const hz = (b.max.z - b.min.z) / 2;
    const marge = Math.min(0.06 + dist * 0.012, 0.25) + (gardee ? 0.1 : 0);
    const dehors = Math.hypot(Math.max(0, Math.abs(lx) - hx), Math.max(0, Math.abs(lz) - hz));
    if (dehors > marge) return null;
    // Écart : hors de la carte, la distance au bord ; dedans, un petit reste selon l'éloignement du centre.
    const ecart = dehors + 0.02 * Math.max(Math.abs(lx) / hx, Math.abs(lz) / hz) - (gardee ? 0.05 : 0);
    return { e: en, point: pRepos.clone(), distance: dist, ecart, dedans: dehors === 0 };
  }

  // ---------- Aperçu de ce qui est survolé (bâtiment, carte face visible, monument, découverte) ----------

  let apercu = null;
  const imagesApercu = new Map();

  // Un aperçu : une clé (même clé, même image) et de quoi dessiner l'image la première fois.
  const apercuCarte = (c) => ({ cle: 'carte|' + c.id, nom: c.name, image: () => imageFiche(c) });
  const apercuDecouverte = (d) => ({ cle: 'dec|' + d.id, nom: d.nom, image: () => texDecouverte(d).image.toDataURL('image/png') });
  const apercuMonument = (m) => ({
    cle: `mon|${m.def.id}|${m.construites}`,
    nom: m.def.nom,
    image: () => {
      const [cv, ctx] = toile(384, 260);
      peindreMonument(ctx, m);
      return cv.toDataURL('image/png');
    },
  });

  function apercuSurvole() {
    if (!survol) return null;
    const c = survol.obj.userData.carte;
    return c ? apercuCarte(c) : survol.apercu || null;
  }

  function majApercu() {
    // Dans un livre : la carte en grand ; sur la table : sa fiche résumée.
    const c = biblio.actif && biblio.carte;
    const a = biblio.actif
      ? c && { cle: 'biblio|' + c.id, nom: c.name, image: () => imageBiblio(c) }
      : apercuSurvole();
    const cle = a ? a.cle : null;
    if (apercu.cle === cle) return;
    apercu.cle = cle;
    if (a) {
      // L'image du livre peut se compléter (modèle 3D rendu plus tard) : on ne la garde pas.
      if (biblio.actif) apercu.img.src = a.image();
      else {
        if (!imagesApercu.has(cle)) imagesApercu.set(cle, a.image());
        apercu.img.src = imagesApercu.get(cle);
      }
      apercu.img.alt = a.nom;
    }
    apercu.el.classList.toggle('grande', biblio.actif);
    apercu.el.classList.toggle('visible', !!a);
  }

  // À côté du pointeur, du côté où il y a la place ; au doigt, centré sur (x, y).
  function placerApercu(x, y, r, centre = false) {
    const l = apercu.el.offsetWidth;
    const h = apercu.el.offsetHeight;
    apercu.place = centre ? [x, y] : null;
    if (centre) {
      apercu.el.style.left = `${clamp(x - l / 2, 8, r.width - l - 8)}px`;
      apercu.el.style.top = `${clamp(y - h / 2, 8, r.height - h - 8)}px`;
      return;
    }
    if (survolDoigt) {
      // Le doigt cache ce qui est dessous : l'aperçu se met au-dessus de lui, ou en dessous s'il est dans le haut.
      apercu.el.style.left = `${clamp(x - l / 2, 8, r.width - l - 8)}px`;
      apercu.el.style.top = `${clamp(y > r.height / 2 ? y - h - 48 : y + 48, 8, r.height - h - 8)}px`;
      return;
    }
    const gauche = x + 24 + l > r.width ? x - 24 - l : x + 24;
    apercu.el.style.left = `${clamp(gauche, 8, r.width - l - 8)}px`;
    apercu.el.style.top = `${clamp(y - h / 2, 8, r.height - h - 8)}px`;
  }

  // ---------- Curseurs ----------

  // Ce que montre le pointeur (coordonnées de la page) : le point du plateau visé (plan de la table) et,
  // s'il survole une carte qui a un aperçu, la clé de cette carte. null hors de la table.
  const planTable = new THREE.Plane(new THREE.Vector3(0, 1, 0), 0);
  const pointPlan = new THREE.Vector3();
  const rayonCurseur = new THREE.Raycaster();
  const ndcCurseur = new THREE.Vector2();
  function sousPointeur(cx, cy) {
    if (!renderer || biblio.actif || biblio.retour) return null;
    const r = renderer.domElement.getBoundingClientRect();
    if (cx < r.left || cx > r.right || cy < r.top || cy > r.bottom) return null;
    ndcCurseur.set(((cx - r.left) / r.width) * 2 - 1, -((cy - r.top) / r.height) * 2 + 1);
    rayonCurseur.setFromCamera(ndcCurseur, camera);
    if (!rayonCurseur.ray.intersectPlane(planTable, pointPlan)) return null;
    if (Math.abs(pointPlan.x) > 12 || Math.abs(pointPlan.z) > 12) return null;
    return { x: +pointPlan.x.toFixed(3), z: +pointPlan.z.toFixed(3), cle: !verrou && apercuSurvole() ? survol.cle : null };
  }

  // Point du plateau → coordonnées de la page (null s'il est derrière la caméra).
  function versEcran(x, z) {
    if (!renderer) return null;
    const p = pointPlan.set(x, 0, z).project(camera);
    if (p.z > 1) return null;
    const r = renderer.domElement.getBoundingClientRect();
    return { x: r.left + (p.x + 1) / 2 * r.width, y: r.top + (1 - p.y) / 2 * r.height };
  }

  function surRedimension() {
    // Le casque impose la taille de son image ; la page reprendra la sienne à la sortie.
    if (renderer.xr.isPresenting) return;
    const l = conteneur.clientWidth || 1;
    const h = conteneur.clientHeight || 1;
    // La fenêtre a pu passer sur un autre écran, plus ou moins fin.
    renderer.setPixelRatio(ratioQualite());
    renderer.setSize(l, h);
    camera.aspect = l / h;
    camera.updateProjectionMatrix();
    calculerRayon();
  }

  // Écran en hauteur : vue plus plongeante pour que le plateau occupe la place.
  const polaireBase = (v = VUES[vue]) => Math.max(POL_MIN, camera.aspect < 1 ? v.pol - 0.3 : v.pol);

  const zoneVue = (v) => (MOBILE && v.portrait && camera.aspect < 1 ? v.portrait : v.zone);

  // Point regardé par une vue, dans le repère du joueur.
  function viseVue(v) {
    const [x0, x1, z0, z1] = zoneVue(v);
    return V((x0 + x1) / 2, 0, v.vise ?? (z0 + z1) / 2);
  }

  function changerVue(i) {
    vue = (i + VUES.length) % VUES.length;
    recentrer();
    if (!glisse) { voulu.dAz = 0; voulu.dPol = 0; }
    return VUES[vue].id;
  }

  function placerCamera(c, az, pol, R, vise) {
    c.position.set(
      vise.x + R * Math.sin(pol) * Math.sin(az),
      R * Math.cos(pol),
      vise.z + R * Math.sin(pol) * Math.cos(az),
    );
    c.lookAt(vise);
  }

  // Pour chaque vue, distance de la caméra qui fait tenir les quatre coins de sa zone dans l'écran (dichotomie).
  function calculerRayon() {
    VUES.forEach((v) => { v.R = rayonPour(v); });
  }

  function rayonPour(v) {
    const test = camera.clone();
    const [x0, x1, z0, z1] = zoneVue(v);
    const coins = [[x0, z0], [x0, z1], [x1, z0], [x1, z1]].map(([x, z]) => V(x, 0.15, z));
    const vise = viseVue(v);
    let lo = 2;
    let hi = 45;
    for (let i = 0; i < 22; i++) {
      const R = (lo + hi) / 2;
      placerCamera(test, 0, polaireBase(v), R, vise);
      test.updateMatrixWorld();
      const ok = coins.every((c) => {
        const p = c.clone().project(test);
        return Math.abs(p.x) < 0.97 && Math.abs(p.y) < 0.95;
      });
      if (ok) hi = R; else lo = R;
    }
    return hi;
  }

  // ---------- Autre jeu sur la table (mode externe) ----------
  // Un autre jeu (orlog/) se sert de la salle, de la table et de la nappe : il pose ses objets dans la scène,
  // choisit le point de vue (vise, distance R, inclinaison pol ; le clic droit tourne toujours autour) et
  // ses ombres sont recalculées à chaque image tant qu'il est là.
  const externe = { actif: false, vise: V(), R: 14, pol: POLAIRE, ombre: null };

  function modeExterne(actif) {
    if (actif === externe.actif) return;
    externe.actif = actif;
    // Le jeu déborde du plateau : l'ombre du soleil couvre toute la nappe.
    const c = soleil.shadow.camera;
    if (actif) {
      externe.ombre = { left: c.left, right: c.right, top: c.top, bottom: c.bottom };
      Object.assign(c, { left: -11, right: 11, top: 11, bottom: -11 });
    } else if (externe.ombre) Object.assign(c, externe.ombre);
    c.updateProjectionMatrix();
    voulu.dAz = 0; voulu.dPol = 0; voulu.zoom = 1; voulu.panX = 0; voulu.panZ = 0;
    renderer.shadowMap.needsUpdate = true;
  }

  function vueExterne({ vise, R, pol }) {
    if (vise) externe.vise.copy(vise);
    if (R) externe.R = R;
    if (pol) externe.pol = pol;
  }

  // ---------- Boucle d'animation ----------

  let ombresSales = false;   // la table a changé hors des animations suivies (sync)
  let imagesSansOmbre = 0;

  let derniereImage = 0;
  let dernierRendu = false;          // l'image précédente a été dessinée
  let dernierDessin = 0;
  const cameraAvant = new THREE.Matrix4();

  function boucle(maintenant) {
    // Dans le casque, la finesse de l'image ne se change pas en cours de route : vr.js règle la sienne.
    // L'heure des images du casque n'est pas toujours celle de la page (Wolvic : 24 s de retard) : on prend celle
    // de la page, comme tout ce qui programme des animations (performance.now).
    if (enVR()) {
      maintenant = performance.now();
      qualite.attente = maintenant + 1000;
    } else mesurerQualite(maintenant);
    derniereImage = performance.now();
    avancer(maintenant, true);
  }

  // ---------- Qualité adaptative ----------
  // La finesse de l'image suit ce que la machine tient : si les images arrivent trop lentement, on dessine
  // moins de pixels (et des ombres moins fines) ; si elles arrivent au rythme de l'écran, on remonte.
  // Un niveau qui a déjà ramé deux fois n'est plus retenté. Si baisser n'a rien changé (écran à 30 Hz,
  // ou c'est le processeur qui peine), on revient en arrière et on ne descend plus.
  const NIVEAUX = [1, 0.85, 0.72, 0.6, 0.5];   // fraction de la finesse maximale de l'écran
  const qualite = {
    niveau: 0, debut: 0, somme: 0, n: 0, precedente: null, bloque: false,
    echecs: NIVEAUX.map(() => 0), rapide: 0, attente: performance.now() + 3000,
  };
  // Le mode léger plafonne la finesse à un pixel par point, même sur écran fin.
  const ratioQualite = () => Math.max(0.5, Math.min(devicePixelRatio, leger.actif ? 1 : 2) * NIVEAUX[qualite.niveau]);
  // Ombres douces tant que la machine suit, plus simples (moins de lectures par pixel) aux derniers niveaux
  // et en mode léger, et plus d'ombres du tout en mode léger quand même cela rame.
  const tailleOmbres = () => (MOBILE || leger.actif || qualite.niveau >= 3 ? 1024 : 2048);
  const typeOmbres = () => {
    if (leger.actif) return qualite.niveau >= 3 ? null : THREE.PCFShadowMap;
    if (MOBILE) return THREE.PCFShadowMap;
    return qualite.niveau >= 3 ? THREE.PCFShadowMap : THREE.PCFSoftShadowMap;
  };

  function appliquerOmbres() {
    if (soleil.shadow.mapSize.x !== tailleOmbres()) {
      soleil.shadow.mapSize.setScalar(tailleOmbres());
      if (soleil.shadow.map) { soleil.shadow.map.dispose(); soleil.shadow.map = null; }
    }
    const type = profilVR ? null : typeOmbres();
    // Allumer ou couper les ombres du soleil change l'état des lumières : three.js recompile seul les matériaux.
    soleil.castShadow = renderer.shadowMap.enabled = type !== null;
    if (type !== null && renderer.shadowMap.type !== type) {
      renderer.shadowMap.type = type;
      // Le type d'ombre, lui, n'est pas surveillé : on force la recompilation de ce qui est sur la table.
      scene.traverse((o) => { if (o.material) [].concat(o.material).forEach((m) => { m.needsUpdate = true; }); });
    }
    renderer.shadowMap.needsUpdate = true;
  }

  // ---------- Mode léger ----------
  // Pour les petites machines : la salle (murs, cheminée, fenêtres, torches) et les objets posés sur la table
  // sont cachés, avec leurs lumières et leurs animations ; ombres simples, pas d'anticrénelage, finesse plafonnée,
  // et quand rien ne bouge l'image n'est redessinée que quelques fois par seconde. Le décor revient le temps
  // d'une visite à la bibliothèque (les livres sont sur la cheminée).
  // Choisi avec le bouton « Décor », ou mis tout seul si la machine rame encore au plus bas de la qualité adaptative
  // (sauf si le joueur a explicitement redemandé le décor complet).
  const leger = { actif: false, choix: null, decor: [], affiche: true, surAuto: null, lentEnBas: 0 };
  let tableDecor = [];   // la grande table (gardée en mode léger)
  try {
    leger.choix = localStorage.getItem('decor');   // 'leger', 'complet' ou null (pas encore choisi)
    leger.actif = leger.choix === 'leger';
  } catch { /* stockage indisponible */ }

  function appliquerLeger() {
    // Sans les feux de la salle, la table s'assombrit : le ciel et le lustre compensent.
    ciel.intensity = leger.actif || MOBILE ? 0.5 : 0.32;
    lustre.intensity = leger.actif ? 0.62 : 0.45;
    scene.background.set(leger.actif ? 0x1c140e : 0x0b0806);
    majDecor();
    appliquerOmbres();
    surRedimension();
  }

  function majDecor() {
    // Dans le casque, la salle est toujours là : fusionnée en quelques blocs (vr.js), elle ne coûte presque plus rien.
    const voir = !leger.actif || profilVR || biblio.actif || biblio.k > 0;
    if (voir === leger.affiche) return;
    leger.affiche = voir;
    leger.decor.forEach((o) => { o.visible = voir; });
    renderer.shadowMap.needsUpdate = true;
    // Les lumières du décor changent : recompilation, donc un à-coup qui ne dit rien du rythme normal.
    qualite.attente = performance.now() + 1000;
  }

  // auto : décidé par la qualité adaptative, sans retenir de choix du joueur.
  function choisirLeger(actif, auto = false) {
    leger.actif = actif;
    if (!auto) leger.choix = actif ? 'leger' : 'complet';
    try { localStorage.setItem('decor', actif ? 'leger' : 'complet'); } catch { /* stockage indisponible */ }
    // Nouvelle donne : la qualité adaptative repart de zéro.
    Object.assign(qualite, { bloque: false, precedente: null, rapide: 0, attente: performance.now() + 2000 });
    qualite.echecs.fill(0);
    leger.lentEnBas = 0;
    if (renderer) appliquerLeger();   // sinon, init s'en charge
    return leger.actif;
  }

  function lireNiveauQualite() {
    try {
      const n = +localStorage.getItem('qualite3d');
      const defaut = MOBILE ? 1 : 0;   // un téléphone part un cran plus bas (écran très fin, puce plus modeste)
      const lu = localStorage.getItem('qualite3d');
      return lu !== null && Number.isInteger(n) && n >= 0 && n < NIVEAUX.length ? n : defaut;
    } catch { return MOBILE ? 1 : 0; }
  }

  function changerQualite(niveau, maintenant) {
    qualite.niveau = niveau;
    renderer.setPixelRatio(ratioQualite());
    renderer.setSize(conteneur.clientWidth || 1, conteneur.clientHeight || 1);
    appliquerOmbres();
    qualite.attente = maintenant + 1000;   // le temps que tout se stabilise
    try { localStorage.setItem('qualite3d', String(niveau)); } catch { /* stockage indisponible */ }
  }

  function mesurerQualite(maintenant) {
    const dt = maintenant - derniereImage;
    // Juste après un changement (ou un retour sur la page), ce n'est pas encore le rythme normal.
    if (maintenant < qualite.attente || !derniereImage) { qualite.debut = maintenant; qualite.somme = qualite.n = 0; return; }
    // Image précédente pas dessinée (mode léger au repos) : cet intervalle ne dit rien du coût du dessin.
    if (!dernierRendu) return;
    // Un gros à-coup isolé ne pèse pas plus d'une seconde ; une machine qui ne fait que quelques images
    // par seconde est bien mesurée (et donc allégée).
    qualite.somme += Math.min(dt, 1000);
    qualite.n++;
    if (maintenant - qualite.debut < 1500 || qualite.n < 5) return;
    const moy = qualite.somme / qualite.n;
    qualite.debut = maintenant;
    qualite.somme = qualite.n = 0;

    const p = qualite.precedente;
    qualite.precedente = null;
    // La dernière baisse n'a presque rien fait gagner : la finesse n'est pas en cause.
    if (p && p.baisse && moy > p.moy * 0.92) {
      qualite.bloque = true;
      changerQualite(p.niveau, maintenant);
      return;
    }
    const lent = moy > 21;          // moins de ~48 images par seconde
    const fluide = moy < 18;        // au rythme d'un écran à 60 Hz ou mieux
    if (lent && !qualite.bloque && qualite.niveau < NIVEAUX.length - 1) {
      qualite.echecs[qualite.niveau]++;
      qualite.precedente = { niveau: qualite.niveau, moy, baisse: true };
      qualite.rapide = 0;
      changerQualite(qualite.niveau + 1, maintenant);
    } else if (lent && moy > 40 && !leger.actif && leger.choix !== 'complet') {
      // Plus rien à baisser et toujours moins de ~25 images par seconde : on passe en mode léger.
      // (Un écran à 30 Hz, ou un portable en économie d'énergie, reste au-dessus : il garde son décor.)
      if (++leger.lentEnBas >= 2) {
        choisirLeger(true, true);
        if (leger.surAuto) leger.surAuto();
      }
    } else if (fluide && qualite.niveau > 0 && qualite.echecs[qualite.niveau - 1] < 2) {
      leger.lentEnBas = 0;
      // Quelques secondes bien fluides avant de remonter d'un cran.
      if (++qualite.rapide >= 3) {
        qualite.rapide = 0;
        changerQualite(qualite.niveau - 1, maintenant);
      }
    } else {
      qualite.rapide = 0;
      if (!lent) leger.lentEnBas = 0;
    }
  }
  // Rien n'est dessiné tant que la page est cachée : au retour, on laisse le rythme se rétablir avant de mesurer.
  document.addEventListener('visibilitychange', () => { qualite.attente = performance.now() + 1000; });

  // Page en arrière-plan (autre onglet, fenêtre réduite ou masquée) : le navigateur suspend requestAnimationFrame.
  // La partie continue quand même d'avancer (animations de début, cartes jouées par l'adversaire) au rythme
  // d'une horloge à part, sans rien dessiner. Une horloge dans un Worker n'est pas ralentie comme les minuteurs de la page.
  function demarrerHorloge() {
    const tic = () => {
      const maintenant = performance.now();
      // Page visible mais machine qui ne fait que quelques images par seconde : les images suffisent.
      if (maintenant - derniereImage > (document.hidden ? 250 : 1000)) avancer(maintenant, false);
    };
    try {
      const code = URL.createObjectURL(new Blob(['setInterval(() => postMessage(0), 100);'], { type: 'text/javascript' }));
      new Worker(code).onmessage = tic;
    } catch {
      setInterval(tic, 100);
    }
  }

  // dessiner : faux quand la page est cachée, on ne fait qu'avancer le temps.
  function avancer(maintenant, dessiner) {
    // Deux horloges se relaient (images, et minuterie quand la page est cachée) : le temps ne recule jamais.
    const dt = clamp(maintenant - avant, 0, 64);
    avant = maintenant;

    // Caméra : suit la souris pendant le glisser, revient en douceur ensuite.
    const k = 1 - Math.exp(-dt / (glisse ? 60 : 260));
    // Pendant le glisser, l'angle n'est pas ramené dans [-π, π] : on peut faire autant de tours qu'on veut
    // sans que la caméra reparte dans l'autre sens. Au retour, elle prend le chemin le plus court.
    if (glisse) cam.az += (voulu.az + voulu.dAz - cam.az) * k;
    else cam.az += ecartAngle(voulu.az, cam.az) * k;
    cam.pol += (clamp((externe.actif ? externe.pol : polaireBase()) + voulu.dPol, POL_MIN, POL_MAX) - cam.pol) * k;
    // Changement de vue : la caméra glisse vers la nouvelle cible et la nouvelle distance.
    // Pendant un pincement, la vue suit les doigts de près.
    const kv = 1 - Math.exp(-dt / (deux ? 45 : 260));
    const v = externe.actif ? externe : VUES[vue];
    const local = externe.actif ? externe.vise.clone() : viseVue(v);
    local.x += voulu.panX;
    local.z += voulu.panZ;
    const [co, si] = [Math.cos(voulu.az), Math.sin(voulu.az)];
    cam.vise.lerp(V(local.x * co + local.z * si, 0, -local.x * si + local.z * co), kv);
    cam.R += (v.R * voulu.zoom - cam.R) * kv;
    placerCamera(camera, cam.az, cam.pol, cam.R, cam.vise);
    placerLivres(dt);
    if (biblio.k > 0) cameraBiblio();

    majFonte(maintenant);
    majDecor();
    // Flammes des bougies qui vacillent (pas la peine quand le décor est caché, en mode léger)
    const tps = maintenant / 1000;
    if (leger.affiche) {
      flammes.forEach((f) => {
        const n = Math.sin(tps * 7.3 + f.ph) * 0.5 + Math.sin(tps * 13.1 + f.ph * 2) * 0.3 + Math.sin(tps * 23 + f.ph) * 0.2;
        f.lumiere.intensity = f.base * (1 + n * 0.12);
        f.flamme.scale.set(1 + n * 0.06, 1 + n * 0.15, 1 + n * 0.06);
      });
      anims.forEach((a) => a(tps, dt / 1000));
    }

    // Quelque chose bouge sur la table : ses ombres doivent suivre.
    let bouge = ombresSales || tweens.size > 0 || externe.actif;
    ombresSales = false;

    for (const e of entites.values()) {
      if (!e.cible) continue;
      const t = clamp((maintenant - e.t0) / e.duree, 0, 1);
      const liftAvant = e.lift;
      const q = t < 0.5 ? 2 * t * t : 1 - ((-2 * t + 2) ** 2) / 2;
      e.actuel.pos.lerpVectors(e.depart.pos, e.cible.pos, q);
      e.actuel.pos.y += Math.sin(Math.PI * t) * e.arc;
      e.actuel.rotY = e.depart.rotY + (e.cible.rotY - e.depart.rotY) * q;
      e.actuel.flip = e.depart.flip + (e.cible.flip - e.depart.flip) * q;
      const u = e.obj.userData;
      const int = u.interieur;
      // Un bâtiment survolé monte plus haut qu'une carte, et s'avance vers la caméra.
      // Une carte encore recouverte ne se soulève pas : elle passerait à travers celles qui la couvrent.
      const marquee = !int && marque && e.cle === marque.cle;
      e.lift += (((survol === e || marquee) && (int || e.accessible || marquee) ? (int ? 0.4 : 0.22) : 0) - e.lift) * (1 - Math.exp(-dt / 70));
      e.pop = Math.max(0, e.pop - dt / 500);
      e.obj.position.copy(e.actuel.pos);
      e.obj.position.y += e.lift + Math.sin(e.pop * Math.PI) * 0.25;
      if (int && e.lift > 1e-3) {
        const oeil = enVR() ? vr.tete : camera.position;
        versCamera.set(oeil.x - e.obj.position.x, 0, oeil.z - e.obj.position.z).normalize();
        e.obj.position.addScaledVector(versCamera, e.lift * 0.6);
      }
      e.obj.rotation.set(0, e.actuel.rotY, e.actuel.flip);
      const echelle = (e.sortie ? 1 - t * 0.7 : 1) * (1 + e.lift * 0.25);
      e.obj.scale.setScalar(echelle);
      if (int) int.scale.setScalar(int.scale.x + (u.k - int.scale.x) * (1 - Math.exp(-dt / 250)));
      if (u.construction) animerConstruction(u, maintenant);
      else if (u.pieces && !u.fusionne) fusionnerBatiment(u);
      if (t < 1 || e.pop > 0 || u.construction || Math.abs(e.lift - liftAvant) > 1e-4
        || (int && Math.abs(int.scale.x - u.k) > 1e-4)) bouge = true;
      if (u.apport) u.apport.position.y = u.hauteur * int.scale.x + u.apport.scale.y * 0.75;
      if (t >= 1 && e.fin) { const f = e.fin; e.fin = null; f(e); }
    }

    for (const tw of tweens) {
      const t = (maintenant - tw.t0) / tw.duree;
      if (t < 0) continue;
      tw.maj(Math.min(1, t));
      if (t >= 1) { tweens.delete(tw); tw.fin(); }
    }

    if (pion && pion.userData.cible !== undefined) {
      const ecart = pion.userData.cible - pion.position.z;
      pion.position.z += ecart * (1 - Math.exp(-dt / 250));
      if (Math.abs(ecart) > 1e-3) bouge = true;
    }
    jetons.forEach((j) => {
      const s = j.userData.pris ? 0 : 1;
      if (Math.abs(s - j.scale.x) > 1e-3) bouge = true;
      j.scale.setScalar(j.scale.x + (s - j.scale.x) * 0.1 || 0.0001);
    });

    // Ce qui vit à côté de la table (l'avatar de l'adversaire en casque, avatar.js) : vrai s'il bouge.
    let autre = false;
    for (const f of chaqueImage) {
      try { if (f(maintenant, dt)) autre = true; } catch (err) { console.error(err); }
    }

    if (!dessiner) {
      ombresSales = true;   // à recalculer au retour sur la page
      dernierRendu = false;
      return;
    }
    const xr = enVR();
    majCompteursVR(xr);
    if (xr) {
      // Dans le casque : les mains remplacent la souris, et les chiffres en 3D les étiquettes de la page.
      aViser = null;
      vr.avant(maintenant, dt);
    } else {
      if (aViser) {
        const e = aViser;
        aViser = null;
        if (!verrou && !glisse && !biblio.actif) viser(e);
      }
      majApercu();
      majBandeaux();
    }
    // Le décor qui vit tout seul (sablier, chandelles qui fondent) se contente d'ombres rafraîchies ~10 fois par seconde,
    // ~4 fois sur une machine qui peine (et dans le casque, qui dessine tout deux fois). Caché (mode léger), il n'en demande plus.
    if (bouge || (leger.affiche && ++imagesSansOmbre >= (xr || qualite.niveau >= 3 ? 15 : 6))) {
      renderer.shadowMap.needsUpdate = true;
      imagesSansOmbre = 0;
    }
    if (xr) {
      // Le casque attend une image à chaque fois, même quand rien ne bouge.
      dernierDessin = maintenant;
      dernierRendu = true;
      // Lissage par suréchantillonnage en PCVR (voir vr.js).
      vr.dessiner(scene, vr.camera);
      return;
    }
    // Mode léger, rien ne bouge (ni la table, ni la caméra) : l'image affichée reste valable. On la redessine
    // quand même ~8 fois par seconde, pour ce qui change sans qu'on le suive (étiquettes, liserés).
    camera.updateMatrixWorld();
    const ea = cameraAvant.elements;
    const cameraBouge = camera.matrixWorld.elements.some((v, i) => Math.abs(v - ea[i]) > 1e-5);
    cameraAvant.copy(camera.matrixWorld);
    if (leger.actif && !leger.affiche && !bouge && !autre && !cameraBouge && !glisse && maintenant - dernierDessin < 120) {
      dernierRendu = false;
      return;
    }
    dernierDessin = maintenant;
    dernierRendu = true;
    renderer.render(scene, camera);
  }

  // ---------- Réalité virtuelle (voir vr.js) ----------
  // Pendant une session de casque, vr.js fournit sa caméra (dans le support qui porte le joueur), la position de
  // la tête et ce qu'il faut faire à chaque image. Il lit et touche la table par ici, sans rien changer à l'état du jeu.

  let vr = null;
  const chaqueImage = new Set();   // fonctions (maintenant, dt) appelées à chaque image, dans le casque comme hors du casque
  let assis = 0;   // joueur assis côté caméra (0 : côté +z), d'après le dernier sync
  const enVR = () => !!(vr && renderer && renderer.xr.isPresenting);

  // Profil du casque : pas d'ombres, deux lumières seulement (le ciel et le soleil), salle cachée.
  // Les autres lumières passent sur un calque que la caméra du casque ne regarde pas (celle de la page, si).
  let profilVR = false;

  // PCVR : la carte graphique du PC dessine la scène complète, même si la page est en mode léger (il revient à la sortie).
  let legerAvantPCVR = null;
  function modePCVR(actif) {
    if (actif && legerAvantPCVR === null) {
      legerAvantPCVR = leger.actif;
      if (leger.actif) { leger.actif = false; appliquerLeger(); }
    } else if (!actif && legerAvantPCVR !== null) {
      if (legerAvantPCVR) { leger.actif = true; appliquerLeger(); }
      legerAvantPCVR = null;
    }
  }
  const CALQUE_PC = 5;
  const intensites = {};
  function modeVR(actif) {
    if (actif === profilVR) return;
    profilVR = actif;
    scene.traverse((o) => { if (o.userData.horsVR) o.visible = !actif; });
    bougies.forEach((b) => majBougie(b, fonte.p));
    if (actif) {
      camera.layers.enable(CALQUE_PC);
      scene.traverse((o) => { if (o.isLight && o !== ciel && o !== soleil) o.layers.set(CALQUE_PC); });
      Object.assign(intensites, { ciel: ciel.intensity, soleil: soleil.intensity });
      // Sans le lustre ni les bougies, le ciel et le soleil éclairent seuls la table (matériaux simples,
      // qui renvoient plus de lumière que les matériaux physiques : un peu moins fort qu'on ne croirait).
      ciel.intensity = 0.72;
      soleil.intensity = 0.7;
      appliquerOmbres();
      majDecor();
    } else {
      soleil.intensity = intensites.soleil;
      appliquerLeger();   // remet ciel, lustre, ombres et décor
    }
  }

  // Ce qui ne bouge pas (ou rarement) et peut être fusionné pour le casque, avec ce qui le fait changer.
  function statiques() {
    const liste = [
      { o: plateauGroupe, sig: () => 1 },
      // Piste militaire : le pion avance et les jetons de pillage disparaissent, ils restent à part.
      { o: piste, sig: () => 1, exclure: new Set([pion, ...jetons]) },
    ];
    pieces.forEach((g) => { if (g) liste.push({ o: g, sig: () => g.userData.n }); });
    // Bandeaux de production : refondus quand un chiffre change (une ressource estompée ou non).
    bandeaux.forEach((g) => { if (g) liste.push({ o: g, sig: () => Object.values(g.userData.cases).map((c) => c.n).join() }); });
    for (const e of entites.values()) {
      if (e.cle.startsWith('monmod|') && !e.sortie) liste.push({ o: e.obj, sig: () => e.obj.userData.construites });
    }
    // La table et la salle, d'un seul tenant (sous la scène), dès l'entrée dans le casque. Ce qui vit (flammes,
    // sablier, chandelles qui fondent) est marqué userData.vivant et reste à part ; les livres de la cheminée,
    // immobiles jusqu'à ce qu'on en ouvre un, aussi.
    if (leger.affiche) {
      const racines = [...tableDecor, ...leger.decor];
      liste.push({
        o: leger.decor, racines, parent: scene, sig: () => 1, fixe: true,
        exclure: new Set(biblio.livres.map((l) => l.g)),
      });
      // Chaque livre fusionné à part (une vingtaine de pièces chacun), tant que personne n'est à la bibliothèque :
      // en y entrant, il disparaît de la liste, sa fusion est défaite et il peut s'ouvrir.
      if (!biblio.actif && !biblio.retour && biblio.k === 0) biblio.livres.forEach((l) => liste.push({ o: l.g, sig: () => 1 }));
    }
    return liste;
  }

  const NETTE = 3;   // finesse des images tenues en main, par rapport à la finesse de base
  const imagesNettes = new Map();

  const viseable = (e) => !e.sortie && e.obj.visible && (e.obj.userData.interieur || e.accessible || e.apercu);

  // Ce que représente une entité, pour la main qui la prend.
  function decrire(e) {
    const u = e.obj.userData;
    const [type, a, b] = e.cle.split('|');
    const s = Jeu.etat();
    const monument = type === 'mon' || type === 'monmod' ? { ji: +a, mi: +b } : null;
    const decouverte = type === 'dec'
      ? [...s.decouvertesVisibles, ...s.joueurs.flatMap((j) => j.decouvertes)].find((d) => String(d.id) === a) || null
      : null;
    const carte = u.def || u.carte || null;
    return {
      cle: e.cle,
      carte,
      marche: e.marche || null,
      accessible: !!e.accessible,
      monument,
      decouverte,
      // Carte ou tuile posée à plat (sinon : un modèle 3D, bâtiment ou monument).
      plat: !u.interieur && !u.monument,
      taille: carte ? [CARTE.l, CARTE.p] : decouverte ? [0.9, 0.56] : [0.96, 0.645],
      // Bâtiment construit dans une cité (mien ou adverse) : son modèle peut être sorti pour être regardé de près.
      batiment: !!(u.interieur && u.carte),
      // Images déjà prêtes (face et dos), le temps que l'image nette soit dessinée. Un bâtiment construit n'a plus
      // de carte sur la table : son dos est celui de son Âge.
      tex: u.face ? u.face.map : u.mat ? u.mat.map : null,
      dos: u.dos || (u.interieur && u.carte ? texDos(AGE_NUM[u.carte.age]) : null),
    };
  }

  // Image très nette de ce que montre une entité (carte, monument, découverte), pour la lire de près dans le casque.
  function imageNette(info) {
    const s = Jeu.etat();
    let cle;
    let faire;
    if (info.carte) {
      const c = info.carte;
      cle = 'carte|' + c.id;
      faire = () => new Promise((ok) => {
        const fin = (im) => {
          const [cv, ctx] = toileCarte(NETTE);
          peindreCarte(ctx, c, im);
          ok(cv);
        };
        const url = typeof Modeles !== 'undefined' && Modeles.image(c);
        if (!url) return fin(null);
        const im = new Image();
        im.onload = () => fin(im);
        im.onerror = () => fin(null);
        im.src = url;
      });
    } else if (info.monument) {
      const m = s.joueurs[info.monument.ji].monuments[info.monument.mi];
      cle = `mon|${m.def.id}|${m.construites}`;
      faire = () => {
        const [cv, ctx] = toile(384 * NETTE, 260 * NETTE);
        ctx.scale(NETTE, NETTE);
        peindreMonument(ctx, m);
        return Promise.resolve(cv);
      };
    } else if (info.decouverte) {
      cle = 'dec|' + info.decouverte.id;
      faire = () => {
        const [cv, ctx] = toile(320 * NETTE, 200 * NETTE);
        ctx.scale(NETTE, NETTE);
        peindreDecouverte(ctx, info.decouverte);
        return Promise.resolve(cv);
      };
    } else return Promise.resolve(null);
    if (!imagesNettes.has(cle)) imagesNettes.set(cle, faire());
    return imagesNettes.get(cle);
  }

  // Entité visable la plus proche d'un point (à moins de `rayon`), pour la main qui se pose dessus.
  const centre = new THREE.Vector3();
  function proche(p, rayon, exclure) {
    let meilleur = null;
    let dMin = rayon;
    for (const e of entites.values()) {
      if (!viseable(e) || e === exclure) continue;
      const u = e.obj.userData;
      centre.copy(e.obj.position);
      if (u.interieur) centre.y += (u.hauteur || 0.3) * 0.4;
      if (u.monument) centre.y += 0.3;
      const d = centre.distanceTo(p);
      if (d < dMin) { dMin = d; meilleur = e; }
    }
    return meilleur;
  }

  const apiVR = {
    brancher(h) { vr = h; },
    contexte: () => ({ renderer, scene, camera }),
    Y_SOL,
    // Volume de la copie d'une carte tenue en main (face vers +z), et sa tranche.
    geometrieCarte: (l, p, opts) => geometrieCarte(l, p, CARTE.e, opts),
    matBordCarte,
    TUILE,
    modeVR,
    modePCVR,
    statiques,
    assis: () => assis,
    // Place du joueur du casque, pour tourner vers lui les chiffres des bandeaux.
    siege(s) { if (s !== faceVR) { faceVR = s; orienterCompteursVR(); } },
    verrou: () => verrou,
    toucher,
    proche,
    decrire,
    imageNette,
    survoler(e) { survol = e; },
    // Carte prise en main : l'original est caché le temps qu'une copie nette vive dans la main.
    cacher(e, cache) { e.obj.visible = !cache; ombresSales = true; },
    // Carte jouée depuis la main : elle repart de là où est la main (construction, vente, monument).
    depuisMain(e, pos) {
      e.obj.visible = true;
      e.actuel.pos.copy(pos);
      e.actuel.flip = 0;
      ombresSales = true;
    },
    // Carte jouée par l'adversaire en casque alors qu'il la tenait (avatar.js) : si elle vient de partir,
    // elle part de sa main plutôt que de sa place sur la table.
    repartirDe(e, pos) {
      e.obj.visible = true;
      ombresSales = true;
      if (!e.cible || performance.now() > e.t0 + e.duree * 0.5) return;
      e.depart.pos.copy(pos);
      e.depart.flip = 0;
      e.actuel.pos.copy(pos);
    },
    chaqueImage: (f) => chaqueImage.add(f),
    entite: (cle) => entites.get(cle),
    tresor: (ji) => pieces[ji] || null,
    // Pour les interfaces en 3D du casque (vr3d.js) : l'épée de la salle, la tuile peinte d'un monument.
    epee,
    // Livre des noms (vr3d.js) : un livre de la bibliothèque, à sa propre couverture. Plat : rotation.y = π fermé,
    // 0 ouvert ; le dos tourne de moitié.
    livreNoms() {
      const def = { id: 'CR', titre: 'Cités rivales', sous: 'Le livre des noms', cuir: '#4a1d14', metal: AGE_STYLE[1] };
      return { ...corpsLivre(def, 7), L: LIVRE };
    },
    tuileMonument(def) {
      const cle = 'tuile|' + def.id;
      if (!imagesNettes.has(cle)) {
        const [cv, ctx] = toile(384 * NETTE, 260 * NETTE);
        ctx.scale(NETTE, NETTE);
        peindreMonument(ctx, { def, construites: 0 });
        imagesNettes.set(cle, cv);
      }
      return imagesNettes.get(cle);
    },
    biblio: {
      viser: viserBiblioRayon,
      clic: clicBiblio,
      etat: () => ({ survol: biblio.survol, cote: biblio.cote, carte: biblio.carte, k: biblio.k }),
      image: imageBiblio,
      // Tête de la caméra devant la cheminée, et livre ouvert devant elle (avec l'ouverture de la caméra de la page).
      poses() {
        calculerPoses();
        return { tete: poses.cheminee, livre: poses.lecture, fov: camera.fov, aspect: camera.aspect };
      },
    },
  };

  return {
    vr: apiVR,
    init, sync, vente, imageCarte, imageCarteComplete, imageCout, imageEffet,
    introPreparer, asseoir, introPlateau, introBandeaux, introTapis, introDetails,
    sousPointeur, versEcran, marquer,
    allumerBougies, figerBougies,
    verrouiller: (v) => { verrou = v; },
    // Pour un autre jeu posé sur la même table (orlog/jeu.js).
    externe: {
      scene: () => scene,
      camera: () => camera,
      renderer: () => renderer,
      MOBILE,
      Y_TABLE: MOBILE ? 0 : -0.4,
      activer: modeExterne,
      vue: vueExterne,
      tapis: (defs) => defs.map((t, i) => { const r = fabriquerTapis(t, 100 + i); derouler(r, 0); r.rouleau.visible = false; return r; }),
      deroulerTapis,
      enrouler: (liste) => liste.forEach((t) => { derouler(t, 0); t.rouleau.visible = false; }),
      retirerTapis: (liste) => liste.forEach((t) => {
        scene.remove(t.mesh, t.rouleau);
        t.mesh.geometry.dispose(); t.mesh.material.map.dispose(); t.mesh.material.dispose();
      }),
      asseoir: (devant) => asseoir(devant),
    },
    // Mode léger : estLeger() le dit, leger(actif) le choisit (retenu d'une partie à l'autre).
    estLeger: () => leger.actif,
    leger: (actif) => choisirLeger(actif),
    // Position du fanion sur la carte, en fraction de la carte (pour l'animation de sortie).
    fanion: (c) => ({
      x: FANION.x0 / CW, y: FANION.haut / CH, l: FANION.l / CW, h: hauteurFanion(c) / CH,
      tringle: { x: (FANION.x0 + FANION.l / 2) / CW, y: 55.5 / CH, l: (FANION.l + 10) / CW },
    }),
    zoneModele: { x: ZONE_MODELE.x / CW, y: ZONE_MODELE.y / CH, l: ZONE_MODELE.l / CW, h: ZONE_MODELE.h / CH },
    camera: () => ({ az: cam.az, pol: cam.pol }),
    VUES: VUES.map(({ id, nom }) => ({ id, nom })),
    vue: (id) => changerVue(VUES.findIndex((v) => v.id === id)),
    vueSuivante: (sens) => changerVue(vue + sens),
    // Bibliothèque : entrer (caméra vers la cheminée), ouvrir un livre, tourner les pages, revenir d'un cran.
    biblio: {
      LIVRES: LIVRES.map(({ id, titre }) => ({ id, titre })),
      entrer: entrerBiblio,
      ouvrir: ouvrirLivre,
      tourner: tournerPage,
      retour: retourBiblio,
      quitter: () => enchainer(quitter),
      etat: etatBiblio,
      surChangement: (f) => { biblio.surChangement = f; },    },
  };
})();
