// Curseurs dessinés à la place de celui du système : une flèche, ou une loupe quand on survole une carte qui a un aperçu.
// Chacun a la couleur choisie par son joueur. En ligne, on voit aussi le curseur de l'adversaire :
// sur la table, sa position voyage en coordonnées du plateau (chacun est assis de son côté, l'écran ne se transpose pas),
// dans le livre des noms, en fraction du livre. Quand il survole une carte, on voit sa loupe (la fiche reste chez lui).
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
    cible: null,        // { zone: 'table', x, z, cle } ou { zone: 'livre', u, v }
    x: null, y: null,   // position affichée (lissée)
  };
  let dernier = '';
  let dernierEnvoi = 0;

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

  // Ce que vise le pointeur : le livre des noms s'il est ouvert, sinon la table.
  function viser() {
    const corps = document.querySelector('#livre .livre-corps');
    if (corps) {
      const r = corps.getBoundingClientRect();
      return { zone: 'livre', u: +((moi.x - r.left) / r.width).toFixed(4), v: +((moi.y - r.top) / r.height).toFixed(4) };
    }
    const t = Table3D.sousPointeur(moi.x, moi.y);
    return t && { zone: 'table', ...t };
  }

  function majMoi() {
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
    // La caméra peut bouger sans que la souris bouge : ce qui est visé est recalculé régulièrement.
    if (t - dernierEnvoi > ENVOI) {
      const v = majMoi();
      if (Reseau.enLigne()) envoyer(v);
      else dernierEnvoi = t;
    }
    majAdverse();
  }

  function majAdverse() {
    const c = Reseau.enLigne() ? adv.cible : null;
    let p = null;
    if (c && c.zone === 'livre') {
      const corps = document.querySelector('#livre .livre-corps');
      if (corps) {
        const r = corps.getBoundingClientRect();
        p = { x: r.left + c.u * r.width, y: r.top + c.v * r.height };
      }
    } else if (c && c.zone === 'table') {
      p = Table3D.versEcran(c.x, c.z);
    }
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
    if (!actif) return;
    document.documentElement.classList.add('curseurs-perso');
    moi.el = creer('curseur-moi');
    adv.el = creer('curseur-adverse');
    adv.el.insertAdjacentHTML('beforeend', '<span class="curseur-nom"></span>');
    dessiner(moi, 'fleche', moi.couleur);
    document.addEventListener('pointermove', (e) => {
      if (e.pointerType && e.pointerType !== 'mouse') return;
      moi.x = e.clientX;
      moi.y = e.clientY;
      moi.dedans = true;
      const dialogue = sousDialogue();
      document.documentElement.classList.toggle('curseurs-perso', !dialogue);
      moi.el.classList.toggle('visible', !dialogue);
      majMoi();
    }, { capture: true, passive: true });
    document.documentElement.addEventListener('mouseleave', () => {
      moi.dedans = false;
      moi.el.classList.remove('visible');
      envoyer(null);
    });
    requestAnimationFrame(boucle);
  }

  return {
    // Couleur de notre curseur (null : couleur neutre, avant le choix).
    couleur(c) { moi.couleur = c || NEUTRE; if (moi.el) majMoi(); },
    // L'adversaire en ligne : sa couleur et son nom ; null quand il n'y en a plus.
    adverse(a) {
      if (!adv.el) return;
      if (!a) { adv.cible = null; return; }
      adv.couleur = a.couleur || NEUTRE;
      adv.nom = a.nom || '';
      const n = adv.el.querySelector('.curseur-nom');
      n.textContent = adv.nom;
      n.hidden = !adv.nom;
      n.style.setProperty('--c', adv.couleur);
    },
    recevoir(msg) { if (adv.el) adv.cible = msg.v || null; },
    demarrer,
  };
})();
