// Animations de fin de partie, jouées par-dessus la table avant le tableau des scores :
// militaire (deux épées qui se croisent), savoir (une fiole qui se remplit, tremble et explose),
// civile (deux demi-lauriers qui se rejoignent autour du nom du gagnant).
// Victoire.jouer(type, nom) rend une promesse tenue à la fin de l'animation ; nom = null : égalité.
const Victoire = (() => {
  const elem = (html) => {
    const t = document.createElement('template');
    t.innerHTML = html.trim();
    return t.content.firstElementChild;
  };
  const pause = (ms) => new Promise((ok) => setTimeout(ok, ms));
  // Fin d'une animation, ou au pire de sa durée : page gelée (en arrière-plan, ou pendant une session de casque).
  const fin = (a) => Promise.race([a.finished, pause(a.effect.getComputedTiming().endTime + 100)]);
  const anime = (el, images, options) => fin(el.animate(images, { fill: 'forwards', ...options }));
  const hasard = (a, b) => a + Math.random() * (b - a);
  const son = (...a) => { if (typeof Sons !== 'undefined') Sons.jouer(...a); };

  let calque = null;

  function arreter() {
    if (typeof VR3D !== 'undefined') VR3D.arreter();
    if (calque) calque.remove();
    calque = null;
  }

  // Calque posé sur la zone de jeu ; --t : côté de la scène, en pixels, selon la place disponible.
  function ouvrir(classe) {
    arreter();
    calque = elem(`<div class="victoire ${classe}"><div class="v-scene"><div class="v-anim"></div><div class="v-texte"></div></div></div>`);
    document.body.append(calque);
    const r = calque.getBoundingClientRect();
    calque.style.setProperty('--t', `${Math.round(Math.min(r.width * 0.9, r.height * 0.62, 560))}px`);
    anime(calque, [{ opacity: 0 }, { opacity: 1 }], { duration: 450, easing: 'ease-out' });
    return { c: calque, scene: calque.querySelector('.v-scene'), zone: calque.querySelector('.v-anim'), texte: calque.querySelector('.v-texte') };
  }

  async function fermer(c, attente = 2600) {
    await pause(attente);
    if (c !== calque) return;
    await anime(c, [{ opacity: 1 }, { opacity: 0 }], { duration: 600, easing: 'ease-in' });
    if (c === calque) arreter();
  }

  // Le choc : éclair blanc, onde qui s'élargit, étincelles projetées et secousse de toute la scène.
  function choc(v, { x = '50%', y = '50%', couleurs = ['#fff4c2', '#ffd35a', '#ff9a2e'], n = 18, force = 1 } = {}) {
    const point = elem(`<div class="v-choc" style="left:${x};top:${y}"></div>`);
    v.zone.append(point);
    const eclair = elem('<div class="v-eclair"></div>');
    const onde = elem('<div class="v-onde"></div>');
    point.append(eclair, onde);
    anime(eclair, [{ opacity: 0, transform: 'translate(-50%,-50%) scale(.2)' }, { opacity: 1, transform: 'translate(-50%,-50%) scale(1)', offset: 0.15 },
      { opacity: 0, transform: 'translate(-50%,-50%) scale(1.6)' }], { duration: 520, easing: 'ease-out' });
    anime(onde, [{ opacity: 0.9, transform: 'translate(-50%,-50%) scale(.1)' }, { opacity: 0, transform: `translate(-50%,-50%) scale(${2.4 * force})` }],
      { duration: 700, easing: 'cubic-bezier(.1,.7,.3,1)' });
    for (let i = 0; i < n; i++) {
      const a = (i / n) * Math.PI * 2 + hasard(-0.15, 0.15);
      const d = hasard(0.28, 0.55) * force;
      const e = elem(`<i class="v-etincelle" style="background:${couleurs[i % couleurs.length]};color:${couleurs[i % couleurs.length]}"></i>`);
      point.append(e);
      const rot = (a * 180) / Math.PI;
      anime(e, [
        { transform: `rotate(${rot}deg) translateX(0) scaleX(1.8)`, opacity: 1 },
        { transform: `rotate(${rot}deg) translateX(calc(var(--t) * ${d})) scaleX(.3)`, opacity: 0 },
      ], { duration: hasard(450, 750), easing: 'cubic-bezier(.05,.7,.3,1)' });
    }
    secouer(v.scene, 14 * force, 420);
  }

  // Secousse amortie.
  function secouer(el, amp, duree) {
    const images = [];
    for (let i = 0; i <= 10; i++) {
      const a = amp * (1 - i / 10) ** 1.5;
      images.push({ transform: `translate(${(i % 2 ? 1 : -1) * a}px, ${(i % 3 - 1) * a * 0.6}px)` });
    }
    return fin(el.animate(images, { duration: duree, easing: 'linear' }));
  }

  // Titre frappé (grand puis net), puis la ligne du gagnant qui monte en dessous.
  async function annonce(v, titre, ligne) {
    v.texte.innerHTML = `${titre ? '<div class="v-titre"></div>' : ''}<div class="v-ligne"></div>`;
    const t = v.texte.querySelector('.v-titre');
    const l = v.texte.querySelector('.v-ligne');
    l.textContent = ligne;
    l.style.opacity = 0;
    if (t) {
      t.textContent = titre;
      await anime(t, [
        { opacity: 0, transform: 'scale(2.6)', filter: 'blur(10px)' },
        { opacity: 1, transform: 'scale(.94)', filter: 'blur(0)', offset: 0.7 },
        { opacity: 1, transform: 'scale(1)', filter: 'blur(0)' },
      ], { duration: 420, easing: 'cubic-bezier(.5,0,.7,1)' });
      secouer(v.scene, 6, 260);
    }
    await anime(l, [
      { opacity: 0, transform: 'translateY(24px)', letterSpacing: '.5em' },
      { opacity: 1, transform: 'translateY(0)', letterSpacing: '.12em' },
    ], { duration: 650, easing: 'cubic-bezier(.2,.8,.3,1)' });
  }

  const ligneGagnant = (nom) => (nom === null ? 'ÉGALITÉ' : `${nom.toUpperCase()} A GAGNÉ`);

  // ---------- Suprématie militaire ----------

  // Épée dressée, pointe en haut : lame à gouttière, garde courbe, fusée tressée, pommeau.
  const EPEE = `<svg viewBox="0 0 60 300" aria-hidden="true">
    <defs>
      <linearGradient id="v-lame" x1="0" x2="1"><stop offset="0" stop-color="#8d98a6"/><stop offset=".48" stop-color="#f4f7fb"/>
        <stop offset=".52" stop-color="#b9c3cf"/><stop offset="1" stop-color="#6c7682"/></linearGradient>
      <linearGradient id="v-or" x1="0" x2="1"><stop offset="0" stop-color="#8a5a12"/><stop offset=".5" stop-color="#ffe08a"/><stop offset="1" stop-color="#8a5a12"/></linearGradient>
    </defs>
    <path d="M30 2 L39 26 L39 206 L21 206 L21 26 Z" fill="url(#v-lame)" stroke="#4c5560" stroke-width="1"/>
    <path d="M30 22 L30 200" stroke="#7d8794" stroke-width="2"/>
    <path d="M2 206 Q4 214 12 214 L48 214 Q56 214 58 206 Q52 210 46 208 L14 208 Q8 210 2 206 Z" fill="url(#v-or)" stroke="#5a3a0c" stroke-width="1"/>
    <rect x="24" y="214" width="12" height="56" rx="3" fill="#5a2e16"/>
    <path d="M24 222 L36 230 M24 232 L36 240 M24 242 L36 250 M24 252 L36 260" stroke="#c8913a" stroke-width="2"/>
    <circle cx="30" cy="280" r="11" fill="url(#v-or)" stroke="#5a3a0c" stroke-width="1"/>
  </svg>`;

  async function militaire(nom) {
    const v = ouvrir('v-militaire');
    // Chaque épée pivote autour d'un point de sa lame : c'est là que les deux lames se heurtent.
    const epees = [-1, 1].map((sens) => {
      const e = elem(`<div class="v-epee">${EPEE}</div>`);
      v.zone.append(e);
      return { e, sens };
    });
    const pose = (sens, dx, rot) => `translate(-50%, -32%) translateX(calc(var(--t) * ${dx})) rotate(${rot}deg)`;
    await pause(250);
    await Promise.all(epees.map(({ e, sens }) => anime(e, [
      { transform: pose(sens, sens * 1.1, sens * 120), opacity: 0 },
      { transform: pose(sens, sens * 0.55, sens * 75), opacity: 1, offset: 0.35 },
      { transform: pose(sens, 0, sens * 38) },
    ], { duration: 620, easing: 'cubic-bezier(.6,0,.9,.5)' })));
    son('achat', 0, { volume: 3, vitesse: 1.7 });
    son('poser', 0, { volume: 1.6, vitesse: 0.6 });
    choc(v, { x: '50%', y: '42%', force: 1.1 });
    // Les lames rebondissent un peu l'une contre l'autre avant de rester croisées.
    epees.forEach(({ e, sens }) => anime(e, [
      { transform: pose(sens, 0, sens * 38) },
      { transform: pose(sens, sens * 0.04, sens * 46), offset: 0.3 },
      { transform: pose(sens, 0, sens * 40) },
    ], { duration: 500, easing: 'ease-out' }));
    await pause(180);
    await annonce(v, 'SUPRÉMATIE MILITAIRE', ligneGagnant(nom));
    await fermer(v.c);
  }

  // ---------- Suprématie scientifique ----------

  const FIOLE = 'M84 20 L116 20 L116 112 L178 236 Q190 262 164 268 L36 268 Q10 262 22 236 L84 112 Z';

  async function savoir(nom) {
    const v = ouvrir('v-savoir');
    const bulles = Array.from({ length: 9 }, (_, i) =>
      `<circle class="v-bulle" cx="${40 + i * 15}" cy="262" r="${3 + (i % 3) * 2}" fill="#e9fff4" opacity="0"/>`).join('');
    const f = elem(`<div class="v-fiole"><svg viewBox="0 0 200 280" aria-hidden="true">
      <defs>
        <clipPath id="v-fiole-clip"><path d="${FIOLE}"/></clipPath>
        <linearGradient id="v-liquide" x1="0" y1="0" x2="0" y2="1"><stop offset="0" stop-color="#7dffc8"/><stop offset="1" stop-color="#119a73"/></linearGradient>
      </defs>
      <g clip-path="url(#v-fiole-clip)">
        <rect class="v-liquide" x="0" y="0" width="200" height="300" fill="url(#v-liquide)" style="transform: translateY(268px)"/>
        ${bulles}
      </g>
      <path d="${FIOLE}" fill="rgba(220,240,255,.12)" stroke="#e6f3ff" stroke-width="5" stroke-linejoin="round"/>
      <path d="M78 20 L122 20" stroke="#e6f3ff" stroke-width="9" stroke-linecap="round"/>
      <path d="M96 40 L96 108 L40 222" stroke="rgba(255,255,255,.45)" stroke-width="5" fill="none" stroke-linecap="round"/>
    </svg></div>`);
    v.zone.append(f);
    const liquide = f.querySelector('.v-liquide');
    await anime(f, [{ opacity: 0, transform: 'translate(-50%,-50%) scale(.7)' }, { opacity: 1, transform: 'translate(-50%,-50%) scale(1)' }],
      { duration: 450, easing: 'cubic-bezier(.2,.8,.3,1.3)' });

    // Remplissage : le niveau monte du fond jusqu'au col ; les bulles montent de plus en plus vite.
    const remplir = 1700, secousse = 2300;
    anime(liquide, [{ transform: 'translateY(268px)' }, { transform: 'translateY(30px)' }], { duration: remplir, easing: 'cubic-bezier(.3,0,.6,1)' });
    f.querySelectorAll('.v-bulle').forEach((b, i) => b.animate([
      { transform: 'translateY(0)', opacity: 0 }, { opacity: 0.85, offset: 0.2 }, { transform: 'translateY(-200px)', opacity: 0 },
    ], { duration: hasard(700, 1100), delay: 400 + i * 120, iterations: Infinity, easing: 'ease-in' }));
    // La fiole tremble de plus en plus fort et se met à luire.
    const images = [];
    const N = 46;
    for (let i = 0; i <= N; i++) {
      const a = (i / N) ** 2.2;
      images.push({ transform: `translate(calc(-50% + ${(i % 2 ? 1 : -1) * a * 9}px), calc(-50% + ${(i % 3 - 1) * a * 4}px)) rotate(${(i % 2 ? -1 : 1) * a * 9}deg) scale(${1 + a * 0.08})`,
        filter: `drop-shadow(0 0 ${4 + a * 30}px rgba(120,255,200,${0.25 + a * 0.6}))` });
    }
    await anime(f, images, { duration: secousse, easing: 'linear' });

    // Explosion : la fiole disparaît dans l'éclair, éclats de verre et gouttes projetés.
    f.remove();
    son('poser', 0, { volume: 1.8, vitesse: 0.5 });
    son('achat', 0, { volume: 2.5, vitesse: 2 });
    choc(v, { x: '50%', y: '50%', couleurs: ['#eafff6', '#7dffc8', '#2fd59c', '#bfe9ff'], n: 22, force: 1.25 });
    for (let i = 0; i < 16; i++) {
      const verre = i % 2 === 0;
      const e = elem(`<i class="${verre ? 'v-eclat' : 'v-goutte'}"></i>`);
      e.style.left = '50%';
      e.style.top = '50%';
      v.zone.append(e);
      const a = hasard(0, Math.PI * 2);
      const d = hasard(0.25, 0.5);
      const x = Math.cos(a) * d, y = Math.sin(a) * d;
      anime(e, [
        { transform: 'translate(-50%,-50%) rotate(0deg)', opacity: 1 },
        { transform: `translate(calc(-50% + var(--t) * ${x}), calc(-50% + var(--t) * ${y})) rotate(${hasard(-400, 400)}deg)`, opacity: 1, offset: 0.6 },
        { transform: `translate(calc(-50% + var(--t) * ${x * 1.15}), calc(-50% + var(--t) * ${y * 1.15 + 0.12})) rotate(${hasard(-500, 500)}deg)`, opacity: 0 },
      ], { duration: hasard(700, 1000), easing: 'cubic-bezier(.1,.7,.4,1)' });
    }
    await pause(250);
    await annonce(v, 'SUPRÉMATIE SCIENTIFIQUE', ligneGagnant(nom));
    await fermer(v.c);
  }

  // ---------- Victoire aux points ----------

  // Demi-couronne de laurier (côté gauche) : feuilles par paires le long d'un arc, de plus en plus petites vers le haut.
  function demiLaurier() {
    const C = { x: 200, y: 200 }, R = 150;
    let feuilles = '';
    const n = 13;
    for (let i = 0; i < n; i++) {
      const th = ((108 + (i / (n - 1)) * 144) * Math.PI) / 180;   // du bas (108°) au haut (252°), en passant par la gauche
      const px = C.x + R * Math.cos(th), py = C.y + R * Math.sin(th);
      const dir = (Math.atan2(Math.cos(th), -Math.sin(th)) * 180) / Math.PI;   // tangente, vers le haut de l'arc
      const s = 1.15 - (i / n) * 0.45;
      [-38, 36].forEach((dec, k) => {
        feuilles += `<path d="M0 0 Q12 -16 0 -40 Q-12 -16 0 0 Z" transform="translate(${px.toFixed(1)} ${py.toFixed(1)}) rotate(${(dir + 90 + dec).toFixed(1)}) scale(${s.toFixed(2)})"
          fill="url(#v-feuille${k})" stroke="#6b4a0e" stroke-width="1"/>`;
      });
      if (i % 4 === 2) feuilles += `<circle cx="${(C.x + (R + 10) * Math.cos(th)).toFixed(1)}" cy="${(C.y + (R + 10) * Math.sin(th)).toFixed(1)}" r="5" fill="#ffe7a0" stroke="#7a5512"/>`;
    }
    const a0 = (100 * Math.PI) / 180, a1 = (256 * Math.PI) / 180;
    const tige = `M${C.x + R * Math.cos(a0)} ${C.y + R * Math.sin(a0)} A${R} ${R} 0 0 1 ${C.x + R * Math.cos(a1)} ${C.y + R * Math.sin(a1)}`;
    return `<svg viewBox="0 0 200 400" aria-hidden="true">
      <defs>
        <linearGradient id="v-feuille0" x1="0" y1="0" x2="1" y2="1"><stop offset="0" stop-color="#fff0a8"/><stop offset=".6" stop-color="#e2ad3a"/><stop offset="1" stop-color="#9a6a14"/></linearGradient>
        <linearGradient id="v-feuille1" x1="1" y1="0" x2="0" y2="1"><stop offset="0" stop-color="#ffe489"/><stop offset=".6" stop-color="#cf9628"/><stop offset="1" stop-color="#83570e"/></linearGradient>
      </defs>
      <path d="${tige}" fill="none" stroke="#9a6a14" stroke-width="6" stroke-linecap="round"/>
      ${feuilles}
    </svg>`;
  }

  async function civile(nom) {
    const v = ouvrir('v-civile');
    const couronne = elem('<div class="v-couronne"><div class="v-laurier gauche"></div><div class="v-laurier droite"></div><div class="v-nom"></div></div>');
    v.zone.append(couronne);
    const [g, d] = couronne.querySelectorAll('.v-laurier');
    g.innerHTML = d.innerHTML = demiLaurier();
    const nomEl = couronne.querySelector('.v-nom');
    nomEl.textContent = nom === null ? 'ÉGALITÉ' : nom;
    // Le nom tient dans la couronne, même long.
    nomEl.style.fontSize = `calc(var(--t) * ${Math.min(0.17, 0.9 / Math.max(4, nomEl.textContent.length))})`;
    nomEl.style.opacity = 0;
    const place = (sens, ecart, rot) => `translateX(calc(var(--t) * ${sens * ecart})) rotate(${sens * rot}deg)${sens > 0 ? ' scaleX(-1)' : ''}`;

    // Suspens : chaque moitié surgit de l'ombre de son côté, puis elles frémissent, retenues, avant de se jeter l'une sur l'autre.
    await pause(500);
    for (const [el, sens] of [[g, -1], [d, 1]]) {
      son('livreOuvre', 0, { volume: 0.8, vitesse: 0.7 });
      await anime(el, [
        { opacity: 0, transform: place(sens, 0.5, -14), filter: 'brightness(.2) blur(6px)' },
        { opacity: 1, transform: place(sens, 0.32, 0), filter: 'brightness(1) blur(0)' },
      ], { duration: 1000, easing: 'cubic-bezier(.2,.7,.3,1)' });
      await pause(450);
    }
    await Promise.all([[g, -1], [d, 1]].map(([el, sens]) => {
      const images = [];
      for (let i = 0; i <= 12; i++) images.push({ transform: place(sens, 0.32 + (i % 2 ? 0.012 : 0) + (i / 12) * 0.05, (i % 2 ? 2 : -1) * (i / 12)) });
      return anime(el, images, { duration: 900, easing: 'linear' });
    }));
    // Fusion : elles reculent d'un souffle, puis se percutent au centre.
    await Promise.all([[g, -1], [d, 1]].map(([el, sens]) => anime(el, [
      { transform: place(sens, 0.37, 0) }, { transform: place(sens, 0.43, -6), offset: 0.45 }, { transform: place(sens, 0, 0) },
    ], { duration: 520, easing: 'cubic-bezier(.7,0,1,.6)' })));
    son('poser', 0, { volume: 2, vitesse: 0.55 });
    son('achat', 60, { volume: 2.5, vitesse: 1.2 });
    choc(v, { x: '50%', y: '50%', n: 26, force: 1.4 });
    anime(couronne, [{ transform: 'translate(-50%,-50%) scale(1.12)' }, { transform: 'translate(-50%,-50%) scale(1)' }], { duration: 450, easing: 'cubic-bezier(.2,.8,.3,1.4)' });
    couronne.classList.add('fusionnee');
    await pause(200);
    await anime(nomEl, [
      { opacity: 0, transform: 'translate(-50%,-50%) scale(.2)', filter: 'blur(8px)' },
      { opacity: 1, transform: 'translate(-50%,-50%) scale(1.12)', filter: 'blur(0)', offset: 0.65 },
      { opacity: 1, transform: 'translate(-50%,-50%) scale(1)', filter: 'blur(0)' },
    ], { duration: 650, easing: 'cubic-bezier(.2,.8,.3,1)' });
    await annonce(v, null, nom === null ? 'AUCUN VAINQUEUR' : 'A GAGNÉ');
    await fermer(v.c, 2800);
  }

  function jouer(type, nom) {
    // Dans le casque : la même scène, en 3D devant le joueur (vr3d.js).
    if (typeof VR !== 'undefined' && VR.actif() && typeof VR3D !== 'undefined') return VR3D.victoire(type, nom).catch(() => VR3D.arreter());
    const f = { militaire, savoir, civile }[type] || civile;
    return f(nom).catch(() => arreter());
  }

  return { jouer, arreter };
})();
