// Curseurs dessinés à la place de celui du système : une flèche, ou une loupe quand on survole une carte qui a un aperçu.
// Chacun a la couleur choisie par son joueur. En ligne, on voit aussi le curseur de l'adversaire :
// sur la table, sa position voyage en coordonnées du plateau (chacun est assis de son côté, l'écran ne se transpose pas) ;
// sur une interface que les deux voient dans le même sens (livre des noms, fenêtre de choix, en-tête, journal),
// en fraction de cet élément ; sur le bandeau d'un joueur, en fraction du bandeau de ce joueur (en bas chez lui,
// en haut chez l'autre). Quand il survole une carte, on voit sa loupe (la fiche reste chez lui).
// Dans la bibliothèque, chacun est seul : son curseur disparaît de l'écran de l'autre le temps qu'il y reste.
// Sans souris (téléphone), pas de curseur à soi : on voit celui de l'adversaire s'il en a un, et le doigt qui survole
// (appui long) est envoyé à l'adversaire comme un curseur.
const Curseurs = (() => {
  const NEUTRE = '#e9dcc0';
  const ENVOI = 60;   // ms entre deux positions envoyées à l'adversaire

  // Pointe de la flèche en (2, 2) ; centre du verre de la loupe en (13, 13).
  const FORMES = {
    fleche: {
      chaud: [2, 2],
      svg: (c) => `<svg viewBox="0 0 32 32" width="32" height="32">
        <path d="M2 2 L2 25.5 L8.2 19.6 L12.4 28.6 L17 26.6 L12.9 17.8 L21.6 17.8 Z"
          fill="${c}" stroke="#1b120a" stroke-width="1.8" stroke-linejoin="round"/>
        <path d="M4.4 7.2 L4.4 19.4 L8.6 15.5" fill="none" stroke="rgba(255,255,255,.45)" stroke-width="1.4" stroke-linecap="round" stroke-linejoin="round"/>
      </svg>`,
    },
    loupe: {
      chaud: [13, 13],
      svg: (c) => `<svg viewBox="0 0 36 36" width="36" height="36">
        <line x1="20" y1="20" x2="31.5" y2="31.5" stroke="#1b120a" stroke-width="8" stroke-linecap="round"/>
        <line x1="20" y1="20" x2="31.5" y2="31.5" stroke="${c}" stroke-width="5" stroke-linecap="round"/>
        <line x1="22.5" y1="21.5" x2="30" y2="29" stroke="rgba(255,255,255,.35)" stroke-width="1.4" stroke-linecap="round"/>
        <circle cx="13" cy="13" r="10" fill="#1b120a"/>
        <circle cx="13" cy="13" r="8.6" fill="#b9b2a4"/>
        <circle cx="13" cy="13" r="6.6" fill="rgba(196,226,240,.85)"/>
        <path d="M8.8 11.6 A4.6 4.6 0 0 1 12.4 8.4" fill="none" stroke="#fff" stroke-width="1.6" stroke-linecap="round" opacity=".9"/>
        <circle cx="13" cy="13" r="8.6" fill="none" stroke="rgba(255,255,255,.45)" stroke-width=".8"/>
      </svg>`,
    },
  };

  const actif = matchMedia('(pointer: fine)').matches;
  const creer = (id) => {
    const el = document.createElement('div');
    el.id = id;
    el.className = 'curseur';
    el.innerHTML = '<div class="curseur-forme"></div>';
    document.body.append(el);
    return el;
  };

  const moi = { el: null, x: -100, y: -100, couleur: NEUTRE, forme: 'fleche', dedans: false };
  const adv = {
    el: null, couleur: NEUTRE, nom: '', forme: 'fleche',
    cible: null,        // { zone: 'table', x, z, cle } ou { zone, u, v } sur une interface (voir ancre)
    x: null, y: null,   // position affichée (lissée)
  };
  let dernier = '';
  let doigtPose = false;   // téléphone : un doigt survole la table
  let dernierEnvoi = 0;
  // Pendant une session de casque, la page du PC n'est presque plus redessinée : une flèche dessinée par elle
  // traînerait loin derrière la souris. Le curseur du système reprend la main jusqu'à la sortie.
  let enCasque = false;

  function dessiner(c, forme, couleur) {
    if (c.dessin === forme + couleur) return;
    c.dessin = forme + couleur;
    $f(c.el).innerHTML = FORMES[forme].svg(couleur);
  }
  const $f = (el) => el.querySelector('.curseur-forme');
  const placer = (c, x, y, forme) => {
    const [hx, hy] = FORMES[forme].chaud;
    c.el.style.transform = `translate(${x - hx}px, ${y - hy}px)`;
  };

  // Un dialogue modal du navigateur passe au-dessus de tout : on y rend la main au curseur du système.
  const sousDialogue = () => !!document.querySelector('dialog[open]');

  const enBiblio = () => { const b = Table3D.biblio.etat(); return b.actif || b.retour; };
  const livre = () => document.querySelector('#livre .livre-corps');
  const boite = () => document.querySelector('#modale:not([hidden]) .boite');
  // Dans une fenêtre de choix, on se repère sur la liste des choix : celui qui attend a une ligne de plus en bas.
  const repere = (b) => b.querySelector('.choix-liste') || b;
  // Une fenêtre de choix se reconnaît à son titre : celle que l'un ouvre pour lui seul (action sur une carte)
  // n'existe pas chez l'autre, qui ne voit alors pas le curseur.
  const signature = (b) => (b.querySelector('h2') || {}).textContent || '';

  // Élément d'interface auquel se rapporte une position reçue (null s'il n'est pas à l'écran ici).
  function ancre(c) {
    if (c.zone === 'livre') return livre();
    if (c.zone === 'modale') { const b = boite(); return b && signature(b) === c.sig ? repere(b) : null; }
    if (c.zone === 'entete') return document.getElementById('entete');
    if (c.zone === 'journal') return document.getElementById('journal');
    if (c.zone === 'hud') return document.querySelector(`.hud[data-joueur="${c.j}"]`);
    return null;
  }

  // Ce que vise le pointeur : le livre des noms ou une fenêtre de choix s'ils sont ouverts, sinon l'interface
  // sous le pointeur, sinon la table.
  function viser(x = moi.x, y = moi.y) {
    if (enBiblio()) return null;
    const dans = (zone, el, extra) => {
      const r = el.getBoundingClientRect();
      return { zone, u: +((x - r.left) / r.width).toFixed(4), v: +((y - r.top) / r.height).toFixed(4), ...extra };
    };
    const l = livre();
    if (l) return dans('livre', l);
    const b = boite();
    if (b) return dans('modale', repere(b), { sig: signature(b) });
    // Les bandeaux laissent passer les clics vers la table : on regarde où est le pointeur, pas ce qu'il touche.
    const zone = ['#entete', '#journal', '#hud-loin', '#hud-pres'].map((q) => document.querySelector(q)).find((el) => {
      const r = el && el.getBoundingClientRect();
      return r && r.width && r.height && x >= r.left && x <= r.right && y >= r.top && y <= r.bottom;
    });
    if (zone) {
      if (zone.classList.contains('hud')) return dans('hud', zone, { j: +zone.dataset.joueur });
      return dans(zone.id, zone);
    }
    const t = Table3D.sousPointeur(x, y);
    return t && { zone: 'table', ...t };
  }

  // Dans le casque (vr.js), ce que vise le laser remplace la souris : undefined hors du casque.
  let visee = undefined;

  // Choix des monuments : la page montre des tuiles, le casque des maquettes (vr3d.js). Le curseur n'y aide pas :
  // chacun envoie le monument qu'il survole, et celui de l'adversaire est mis en lumière chez l'autre, à sa couleur.
  let monumentMoi = null;
  let monumentAdv = null;
  function survolMonument(id) {
    if (id === monumentMoi) return;
    monumentMoi = id;
    if (Reseau.enLigne()) Reseau.envoyer({ t: 'monument', id });
  }
  function majMonumentAdverse() {
    const id = Reseau.enLigne() ? monumentAdv : null;
    document.querySelectorAll('.draft-monuments .tuile[data-monument]').forEach((b) => {
      const vise = b.dataset.monument === id && !b.classList.contains('pris');
      b.classList.toggle('vise-adverse', vise);
      if (vise) b.style.setProperty('--c-adverse', adv.couleur);
    });
  }
  // Survol à la souris (dans le casque, c'est vr3d.js qui le dit).
  document.addEventListener('pointerover', (e) => {
    if (enCasque) return;
    const t = e.target.closest && e.target.closest('.draft-monuments .tuile[data-monument]');
    survolMonument(t && !t.classList.contains('pris') ? t.dataset.monument : null);
  });

  function majMoi() {
    if (!moi.el) return null;
    const v = moi.dedans ? viser() : null;
    const forme = v && v.cle ? 'loupe' : 'fleche';
    moi.forme = forme;
    dessiner(moi, forme, moi.couleur);
    placer(moi, moi.x, moi.y, forme);
    return v;
  }

  function envoyer(v) {
    if (!Reseau.enLigne()) return;
    const msg = JSON.stringify(v);
    if (msg === dernier) return;
    dernier = msg;
    dernierEnvoi = performance.now();
    Reseau.envoyer({ t: 'curseur', v });
  }

  function boucle(t) {
    requestAnimationFrame(boucle);
    if (!actif) {
      if (doigtPose && t - dernierEnvoi > ENVOI) { dernierEnvoi = t; envoyer(viser()); }
      return majAdverse();
    }
    // La caméra peut bouger sans que la souris bouge : ce qui est visé est recalculé régulièrement.
    if (t - dernierEnvoi > ENVOI) {
      if (monumentAdv) majMonumentAdverse();
      moi.bouge = false;
      const v = visee !== undefined ? visee : majMoi();
      if (Reseau.enLigne()) envoyer(v);
      else dernierEnvoi = t;
    } else if (moi.bouge) {
      moi.bouge = false;
      majMoi();
    }
    if (adv.el) majAdverse();
  }

  // Où pointe l'adversaire ici : sur la table (coordonnées du plateau) ou sur la page (coordonnées de la page).
  function positionAdverse() {
    // Dans la bibliothèque, on est seul aussi : le curseur de l'adversaire n'y a pas de sens.
    const c = Reseau.enLigne() && !enBiblio() ? adv.cible : null;
    if (c && c.zone === 'table') return { table: { x: c.x, z: c.z }, cle: c.cle };
    const el = c && ancre(c);
    if (!el) return null;
    const r = el.getBoundingClientRect();
    return { page: { x: r.left + c.u * r.width, y: r.top + c.v * r.height }, cle: c.cle };
  }

  function majAdverse() {
    const c = adv.cible;
    const pos = positionAdverse();
    const p = pos && (pos.table ? Table3D.versEcran(pos.table.x, pos.table.z) : pos.page);
    adv.el.classList.toggle('visible', !!p);
    if (!p) { adv.x = null; return; }
    if (adv.x === null) { adv.x = p.x; adv.y = p.y; }
    adv.x += (p.x - adv.x) * 0.35;
    adv.y += (p.y - adv.y) * 0.35;
    const forme = c.cle ? 'loupe' : 'fleche';
    dessiner(adv, forme, adv.couleur);
    placer(adv, adv.x, adv.y, forme);
    adv.el.classList.toggle('nom-gauche', adv.x > innerWidth - 140);
  }

  function demarrer() {
    adv.el = creer('curseur-adverse');
    adv.el.insertAdjacentHTML('beforeend', '<span class="curseur-nom"></span>');
    // La boucle tourne même sans souris : le casque envoie la position de son laser par elle.
    requestAnimationFrame(boucle);
    if (!actif) return;
    document.documentElement.classList.add('curseurs-perso');
    moi.el = creer('curseur-moi');
    dessiner(moi, 'fleche', moi.couleur);
    document.addEventListener('pointermove', (e) => {
      if (e.pointerType && e.pointerType !== 'mouse') return;
      moi.x = e.clientX;
      moi.y = e.clientY;
      moi.dedans = true;
      const systeme = sousDialogue() || enCasque;
      document.documentElement.classList.toggle('curseurs-perso', !systeme);
      moi.el.classList.toggle('visible', !systeme);
      // La flèche suit tout de suite ; ce qu'elle vise (plus coûteux) est cherché une fois par image.
      placer(moi, moi.x, moi.y, moi.forme);
      moi.bouge = true;
    }, { capture: true, passive: true });
    document.documentElement.addEventListener('mouseleave', () => {
      moi.dedans = false;
      moi.el.classList.remove('visible');
      envoyer(null);
    });
  }

  return {
    // Couleur de notre curseur (null : couleur neutre, avant le choix).
    couleur(c) { moi.couleur = c || NEUTRE; if (moi.el) majMoi(); },
    // L'adversaire en ligne : sa couleur et son nom ; null quand il n'y en a plus.
    adverse(a) {
      if (!a) { adv.cible = null; return; }
      adv.couleur = a.couleur || NEUTRE;
      adv.nom = a.nom || '';
      if (!adv.el) return;
      const n = adv.el.querySelector('.curseur-nom');
      n.textContent = adv.nom;
      n.hidden = !adv.nom;
      n.style.setProperty('--c', adv.couleur);
    },
    recevoir(msg) { adv.cible = msg.v || null; },
    // Monument survolé : par nous (casque) ; reçu de l'adversaire ; celui de l'adversaire (null : aucun).
    monument: survolMonument,
    recevoirMonument(msg) { monumentAdv = msg.id || null; majMonumentAdverse(); },
    monumentAdverse: () => (Reseau.enLigne() ? monumentAdv : null),
    // Téléphone : position du doigt qui survole (page), ou null quand il se lève.
    doigt(x, y) {
      if (actif) return;
      doigtPose = x !== null;
      moi.dedans = doigtPose;
      if (doigtPose) { moi.x = x; moi.y = y; } else envoyer(null);
    },
    demarrer,
    // Casque : ce que vise le laser, { table: { x, z, cle } } ou { page: { x, y } } (null : rien ; undefined : sortie du casque).
    vr(c) {
      if (enCasque !== (c !== undefined) && moi.el) {
        enCasque = c !== undefined;
        document.documentElement.classList.toggle('curseurs-perso', !enCasque && !sousDialogue());
        moi.el.classList.toggle('visible', !enCasque && moi.dedans);
      }
      visee = c === undefined ? undefined
        : !c ? null
          : c.table ? { zone: 'table', ...c.table }
            : viser(c.page.x, c.page.y);
      // La table vue par la page n'est pas celle du casque : seule une interface vaut d'après la page.
      if (visee && visee.zone === 'table' && c && !c.table) visee = null;
    },
    // L'adversaire, pour le dessiner dans le casque : sa couleur, son nom et où il pointe (voir positionAdverse).
    adversaire: () => ({ couleur: adv.couleur, nom: adv.nom, position: positionAdverse() }),
  };
})();
