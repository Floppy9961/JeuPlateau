// Interface : rendu du plateau, interactions et animations légères.
(() => {
  const $ = (sel, el = document) => el.querySelector(sel);
  const elem = (html) => {
    const t = document.createElement('template');
    t.innerHTML = html.trim();
    return t.content.firstElementChild;
  };
  const AGES = ['', 'I', 'II', 'III'];

  let selection = null; // { r, k } : carte du marché choisie
  let vue = null; // joueur assis côté caméra
  let enIntro = false; // animation de début de partie : aucune interaction avec le jeu
  let partie = 0; // numéro de la partie en cours : une animation d'une partie abandonnée ne touche pas à la suivante
  let finale = null; // fin de partie : null, puis 'animation' (victoire.js), puis 'scores'
  let debutPartie = null; // instant où le premier tour s'ouvre
  let debugUtilise = false; // tours joués en accéléré : la durée de la partie n'est pas représentative

  const hudDe = (ji) => $(`.hud[data-joueur="${ji}"]`);

  // ---------- Fragments HTML ----------

  const piece = (n) => {
    const icone = Icones.rognee('or');
    return icone
      ? `<span class="piece-icone" title="${n} pièce(s)"><img src="${icone.url}" alt=""><b>${n}</b></span>`
      : `<span class="piece">${n}</span>`;
  };
  const iconeRes = (r) => {
    const icone = Icones.rognee(r);
    const nom = RESSOURCE_INFO[r].nom;
    return icone
      ? `<img class="res-icone" src="${icone.url}" alt="${nom}" title="${nom}">`
      : `<span class="res res-${r}" title="${nom}">${RESSOURCE_INFO[r].lettre}</span>`;
  };
  // Icône 3D quelconque ; les points de victoire portent leur nombre dans la couronne.
  const icone = (id, titre, repli, cls = 'res-icone') => {
    const ic = Icones.rognee(id);
    return ic ? `<img class="${cls}" src="${ic.url}" alt="${titre}" title="${titre}">` : repli;
  };
  const pv = (n) => {
    const ic = Icones.rognee('pv');
    return ic
      ? `<span class="piece-icone pv-icone" title="${n} point(s) de victoire"><img src="${ic.url}" alt=""><b>${n}</b></span>`
      : `<span class="pv">${n}★</span>`;
  };
  const guerre = (n) => `<span class="bouclier" title="${n} bouclier(s)">${Array.from({ length: n }, () => icone('guerre', 'Bouclier', '⚔')).join('')}</span>`;
  const science = (s) => icone('sci_' + s, NOMS_SCIENCE[s], SYMBOLES[s], 'sci-icone');
  const NOMS_SCIENCE = { astre: 'Astre', fiole: 'Fiole', engrenage: 'Engrenage', compas: 'Compas', parchemin: 'Parchemin', balance: 'Balance' };
  const iconesRes = (r, n) => Array.from({ length: n }, () => iconeRes(r)).join('');

  function coutHTML(cout) {
    const parts = [];
    if (cout.or) parts.push(piece(cout.or));
    RESSOURCES.forEach((r) => { if (cout[r]) parts.push(iconesRes(r, cout[r])); });
    return parts.join('') || iconeGratuit();
  }

  const iconeGratuit = () => '<span class="gratuit">Gratuit</span>';

  const TITRES_EFFET = {
    pvParOr: (e) => `1 point de victoire par ${e.par} pièces`,
    rejouer: () => 'Rejoue immédiatement',
    decouverte: () => 'Choisis une découverte',
    reductionCommerce: () => 'Chaque ressource achetée coûte 1 pièce de moins (minimum 1)',
    adversairePerd: (e) => `L'adversaire perd ${e.n} pièces`,
    bonusVente: (e) => `Chaque vente de carte rapporte ${e.n} pièce de plus`,
  };

  function decrireEffet(e) {
    const coul = (l) => l.join('/');
    // « Achats −1 » vaut pour toutes les ressources : une image par ressource, qui défilent.
    if (e.type === 'reductionCommerce' && !e.res && Table3D.imageEffet({ ...e, res: 'bois' })) {
      const images = RESSOURCES.map((r) => `<img src="${Table3D.imageEffet({ ...e, res: r })}" alt="">`).join('');
      return `<span class="effet-icone effet-defile" title="${TITRES_EFFET[e.type](e)}">${images}</span>`;
    }
    const image = TITRES_EFFET[e.type] && Table3D.imageEffet(e);
    if (image) return `<img class="effet-icone" src="${image}" alt="" title="${TITRES_EFFET[e.type](e)}">`;
    switch (e.type) {
      case 'commerce': return `Achat ${e.res.map(iconeRes).join('')} à 1`;
      case 'orParCarte': return `${piece(e.n)} par carte ${coul(e.couleurs)}${e.cible === 'max' ? ' (cité la plus fournie)' : ''}`;
      case 'orParEtape': return `${piece(e.n)} par monument bâti`;
      case 'pvParCarte': return `${pv(e.n)} par carte ${coul(e.couleurs)}${{ moi: '', adv: ' adverse', deux: ' (2 cités)', max: ' (cité la plus fournie)' }[e.cible]}`;
      case 'pvParEtape': return `${pv(e.n)} par monument bâti`;
      case 'pvParDecouverte': return `${pv(e.n)} par découverte`;
      case 'pvParOr': return `${pv(1)} par ${e.par} pièces`;
      case 'reductionCommerce': return 'Achats −1';
      case 'rejouer': return 'Rejoue';
      case 'decouverte': return 'Découverte';
      case 'adversairePerd': return `Adversaire −${e.n}`;
      case 'bonusVente': return `Vente +${e.n}`;
      case 'orParNouvelleEtape': return `${piece(e.n)} par nouveau monument`;
      case 'defausseAdverse': return `Défausse 1 carte ${coul(e.couleurs)} adverse`;
      case 'construireDefausse': return 'Construit 1 carte de la défausse';
      case 'choix': return e.res.map(iconeRes).join('/');
      default: return '';
    }
  }

  function gainImmHTML(g) {
    const parts = [];
    if (g.or) parts.push(`+${piece(g.or)}`);
    if (g.bat) parts.push(guerre(g.bat));
    if (g.pv) parts.push(pv(g.pv));
    g.effets.forEach((e) => parts.push(`<span class="effet">${decrireEffet(e)}</span>`));
    return parts.join(' ');
  }

  // Grande carte : la même face que sur le plateau, avec le modèle 3D animé par-dessus l'illustration.
  function carteRendu(c) {
    const anime = Modeles.aModele(c);
    const z = Table3D.zoneModele;
    const pct = (v) => `${(v * 100).toFixed(2)}%`;
    const vivant = anime
      ? `<canvas class="modele-vivant" style="left:${pct(z.x)};top:${pct(z.y)};width:${pct(z.l)};height:${pct(z.h)}"></canvas>`
      : '';
    // Le fanion de coût est retiré de la carte et affiché en grand au-dessus (voir deployerCout).
    const cout = Table3D.imageCout(c);
    const hauteur = 60;
    const s = hauteur / cout.hauteur;
    const e = cout.etoffe;
    const largeur = cout.largeur * s;
    const garde = cout.tringleLargeur * s; // tout ce qui est à gauche : la tringle
    // La tringle est une image fixe ; l'étoffe est dans un masque qui s'élargit, avec le rouleau collé à son bord.
    return `
      <div class="cout-deploye-zone">
        <div class="cout-deploye" style="width:${largeur}px;height:${hauteur}px;transform-origin:${cout.tringleX * s}px 50%"
          data-tringle-x="${cout.tringleX * s}" data-tringle-l="${cout.tringleLongueur * s}" data-etoffe="${largeur - garde}">
          <img class="tringle-seule" src="${cout.url}" alt="Coût" style="clip-path:inset(0 ${largeur - garde}px 0 0)">
          <div class="masque" style="left:${garde}px;width:0">
            <img src="${cout.url}" alt="" style="left:${-garde}px;width:${largeur}px">
            <span class="rouleau" style="top:${e.haut * s - 2}px;height:${(e.bas - e.haut) * s + 4}px;
              background:linear-gradient(90deg,${cout.couleurRouleau.join(',')})"></span>
          </div>
        </div>
      </div>
      <div class="carte-rendu"><img src="${Table3D.imageCarte(c, { sansModele: anime, sansCout: true })}" alt="${c.name}">${vivant}</div>`;
  }

  // Animation en deux temps :
  // 1. la tringle dorée quitte sa place sous la bannière de la carte, pivote et glisse au-dessus de la carte ;
  // 2. le bandeau se déroule depuis la tringle, de gauche à droite, avec un rouleau d'étoffe qui avance.
  function deployerCout(m, c) {
    const bande = $('.cout-deploye', m);
    const carte = $('.carte-rendu', m);
    if (!bande || !carte) return;
    const masque = $('.masque', bande);
    const rouleau = $('.rouleau', bande);
    const etoffe = +bande.dataset.etoffe;
    const tx = +bande.dataset.tringleX;
    const tl = +bande.dataset.tringleL;

    requestAnimationFrame(() => {
      const rc = carte.getBoundingClientRect();
      const rb = bande.getBoundingClientRect();
      const t = Table3D.fanion(c).tringle;
      // Centre de la tringle sur la carte, et sur le bandeau final (point d'ancrage de la rotation).
      const dx = rc.left + t.x * rc.width - (rb.left + tx);
      const dy = rc.top + t.y * rc.height - (rb.top + rb.height / 2);
      const k = (t.l * rc.width) / tl;
      const glisse = 520;
      const deroule = 560;

      bande.animate([
        { transform: `translate(${dx}px, ${dy}px) rotate(90deg) scale(${k})` },
        { transform: `translate(${dx * 0.5}px, ${dy * 0.5 - 24}px) rotate(35deg) scale(${(k + 1) / 2})`, offset: 0.55 },
        { transform: 'none' },
      ], { duration: glisse, easing: 'cubic-bezier(.45, 0, .2, 1)' });

      // Le masque s'élargit depuis la tringle : l'étoffe et le rouleau (collé à son bord) sortent ensemble.
      const temps = { duration: deroule, delay: glisse, easing: 'cubic-bezier(.3, 0, .2, 1)', fill: 'both' };
      masque.animate([{ width: '0px' }, { width: `${etoffe}px` }], temps);
      rouleau.animate([{ opacity: 1 }, { opacity: 1, offset: 0.85 }, { opacity: 0 }], temps);
    });
  }

  function etapeHTML(e) {
    return `<div class="etape">${coutHTML(e.cout)} → ${gainImmHTML(e.gain)}</div>`;
  }

  // ---------- Rendu ----------

  function render() {
    const s = Jeu.etat();
    const ev = s.evenements.slice();
    s.evenements.length = 0;

    renderStatut(s);
    // Le joueur qui doit agir est assis côté caméra : la caméra fait le tour du plateau quand il change.
    vue = s.phase === 'choixPremier' ? s.choisisseur : s.phase === 'fin' ? (vue ?? 0) : s.courant;
    renderHud(s, vue, 'pres');
    renderHud(s, 1 - vue, 'loin');
    Table3D.sync(s, { devant: vue });
    renderJournal(s);
    renderModale(s);
    ev.filter((e) => e.type === 'or').forEach((e) => flotter($('[data-or]', hudDe(e.joueur)), e.delta));
  }

  function renderStatut(s) {
    const msg = {
      draftMonuments: () => `${s.joueurs[s.courant].nom} choisit un monument`,
      jeu: () => `Au tour de <b>${s.joueurs[s.courant].nom}</b>`,
      decouverte: () => `${s.joueurs[s.courant].nom} choisit une découverte`,
      defausseAdverse: () => `${s.joueurs[s.courant].nom} fait défausser une carte`,
      construireDefausse: () => `${s.joueurs[s.courant].nom} puise dans la défausse`,
      choixPremier: () => `${s.joueurs[s.choisisseur].nom} choisit qui commence`,
      fin: () => 'Partie terminée',
    }[s.phase]();
    $('#statut').innerHTML = `<span class="age">Âge ${AGES[s.age] || '—'}</span> ${msg}`;
  }

  // place : 'pres' (assis côté caméra, bandeau du bas) ou 'loin' (en face, bandeau du haut).
  function renderHud(s, ji, place) {
    const j = s.joueurs[ji];
    const hud = $('#hud-' + place);
    hud.dataset.joueur = ji;
    hud.classList.toggle('active', s.courant === ji && ['jeu', 'decouverte', 'defausseAdverse', 'construireDefausse'].includes(s.phase));

    const prod = Jeu.production(j);
    const fixe = RESSOURCES.filter((r) => prod.fixe[r])
      .map((r) => `<span class="prod">${iconeRes(r)}×${prod.fixe[r]}</span>`).join('');
    const choix = prod.choix.map((l) => `<span class="prod choix">${l.map(iconeRes).join('/')}</span>`).join('');
    const prix = RESSOURCES.map((r) => `<span class="prix">${iconeRes(r)}${Jeu.prixAchat(ji, r)}</span>`).join('');

    const sym = Jeu.symboles(j);
    const sciences = Object.keys(SYMBOLES)
      .map((k) => `<span class="sym ${sym[k] ? '' : 'absent'}">${science(k)}${sym[k] > 1 ? `<sub>${sym[k]}</sub>` : ''}</span>`).join('');
    const decs = j.decouvertes.map((d) => `<span class="decouverte-mini" title="${d.texte}">${d.nom}</span>`).join('');

    hud.innerHTML = `
      <h2>${j.nom}</h2>
      <span class="or" data-or title="Pièces">${piece(j.or)}</span>
      <span class="bouclier" title="Boucliers">${icone('guerre', 'Boucliers', '⚔')} ${j.boucliers}</span>
      <span class="pv" title="Points estimés">${pv(Jeu.score(ji).total)}</span>
      <span class="hud-groupe"><span class="label">Production</span>${fixe}${choix}${fixe || choix ? '' : '<span class="vide">aucune</span>'}</span>
      <span class="hud-groupe"><span class="label">Achat</span>${prix}</span>
      <span class="hud-groupe"><span class="label">Science</span>${sciences}${decs}</span>`;
  }

  function renderJournal(s) {
    $('#journal').innerHTML = '<h3>Journal</h3>' + s.journal.slice(0, 60)
      .map((l) => `<p${l.genre ? ` class="jn-special jn-${l.genre}"` : ''}>${l.msg}</p>`).join('');
  }

  // ---------- Fenêtres de choix ----------

  function ouvrirModale(html) {
    const m = $('#modale');
    m.innerHTML = `<div class="boite">${html}</div>`;
    m.hidden = false;
    return m;
  }

  function fermerModale() {
    $('#modale').hidden = true;
    $('#modale').innerHTML = '';
  }

  function renderModale(s) {
    if (enIntro) return;
    if (s.phase === 'draftMonuments') return modaleDraft(s);
    if (s.phase === 'decouverte') return modaleDecouverte(s);
    if (s.phase === 'defausseAdverse' || s.phase === 'construireDefausse') return modaleChoixCarte(s);
    if (s.phase === 'choixPremier') return modalePremier(s);
    if (s.phase === 'fin') return finDePartie(s);
    if (s.phase === 'jeu' && selection) return modaleAction(s);
    fermerModale();
  }

  function vignetteMonument(d) {
    const url = Modeles.imageMonument(d);
    return url ? `<img class="vignette-monument" src="${url}" alt="">` : '';
  }

  function modaleDraft(s) {
    const m = ouvrirModale(`
      <h2>${s.joueurs[s.courant].nom} choisit un monument</h2>
      <p>Manche ${s.draft.pioche.length ? 1 : 2} sur 2 — le dernier monument de la manche revient
        à ${s.joueurs[Jeu.ORDRE_DRAFT[s.draft.pos + s.draft.offre.length - 1]].nom}.</p>
      <div class="choix-liste">${s.draft.offre.map((d, i) => `
        <button class="tuile" data-i="${i}">
          ${vignetteMonument(d)}<b>${d.nom}</b>${d.etapes.map((e) => etapeHTML(e)).join('')}
        </button>`).join('')}
      </div>`);
    m.querySelectorAll('.tuile').forEach((b) => b.addEventListener('click', () => {
      Jeu.choisirMonument(+b.dataset.i);
      render();
    }));
  }

  function modaleDecouverte(s) {
    const m = ouvrirModale(`
      <h2>${s.joueurs[s.courant].nom} choisit une découverte</h2>
      <div class="choix-liste">${s.decouvertesVisibles.map((d, i) => `
        <button class="tuile" data-i="${i}"><b>${d.nom}</b><span>${d.texte}</span></button>`).join('')}
      </div>`);
    m.querySelectorAll('.tuile').forEach((b) => b.addEventListener('click', () => {
      Jeu.choisirDecouverte(+b.dataset.i);
      render();
    }));
  }

  // Monument qui fait choisir une carte : à défausser chez l'adversaire, ou à construire depuis la défausse.
  function modaleChoixCarte(s) {
    const titre = s.phase === 'defausseAdverse'
      ? `${s.joueurs[s.courant].nom} choisit une carte de ${s.joueurs[1 - s.courant].nom} à défausser`
      : `${s.joueurs[s.courant].nom} construit gratuitement une carte de la défausse`;
    const m = ouvrirModale(`
      <h2>${titre}</h2>
      <div class="choix-liste">${Jeu.cartesAuChoix().map((c) => `
        <button class="tuile tuile-carte" data-uid="${c.uid}">
          <img class="vignette-carte" src="${Table3D.imageCarte(c)}" alt="${c.name}"><b>${c.name}</b>
        </button>`).join('')}
      </div>`);
    m.querySelectorAll('.tuile').forEach((b) => b.addEventListener('click', () => {
      Jeu.choisirCarte(b.dataset.uid);
      render();
    }));
  }

  function modalePremier(s) {
    const m = ouvrirModale(`
      <h2>Âge ${AGES[s.age + 1]}</h2>
      <p>${s.joueurs[s.choisisseur].nom} choisit qui commence.</p>
      <div class="boutons">${s.joueurs.map((j, i) => `<button data-i="${i}">${j.nom}</button>`).join('')}</div>`);
    m.querySelectorAll('button').forEach((b) => b.addEventListener('click', () => {
      Jeu.choisirPremier(+b.dataset.i);
      render();
    }));
  }

  // Fin de partie : l'animation de la victoire, puis le tableau des scores.
  function finDePartie(s) {
    if (finale === 'scores') return modaleFin(s);
    if (finale === 'animation') return;
    finale = 'animation';
    fermerModale();
    Table3D.figerBougies();
    if (debutPartie !== null && !debugUtilise) noterDuree(performance.now() - debutPartie);
    const ici = partie;
    const { type, gagnant } = s.fin;
    Victoire.jouer(type, gagnant === null ? null : s.joueurs[gagnant].nom).then(() => {
      if (ici !== partie) return;
      finale = 'scores';
      renderModale(Jeu.etat());
    });
  }

  // ---------- Durée d'une partie (chandelles) ----------

  // Sans partie mesurée, estimation : 60 tours (3 Âges × 20 cartes) d'environ 25 s, plus le choix des
  // monuments (~1 min 30) et les trois fins d'Âge (~30 s chacune) : environ 27 minutes.
  // Ensuite, moyenne des 10 dernières parties terminées sur ce navigateur.
  const DUREE_ESTIMEE = 27 * 60e3;
  const DUREE_MIN = 5 * 60e3; // en dessous, partie bâclée ou de test : ignorée
  const CLE_DUREES = 'durees-parties';

  function durees() {
    try {
      const l = JSON.parse(localStorage.getItem(CLE_DUREES) || '[]');
      return Array.isArray(l) ? l.filter((d) => Number.isFinite(d) && d >= DUREE_MIN) : [];
    } catch { return []; }
  }

  function dureeMoyenne() {
    const l = durees();
    return l.length ? l.reduce((a, b) => a + b, 0) / l.length : DUREE_ESTIMEE;
  }

  function noterDuree(ms) {
    if (ms < DUREE_MIN) return;
    try { localStorage.setItem(CLE_DUREES, JSON.stringify([...durees(), Math.round(ms)].slice(-10))); } catch { /* stockage indisponible */ }
  }

  function modaleFin(s) {
    const { type, gagnant, scores } = s.fin;
    const titre = gagnant === null ? 'Égalité !' : `${s.joueurs[gagnant].nom} l'emporte !`;
    const sous = { militaire: 'Suprématie militaire', savoir: 'Suprématie du Savoir', civile: 'Victoire aux points' }[type];
    const lignes = [
      ['Militaire', 'militaire'], ['Trésor', 'tresor'], ['Monuments', 'monuments'], ['Bâtiments', 'batiments'],
      ['Guildes', 'guildes'], ['Découvertes', 'decouvertes'], ['Total', 'total'],
    ].map(([l, k]) => `<tr><td>${l}</td><td>${scores[0][k]}</td><td>${scores[1][k]}</td></tr>`).join('');
    const m = ouvrirModale(`
      <h2>${titre}</h2><p>${sous}</p>
      <table class="scores"><tr><th></th><th>${s.joueurs[0].nom}</th><th>${s.joueurs[1].nom}</th></tr>${lignes}</table>
      <div class="boutons"><button data-rejouer>Rejouer</button></div>`);
    $('[data-rejouer]', m).addEventListener('click', nouvelle);
  }

  function libelleCout(c) {
    if (c.gratuit) return `${iconeGratuit()} (chaînage)`;
    if (!c.total) return iconeGratuit();
    const detail = c.commerce ? ` dont ${c.commerce} d'achat à l'adversaire` : '';
    return `${c.total} pièce(s)${detail}`;
  }

  const libelleImpossible = (c) => c.introuvable
    ? "Ressources introuvables chez l'adversaire"
    : `Trop cher (${c.total} pièces)`;

  function modaleAction(s) {
    const { r, k } = selection;
    const carte = s.pyramide[r][k].carte;
    const ji = s.courant;
    const j = s.joueurs[ji];
    const cc = Jeu.calculerCout(ji, carte.cout, carte);
    const options = [
      `<button data-action="construire" ${cc.possible ? '' : 'disabled'}>
        <b>Construire</b><span>${cc.possible ? libelleCout(cc) : libelleImpossible(cc)}</span></button>`,
      `<button data-action="vendre"><b>Vendre</b><span>+${Jeu.prixVente(ji)} pièces</span></button>`,
    ];
    j.monuments.forEach((m, mi) => {
      const e = m.def.etapes[m.construites];
      if (!e) return;
      const c = Jeu.calculerCout(ji, e.cout);
      options.push(`<button data-action="monument" data-mi="${mi}" ${c.possible ? '' : 'disabled'}>
        <b>Bâtir ${m.def.nom}</b>
        <span>${c.possible ? libelleCout(c) : libelleImpossible(c)} → ${gainImmHTML(e.gain)}</span></button>`);
    });
    const m = ouvrirModale(`
      <div class="action">
        <div class="action-carte">${carteRendu(carte)}</div>
        <div class="action-options">
          ${options.join('')}
          <button class="annuler" data-annuler>Annuler</button>
        </div>
      </div>`);
    const vivant = $('.modele-vivant', m);
    if (vivant) Modeles.animer(vivant, carte);
    deployerCout(m, carte);
    m.querySelectorAll('[data-action]').forEach((b) => b.addEventListener('click', () => executer(b.dataset.action, +b.dataset.mi)));
    $('[data-annuler]', m).addEventListener('click', () => { selection = null; fermerModale(); });
  }

  function executer(action, mi) {
    const s = Jeu.etat();
    const { r, k } = selection;
    const ji = s.courant;
    const carte = s.pyramide[r][k].carte;
    fermerModale();
    selection = null;
    // La table 3D anime elle-même le trajet de la carte ; une carte vendue file vers les pièces du vendeur.
    if (action === 'vendre') Table3D.vente(carte.uid, ji);
    Jeu.jouer(r, k, action, mi);
    render();
  }

  // ---------- Animations ----------

  function flotter(cible, delta) {
    if (!cible) return;
    const r = cible.getBoundingClientRect();
    const f = elem(`<span class="flottant ${delta > 0 ? 'plus' : 'moins'}">${delta > 0 ? '+' : ''}${delta}</span>`);
    Object.assign(f.style, { left: `${r.left + r.width / 2}px`, top: `${r.top}px` });
    document.body.append(f);
    f.animate([
      { transform: 'translate(-50%, 0)', opacity: 1 },
      { transform: 'translate(-50%, -36px)', opacity: 0 },
    ], { duration: 1100, easing: 'ease-out' }).finished.then(() => f.remove());
  }

  // ---------- Debug ----------

  // Joue automatiquement une décision : la carte accessible est construite si possible, sinon vendue.
  function decisionAuto() {
    const s = Jeu.etat();
    if (s.phase === 'draftMonuments') return Jeu.choisirMonument(0);
    if (s.phase === 'decouverte') return Jeu.choisirDecouverte(0);
    if (s.phase === 'defausseAdverse' || s.phase === 'construireDefausse') return Jeu.choisirCarte(Jeu.cartesAuChoix()[0].uid);
    if (s.phase === 'choixPremier') return Jeu.choisirPremier(s.choisisseur);
    if (s.phase !== 'jeu') return false;
    const acc = [];
    s.pyramide.forEach((rangee, r) => rangee.forEach((e, k) => { if (Jeu.estAccessible(r, k)) acc.push([r, k]); }));
    const [r, k] = acc[Math.floor(Math.random() * acc.length)];
    const carte = s.pyramide[r][k].carte;
    if (Jeu.calculerCout(s.courant, carte.cout, carte).possible) return Jeu.jouer(r, k, 'construire');
    Table3D.vente(carte.uid, s.courant);
    return Jeu.jouer(r, k, 'vendre');
  }

  function debug(action, montant, type) {
    const s = Jeu.etat();
    selection = null;
    debugUtilise = true;
    if (action === 'victoire') {
      // « Fin de partie » : décompte des points, le gagnant est celui qui en a le plus.
      if (Jeu.forcerVictoire(type, type === 'civile' ? null : s.courant)) render();
      return;
    }
    if (action === 'or' || action === 'fixerOr') {
      const j = s.joueurs[s.courant];
      const vise = action === 'or' ? j.or + montant : Math.floor(Number($('#debug-or').value) || 0);
      const delta = Math.max(0, vise) - j.or;
      if (!delta) return;
      j.or += delta;
      s.evenements.push({ type: 'or', joueur: s.courant, delta });
      render();
      return;
    }
    const age = s.age;
    let n = action === 'tour' ? 1 : action === 'tours5' ? 5 : Infinity;
    let garde = 0;
    while (n > 0 && Jeu.etat().phase !== 'fin' && garde++ < 300) {
      const avant = Jeu.etat().phase;
      decisionAuto();
      if (avant === 'jeu') n--;
      // « Âge suivant » s'arrête dès que le nouvel Âge commence.
      if (action === 'age' && Jeu.etat().age !== age) break;
    }
    // Pas de pluie de « +2 / -3 » après des tours passés en accéléré.
    Jeu.etat().evenements = Jeu.etat().evenements.filter((e) => e.type !== 'or');
    render();
  }

  // ---------- Début de partie ----------

  // 1. le livre des noms ; 2. le plateau nu ; 3. les plaques des noms ; 4. les tapis qui se déroulent ;
  // 5. cartes, piste et pièces qui tombent en cascade ; 6. l'annonce du premier joueur. Le jeu s'ouvre ensuite.
  async function nouvelle() {
    selection = null;
    partie++;
    finale = null;
    debutPartie = null;
    debugUtilise = false;
    Victoire.arreter();
    enIntro = true;
    document.body.classList.add('intro');
    fermerModale();
    Table3D.introPreparer();
    const noms = await livreDesNoms();
    const s = Jeu.nouvellePartie(noms);
    s.evenements.length = 0;
    // Le panneau de test n'existe que pour la partie « tic » contre « tac ».
    const testeurs = noms[0].toLowerCase() === 'tic' && noms[1].toLowerCase() === 'tac';
    $('#btn-debug').hidden = !testeurs;
    if (!testeurs) $('#debug').hidden = true;
    renderStatut(s);
    renderJournal(s);
    await Table3D.introPlateau();
    await Table3D.introBandeaux(noms);
    await Table3D.introTapis();
    await Table3D.introDetails(s);
    await annoncer(s.joueurs[s.courant].nom);
    enIntro = false;
    document.body.classList.remove('intro');
    // Les chandelles fondent pendant la partie : en 1,2 fois sa durée moyenne, elles sont consumées.
    debutPartie = performance.now();
    Table3D.allumerBougies(dureeMoyenne() * 1.2);
    Table3D.verrouiller(false);
    montrerVue('globale');
    render();
  }

  // Un livre s'ouvre : page de gauche pour le joueur 1, page de droite pour le joueur 2.
  // Le curseur reste dans la case du joueur qui écrit ; Entrée ou la coche valide son nom.
  function livreDesNoms() {
    const champ = (i) => `
      <div class="page-contenu">
        <h2>Joueur ${i + 1} :</h2>
        <div class="case-nom">
          <input data-i="${i}" type="text" maxlength="16" spellcheck="false" autocomplete="off" aria-label="Nom du joueur ${i + 1}" ${i ? 'disabled' : ''}>
          <button class="coche" data-i="${i}" type="button" title="Valider" aria-label="Valider le nom du joueur ${i + 1}" ${i ? 'disabled' : ''}>✓</button>
        </div>
        <p class="consigne">Écris ton nom, puis Entrée</p>
      </div>`;
    const livre = elem(`
      <div id="livre">
        <div class="livre-corps">
          <div class="page page-droite">${champ(1)}</div>
          <div class="volet">
            <div class="face couverture"><div class="titre-couverture"><span>Cités</span><span>rivales</span></div></div>
            <div class="face page page-gauche">${champ(0)}</div>
          </div>
        </div>
      </div>`);
    document.body.append(livre);
    const corps = $('.livre-corps', livre);
    const volet = $('.volet', livre);
    const champs = [0, 1].map((i) => $(`input[data-i="${i}"]`, livre));
    const coches = [0, 1].map((i) => $(`.coche[data-i="${i}"]`, livre));
    const noms = [];
    let actif = -1;

    // Le curseur ne quitte pas la case du joueur qui écrit.
    livre.addEventListener('mousedown', (e) => { if (e.target !== champs[actif]) e.preventDefault(); });
    champs.forEach((c) => c.addEventListener('blur', () => {
      if (champs.indexOf(c) === actif) setTimeout(() => { if (champs.indexOf(c) === actif) c.focus(); });
    }));

    const demi = () => corps.offsetWidth / 4; // ferme, le livre est recentré sur sa couverture
    const ferme = (extra = '') => `translateX(${-demi()}px) ${extra}`;

    return new Promise((fini) => {
      const activer = (i) => {
        actif = i;
        champs[i].disabled = false;
        coches[i].disabled = false;
        champs[i].closest('.page').classList.add('active');
        champs[i].focus();
      };
      const valider = async (i) => {
        if (i !== actif) return;
        const nom = champs[i].value.replace(/[<>&"]/g, '').trim();
        if (!nom) {
          champs[i].closest('.case-nom').animate([
            { transform: 'translateX(0)' }, { transform: 'translateX(-8px)' }, { transform: 'translateX(7px)' },
            { transform: 'translateX(-4px)' }, { transform: 'translateX(0)' },
          ], { duration: 350 });
          return;
        }
        noms[i] = nom;
        champs[i].value = nom;
        champs[i].readOnly = true;
        champs[i].closest('.page').classList.remove('active');
        champs[i].closest('.page').classList.add('signee');
        coches[i].disabled = true;
        Sons.jouer('ecrire');
        actif = -1;
        champs[i].blur();
        if (i === 0) return activer(1);
        // Les deux noms sont écrits : le livre se referme puis s'envole hors du champ.
        await attendre(650);
        const temps = { duration: 1100, easing: 'cubic-bezier(.5, 0, .25, 1)', fill: 'forwards' };
        Sons.jouer('livreFerme', 1060);   // la couverture claque en se rabattant
        volet.animate([{ transform: 'rotateY(-180deg)' }, { transform: 'rotateY(0deg)' }], temps);
        await corps.animate([{ transform: 'translateX(0)' }, { transform: ferme() }], temps).finished;
        await attendre(250);
        livre.animate([{ backgroundColor: 'rgba(8, 6, 4, .55)' }, { backgroundColor: 'rgba(8, 6, 4, 0)' }],
          { duration: 900, easing: 'ease-in', fill: 'forwards' });
        await corps.animate([
          { transform: ferme() },
          { transform: ferme('translateY(20px) rotateX(8deg) scale(.98)'), offset: 0.2 },
          { transform: ferme('translateY(-130vh) rotateX(40deg) rotateZ(-14deg) scale(.55)') },
        ], { duration: 950, easing: 'cubic-bezier(.55, 0, .7, .4)', fill: 'forwards' }).finished;
        livre.remove();
        fini(noms);
      };
      champs.forEach((c, i) => c.addEventListener('keydown', (e) => {
        if (e.key === 'Enter') { e.preventDefault(); valider(i); }
      }));
      coches.forEach((b, i) => b.addEventListener('click', () => valider(i)));

      // Le livre arrive ferme, puis la couverture s'ouvre.
      volet.style.transform = 'rotateY(0deg)';
      corps.style.transform = ferme();
      corps.animate([
        { transform: ferme('translateY(60px) scale(.8)'), opacity: 0 },
        { transform: ferme(), opacity: 1 },
      ], { duration: 650, easing: 'cubic-bezier(.2, .8, .3, 1)' }).finished
        .then(() => attendre(250))
        .then(() => {
          const temps = { duration: 1200, easing: 'cubic-bezier(.45, 0, .2, 1)', fill: 'forwards' };
          Sons.jouer('livreOuvre', 450);    // le froissement tombe quand la couverture passe à la verticale
          volet.animate([{ transform: 'rotateY(0deg)' }, { transform: 'rotateY(-180deg)' }], temps);
          return corps.animate([{ transform: ferme() }, { transform: 'translateX(0)' }], temps).finished;
        })
        .then(() => {
          volet.style.transform = 'rotateY(-180deg)';
          corps.style.transform = 'none';
          volet.getAnimations().forEach((a) => a.cancel());
          corps.getAnimations().forEach((a) => a.cancel());
          activer(0);
        });
    });
  }

  const attendre = (ms) => new Promise((r) => setTimeout(r, ms));

  // « <nom> COMMENCE » en grand au milieu de l'écran.
  async function annoncer(nom) {
    const a = elem('<div class="annonce"><span class="annonce-nom"></span><span class="annonce-mot">commence</span></div>');
    $('.annonce-nom', a).textContent = nom;
    document.body.append(a);
    await a.animate([
      { opacity: 0, transform: 'translate(-50%, -50%) scale(.6)', filter: 'blur(8px)' },
      { opacity: 1, transform: 'translate(-50%, -50%) scale(1.06)', filter: 'blur(0)', offset: 0.6 },
      { opacity: 1, transform: 'translate(-50%, -50%) scale(1)', filter: 'blur(0)' },
    ], { duration: 650, easing: 'cubic-bezier(.2, .8, .3, 1)', fill: 'forwards' }).finished;
    await attendre(1300);
    await a.animate([
      { opacity: 1, transform: 'translate(-50%, -50%) scale(1)' },
      { opacity: 0, transform: 'translate(-50%, -60%) scale(1.08)' },
    ], { duration: 500, easing: 'ease-in', fill: 'forwards' }).finished;
    a.remove();
  }

  // ---------- Bibliothèque ----------

  // Quatre livres posés sur la cheminée (Âges I, II, III et X : guildes, monuments, découvertes).
  // Le livre voisin s'ouvre depuis les côtés de l'écran ; Retour (ou Échap) range le livre, puis revient à la table.
  const Biblio = Table3D.biblio;
  const LIVRES = Biblio.LIVRES;

  function boutonLivre(b, l) {
    b.hidden = !l;
    if (!l) return;
    b.dataset.livre = l.id;
    b.title = `Ouvrir le livre ${l.titre}`;
    b.innerHTML = `<span class="chiffre chiffre-${l.id}">${l.id}</span><small>${l.titre}</small>`;
  }

  function majBiblio(e) {
    document.body.classList.toggle('biblio', e.actif);
    $('#btn-bibliotheque').setAttribute('aria-pressed', String(e.actif));
    $('#biblio-ui').hidden = !e.actif || e.retour;
    const i = LIVRES.findIndex((l) => l.id === e.ouvert);
    boutonLivre($('#biblio-prec'), i > 0 ? LIVRES[i - 1] : null);
    boutonLivre($('#biblio-suiv'), i >= 0 && i < LIVRES.length - 1 ? LIVRES[i + 1] : null);
    $('#biblio-retour').title = e.ouvert ? 'Ranger le livre (Échap)' : 'Revenir à la table (Échap)';
    $('#biblio-aide').hidden = !!e.ouvert;
    $('#biblio-pages').hidden = !e.ouvert || !e.pret;
    $('#biblio-num').textContent = `${e.planche + 1} / ${e.planches}`;
    const [prec, suiv] = $('#biblio-pages').querySelectorAll('button');
    prec.disabled = e.planche <= 0;
    suiv.disabled = e.planche >= e.planches - 1;
  }
  Biblio.surChangement(majBiblio);

  $('#btn-bibliotheque').addEventListener('click', () => {
    if (Biblio.etat().actif) return Biblio.quitter();
    selection = null;
    fermerModale();
    Biblio.entrer();
  });
  $('#biblio-retour').addEventListener('click', () => Biblio.retour());
  ['#biblio-prec', '#biblio-suiv'].forEach((s) => $(s).addEventListener('click', (e) => Biblio.ouvrir(e.currentTarget.dataset.livre)));
  $('#biblio-pages').querySelectorAll('button').forEach((b) => b.addEventListener('click', () => Biblio.tourner(Number(b.dataset.sens))));

  $('#btn-regles').addEventListener('click', () => $('#regles').showModal());
  const majBoutonSon = () => {
    const b = $('#btn-son');
    b.textContent = Sons.estMuet() ? 'Son : non' : 'Son : oui';
    b.setAttribute('aria-pressed', String(Sons.estMuet()));
  };
  majBoutonSon();
  $('#btn-son').addEventListener('click', () => { Sons.basculer(); majBoutonSon(); });
  $('#btn-debug').addEventListener('click', () => { $('#debug').hidden = !$('#debug').hidden; });
  document.querySelectorAll('[data-debug]').forEach((b) => b.addEventListener('click', () => debug(b.dataset.debug, Number(b.dataset.n), b.dataset.type)));
  $('#debug-or').addEventListener('keydown', (e) => { if (e.key === 'Enter') debug('fixerOr'); });
  $('#btn-journal').addEventListener('click', () => document.body.classList.toggle('journal-ouvert'));
  // Petite flèche au bord du journal : le replie (le plateau prend toute la largeur) ou le rouvre. Retenu d'une visite à l'autre.
  const fleche = $('#journal-fleche');
  const replierJournal = (ferme) => {
    document.body.classList.toggle('journal-ferme', ferme);
    fleche.textContent = ferme ? '‹' : '›';
    fleche.title = ferme ? 'Afficher le journal' : 'Masquer le journal';
    fleche.setAttribute('aria-expanded', String(!ferme));
    try { localStorage.setItem('journal-ferme', ferme ? '1' : '0'); } catch { /* stockage indisponible */ }
  };
  let journalFerme = false;
  try { journalFerme = localStorage.getItem('journal-ferme') === '1'; } catch { /* stockage indisponible */ }
  replierJournal(journalFerme);
  fleche.addEventListener('click', () => replierJournal(!document.body.classList.contains('journal-ferme')));
  $('#btn-nouvelle').addEventListener('click', () => {
    if (confirm('Abandonner la partie en cours ?')) nouvelle();
  });
  document.addEventListener('keydown', (e) => {
    if (enIntro) return;
    if (Biblio.etat().actif) {
      if (document.querySelector('dialog[open]')) return;
      if (e.key === 'Escape' && !e.repeat) Biblio.retour();
      const sens = { ArrowLeft: -1, ArrowRight: 1 }[e.key];
      if (sens) { e.preventDefault(); Biblio.tourner(sens); }
      return;
    }
    if (e.key === 'Escape' && selection) { selection = null; fermerModale(); }
    // A / E (clavier AZERTY) : vue précédente / suivante.
    if (e.ctrlKey || e.metaKey || e.altKey || e.repeat || e.target.closest('input, textarea, select')) return;
    const sens = { a: -1, e: 1 }[e.key.toLowerCase()];
    if (sens) montrerVue(Table3D.vueSuivante(sens));
  });

  // ---------- Points de vue ----------

  function montrerVue(id) {
    document.querySelectorAll('#vues button').forEach((b) => b.classList.toggle('active', b.dataset.vue === id));
  }

  function brancherVues() {
    const barre = document.createElement('nav');
    barre.id = 'vues';
    barre.setAttribute('aria-label', 'Points de vue');
    Table3D.VUES.forEach(({ id, nom }) => {
      const b = document.createElement('button');
      b.dataset.vue = id;
      b.title = `${nom} (A / E pour passer d'une vue à l'autre)`;
      b.innerHTML = ICONES_VUE[id];
      b.addEventListener('click', () => montrerVue(Table3D.vue(id)));
      barre.append(b);
    });
    $('#scene').append(barre);
    montrerVue('globale');
  }

  // Pictogrammes du plateau vu de dessus : la zone mise en avant est pleine.
  const plateau = (zone) => `<svg viewBox="0 0 20 24" aria-hidden="true">
    <rect x="1.5" y="1.5" width="17" height="21" rx="2" fill="none" stroke="currentColor" stroke-width="1.5"/>
    ${zone}</svg>`;
  const ICONES_VUE = {
    joueur: plateau('<rect x="4" y="16" width="12" height="4" rx="1" fill="currentColor"/>'),
    centre: plateau('<rect x="5" y="9" width="10" height="6" rx="1" fill="currentColor"/>'),
    adversaire: plateau('<rect x="4" y="4" width="12" height="4" rx="1" fill="currentColor"/>'),
    globale: plateau('<rect x="4" y="4" width="12" height="16" rx="1" fill="currentColor" opacity=".55"/>'),
  };

  // Ce qui s'affiche « au centre » (livre, annonce, fenêtres de choix) se centre sur la zone de jeu,
  // c'est-à-dire le plateau, et non sur toute la fenêtre : le journal occupe la droite de l'écran.
  function cadrerJeu() {
    const r = $('#scene').getBoundingClientRect();
    const st = document.documentElement.style;
    st.setProperty('--jeu-g', `${r.left}px`);
    st.setProperty('--jeu-d', `${innerWidth - r.right}px`);
    st.setProperty('--jeu-h', `${r.top}px`);
    st.setProperty('--jeu-b', `${innerHeight - r.bottom}px`);
    st.setProperty('--jeu-l', `${r.width}px`);
    st.setProperty('--jeu-cx', `${r.left + r.width / 2}px`);
    st.setProperty('--jeu-cy', `${r.top + r.height / 2}px`);
  }
  cadrerJeu();
  new ResizeObserver(cadrerJeu).observe($('#scene'));
  addEventListener('resize', cadrerJeu);

  // Les icônes de ressource sont prêtes avant de dessiner la moindre carte.
  Icones.charger().catch(() => {}).then(() => {
    Table3D.init($('#scene'), {
      onClic: (r, k) => {
        if (enIntro || Jeu.etat().phase !== 'jeu') return;
        selection = { r, k };
        renderModale(Jeu.etat());
      },
    });
    brancherVues();
    nouvelle();
  });
})();
