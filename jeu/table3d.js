// Table de jeu en 3D (Three.js) : plateau en bois, cartes en volume posées dessus.
// Clic droit maintenu + souris : la caméra tourne autour du plateau ; au relâchement elle revient en douceur.
// Chaque objet (carte, tuile) garde une position cible ; il y glisse tout seul, ce qui anime les déplacements.
const Table3D = (() => {
  const V = (x = 0, y = 0, z = 0) => new THREE.Vector3(x, y, z);
  const CARTE = { l: 0.64, p: 0.9, e: 0.014 };
  const PAS_X = 0.74;
  const PAS_Z = 1.02;
  const CASE = 0.24;
  const COUL = { marron: '#7a4a26', gris: '#7d8088', bleu: '#2f6db5', vert: '#2f8f4e', jaune: '#c9971f', rouge: '#b8372f', violet: '#6e3fa0' };
  const RES_COUL = { bois: '#7b4f2a', argile: '#c0602f', pierre: '#7f858c', verre: '#3aa9bd', papyrus: '#d8c48a' };
  const ORDRE = ['marron', 'gris', 'jaune', 'rouge', 'vert', 'bleu', 'violet'];
  const AGE_NUM = { I: 1, II: 2, III: 3 };
  const POLAIRE = 0.8;          // inclinaison de la caméra de base (radians depuis la verticale)
  const POL_MIN = 0.02;         // vue presque à la verticale du plateau
  const POL_MAX = 1.45;         // vue rasante, juste au-dessus du bois
  const POLICE = 'system-ui, "Segoe UI", sans-serif';

  let renderer, scene, camera, conteneur;
  const raycaster = new THREE.Raycaster();
  const pointeur = new THREE.Vector2();
  const entites = new Map();
  const ventes = new Map();     // uid d'une carte vendue -> joueur qui l'a vendue
  const cacheTex = new Map();
  let surClic = null;
  let survol = null;
  let glisse = null;
  let appui = null;
  let avant = performance.now();
  let pion, piste, plateauGroupe, jetons = [], pieces = [];
  let verrou = false;           // pendant l'animation de début de partie : aucune interaction

  // Points de vue, dans le repère du joueur assis devant (+z vers lui) : le joueur 2 voit la même chose en miroir.
  // zone : rectangle [x0, x1, z0, z1] du plateau qui doit tenir à l'écran ; vise : point regardé (z), sinon le centre de la zone.
  const VUES = [
    { id: 'joueur', nom: 'Ma cité', pol: 0.72, zone: [-4.75, 4.75, 2.55, 5.75] },
    { id: 'centre', nom: 'Marché', pol: 0.62, zone: [-2.75, 4.3, -1.95, 1.95] },
    { id: 'adversaire', nom: 'Cité adverse', pol: 0.62, zone: [-4.75, 4.75, -5.75, -2.55] },
    { id: 'globale', nom: 'Vue globale', pol: POLAIRE, zone: [-5.8, 5.8, -6.6, 6.6], vise: 0.6 },
  ];
  let vue = VUES.length - 1;

  const cam = { az: 0, pol: POLAIRE, R: 14, vise: V() };
  const voulu = { az: 0, dAz: 0, dPol: 0 };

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
    t.anisotropy = 8;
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
  function chiffre(ctx, n, cx, cy, r) {
    ctx.font = `900 ${Math.round(r * 1.25)}px ${POLICE}`;
    ctx.textAlign = 'center';
    ctx.textBaseline = 'middle';
    ctx.lineWidth = r * 0.4;
    ctx.strokeStyle = '#2a1a04';
    ctx.lineJoin = 'round';
    ctx.strokeText(n, cx, cy);
    ctx.fillStyle = '#fff';
    ctx.fillText(n, cx, cy);
  }

  function dessinerPiece(ctx, cx, cy, r, n) {
    const icone = typeof Icones !== 'undefined' && Icones.rognee('or');
    if (icone) {
      // Icône de pièces avec le montant par-dessus, cerné de sombre pour rester lisible.
      const t = r * 2.5;
      ctx.drawImage(icone.canvas, cx - t / 2, cy - t / 2, t, t);
      chiffre(ctx, n, cx, cy + r * 0.15, r);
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

  // Ligne d'icônes centrée : { k: 'res' | 'piece' | 'gratuit' | 'icone' | 'texte', ... }
  function dessinerJetons(ctx, jetons, cx, y, t) {
    const larg = jetons.map((j) => {
      if (j.k === 'texte') { ctx.font = j.font; return ctx.measureText(j.t).width; }
      return t;
    });
    const total = larg.reduce((a, b) => a + b, 0) + 4 * (jetons.length - 1);
    let x = cx - total / 2;
    jetons.forEach((j, i) => {
      if (j.k === 'gratuit') dessinerGratuit(ctx, x, y, t);
      else if (j.k === 'icone') dessinerIcone(ctx, x, y, t, j);
      else if (j.k === 'res') dessinerRessource(ctx, x, y, t, j.r);
      else if (j.k === 'piece') dessinerPiece(ctx, x + t / 2, y + t / 2, t / 2, j.n);
      else {
        ctx.font = j.font;
        ctx.fillStyle = j.couleur;
        ctx.textAlign = 'left';
        ctx.textBaseline = 'middle';
        ctx.fillText(j.t, x, y + t / 2 + 1);
      }
      x += larg[i] + 4;
    });
  }

  const txt = (t, couleur = '#3a2e22', taille = 22) => ({ k: 'texte', t, couleur, font: `bold ${taille}px ${POLICE}` });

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
      case 'orParCarte': return `+${e.n} or par carte ${coul(e.couleurs)}`;
      case 'orParEtape': return `+${e.n} or par étape de monument`;
      case 'pvParCarte': return `${e.n}★ par carte ${coul(e.couleurs)}${{ moi: '', adv: ' adverse', deux: ' (2 cités)' }[e.cible]}`;
      case 'pvParEtape': return `${e.n}★ par étape de monument`;
      case 'pvParDecouverte': return `${e.n}★ par découverte`;
      case 'pvParOr': return `1★ par ${e.par} pièces`;
      case 'reductionCommerce': return 'Achats −1';
      case 'rejouer': return 'Rejoue';
      case 'decouverte': return 'Découverte';
      case 'adversairePerd': return `Adversaire −${e.n} or`;
      case 'bonusVente': return `Vente +${e.n}`;
      case 'orParNouvelleEtape': return `+${e.n} or par étape`;
      case 'choix': return res(e.res);
      default: return '';
    }
  }

  // ---------- Dessin des cartes ----------
  // Tout est dessiné dans un repère 256 × 360, agrandi ×2 pour la netteté.
  // La finition monte avec l'Âge : bronze et sobre (I), argent et ornements (II), or et filigranes (III).
  const CW = 256;
  const CH = 360;
  const ECHELLE = 2;
  const SERIF = 'Georgia, "Palatino Linotype", "Book Antiqua", serif';
  const ZONE_ART = { x: 22, y: 68, l: 212, h: 210 };
  const ZONE_MODELE = { x: 44, y: 74, l: 198, h: 198 }; // décalé à droite pour laisser la place au fanion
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
  // Nombre de cases du fanion : une par icône, deux pour le mot GRATUIT.
  const casesFanion = (c) => jetonsCout(c.cout).length || 2;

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
    const largeurItems = jc.length ? jc.length * pas : 2 * pas + 10;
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

    if (c.liens.length) {
      ctx.fillStyle = '#f9f3e4';
      ctx.strokeStyle = st.metal;
      ctx.lineWidth = 1.4;
      ctx.beginPath(); ctx.arc(219, 114, 10, 0, Math.PI * 2); ctx.fill(); ctx.stroke();
      ctx.font = `12px ${POLICE}`;
      ctx.fillStyle = '#5a4a36';
      ctx.textAlign = 'center';
      ctx.textBaseline = 'middle';
      ctx.fillText('⛓', 219, 115);
    }

    // Panneau des gains, teinté du type
    const py = 292;
    ctx.fillStyle = rgba(col, 0.13);
    ctx.strokeStyle = rgba(col, 0.45);
    ctx.lineWidth = 1;
    ctx.beginPath(); ctx.roundRect(18, py, 220, 52, 8); ctx.fill(); ctx.stroke();
    medaillon(ctx, c, st);

    const effets = c.gain.effets.map(texteEffet);
    const jg = jetonsGain(c.gain);
    if (effets.length) {
      if (jg.length) dessinerJetons(ctx, jg, 128, py + 4, 20);
      ctx.font = `bold 12.5px ${POLICE}`;
      ctx.fillStyle = '#3a2e22';
      ctx.textAlign = 'center';
      ctx.textBaseline = 'middle';
      const ls = effets.flatMap((t) => lignes(ctx, t, 206)).slice(0, jg.length ? 2 : 3);
      const y0 = jg.length ? py + 33 : py + 14;
      ls.forEach((l, i) => ctx.fillText(l, 128, y0 + i * 14));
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

  function toileCarte() {
    const [cv, ctx] = toile(CW * ECHELLE, CH * ECHELLE);
    ctx.scale(ECHELLE, ECHELLE);
    return [cv, ctx];
  }

  function texCarte(c) {
    const cle = 'carte|' + c.id;
    if (cacheTex.has(cle)) return cacheTex.get(cle);
    const [cv, ctx] = toileCarte();
    const tex = texture(cv);
    peindreCarte(ctx, c, null);
    const url = typeof Modeles !== 'undefined' && Modeles.image(c);
    if (url) {
      const im = new Image();
      im.onload = () => { peindreCarte(ctx, c, im); tex.needsUpdate = true; };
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

  function texDos(age) {
    const cle = 'dos|' + age;
    if (cacheTex.has(cle)) return cacheTex.get(cle);
    const [cv, ctx] = toileCarte();
    const st = AGE_STYLE[age];

    const fond = ctx.createLinearGradient(0, 0, 0, CH);
    fond.addColorStop(0, '#3b2d20');
    fond.addColorStop(1, '#1f1710');
    ctx.fillStyle = fond;
    ctx.beginPath(); ctx.roundRect(0, 0, CW, CH, 16); ctx.fill();
    for (let i = 0; i < st.lignes; i++) {
      ctx.strokeStyle = degradeMetal(ctx, st, 0, 0, CW, CH);
      ctx.lineWidth = i === 0 ? 2.2 : 1;
      const m = 4 + i * 3;
      ctx.beginPath(); ctx.roundRect(m, m, CW - 2 * m, CH - 2 * m, 13 - i * 2); ctx.stroke();
    }
    // Treillis
    ctx.save();
    ctx.beginPath(); ctx.roundRect(14, 14, CW - 28, CH - 28, 9); ctx.clip();
    ctx.strokeStyle = rgba(st.metal, 0.16);
    ctx.lineWidth = 1;
    for (let i = -CH; i < CW + CH; i += 20) { ligne(ctx, i, 0, i + CH, CH); ligne(ctx, i, 0, i - CH, CH); }
    ctx.restore();
    if (age >= 2) {
      [[20, 20, 1, 1], [CW - 20, 20, -1, 1], [20, CH - 20, 1, -1], [CW - 20, CH - 20, -1, -1]]
        .forEach(([x, y, sx, sy]) => ornementCoin(ctx, x, y, sx, sy, st, age));
    }
    // Rayons dorés autour du sceau à l'Âge III
    if (age === 3) {
      ctx.fillStyle = rgba(st.clair, 0.35);
      for (let i = 0; i < 16; i++) {
        const a = (i / 16) * Math.PI * 2;
        ctx.beginPath();
        ctx.moveTo(128 + Math.cos(a - 0.08) * 54, 180 + Math.sin(a - 0.08) * 54);
        ctx.lineTo(128 + Math.cos(a) * 86, 180 + Math.sin(a) * 86);
        ctx.lineTo(128 + Math.cos(a + 0.08) * 54, 180 + Math.sin(a + 0.08) * 54);
        ctx.fill();
      }
    }
    // Sceau central
    ctx.fillStyle = degradeMetal(ctx, st, 80, 132, 176, 228);
    ctx.beginPath(); ctx.arc(128, 180, 50, 0, Math.PI * 2); ctx.fill();
    ctx.fillStyle = '#2a2017';
    ctx.beginPath(); ctx.arc(128, 180, 41, 0, Math.PI * 2); ctx.fill();
    ctx.strokeStyle = rgba(st.metal, 0.8);
    ctx.lineWidth = 1;
    ctx.beginPath(); ctx.arc(128, 180, 36, 0, Math.PI * 2); ctx.stroke();
    ctx.fillStyle = st.clair;
    ctx.font = `bold 40px ${SERIF}`;
    ctx.textAlign = 'center';
    ctx.textBaseline = 'middle';
    ctx.fillText(['', 'I', 'II', 'III'][age], 128, 183);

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
    ctx.fillStyle = m.construites === 3 ? '#c9971f' : '#9c7a3e';
    ctx.beginPath(); ctx.roundRect(0, 0, 384, 260, 16); ctx.fill();
    ctx.fillStyle = m.construites === 3 ? '#f6e7b8' : '#e9dcc0';
    ctx.beginPath(); ctx.roundRect(8, 8, 368, 244, 11); ctx.fill();
    ctx.fillStyle = '#2a2118';
    ctx.font = `bold 30px ${POLICE}`;
    ctx.textAlign = 'center';
    ctx.textBaseline = 'middle';
    ctx.fillText(m.def.nom, 192, 42);
    // Losanges d'étapes
    for (let i = 0; i < 3; i++) {
      const cx = 162 + i * 30;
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
    ctx.fillText(`Étape ${m.construites + 1}`, 192, 118);
    dessinerJetons(ctx, jetonsCout(e.cout), 192, 140, 32);
    const gains = [];
    if (e.gain.or) gains.push(txt('+'), { k: 'piece', n: e.gain.or });
    if (e.gain.bat) gains.push(...jetonsGuerre(e.gain.bat));
    if (e.gain.pv) gains.push(jetonPV(e.gain.pv));
    e.gain.effets.forEach((x) => gains.push(txt(texteEffet(x), '#3a2e22', 20)));
    dessinerJetons(ctx, [txt('→', '#6a5a44', 26), ...gains], 192, 192, 30);
  }

  function texDecouverte(d) {
    const cle = 'dec|' + d.id;
    if (cacheTex.has(cle)) return cacheTex.get(cle);
    const [cv, ctx] = toile(320, 200);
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
    const t = texture(cv);
    cacheTex.set(cle, t);
    return t;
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

  // Plaque de laiton portant le nom d'un joueur.
  const PLAQUE = { l: 2.8, p: 0.42, e: 0.035 };

  function texPlaque(nom) {
    const S = 360;
    const w = PLAQUE.l * S, h = PLAQUE.p * S;
    const [cv, ctx] = toile(w, h);
    const g = ctx.createLinearGradient(0, 0, 0, h);
    g.addColorStop(0, '#f1d48a');
    g.addColorStop(0.5, '#c9973e');
    g.addColorStop(1, '#8a6224');
    ctx.fillStyle = g;
    ctx.fillRect(0, 0, w, h);
    // Reflet en biais sur le métal
    const reflet = ctx.createLinearGradient(0, 0, w, h);
    reflet.addColorStop(0.3, 'rgba(255,255,255,0)');
    reflet.addColorStop(0.45, 'rgba(255,250,220,.35)');
    reflet.addColorStop(0.6, 'rgba(255,255,255,0)');
    ctx.fillStyle = reflet;
    ctx.fillRect(0, 0, w, h);
    ctx.strokeStyle = 'rgba(90,60,20,.8)';
    ctx.lineWidth = 4;
    ctx.beginPath(); ctx.roundRect(14, 14, w - 28, h - 28, (h - 28) / 2); ctx.stroke();
    ctx.fillStyle = '#6a4a1a';
    [h / 2, w - h / 2].forEach((x) => { ctx.beginPath(); ctx.arc(x, h / 2, 12, 0, Math.PI * 2); ctx.fill(); });
    // Nom gravé : ombre claire en dessous, lettres sombres
    let taille = 92;
    ctx.font = `bold ${taille}px ${SERIF}`;
    while (ctx.measureText(nom).width > w - 2.6 * h && taille > 30) ctx.font = `bold ${(taille -= 4)}px ${SERIF}`;
    ctx.textAlign = 'center';
    ctx.textBaseline = 'middle';
    ctx.fillStyle = 'rgba(255,240,200,.55)';
    ctx.fillText(nom, w / 2, h / 2 + 5);
    ctx.fillStyle = '#3a2410';
    ctx.fillText(nom, w / 2, h / 2 + 2);
    const t = texture(cv);
    // Les faces de l'extrusion sont plaquées en coordonnées de la forme : on ramène [-l/2, l/2] sur [0, 1].
    t.repeat.set(1 / PLAQUE.l, 1 / PLAQUE.p);
    t.offset.set(0.5, 0.5);
    return t;
  }

  // Nappe sous le plateau : drap bordeaux, galon doré et franges aux extrémités.
  function texNappe() {
    const [cv, ctx] = toile(1024, 1152);
    ctx.fillStyle = '#4e1a1d';
    ctx.fillRect(0, 0, 1024, 1152);
    let s = 9;
    const alea = () => ((s = (s * 16807) % 2147483647) - 1) / 2147483646;
    for (let i = 0; i < 26000; i++) {
      ctx.fillStyle = `rgba(${alea() < 0.5 ? '0,0,0' : '255,200,190'},${0.03 + alea() * 0.04})`;
      ctx.fillRect(alea() * 1024, alea() * 1152, 2, 2);
    }
    // Galon : bande dorée à motif de losanges
    const m = 70;
    ctx.strokeStyle = '#c9a24c';
    ctx.lineWidth = 3;
    ctx.strokeRect(m, m, 1024 - 2 * m, 1152 - 2 * m);
    ctx.strokeRect(m + 26, m + 26, 1024 - 2 * m - 52, 1152 - 2 * m - 52);
    ctx.fillStyle = 'rgba(201,162,76,.75)';
    const losange = (x, y) => { ctx.beginPath(); ctx.moveTo(x, y - 8); ctx.lineTo(x + 8, y); ctx.lineTo(x, y + 8); ctx.lineTo(x - 8, y); ctx.fill(); };
    for (let x = m + 13; x < 1024 - m; x += 30) { losange(x, m + 13); losange(x, 1152 - m - 13); }
    for (let y = m + 43; y < 1152 - m - 30; y += 30) { losange(m + 13, y); losange(1024 - m - 13, y); }
    // Franges en haut et en bas
    ctx.strokeStyle = '#b8903f';
    ctx.lineWidth = 2;
    for (let x = 4; x < 1024; x += 8) {
      [[0, 26], [1152, 1126]].forEach(([a, b]) => { ctx.beginPath(); ctx.moveTo(x, a); ctx.lineTo(x + (alea() - 0.5) * 4, b); ctx.stroke(); });
    }
    return texture(cv);
  }

  // ---------- Construction de la scène ----------

  const matBordCarte = () => new THREE.MeshStandardMaterial({ color: 0xe8dcc2, roughness: 0.9 });
  let geoCarte, geoHalo, matHalo;

  function init(el, options = {}) {
    conteneur = el;
    surClic = options.onClic || null;
    renderer = new THREE.WebGLRenderer({ antialias: true });
    renderer.setPixelRatio(Math.min(devicePixelRatio, 2));
    renderer.shadowMap.enabled = true;
    renderer.shadowMap.type = THREE.PCFSoftShadowMap;
    el.append(renderer.domElement);

    scene = new THREE.Scene();
    scene.background = new THREE.Color(0x15110d);
    scene.fog = new THREE.Fog(0x15110d, 24, 52);
    camera = new THREE.PerspectiveCamera(38, 1, 0.1, 100);

    scene.add(new THREE.HemisphereLight(0xfff1dc, 0x3a2a1c, 0.5));
    const soleil = new THREE.DirectionalLight(0xffe7c4, 0.85);
    soleil.position.set(4, 12, 6);
    soleil.castShadow = true;
    soleil.shadow.mapSize.set(2048, 2048);
    Object.assign(soleil.shadow.camera, { left: -8, right: 8, top: 8, bottom: -8, near: 1, far: 30 });
    soleil.shadow.bias = -0.0004;
    soleil.shadow.normalBias = 0.02;
    scene.add(soleil);
    const contre = new THREE.DirectionalLight(0x9fb8ff, 0.2);
    contre.position.set(-6, 5, -8);
    scene.add(contre);

    geoCarte = new THREE.BoxGeometry(CARTE.l, CARTE.e, CARTE.p);
    geoHalo = new THREE.PlaneGeometry(CARTE.l + 0.14, CARTE.p + 0.14);
    matHalo = new THREE.MeshBasicMaterial({ color: 0xf0c36a, transparent: true, opacity: 0.55, depthWrite: false });

    construirePlateau();
    construirePiste();
    surRedimension();
    cam.R = VUES[vue].R;
    cam.vise.copy(viseVue(VUES[vue]));
    new ResizeObserver(surRedimension).observe(el);
    brancherSouris(renderer.domElement);
    requestAnimationFrame(boucle);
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
    construireDecor();
  }

  // ---------- Décor autour du plateau ----------

  const flammes = [];
  const matDecor = (color, o = {}) => new THREE.MeshStandardMaterial({ color, flatShading: true, roughness: 0.8, ...o });

  function objet(geo, m, x = 0, y = 0, z = 0) {
    const o = new THREE.Mesh(geo, m);
    o.position.set(x, y, z);
    o.castShadow = true;
    o.receiveShadow = true;
    return o;
  }

  // Bougeoir de laiton avec une flamme qui vacille et éclaire la table.
  function bougie(base) {
    const g = new THREE.Group();
    const laiton = matDecor(0xc9973e, { metalness: 0.5, roughness: 0.35 });
    g.add(objet(new THREE.CylinderGeometry(0.34, 0.38, 0.05, 10), laiton, 0, 0.025, 0));
    const anse = objet(new THREE.TorusGeometry(0.1, 0.025, 4, 8), laiton, 0.42, 0.05, 0);
    anse.rotation.x = Math.PI / 2;
    g.add(anse);
    g.add(objet(new THREE.CylinderGeometry(0.09, 0.12, 0.12, 8), laiton, 0, 0.11, 0));
    const cire = matDecor(0xf1e6c8, { roughness: 0.6 });
    g.add(objet(new THREE.CylinderGeometry(0.11, 0.12, 0.8, 8), cire, 0, 0.57, 0));
    // Coulures de cire
    [[0.1, 0.85, 0.05], [-0.07, 0.75, 0.08]].forEach(([x, y, z]) => {
      const c = objet(new THREE.SphereGeometry(0.035, 5, 4), cire, x, y, z);
      c.scale.y = 2.2;
      g.add(c);
    });
    g.add(objet(new THREE.CylinderGeometry(0.01, 0.01, 0.07, 4), matDecor(0x1a1410), 0, 1.0, 0));
    const flamme = new THREE.Group();
    const ext = new THREE.Mesh(new THREE.ConeGeometry(0.055, 0.2, 6), new THREE.MeshBasicMaterial({ color: 0xffb347, transparent: true, opacity: 0.85 }));
    ext.position.y = 0.1;
    const coeur = new THREE.Mesh(new THREE.ConeGeometry(0.028, 0.11, 6), new THREE.MeshBasicMaterial({ color: 0xfff3c4 }));
    coeur.position.y = 0.06;
    flamme.add(ext, coeur);
    flamme.position.y = 1.03;
    g.add(flamme);
    const lumiere = new THREE.PointLight(0xffa04a, base, 11, 2);
    lumiere.position.y = 1.2;
    g.add(lumiere);
    flammes.push({ flamme, lumiere, base, ph: Math.random() * 10 });
    return g;
  }

  function livres() {
    const g = new THREE.Group();
    const pages = matDecor(0xeadcb8);
    const dore = matDecor(0xd9b25a, { metalness: 0.4 });
    let y = 0;
    [[1.3, 0.95, 0.2, 0x6e2a2a, 0], [1.15, 0.85, 0.17, 0x2f4a6b, 0.25], [1.05, 0.8, 0.22, 0x3c5a34, -0.15]].forEach(([l, p, e, c, r]) => {
      const livre = new THREE.Group();
      livre.add(objet(new THREE.BoxGeometry(l, e, p), matDecor(c, { roughness: 0.65 })));
      livre.add(objet(new THREE.BoxGeometry(l - 0.06, e - 0.05, p + 0.012), pages, 0.04, 0, 0));
      // Nervures dorées du dos
      [0.06, 0.16].forEach((d) => livre.add(objet(new THREE.BoxGeometry(0.03, e + 0.01, p + 0.01), dore, -l / 2 + d, 0, 0)));
      livre.position.y = y + e / 2;
      livre.rotation.y = r;
      g.add(livre);
      y += e;
    });
    return g;
  }

  function encrier() {
    const g = new THREE.Group();
    const verre = matDecor(0x1d2a3d, { roughness: 0.2, metalness: 0.2 });
    g.add(objet(new THREE.CylinderGeometry(0.16, 0.21, 0.24, 8), verre, 0, 0.12, 0));
    g.add(objet(new THREE.CylinderGeometry(0.07, 0.09, 0.07, 8), verre, 0, 0.27, 0));
    const plume = new THREE.Group();
    const barbe = objet(new THREE.ConeGeometry(0.1, 0.7, 4), matDecor(0xf2efe6), 0, 0.5, 0);
    barbe.scale.z = 0.3;
    plume.add(barbe);
    plume.add(objet(new THREE.CylinderGeometry(0.01, 0.01, 0.9, 4), matDecor(0xd8cfb8), 0, 0.35, 0));
    plume.position.y = 0.2;
    plume.rotation.set(0.15, 0, -0.45);
    g.add(plume);
    return g;
  }

  function sablier() {
    const g = new THREE.Group();
    const bois = matDecor(0x6b4423);
    g.add(objet(new THREE.CylinderGeometry(0.28, 0.28, 0.06, 6), bois, 0, 0.03, 0));
    g.add(objet(new THREE.CylinderGeometry(0.28, 0.28, 0.06, 6), bois, 0, 0.83, 0));
    for (let i = 0; i < 3; i++) {
      const a = (i / 3) * Math.PI * 2;
      g.add(objet(new THREE.CylinderGeometry(0.025, 0.025, 0.76, 5), bois, Math.cos(a) * 0.22, 0.43, Math.sin(a) * 0.22));
    }
    const verre = new THREE.MeshStandardMaterial({ color: 0xdff2f5, transparent: true, opacity: 0.35, roughness: 0.05, depthWrite: false });
    const haut = new THREE.Mesh(new THREE.ConeGeometry(0.17, 0.37, 8), verre);
    haut.position.y = 0.62;
    haut.rotation.x = Math.PI;
    const bas = new THREE.Mesh(new THREE.ConeGeometry(0.17, 0.37, 8), verre);
    bas.position.y = 0.245;
    g.add(haut, bas);
    const sable = matDecor(0xe0b870);
    g.add(objet(new THREE.ConeGeometry(0.13, 0.14, 8), sable, 0, 0.13, 0));
    const reste = objet(new THREE.ConeGeometry(0.08, 0.11, 8), sable, 0, 0.5, 0);
    reste.rotation.x = Math.PI;
    g.add(reste);
    return g;
  }

  function rouleaux() {
    const g = new THREE.Group();
    [[0, 0, 1.3, 0xe8d6a8, 0], [0.12, 0.27, 1.05, 0xd9c08a, 0.2]].forEach(([x, z, l, c, r]) => {
      const rouleau = new THREE.Group();
      const corps = objet(new THREE.CylinderGeometry(0.11, 0.11, l, 8), matDecor(c));
      corps.rotation.z = Math.PI / 2;
      const ruban = objet(new THREE.TorusGeometry(0.115, 0.02, 4, 10), matDecor(0xb8372f));
      ruban.rotation.y = Math.PI / 2;
      rouleau.add(corps, ruban);
      rouleau.position.set(x, 0.11, z);
      rouleau.rotation.y = r;
      g.add(rouleau);
    });
    return g;
  }

  function bourse() {
    const g = new THREE.Group();
    const cuir = matDecor(0x7a4a26);
    const sac = objet(new THREE.IcosahedronGeometry(0.3, 1), cuir, 0, 0.26, 0);
    sac.scale.set(1, 0.85, 1);
    g.add(sac);
    g.add(objet(new THREE.CylinderGeometry(0.08, 0.13, 0.14, 6), cuir, 0, 0.55, 0));
    const lien = objet(new THREE.TorusGeometry(0.1, 0.02, 4, 8), matDecor(0xc9a24c), 0, 0.5, 0);
    lien.rotation.x = Math.PI / 2;
    g.add(lien);
    const or = matDecor(0xe3b341, { metalness: 0.4, roughness: 0.35 });
    [[0.45, 0.2, 0], [0.55, -0.12, 0.4], [0.32, 0.4, 0.3]].forEach(([x, z, r]) => {
      const piece = objet(new THREE.CylinderGeometry(0.11, 0.11, 0.025, 10), or, x, 0.013, z);
      piece.rotation.y = r;
      g.add(piece);
    });
    return g;
  }

  function construireDecor() {
    const yTable = -0.4;

    // Table de bois sombre et nappe sous le plateau
    const boisTable = texBois(1024, 1024, '#3e2616', 11);
    boisTable.repeat.set(3, 2.4);
    const table = new THREE.Mesh(new THREE.BoxGeometry(34, 0.6, 27), new THREE.MeshStandardMaterial({ map: boisTable, roughness: 0.6 }));
    table.position.y = yTable - 0.3;
    table.receiveShadow = true;
    scene.add(table);
    const nappe = new THREE.Mesh(new THREE.PlaneGeometry(14.6, 16.4), new THREE.MeshStandardMaterial({ map: texNappe(), roughness: 0.95 }));
    nappe.rotation.x = -Math.PI / 2;
    nappe.position.y = yTable + 0.003;
    nappe.receiveShadow = true;
    scene.add(nappe);
    // Sol de la pièce, loin en dessous (visible seulement en vue rasante)
    const sol = new THREE.Mesh(new THREE.PlaneGeometry(160, 160), new THREE.MeshStandardMaterial({ color: 0x1a120c, roughness: 1 }));
    sol.rotation.x = -Math.PI / 2;
    sol.position.y = -7;
    scene.add(sol);

    const poser = (o, x, z, r = 0) => {
      o.position.set(x, yTable, z);
      o.rotation.y = r;
      scene.add(o);
    };
    poser(bougie(0.9), 7.2, -4.9);
    poser(bougie(0.75), -7.3, 4.7, 1.2);
    poser(livres(), -7.6, -4.3, 0.35);
    poser(encrier(), 7.1, 3.7, -0.4);
    poser(sablier(), -7.0, 0.4, 0.3);
    poser(rouleaux(), 7.3, -0.4, 0.15);
    poser(bourse(), -6.7, 7.4, 0.6);
  }

  // Plaque de laiton du nom, posée devant chaque joueur (tournée vers lui).
  function plaqueNom(ji, nom) {
    const forme = rectArrondi(new THREE.Shape(), PLAQUE.l / 2, PLAQUE.p / 2, PLAQUE.p / 2);
    const geo = new THREE.ExtrudeGeometry(forme, { depth: PLAQUE.e, bevelEnabled: false, curveSegments: 10 });
    const laiton = new THREE.MeshStandardMaterial({ color: 0x8a6224, metalness: 0.5, roughness: 0.4 });
    const m = new THREE.Mesh(geo, [new THREE.MeshStandardMaterial({ map: texPlaque(nom), metalness: 0.35, roughness: 0.45 }), laiton]);
    m.rotation.x = -Math.PI / 2;
    m.castShadow = true;
    const g = new THREE.Group();
    g.add(m);
    if (ji === 1) g.rotation.y = Math.PI;
    g.position.set(0, 0.001, ji === 0 ? 5.9 : -5.9);
    g.userData.nom = nom;
    scene.add(g);
    return g;
  }

  // Tapis de feutrine sous les zones du plateau. Chacun se déroule dans le sens indiqué (axe et sens).
  const TAPIS = [
    { x: 0.05, z: 4.15, l: 9.2, p: 2.9, couleur: '#1e3452', axe: 'x', sens: 1 },    // cité du joueur 1 (bleu)
    { x: -0.05, z: -4.15, l: 9.2, p: 2.9, couleur: '#4c1f25', axe: 'x', sens: -1 }, // cité du joueur 2 (rouge)
    { x: 0, z: 0, l: 5.1, p: 3.5, couleur: '#1f4a35', axe: 'x', sens: 1 },          // marché
    { x: 3.55, z: 0, l: 1.25, p: 3.5, couleur: '#22463f', axe: 'z', sens: 1 },      // découvertes
    { x: -4.6, z: 0, l: 0.72, p: 5.3, couleur: '#2b1a10', axe: 'z', sens: -1 },     // rainure de la piste militaire
  ];

  function construireTapis() {
    TAPIS.forEach((t, i) => {
      const W = t.l + 2 * MARGE_TAPIS;
      const P = t.p + 2 * MARGE_TAPIS;
      const map = texTapis(t.l, t.p, t.couleur, 42 + i * 7);
      const m = new THREE.Mesh(new THREE.PlaneGeometry(W, P), new THREE.MeshStandardMaterial({
        map, transparent: true, depthWrite: false, roughness: 0.95,
        polygonOffset: true, polygonOffsetFactor: -1, polygonOffsetUnits: -1,
      }));
      m.rotation.x = -Math.PI / 2;
      m.position.set(t.x, 0.001, t.z);
      m.receiveShadow = true;
      scene.add(m);
      // Le rouleau : un cylindre couché perpendiculairement au sens du déroulé.
      const tex = texRouleau(t.couleur);
      const cote = new THREE.MeshStandardMaterial({ map: tex.cote, roughness: 0.9 });
      const tranche = new THREE.MeshStandardMaterial({ map: tex.tranche, roughness: 0.9 });
      const cyl = new THREE.Mesh(new THREE.CylinderGeometry(1, 1, t.axe === 'x' ? P : W, 28), [cote, tranche, tranche]);
      cyl.castShadow = true;
      if (t.axe === 'x') cyl.rotation.x = Math.PI / 2; else cyl.rotation.z = Math.PI / 2;
      const rouleau = new THREE.Group();
      rouleau.add(cyl);
      rouleau.visible = false;
      scene.add(rouleau);
      Object.assign(t, { mesh: m, rouleau, cyl, W, P, r0: 0.07 + 0.012 * (t.axe === 'x' ? W : P) });
    });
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

  function construirePiste() {
    const g = new THREE.Group();
    piste = g;
    const x = -4.6;
    const socle = new THREE.Mesh(new THREE.BoxGeometry(0.5, 0.06, 19 * CASE + 0.12), new THREE.MeshStandardMaterial({ color: 0x4a2d18 }));
    socle.position.set(x, 0.03, 0);
    socle.receiveShadow = true;
    g.add(socle);
    for (let pos = -9; pos <= 9; pos++) {
      const a = Math.abs(pos);
      const couleur = a === 9 ? 0x7a2a22 : pos === 0 ? 0x9a7a52 : 0x6b4a33;
      const c = new THREE.Mesh(new THREE.BoxGeometry(0.4, 0.03, CASE - 0.03), new THREE.MeshStandardMaterial({ color: couleur }));
      c.position.set(x, 0.07, -pos * CASE);
      c.receiveShadow = true;
      g.add(c);
      const pillage = Jeu.PILLAGES.find((p) => p.seuil === a);
      if (pillage && pos !== 0) {
        const j = new THREE.Mesh(new THREE.CylinderGeometry(0.09, 0.09, 0.04, 12), new THREE.MeshStandardMaterial({ color: 0xe3b341, metalness: 0.3, roughness: 0.4 }));
        j.position.set(x, 0.105, -pos * CASE);
        j.castShadow = true;
        j.userData.cle = `${pos > 0 ? '+' : '-'}${a}`;
        g.add(j);
        jetons.push(j);
      }
    }
    // Tours des capitales
    [[9, 1], [-9, 0]].forEach(([pos, ji]) => {
      const coul = ji === 0 ? 0x3f74c9 : 0xc4473a;
      const tour = new THREE.Group();
      tour.add(Object.assign(new THREE.Mesh(new THREE.CylinderGeometry(0.15, 0.18, 0.4, 6), new THREE.MeshStandardMaterial({ color: 0xd8cbb0, flatShading: true })), { castShadow: true }));
      tour.children[0].position.y = 0.2;
      const toit = new THREE.Mesh(new THREE.ConeGeometry(0.2, 0.25, 6), new THREE.MeshStandardMaterial({ color: coul, flatShading: true }));
      toit.position.y = 0.52;
      toit.castShadow = true;
      tour.add(toit);
      tour.position.set(x, 0.06, -pos * CASE - Math.sign(pos) * 0.38);
      g.add(tour);
    });
    pion = new THREE.Group();
    const corps = new THREE.Mesh(new THREE.ConeGeometry(0.11, 0.34, 8), new THREE.MeshStandardMaterial({ color: 0xe8463a, roughness: 0.4 }));
    corps.position.y = 0.17;
    const tete = new THREE.Mesh(new THREE.SphereGeometry(0.08, 10, 8), corps.material);
    tete.position.y = 0.36;
    [corps, tete].forEach((m) => { m.castShadow = true; pion.add(m); });
    pion.position.set(x, 0.085, 0);
    g.add(pion);
    scene.add(g);
  }

  // ---------- Entités (objets qui glissent vers leur cible) ----------

  function obtenir(cle, creer) {
    let e = entites.get(cle);
    if (!e) {
      e = { cle, obj: creer(), cible: null, lift: 0, pop: 0 };
      entites.set(cle, e);
      scene.add(e.obj);
    }
    e.vivant = true;
    return e;
  }

  function entiteCarte(c, age) {
    const face = new THREE.MeshStandardMaterial({ map: texCarte(c), roughness: 0.75 });
    const dos = new THREE.MeshStandardMaterial({ map: texDos(age), roughness: 0.75 });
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
    g.userData = { face, halo, badge, maillage: m };
    m.userData.entite = g;
    return g;
  }

  function entiteTuile(l, p, tex) {
    const g = new THREE.Group();
    const mat = new THREE.MeshStandardMaterial({ map: tex, roughness: 0.8 });
    const bord = new THREE.MeshStandardMaterial({ color: 0x9c7a3e });
    const m = new THREE.Mesh(new THREE.BoxGeometry(l, 0.03, p), [bord, bord, mat, bord, bord, bord]);
    m.castShadow = true;
    m.receiveShadow = true;
    g.add(m);
    g.userData = { mat };
    return g;
  }

  // Bâtiment construit : le modèle 3D de la carte, mis à l'échelle de la grille de la cité.
  function entiteModele(c) {
    const g = new THREE.Group();
    const interieur = Modeles.objet(c);
    g.add(interieur);
    g.userData = { interieur, k: 0 };
    return g;
  }

  // Zone des bâtiments dans la cité (repère du joueur 1 ; celle du joueur 2 est en miroir).
  // À gauche des pièces, à droite des monuments et découvertes.
  const GRILLE = { x0: -4.05, x1: 1.25, z0: 2.85, z1: 5.45, pasMax: 0.85 };

  // Plus grande case carrée qui loge n bâtiments dans la zone sans qu'ils se touchent.
  function grilleCite(n) {
    const L = GRILLE.x1 - GRILLE.x0;
    const P = GRILLE.z1 - GRILLE.z0;
    for (let cols = 1; ; cols++) {
      const pas = Math.min(L / cols, GRILLE.pasMax);
      if (cols * Math.floor(P / pas + 1e-6) >= n) return { cols, pas };
    }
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
  }

  function retirer(e) {
    scene.remove(e.obj);
    entites.delete(e.cle);
  }

  function majApparence(e, accessible, cout, dansMarche) {
    const u = e.obj.userData;
    e.accessible = accessible;
    u.halo.visible = accessible;
    u.face.color.setHex(dansMarche && !accessible ? 0x8a8a8a : 0xffffff);
    if (accessible && cout) {
      const texte = cout.gratuit ? '0' : String(cout.total);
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

  function majPieces(ji, n, origine, sens, intro = false) {
    let groupe = pieces[ji];
    if (!groupe) {
      groupe = new THREE.Group();
      groupe.userData.n = -1;
      scene.add(groupe);
      pieces[ji] = groupe;
    }
    groupe.position.copy(origine);
    if (groupe.userData.n === n) return;
    groupe.userData.n = n;
    groupe.clear();
    const mat = new THREE.MeshStandardMaterial({ color: 0xe3b341, metalness: 0.45, roughness: 0.35 });
    const geo = new THREE.CylinderGeometry(0.13, 0.13, 0.035, 14);
    for (let i = 0; i < Math.min(n, 40); i++) {
      const pile = Math.floor(i / 8);
      const m = new THREE.Mesh(geo, mat);
      m.position.set((pile % 2) * 0.3 * sens, 0.018 + (i % 8) * 0.036, Math.floor(pile / 2) * 0.3 * sens);
      m.rotation.y = i;
      m.castShadow = true;
      groupe.add(m);
      if (intro) attentes.push(chute(m, i * 110));
    }
  }

  // ---------- Synchronisation avec l'état du jeu ----------

  // devant : joueur assis côté caméra (0 = côté +z, 1 = côté −z).
  // intro : premier dressage de la table, tout tombe d'en haut en cascade (une cascade par zone).
  function sync(s, { devant, intro = false }) {
    voulu.az = devant === 1 ? Math.PI : 0;
    const versLui = devant === 1 ? Math.PI : 0;
    for (const e of entites.values()) if (!e.sortie) e.vivant = false;

    // Marché
    let n = 0;
    s.allees.forEach((allee, r) => allee.forEach((en, k) => {
      const c = en.carte;
      const e = obtenir(c.uid, () => entiteCarte(c, AGE_NUM[c.age]));
      const acc = s.phase === 'jeu' && Jeu.estAccessible(r, k);
      const nouvelle = !e.cible;
      placer(e, V((en.slot - 2.5) * PAS_X, CARTE.e / 2, (r - 1) * PAS_Z), versLui, en.visible ? 0 : Math.PI,
        !nouvelle ? {} : intro ? { chute: 11, delai: n++ * 70, duree: 900, arc: 0 } : { chute: 3.5, delai: n++ * 45, duree: 650, arc: 0 });
      e.marche = { r, k };
      majApparence(e, acc, acc ? Jeu.calculerCout(s.courant, c.cout, c) : null, true);
    }));

    // Cités
    s.joueurs.forEach((j, ji) => {
      const sens = ji === 0 ? 1 : -1;
      const rot = ji === 0 ? 0 : Math.PI;
      const P = (x, y, z) => V(x * sens, y, z * sens);

      // Bâtiments : rangés par catégorie, ligne par ligne, depuis le centre du plateau.
      const cite = ORDRE.flatMap((cat) => j.cartes.filter((c) => c.categorie === cat));
      const { cols, pas } = grilleCite(cite.length);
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
        const x = GRILLE.x0 + pas * ((i % cols) + 0.5);
        const z = GRILLE.z0 + pas * (Math.floor(i / cols) + 0.5);
        placer(e, P(x, 0, z), rot, 0, depuis ? { depuis } : e.cible ? {} : { chute: 2 });
        if (!e.obj.userData.k) e.obj.userData.interieur.scale.setScalar(k);
        e.obj.userData.k = k;
      });

      j.monuments.forEach((m, mi) => {
        const x = 2.2 + mi * 1.4;
        const z = 3.3;
        const t = obtenir(`mon|${ji}|${mi}`, () => {
          const [cv, ctx] = toile(384, 260);
          const g = entiteTuile(1.28, 0.86, texture(cv));
          g.userData.ctx = ctx;
          return g;
        });
        const cle = `${m.def.id}|${m.construites}`;
        if (t.obj.userData.etat !== cle) {
          if (t.obj.userData.etat) t.pop = 1;
          t.obj.userData.etat = cle;
          peindreMonument(t.obj.userData.ctx, m);
          t.obj.userData.mat.map.needsUpdate = true;
        }
        placer(t, P(x, 0.045, z), rot, 0, t.cible ? {} : { chute: 2 });
        // Cartes glissées sous le monument, qui dépassent vers l'arrière
        m.cartes.forEach((c, i) => {
          const e = obtenir(c.uid, () => entiteCarte(c, AGE_NUM[c.age]));
          placer(e, P(x - 0.34 + i * 0.34, CARTE.e / 2, z - 0.36), rot, Math.PI);
          e.marche = null;
          majApparence(e, false, null, false);
        });
      });

      j.decouvertes.forEach((d, i) => {
        const e = obtenir('dec|' + d.id, () => entiteTuile(0.9, 0.56, texDecouverte(d)));
        placer(e, P(1.75 + i * 0.98, 0.02, 4.45), rot, 0);
      });

      majPieces(ji, j.or, P(-4.6, 0, 3.3), sens, intro);
      if (!plaques[ji] || plaques[ji].userData.nom !== j.nom) {
        if (plaques[ji]) scene.remove(plaques[ji]);
        plaques[ji] = plaqueNom(ji, j.nom);
      }
    });

    // Découvertes disponibles
    s.decouvertesVisibles.forEach((d, i) => {
      const e = obtenir('dec|' + d.id, () => entiteTuile(0.9, 0.56, texDecouverte(d)));
      placer(e, V(3.55, 0.02, (i - 1.5) * 0.8), versLui, 0,
        e.cible ? {} : intro ? { chute: 11, delai: i * 180, duree: 900, arc: 0 } : { chute: 2 });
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
    }
  }
  const plaques = [];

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

  // Table vide : plus de plateau, de tapis, de noms ni de pièces ; la caméra revient en vue globale côté joueur 1.
  function introPreparer() {
    verrou = true;
    glisse = null;
    appui = null;
    survol = null;
    renderer.domElement.style.cursor = '';
    for (const e of [...entites.values()]) retirer(e);
    ventes.clear();
    plaques.forEach((p) => p && scene.remove(p));
    plaques.length = 0;
    pieces.forEach((g) => g && scene.remove(g));
    pieces.length = 0;
    plateauGroupe.visible = false;
    TAPIS.forEach((t) => { derouler(t, 0); t.rouleau.visible = false; });
    piste.visible = false;
    pion.userData.cible = undefined;
    pion.position.z = 0;
    jetons.forEach((j) => { j.userData.pris = false; j.scale.setScalar(1); });
    vue = VUES.findIndex((v) => v.id === 'globale');
    Object.assign(voulu, { az: 0, dAz: 0, dPol: 0 });
  }

  // Le plateau nu descend doucement sur la nappe en apparaissant.
  function introPlateau() {
    const mats = new Set();
    plateauGroupe.traverse((o) => { if (o.material) [].concat(o.material).forEach((m) => mats.add(m)); });
    mats.forEach((m) => { m.transparent = true; m.opacity = 0; m.needsUpdate = true; });
    plateauGroupe.visible = true;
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
          return anim(300, (t) => { p.position.y = y + Math.sin(t * Math.PI) * 0.06; });
        });
    }));
  }

  let texLueur = null;

  // Contact d'une plaque : un liseré de lumière s'élargit autour d'elle et un peu de poussière s'envole.
  function impact(pos) {
    if (!texLueur) {
      const [cv, ctx] = toile(512, 128);
      ctx.shadowColor = '#ffd77a';
      ctx.shadowBlur = 30;
      ctx.strokeStyle = '#ffe18c';
      ctx.lineWidth = 10;
      ctx.beginPath(); ctx.roundRect(40, 34, 432, 60, 30); ctx.stroke();
      texLueur = texture(cv);
    }
    const lueur = new THREE.Mesh(
      new THREE.PlaneGeometry(PLAQUE.l * 512 / 432, PLAQUE.p * 128 / 60),
      new THREE.MeshBasicMaterial({ map: texLueur, transparent: true, blending: THREE.AdditiveBlending, depthWrite: false }),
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

  // Chaque tapis arrive roulé, se pose au bord de sa zone et se déroule ; le rouleau maigrit à mesure qu'il avance.
  function introTapis() {
    return Promise.all(TAPIS.map((t, i) => {
      const long = t.axe === 'x' ? t.W : t.P;
      const rc = 0.03;
      const r = t.rouleau;
      const poser = (p, y = 0) => {
        const bord = derouler(t, p);
        const rr = Math.sqrt(t.r0 * t.r0 * (1 - p) + rc * rc);
        t.cyl.scale.set(rr, 1, rr);
        if (t.axe === 'x') r.position.set(bord, rr + 0.002 + y, t.z);
        else r.position.set(t.x, rr + 0.002 + y, bord);
        const angle = (p * long) / ((t.r0 + rc) / 2);
        if (t.axe === 'x') r.rotation.set(0, 0, -t.sens * angle);
        else r.rotation.set(t.sens * angle, 0, 0);
      };
      const h = 3.5;
      poser(0, h);
      return anim(650, (k) => {
        r.visible = true;
        poser(0, k < 0.75 ? h * (1 - (k / 0.75) ** 2) : 0.08 * Math.sin(((k - 0.75) / 0.25) * Math.PI));
      }, i * 200)
        .then(() => anim(1300 + long * 60, (k) => poser(douce(k))))
        .then(() => anim(220, (k) => r.scale.setScalar(1 - k)))
        .then(() => { r.visible = false; r.scale.setScalar(1); });
    }));
  }

  // Les derniers éléments tombent en même temps, chaque zone en cascade : marché, découvertes, piste, pièces.
  function introDetails(s) {
    attentes.length = 0;
    finPlacements = 0;
    piste.visible = true;
    piste.children.forEach((o, i) => attentes.push(chute(o, i * 45)));
    sync(s, { devant: 0, intro: true });
    return Promise.all([...attentes.splice(0), attendre(finPlacements - performance.now())]);
  }

  // ---------- Souris et caméra ----------

  function brancherSouris(cv) {
    cv.addEventListener('contextmenu', (e) => e.preventDefault());
    cv.addEventListener('pointerdown', (e) => {
      if (verrou) return;
      if (e.button === 2) {
        // On repart de l'endroit où se trouve la caméra, même si elle revenait encore à sa place.
        voulu.dAz = ecartAngle(cam.az, voulu.az);
        voulu.dPol = cam.pol - polaireBase();
        cam.az = voulu.az + voulu.dAz;
        glisse = { x: e.clientX, y: e.clientY, az: voulu.dAz, pol: voulu.dPol };
        try { cv.setPointerCapture(e.pointerId); } catch { /* pointeur déjà relâché */ }
        cv.style.cursor = 'grabbing';
      } else if (e.button === 0) {
        appui = { x: e.clientX, y: e.clientY };
      }
    });
    cv.addEventListener('pointermove', (e) => {
      if (verrou) return;
      if (glisse) {
        voulu.dAz = glisse.az - (e.clientX - glisse.x) * 0.008;
        voulu.dPol = clamp(glisse.pol - (e.clientY - glisse.y) * 0.005, POL_MIN - polaireBase(), POL_MAX - polaireBase());
        return;
      }
      viser(e);
    });
    const relacher = (e) => {
      if (e.button === 2 && glisse) {
        glisse = null;
        voulu.dAz = 0;      // la caméra revient doucement à sa place
        voulu.dPol = 0;
        cv.style.cursor = '';
      }
      if (e.button === 0 && appui) {
        const bouge = Math.hypot(e.clientX - appui.x, e.clientY - appui.y);
        appui = null;
        viser(e);
        if (bouge < 6 && survol && survol.marche && surClic) surClic(survol.marche.r, survol.marche.k);
      }
    };
    cv.addEventListener('pointerup', relacher);
    cv.addEventListener('pointercancel', relacher);
    cv.addEventListener('pointerleave', () => { if (!glisse) survol = null; });
  }

  function viser(e) {
    const r = renderer.domElement.getBoundingClientRect();
    pointeur.set(((e.clientX - r.left) / r.width) * 2 - 1, -((e.clientY - r.top) / r.height) * 2 + 1);
    raycaster.setFromCamera(pointeur, camera);
    const cibles = [];
    for (const en of entites.values()) if (en.accessible && !en.sortie) cibles.push(en.obj.userData.maillage);
    const hit = raycaster.intersectObjects(cibles, false)[0];
    survol = hit ? entites.get([...entites.entries()].find(([, en]) => en.obj.userData.maillage === hit.object)[0]) : null;
    renderer.domElement.style.cursor = survol ? 'pointer' : '';
  }

  function surRedimension() {
    const l = conteneur.clientWidth || 1;
    const h = conteneur.clientHeight || 1;
    renderer.setSize(l, h);
    camera.aspect = l / h;
    camera.updateProjectionMatrix();
    calculerRayon();
  }

  // Écran en hauteur : vue plus plongeante pour que le plateau occupe la place.
  const polaireBase = (v = VUES[vue]) => Math.max(POL_MIN, camera.aspect < 1 ? v.pol - 0.3 : v.pol);

  // Point regardé par une vue, dans le repère du joueur.
  function viseVue(v) {
    const [x0, x1, z0, z1] = v.zone;
    return V((x0 + x1) / 2, 0, v.vise ?? (z0 + z1) / 2);
  }

  function changerVue(i) {
    vue = (i + VUES.length) % VUES.length;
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
    const [x0, x1, z0, z1] = v.zone;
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

  // ---------- Boucle d'animation ----------

  function boucle(maintenant) {
    const dt = Math.min(64, maintenant - avant);
    avant = maintenant;

    // Caméra : suit la souris pendant le glisser, revient en douceur ensuite.
    const k = 1 - Math.exp(-dt / (glisse ? 60 : 260));
    // Pendant le glisser, l'angle n'est pas ramené dans [-π, π] : on peut faire autant de tours qu'on veut
    // sans que la caméra reparte dans l'autre sens. Au retour, elle prend le chemin le plus court.
    if (glisse) cam.az += (voulu.az + voulu.dAz - cam.az) * k;
    else cam.az += ecartAngle(voulu.az, cam.az) * k;
    cam.pol += (clamp(polaireBase() + voulu.dPol, POL_MIN, POL_MAX) - cam.pol) * k;
    // Changement de vue : la caméra glisse vers la nouvelle cible et la nouvelle distance.
    const kv = 1 - Math.exp(-dt / 260);
    const v = VUES[vue];
    const local = viseVue(v);
    const [co, si] = [Math.cos(voulu.az), Math.sin(voulu.az)];
    cam.vise.lerp(V(local.x * co + local.z * si, 0, -local.x * si + local.z * co), kv);
    cam.R += (v.R - cam.R) * kv;
    placerCamera(camera, cam.az, cam.pol, cam.R, cam.vise);

    // Flammes des bougies qui vacillent
    const tps = maintenant / 1000;
    flammes.forEach((f) => {
      const n = Math.sin(tps * 7.3 + f.ph) * 0.5 + Math.sin(tps * 13.1 + f.ph * 2) * 0.3 + Math.sin(tps * 23 + f.ph) * 0.2;
      f.lumiere.intensity = f.base * (1 + n * 0.12);
      f.flamme.scale.set(1 + n * 0.06, 1 + n * 0.15, 1 + n * 0.06);
    });

    for (const e of entites.values()) {
      if (!e.cible) continue;
      const t = clamp((maintenant - e.t0) / e.duree, 0, 1);
      const q = t < 0.5 ? 2 * t * t : 1 - ((-2 * t + 2) ** 2) / 2;
      e.actuel.pos.lerpVectors(e.depart.pos, e.cible.pos, q);
      e.actuel.pos.y += Math.sin(Math.PI * t) * e.arc;
      e.actuel.rotY = e.depart.rotY + (e.cible.rotY - e.depart.rotY) * q;
      e.actuel.flip = e.depart.flip + (e.cible.flip - e.depart.flip) * q;
      e.lift += ((survol === e ? 0.22 : 0) - e.lift) * (1 - Math.exp(-dt / 70));
      e.pop = Math.max(0, e.pop - dt / 500);
      e.obj.position.copy(e.actuel.pos);
      e.obj.position.y += e.lift + Math.sin(e.pop * Math.PI) * 0.25;
      e.obj.rotation.set(0, e.actuel.rotY, e.actuel.flip);
      const echelle = (e.sortie ? 1 - t * 0.7 : 1) * (1 + e.lift * 0.25);
      e.obj.scale.setScalar(echelle);
      const int = e.obj.userData.interieur;
      if (int) int.scale.setScalar(int.scale.x + (e.obj.userData.k - int.scale.x) * (1 - Math.exp(-dt / 250)));
      if (t >= 1 && e.fin) { const f = e.fin; e.fin = null; f(e); }
    }

    for (const tw of tweens) {
      const t = (maintenant - tw.t0) / tw.duree;
      if (t < 0) continue;
      tw.maj(Math.min(1, t));
      if (t >= 1) { tweens.delete(tw); tw.fin(); }
    }

    if (pion && pion.userData.cible !== undefined) {
      pion.position.z += (pion.userData.cible - pion.position.z) * (1 - Math.exp(-dt / 250));
    }
    jetons.forEach((j) => {
      const s = j.userData.pris ? 0 : 1;
      j.scale.setScalar(j.scale.x + (s - j.scale.x) * 0.1 || 0.0001);
    });

    renderer.render(scene, camera);
    requestAnimationFrame(boucle);
  }

  return {
    init, sync, vente, imageCarte, imageCout,
    introPreparer, introPlateau, introBandeaux, introTapis, introDetails,
    verrouiller: (v) => { verrou = v; },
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
  };
})();
