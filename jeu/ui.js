// Interface : rendu du plateau, interactions et animations légères.
(() => {
  const $ = (sel, el = document) => el.querySelector(sel);
  const elem = (html) => {
    const t = document.createElement('template');
    t.innerHTML = html.trim();
    return t.content.firstElementChild;
  };
  const AGES = ['', 'I', 'II', 'III'];
  const MOBILE = !!window.MOBILE; // téléphone : interface tactile et compacte (voir index.html)

  let selection = null; // { r, k } : carte du marché choisie
  let manche = null;      // choix des monuments : la manche affichée (s.draft.manche)
  let pauseManche = null; // minuteur : la manche terminée reste affichée
  let mancheAffichee = null; // manche dont la fenêtre est ouverte (mise à jour sur place)
  let vue = null; // joueur assis côté caméra
  let enIntro = false; // animation de début de partie : aucune interaction avec le jeu
  let partie = 0; // numéro de la partie en cours : une animation d'une partie abandonnée ne touche pas à la suivante
  let finale = null; // fin de partie : null, puis 'animation' (victoire.js), puis 'scores'
  let debutPartie = null; // instant où le premier tour s'ouvre
  let debugUtilise = false; // tours joués en accéléré : la durée de la partie n'est pas représentative
  let recues = []; // en ligne : actions de l'adversaire arrivées pendant l'animation de début, jouées ensuite
  let deconnexion = null; // en ligne : nom de l'adversaire parti
  let couleursPartie = ['bleu', 'rouge']; // couleur choisie par chaque joueur dans le livre des noms
  let sauvegarde = null; // partie sur ce PC : { noms, couleurs, graine, coups, ecoule } (voir Sauvegarde)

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
  const iconeLien = (cible) => `<img class="lien-icone" src="${Liens.image(cible)}" alt="" title="${Liens.titre(cible)}">`;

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
    const hauteur = MOBILE ? 44 : 60;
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
    majCurseurs(s);
    // Le joueur qui doit agir est assis côté caméra : la caméra fait le tour du plateau quand il change.
    // En ligne, chacun reste assis de son côté.
    vue = Reseau.enLigne() ? Reseau.moi() : s.phase === 'fin' ? (vue ?? 0) : acteur(s);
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
      jeu: () => (Reseau.enLigne() && aMoi(s) ? '<b>À toi de jouer</b>' : `Au tour de <b>${s.joueurs[s.courant].nom}</b>`),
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
    // Liens en main : chacun disparaît dès que la carte qu'il libère est construite.
    const liens = Liens.enAttente(j).map(iconeLien).join('');

    hud.innerHTML = `
      <h2>${j.nom}</h2>
      <span class="or" data-or title="Pièces">${piece(j.or)}</span>
      <span class="bouclier" title="Boucliers">${icone('guerre', 'Boucliers', '⚔')} ${j.boucliers}</span>
      <span class="pv" title="Points estimés">${pv(Jeu.score(ji).total)}</span>
      <span class="hud-groupe"><span class="label">Production</span>${fixe}${choix}${fixe || choix ? '' : '<span class="vide">aucune</span>'}</span>
      ${liens ? `<span class="hud-groupe"><span class="label">Liens</span>${liens}</span>` : ''}
      <span class="hud-groupe"><span class="label">Achat</span>${prix}</span>
      <span class="hud-groupe"><span class="label">Science</span>${sciences}${decs}</span>`;
  }

  function renderJournal(s) {
    $('#journal').innerHTML = '<h3>Journal</h3>' + s.journal.slice(0, 60)
      .map((l) => `<p${l.genre ? ` class="jn-special jn-${l.genre}"` : ''}>${l.msg}</p>`).join('');
  }

  // ---------- Fenêtres de choix ----------

  function ouvrirModale(html) {
    mancheAffichee = null;
    const m = $('#modale');
    m.innerHTML = `<div class="boite">${html}</div>`;
    m.hidden = false;
    return m;
  }

  function fermerModale() {
    mancheAffichee = null;
    $('#modale').hidden = true;
    $('#modale').innerHTML = '';
  }

  function renderModale(s) {
    if (deconnexion) return modaleDeconnexion();
    if (enIntro) return;
    if (finDeManche(s)) return;
    const choix = {
      draftMonuments: modaleDraft, decouverte: modaleDecouverte, choixPremier: modalePremier,
      defausseAdverse: modaleChoixCarte, construireDefausse: modaleChoixCarte,
    }[s.phase];
    if (choix) {
      choix(s);
      // En ligne, le choix de l'adversaire s'affiche aussi, mais on ne peut que regarder.
      if (!aMoi(s)) {
        $('#modale').querySelectorAll('button').forEach((b) => { b.disabled = true; });
        $('#modale .boite').append(elem(`<p class="attente">En attente de ${s.joueurs[acteur(s)].nom}…</p>`));
      }
      return;
    }
    if (s.phase === 'fin') return finDePartie(s);
    if (s.phase === 'jeu' && selection) return modaleAction(s);
    fermerModale();
  }

  function vignetteMonument(d) {
    const url = Modeles.imageMonument(d);
    return url ? `<img class="vignette-monument" src="${url}" alt="">` : '';
  }

  // Choix des monuments, par manches de 4 : les 4 monuments sortis restent à leur place pendant toute la manche,
  // ceux déjà pris grisés sous le nom de qui les a. Quand le dernier part d'office, la manche reste un moment
  // à l'écran, complète, pour que chacun voie qui reçoit quoi ; puis les 4 suivants apparaissent.
  const PAUSE_MANCHE = 3000;
  const memeMonument = (a) => (b) => a.nom === b.nom;
  const proprio = (s, d) => s.joueurs.findIndex((j) => j.monuments.some((m) => memeMonument(d)(m.def)));

  function modaleDraft(s) {
    manche = s.draft.manche;
    modaleManche(s, manche, false);
  }

  // La manche affichée vient de se terminer (le dernier monument est parti d'office) : elle reste un moment
  // à l'écran avant la suite. Rend vrai tant qu'elle occupe la fenêtre.
  function finDeManche(s) {
    if (pauseManche) return true;
    if (!manche) return false;
    if (s.phase === 'draftMonuments' && s.draft.manche === manche) return false;
    const finie = manche;
    manche = null;
    modaleManche(s, finie, true);
    pauseManche = setTimeout(() => {
      pauseManche = null;
      renderModale(Jeu.etat());
    }, PAUSE_MANCHE);
    return true;
  }

  function modaleManche(s, defs, finie) {
    const pos = Math.min(s.draft.pos, Jeu.ORDRE_DRAFT.length);
    let titre, texte;
    if (finie) {
      const dernier = s.joueurs[Jeu.ORDRE_DRAFT[pos - 1]];
      titre = 'Monuments répartis';
      texte = `<b>${dernier.nom}</b> reçoit ${dernier.monuments[dernier.monuments.length - 1].def.nom}, le dernier monument de la manche.`;
    } else {
      titre = `${s.joueurs[s.courant].nom} choisit un monument`;
      texte = `Manche ${s.draft.pioche.length ? 1 : 2} sur 2 — le dernier monument de la manche revient
        à ${s.joueurs[Jeu.ORDRE_DRAFT[s.draft.pos + s.draft.offre.length - 1]].nom}.`;
    }
    // La fenêtre de cette manche est déjà ouverte : elle reste en place, seuls le titre et les monuments pris changent.
    let boite = $('#modale:not([hidden]) .boite');
    if (!boite || mancheAffichee !== defs) {
      ouvrirModale(`
        <h2></h2>
        <p></p>
        <div class="choix-liste">${defs.map((d) => `
          <div class="emplacement">
            <button class="tuile" data-monument="${d.id}">
              ${vignetteMonument(d)}<b>${d.nom}</b>${d.etapes.map((e) => etapeHTML(e)).join('')}
            </button>
          </div>`).join('')}
        </div>`);
      boite = $('#modale .boite');
      boite.classList.add('draft-monuments');   // le casque la remplace par sa version en 3D (vr3d.js)
      mancheAffichee = defs;
      boite.querySelectorAll('.tuile').forEach((b) => b.addEventListener('click', () => {
        if (!b.classList.contains('pris')) agir('choisirMonument', +b.dataset.i);
      }));
    }
    $('h2', boite).textContent = titre;
    $('p', boite).innerHTML = texte;
    boite.querySelectorAll('p.attente').forEach((p) => p.remove());
    boite.querySelectorAll('.emplacement').forEach((e, k) => {
      const d = defs[k];
      const ji = proprio(s, d);
      const b = $('.tuile', e);
      b.dataset.i = s.draft.offre.findIndex(memeMonument(d));
      b.classList.toggle('pris', ji >= 0);
      b.disabled = ji >= 0 || finie;
      if (ji >= 0 && !$('.proprio', e)) {
        e.prepend(elem(`<span class="proprio" style="--c: ${couleurJoueur(couleursPartie[ji])?.vive || 'var(--accent)'}">${s.joueurs[ji].nom}</span>`));
      }
    });
  }

  function modaleDecouverte(s) {
    const m = ouvrirModale(`
      <h2>${s.joueurs[s.courant].nom} choisit une découverte</h2>
      <div class="choix-liste">${s.decouvertesVisibles.map((d, i) => `
        <button class="tuile" data-i="${i}"><b>${d.nom}</b><span>${d.texte}</span></button>`).join('')}
      </div>`);
    m.querySelectorAll('.tuile').forEach((b) => b.addEventListener('click', () => agir('choisirDecouverte', +b.dataset.i)));
  }

  // Monument qui fait choisir une carte : à défausser chez l'adversaire, ou à construire depuis la défausse.
  function modaleChoixCarte(s) {
    const titre = s.phase === 'defausseAdverse'
      ? `${s.joueurs[s.courant].nom} choisit une carte de ${s.joueurs[1 - s.courant].nom} à défausser`
      : `${s.joueurs[s.courant].nom} construit gratuitement une carte de la défausse`;
    const m = ouvrirModale(`
      <h2>${titre}</h2>
      <div class="choix-liste cartes">${Jeu.cartesAuChoix().map((c) => `
        <button class="tuile tuile-carte" data-uid="${c.uid}">
          <img class="vignette-carte" src="${Table3D.imageCarte(c)}" alt="${c.name}"><b>${c.name}</b>
        </button>`).join('')}
      </div>`);
    m.querySelectorAll('.tuile').forEach((b) => b.addEventListener('click', () => agir('choisirCarte', b.dataset.uid)));
  }

  function modalePremier(s) {
    const m = ouvrirModale(`
      <h2>Âge ${AGES[s.age + 1]}</h2>
      <p>${s.joueurs[s.choisisseur].nom} choisit qui commence.</p>
      <div class="boutons">${s.joueurs.map((j, i) => `<button data-i="${i}">${j.nom}</button>`).join('')}</div>`);
    m.querySelectorAll('button').forEach((b) => b.addEventListener('click', () => agir('choisirPremier', +b.dataset.i)));
  }

  // Fin de partie : l'animation de la victoire, puis le tableau des scores.
  function finDePartie(s) {
    if (finale === 'scores') return modaleFin(s);
    if (finale === 'animation') return;
    finale = 'animation';
    fermerModale();
    Table3D.figerBougies();
    if (debutPartie !== null && !debugUtilise) {
      noterDuree(performance.now() - debutPartie);
      Stats.noter(s, performance.now() - debutPartie);
    }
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

  // ---------- Statistiques (sur ce navigateur) ----------
  // Chaque partie terminée (hors outils de test) : date, joueurs, gagnant, façon de gagner, points, durée.
  const Stats = (() => {
    const CLE = 'statistiques';
    const MAX = 200;
    const lire = () => {
      try {
        const l = JSON.parse(localStorage.getItem(CLE) || '[]');
        return Array.isArray(l) ? l.filter((p) => p && Array.isArray(p.noms)) : [];
      } catch { return []; }
    };
    const TYPES = { militaire: 'Militaire', savoir: 'Savoir', civile: 'Points' };
    const duree = (ms) => `${Math.round(ms / 60e3)} min`;
    const echapper = (v) => nettoyerNom(String(v ?? ''));

    function noter(s, ms) {
      const { type, gagnant, scores } = s.fin;
      const partie = {
        date: Date.now(), noms: s.joueurs.map((j) => j.nom), gagnant, type,
        points: scores.map((x) => x.total), duree: Math.round(ms), enLigne: Reseau.enLigne(),
      };
      try { localStorage.setItem(CLE, JSON.stringify([...lire(), partie].slice(-MAX))); } catch { /* stockage indisponible */ }
    }

    function afficher() {
      const l = lire();
      const zone = $('#stats-contenu');
      if (!l.length) {
        zone.innerHTML = "<p class=\"vide\">Aucune partie terminée pour l'instant.</p>";
        return;
      }
      const parType = (t) => l.filter((p) => p.type === t).length;
      const moyenne = l.reduce((n, p) => n + (p.duree || 0), 0) / l.length;
      // Victoires par nom de joueur (les mêmes noms d'une partie à l'autre).
      const joueurs = new Map();
      l.forEach((p) => p.noms.forEach((n, i) => {
        const nom = echapper(n);
        const j = joueurs.get(nom) || { parties: 0, victoires: 0 };
        j.parties++;
        if (p.gagnant === i) j.victoires++;
        joueurs.set(nom, j);
      }));
      const classement = [...joueurs].sort((a, b) => b[1].victoires - a[1].victoires || b[1].parties - a[1].parties).slice(0, 8)
        .map(([nom, j]) => `<tr><td>${nom}</td><td>${j.victoires} / ${j.parties}</td><td>${Math.round((100 * j.victoires) / j.parties)} %</td></tr>`).join('');
      const recentes = l.slice(-10).reverse().map((p) => {
        const g = p.gagnant === null || p.gagnant === undefined ? 'Égalité' : echapper(p.noms[p.gagnant]);
        return `<tr><td>${new Date(p.date).toLocaleDateString('fr-FR')}</td><td>${echapper(p.noms[0])} – ${echapper(p.noms[1])}</td>
          <td>${g}</td><td>${TYPES[p.type] || ''}</td><td>${(p.points || []).join(' – ')}</td></tr>`;
      }).join('');
      zone.innerHTML = `
        <div class="stats-chiffres">
          <div><b>${l.length}</b>parties</div>
          <div><b>${duree(moyenne)}</b>en moyenne</div>
          <div><b>${parType('civile')}</b>aux points</div>
          <div><b>${parType('militaire')}</b>militaires</div>
          <div><b>${parType('savoir')}</b>par le Savoir</div>
        </div>
        <h3>Joueurs</h3>
        <table class="scores"><tr><th>Nom</th><th>Victoires</th><th></th></tr>${classement}</table>
        <h3>Dernières parties</h3>
        <table class="scores"><tr><th>Date</th><th>Joueurs</th><th>Gagnant</th><th>Victoire</th><th>Points</th></tr>${recentes}</table>`;
    }
    return { noter, afficher };
  })();

  function modaleFin(s) {
    const { type, gagnant, scores } = s.fin;
    const titre = gagnant === null ? 'Égalité !' : `${s.joueurs[gagnant].nom} l'emporte !`;
    const sous = { militaire: 'Suprématie militaire', savoir: 'Suprématie du Savoir', civile: 'Victoire aux points' }[type];
    // Les lignes apparaissent l'une après l'autre ; dans chacune, le meilleur des deux ressort.
    // À égalité de points, la ligne des PV bleus (le départage) s'ajoute avant le total.
    const rubriques = [
      ['Militaire', 'militaire'], ['Trésor', 'tresor'], ['Monuments', 'monuments'], ['Bâtiments', 'batiments'],
      ['Guildes', 'guildes'], ['Découvertes', 'decouvertes'],
    ];
    if (type === 'civile' && scores[0].total === scores[1].total) rubriques.push(['Départage : PV bleus', 'bleus']);
    rubriques.push(['Total', 'total']);
    const lignes = rubriques.map(([l, k], i) => {
      const [a, b] = [scores[0][k], scores[1][k]];
      const cellule = (v, w) => `<td${v > w ? ' class="mieux"' : ''}>${v}</td>`;
      return `<tr class="apparait" style="animation-delay:${200 + i * 160}ms"><td>${l}</td>${cellule(a, b)}${cellule(b, a)}</tr>`;
    }).join('');
    const m = ouvrirModale(`
      <h2>${titre}</h2><p>${sous}</p>
      <table class="scores"><tr><th></th><th>${s.joueurs[0].nom}</th><th>${s.joueurs[1].nom}</th></tr>${lignes}</table>
      <div class="boutons"><button data-rejouer>Rejouer</button></div>`);
    $('.boite', m).classList.add('fenetre-3d');   // le casque la montre en 3D (vr3d.js)
    const b = $('[data-rejouer]', m);
    // En ligne, l'hôte relance une partie contre le même adversaire.
    if (Reseau.enLigne() && Reseau.moi() !== 0) {
      b.disabled = true;
      b.textContent = `${s.joueurs[0].nom} peut relancer une partie`;
    }
    b.addEventListener('click', () => (Reseau.enLigne() ? lancerEnLigne(s.joueurs.map((j) => j.nom)) : nouvelle()));
  }

  function modaleDeconnexion() {
    const m = ouvrirModale(`
      <h2>${deconnexion} a quitté la partie</h2>
      <p>La connexion avec ton adversaire est rompue.</p>
      <div class="boutons"><button data-menu>Nouvelle partie</button></div>`);
    $('[data-menu]', m).addEventListener('click', () => { deconnexion = null; nouvelle(); });
  }

  function libelleCout(c, carte) {
    if (c.gratuit) return `${iconeGratuit()} grâce au lien ${iconeLien(carte.name)}`;
    if (!c.total) return iconeGratuit();
    const detail = c.commerce ? ` dont ${c.commerce} d'achat à l'adversaire` : '';
    return `${c.total} pièce(s)${detail}`;
  }

  // Ce qui manque : des ressources que personne ne produit (on ne peut pas les acheter), ou des pièces.
  function libelleImpossible(c) {
    if (c.introuvable) {
      const res = Object.entries(c.manque || {}).map(([r, n]) => iconesRes(r, n)).join('');
      return MOBILE ? `Il manque ${res}` : `Il manque ${res}, que ton adversaire ne produit pas`;
    }
    return `Il manque ${piece(c.manqueOr)} (coût : ${c.total} pièces)`;
  }

  function modaleAction(s) {
    const { r, k } = selection;
    const carte = s.pyramide[r][k].carte;
    const ji = s.courant;
    const j = s.joueurs[ji];
    const cc = Jeu.calculerCout(ji, carte.cout, carte);
    const options = [
      `<button data-action="construire" ${cc.possible ? '' : 'disabled'}>
        <b>Construire</b><span>${cc.possible ? libelleCout(cc, carte) : libelleImpossible(cc)}</span></button>`,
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
    $('[data-annuler]', m).addEventListener('click', () => { selectionner(null); fermerModale(); });
  }

  // La carte choisie s'entoure de la couleur de celui qui l'a choisie, chez lui comme chez l'adversaire.
  function selectionner(v) {
    const s = Jeu.etat();
    const carte = v && s && s.pyramide[v.r] && s.pyramide[v.r][v.k] && s.pyramide[v.r][v.k].carte;
    selection = v;
    marquerChoix(carte ? carte.uid : null);
  }

  // Marque d'une carte choisie à la souris ou prise en main dans le casque (null : aucune).
  let marqueEnvoyee = null;
  function marquerChoix(uid) {
    const s = Jeu.etat();
    const ji = Reseau.enLigne() ? Reseau.moi() : s && s.courant;
    Table3D.marquer(uid, couleurJoueur(couleursPartie[ji])?.vive);
    if (uid !== marqueEnvoyee) {
      marqueEnvoyee = uid;
      Reseau.envoyer({ t: 'selection', uid });
    }
  }

  function executer(action, mi) {
    const { r, k } = selection;
    fermerModale();
    selectionner(null);
    agir('jouer', r, k, action, mi);
  }

  // ---------- Actions et jeu en ligne ----------

  // Joueur qui doit décider maintenant.
  const acteur = (s) => (s.phase === 'choixPremier' ? s.choisisseur : s.courant);
  // Hors ligne, on joue les deux côtés ; en ligne, seulement le sien.
  const aMoi = (s) => !Reseau.enLigne() || acteur(s) === Reseau.moi();

  // Toute décision passe par ici : jouée sur ce navigateur, puis envoyée à l'adversaire qui la rejoue.
  function agir(nom, ...args) {
    if (!aMoi(Jeu.etat())) return;
    if (appliquer(nom, args) !== false) {
      Reseau.envoyer({ t: 'action', nom, args });
      Sauvegarde.coup(nom, args);
    }
    render();
  }

  function appliquer(nom, args) {
    const s = Jeu.etat();
    // La table 3D anime elle-même le trajet de la carte ; une carte vendue file vers les pièces du vendeur.
    if (nom === 'jouer' && args[2] === 'vendre' && s.phase === 'jeu' && Jeu.estAccessible(args[0], args[1])) {
      Table3D.vente(s.pyramide[args[0]][args[1]].carte.uid, s.courant);
    }
    return Jeu[nom](...args);
  }

  const ACTIONS_RESEAU = ['choisirMonument', 'jouer', 'choisirDecouverte', 'choisirPremier', 'choisirCarte'];

  // Action venue de l'adversaire : jouée seulement si c'est bien à lui de décider (un message en double ou
  // arrivé à contretemps, après une reconnexion par exemple, ne doit pas jouer à notre place).
  function appliquerAdverse(msg) {
    const s = Jeu.etat();
    if (!s || s.phase === 'fin' || acteur(s) !== 1 - Reseau.moi() || !Array.isArray(msg.args)) return;
    appliquer(msg.nom, msg.args);
  }

  Reseau.surMessage((msg) => {
    if (!msg) return;
    // Partie des Dés des Neuf Royaumes : ses messages (« o-… ») lui reviennent, les pointeurs restent partagés.
    if (window.Orlog && Orlog.actif) {
      if (msg.t === 'curseur') Curseurs.recevoir(msg);
      // le livre des noms est partagé ; une page écrite pour Cités rivales trahit un mauvais code
      else if (msg.t === 'livre' && msg.jeu === 'orlog') { livreAdverse = msg; if (surLivre) surLivre(msg); }
      else if (msg.t === 'debut' && msg.jeu === 'orlog') { if (attenteDebut) attenteDebut(msg); }
      else if (typeof msg.t === 'string' && (msg.t.startsWith('o-') || ['livre', 'debut', 'action'].includes(msg.t))) Orlog.recevoir(msg);
      return;
    }
    if (typeof msg.t === 'string' && (msg.t.startsWith('o-') || msg.jeu === 'orlog')) {
      // Le code rejoint est celui d'une partie de dés : on le dit, et on revient au menu.
      if (msg.t === 'o-debut' || msg.t === 'o-salut' || msg.t === 'livre') {
        avis('Ce code est celui d’une partie des Dés des Neuf Royaumes : choisis ce jeu, puis « Rejoindre une partie ».');
        adversaireParti();
      }
      return;
    }
    if (msg.t === 'debut' && Reseau.moi() === 1) {
      // La partie démarre (ou redémarre après « Rejouer ») chez l'invité.
      if (attenteDebut) attenteDebut(msg);
      else nouvelle({ noms: msg.noms, couleurs: msg.couleurs, graine: msg.graine });
    }
    if (msg.t === 'livre') {
      livreAdverse = msg;
      if (surLivre) surLivre(msg);
    }
    if (msg.t === 'curseur') Curseurs.recevoir(msg);
    if (msg.t === 'vr') Avatar.recevoir(msg);
    if (msg.t === 'monument') Curseurs.recevoirMonument(msg);
    if (msg.t === 'selection') Table3D.marquer(msg.uid, couleurJoueur(couleursPartie[1 - Reseau.moi()])?.vive);
    if (msg.t === 'action' && ACTIONS_RESEAU.includes(msg.nom)) {
      if (enIntro) return recues.push(msg);
      appliquerAdverse(msg);
      render();
    }
    if (msg.t === 'quitte') adversaireParti();
  });
  Reseau.surFermeture(() => (window.Orlog && Orlog.actif ? Orlog.adversaireParti() : adversaireParti()));
  // Liaison coupée en cours de route : le réseau tente seul de la rétablir, on le signale le temps qu'il y parvienne.
  Reseau.surCoupure(() => {
    const b = $('#bandeau-reseau');
    b.innerHTML = '<span class="attente">Connexion perdue avec ton adversaire, reconnexion…</span>';
    b.hidden = false;
  });
  Reseau.surReprise(() => { $('#bandeau-reseau').hidden = true; });

  function adversaireParti() {
    if (!Reseau.enLigne()) return;
    $('#bandeau-reseau').hidden = true;
    Curseurs.adverse(null);
    Avatar.recevoir(null);
    if (livreQuitte) return livreQuitte();
    const s = Jeu.etat();
    deconnexion = s ? s.joueurs[1 - Reseau.moi()].nom : 'Ton adversaire';
    Reseau.quitter();
    selectionner(null);
    renderModale(s);
  }

  // L'hôte tire la graine et donne le départ, chez lui et chez l'invité.
  function lancerEnLigne(noms) {
    const config = { noms, couleurs: couleursPartie, graine: Math.floor(Math.random() * 2 ** 32) };
    Reseau.envoyer({ t: 'debut', ...config });
    nouvelle(config);
  }

  // Notre curseur prend notre couleur (sur ce PC : celle du joueur qui doit agir) ; en ligne, celui de l'adversaire la sienne.
  function majCurseurs(s) {
    const ici = Reseau.enLigne() ? Reseau.moi() : acteur(s);
    Curseurs.couleur(couleurJoueur(couleursPartie[ici])?.vive);
    if (Reseau.enLigne()) Curseurs.adverse({ couleur: couleurJoueur(couleursPartie[1 - ici])?.vive, nom: s.joueurs[1 - ici].nom });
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

  // ---------- Sauvegarde automatique (partie sur ce PC) ----------
  // Le moteur part d'une graine et ne dépend que des coups joués : on garde la graine et la liste des coups, et la
  // partie se reconstruit à l'identique en les rejouant. Écrite après chaque coup, effacée à la fin de la partie.
  // Les parties en ligne ne sont pas gardées (il faudrait que l'adversaire revienne en même temps).
  const Sauvegarde = (() => {
    const CLE = 'partie-en-cours';
    const ecrire = () => {
      if (!sauvegarde) return;
      sauvegarde.ecoule = debutPartie === null ? sauvegarde.ecoule || 0 : Math.round(performance.now() - debutPartie);
      try { localStorage.setItem(CLE, JSON.stringify(sauvegarde)); } catch { /* stockage indisponible */ }
    };
    return {
      // Partie à reprendre, ou null (rien de gardé, ou sauvegarde illisible).
      lire() {
        try {
          const l = JSON.parse(localStorage.getItem(CLE) || 'null');
          const ok = l && Array.isArray(l.noms) && l.noms.length === 2 && Array.isArray(l.coups) && Number.isInteger(l.graine);
          return ok && l.coups.length ? l : null;
        } catch { return null; }
      },
      // Une partie en ligne laisse en place la partie gardée sur ce PC.
      commencer(config) {
        sauvegarde = Reseau.enLigne() ? null : { ...config, coups: [], ecoule: 0 };
      },
      coup(nom, args) {
        if (!sauvegarde) return;
        sauvegarde.coups.push([nom, ...args]);
        if (Jeu.etat().phase === 'fin') this.effacer();
        else ecrire();
      },
      // Rejoue les coups gardés ; s'arrête au premier refusé (sauvegarde d'une version plus ancienne du jeu).
      rejouer(coups) {
        let n = 0;
        for (const [nom, ...args] of coups) {
          if (!ACTIONS_RESEAU.includes(nom) || Jeu[nom](...args) === false) break;
          n++;
        }
        Jeu.etat().evenements.length = 0;
        if (sauvegarde) {
          sauvegarde.coups = coups.slice(0, n);
          ecrire();
        }
        return n;
      },
      ecrire,
      effacer() {
        sauvegarde = null;
        try { localStorage.removeItem(CLE); } catch { /* stockage indisponible */ }
      },
    };
  })();
  // Le temps de jeu est gardé quand on ferme la page.
  addEventListener('pagehide', () => Sauvegarde.ecrire());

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
    selectionner(null);
    debugUtilise = true;
    // Les outils de test touchent à la partie hors des règles : elle ne pourrait plus être rejouée.
    Sauvegarde.effacer();
    if (action === 'victoire') {
      // « Fin de partie » : décompte des points, le gagnant est celui qui en a le plus.
      if (Jeu.debug.forcerVictoire(type, type === 'civile' ? null : s.courant)) render();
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
  // config : { noms, couleurs, graine } pour enchaîner directement sur une partie en ligne déjà convenue.
  async function nouvelle(config = null) {
    selectionner(null);
    manche = null;
    clearTimeout(pauseManche);
    pauseManche = null;
    const ici = ++partie;
    finale = null;
    debutPartie = null;
    debugUtilise = false;
    recues = [];
    Victoire.arreter();
    enIntro = true;
    document.body.classList.add('intro');
    document.body.classList.remove('aide-vue');
    fermerModale();
    $('#statut').innerHTML = '';
    Table3D.introPreparer();
    // Deux jeux sur la même table : Cités rivales, ou les Dés des Neuf Royaumes (orlog/jeu.js).
    if (!config && await choisirJeu() === 'orlog') {
      await window.Orlog.jouer();
      if (ici === partie) nouvelle();
      return;
    }
    if (ici !== partie) return;
    const choisi = config || await choisirPartie();
    if (ici !== partie) return;
    if (!choisi) return nouvelle();   // « Changer de jeu »
    const { noms, couleurs, reprise } = choisi;
    const graine = Number.isInteger(choisi.graine) ? choisi.graine : Math.floor(Math.random() * 2 ** 32);
    couleursPartie = couleurs && couleurs.every(couleurJoueur) ? couleurs : ['bleu', 'rouge'];
    // Les noms des joueurs s'écrivent dans le journal à leur couleur.
    couleursPartie.forEach((c, i) => document.documentElement.style.setProperty(`--joueur-${i}`, couleurJoueur(c).vive));
    const s = Jeu.nouvellePartie(noms, graine);
    s.evenements.length = 0;
    Sauvegarde.commencer({ noms, couleurs: couleursPartie, graine });
    if (reprise) {
      if (sauvegarde) sauvegarde.ecoule = reprise.ecoule || 0;
      Sauvegarde.rejouer(reprise.coups);
    }
    // En ligne, chacun est assis de son côté de la table dès l'animation de début.
    const cote = Reseau.enLigne() ? Reseau.moi() : 0;
    Table3D.asseoir(cote);
    majCurseurs(s);
    // Le panneau de test n'existe que pour la partie « tic » contre « tac », sur un seul écran.
    const testeurs = !Reseau.enLigne() && noms[0].toLowerCase() === 'tic' && noms[1].toLowerCase() === 'tac';
    $('#btn-debug').hidden = !testeurs;
    if (!testeurs) $('#debug').hidden = true;
    renderStatut(s);
    renderJournal(s);
    await Table3D.introPlateau();
    await Table3D.introBandeaux(noms);
    await Table3D.introTapis(couleursPartie.map((c) => couleurJoueur(c).tapis));
    await Table3D.introDetails(s, cote);
    await annoncer(s.joueurs[acteur(s)].nom, reprise ? 'reprend' : 'commence');
    if (ici !== partie) return;
    enIntro = false;
    document.body.classList.remove('intro');
    // Les chandelles fondent pendant la partie : en 1,2 fois sa durée moyenne, elles sont consumées.
    debutPartie = performance.now() - (reprise ? reprise.ecoule || 0 : 0);
    Table3D.allumerBougies(dureeMoyenne() * 1.2);
    Table3D.verrouiller(false);
    // Sur téléphone, on joue d'abord dans le marché : les cartes y sont assez grandes pour le doigt.
    montrerVue(MOBILE ? Table3D.vue('centre') : 'globale');
    if (MOBILE) setTimeout(() => { if (ici === partie) document.body.classList.add('aide-vue'); }, 9000);
    // L'adversaire a pu jouer pendant notre animation de début : ses actions sont rejouées maintenant.
    recues.splice(0).forEach(appliquerAdverse);
    render();
  }

  // ---------- Choix du jeu ----------
  // Rend 'cites' ou 'orlog'. Le dernier jeu choisi est mis en avant.
  function choisirJeu() {
    Reseau.quitter();
    $('#bandeau-reseau').hidden = true;
    let dernier = 'cites';
    try { dernier = localStorage.getItem('jeu-choisi') || 'cites'; } catch { /* stockage indisponible */ }
    return new Promise((fini) => {
      const m = ouvrirModale(`
        <h2>Choisis ton jeu</h2>
        <div class="choix-liste choix-jeux">
          <button class="tuile tuile-jeu ${dernier === 'cites' ? 'dernier' : ''}" data-jeu="cites">
            <span class="jeu-embleme" aria-hidden="true">🏛️</span>
            <b>Cités rivales</b>
            <span>Bâtis ta cité, Âge après Âge : cartes, monuments, armée et savoir. Deux joueurs.</span>
          </button>
          <button class="tuile tuile-jeu ${dernier === 'orlog' ? 'dernier' : ''}" data-jeu="orlog">
            <span class="jeu-embleme" aria-hidden="true">🎲</span>
            <b>Dés des Neuf Royaumes</b>
            <span>Duel de dés viking : lance, garde, invoque tes dieux. Contre l'IA ou à deux.</span>
          </button>
        </div>
        <p class="choix-jeux-aide">Les deux jeux se jouent sur ce PC ou en ligne avec un code.</p>`);
      $('.boite', m).classList.add('fenetre-3d');
      m.querySelectorAll('[data-jeu]').forEach((b) => b.addEventListener('click', () => {
        const jeu = b.dataset.jeu;
        try { localStorage.setItem('jeu-choisi', jeu); } catch { /* stockage indisponible */ }
        fermerModale();
        fini(jeu);
      }));
    });
  }

  // ---------- Choix du mode de jeu ----------

  let attenteDebut = null; // invité, livre ouvert : reçoit le signal de départ de l'hôte
  let surLivre = null;     // livre ouvert en ligne : reçoit l'état de la page de l'adversaire
  let livreAdverse = null; // dernier état reçu de sa page (il peut écrire avant que notre livre soit ouvert)
  let livreQuitte = null;  // livre ouvert en ligne : l'adversaire est parti

  // Galette de cire au bord irrégulier, anneau en creux et initiale du joueur en relief. Couleur : --cire.
  const BORD_SCEAU = Array.from({ length: 20 }, (_, k) => {
    const a = (k / 20) * 2 * Math.PI;
    const r = 28 + [2.2, -1.4, 0.8, -2.2, 2.6, -0.8, 0.4, -2.4, 1.6, -0.4][k % 10];
    return `${(32 + r * Math.cos(a)).toFixed(1)} ${(32 + r * Math.sin(a)).toFixed(1)}`;
  });
  const sceauSVG = (i, lettre) => `
    <svg viewBox="0 0 64 64">
      <defs><radialGradient id="cire-${i}" cx="38%" cy="32%" r="75%">
        <stop offset="0" style="stop-color: color-mix(in srgb, var(--cire) 65%, #fff)"/>
        <stop offset=".55" style="stop-color: var(--cire)"/>
        <stop offset="1" style="stop-color: color-mix(in srgb, var(--cire) 55%, #000)"/>
      </radialGradient></defs>
      <path d="M${BORD_SCEAU.join(' L')}Z" fill="url(#cire-${i})" stroke="url(#cire-${i})" stroke-width="3" stroke-linejoin="round"/>
      <circle cx="32" cy="32" r="19.5" fill="none" stroke="rgba(0,0,0,.3)" stroke-width="2.4"/>
      <circle cx="32.6" cy="32.8" r="19.5" fill="none" stroke="rgba(255,255,255,.22)" stroke-width="1"/>
      <text x="32.8" y="41.2" text-anchor="middle" font-family="Georgia, serif" font-size="25" font-weight="700" fill="rgba(255,255,255,.25)">${lettre}</text>
      <text x="32" y="40.4" text-anchor="middle" font-family="Georgia, serif" font-size="25" font-weight="700" fill="rgba(0,0,0,.38)">${lettre}</text>
    </svg>`;

  const nettoyerNom = (v) => v.replace(/[<>&"]/g, '').trim().slice(0, 16);

  // Sur ce PC, ou en ligne : créer une partie et donner son code, ou rejoindre avec un code.
  // Dans tous les cas, les noms et les couleurs s'écrivent ensuite dans le livre des noms.
  function choisirPartie() {
    Reseau.quitter();
    $('#bandeau-reseau').hidden = true;
    return new Promise((fini) => {
      const menu = (message = '') => {
        const garde = Sauvegarde.lire();
        const m = ouvrirModale(`
          <h2>Nouvelle partie</h2>
          ${message ? `<p class="en-ligne-etat erreur">${message}</p>` : ''}
          <div class="choix-liste colonne">
            ${garde ? `<button class="tuile" data-mode="reprendre"><b>Reprendre la partie</b><span>${nettoyerNom(String(garde.noms[0]))} contre ${nettoyerNom(String(garde.noms[1]))}, là où elle s'était arrêtée.</span></button>` : ''}
            <button class="tuile" data-mode="local"><b>${MOBILE ? 'Sur ce téléphone' : 'Sur ce PC'}</b><span>Deux joueurs sur le même écran, chacun son tour.</span></button>
            <button class="tuile" data-mode="creer"><b>Créer une partie en ligne</b><span>Tu reçois un code à envoyer à ton adversaire.</span></button>
            <button class="tuile" data-mode="rejoindre"><b>Rejoindre une partie</b><span>Saisis le code que ton adversaire t'a envoyé.</span></button>
          </div>
          <div class="boutons"><button type="button" data-changer-jeu>← Changer de jeu</button></div>`);
        $('[data-changer-jeu]', m).addEventListener('click', () => { Reseau.quitter(); fermerModale(); fini(null); });
        $('.boite', m).classList.add('fenetre-3d');   // le casque la montre en 3D (vr3d.js)
        // Le code est tiré et son enregistrement commence dès maintenant, avant même le choix du joueur.
        Reseau.preparer();
        m.querySelectorAll('[data-mode]').forEach((b) => b.addEventListener('click', () => {
          const mode = b.dataset.mode;
          if (mode === 'reprendre') {
            Reseau.quitter();
            fermerModale();
            const g = Sauvegarde.lire();
            fini({ noms: g.noms.map((n) => nettoyerNom(String(n)) || 'Joueur'), couleurs: g.couleurs, graine: g.graine, reprise: g });
          } else if (mode === 'local') {
            Reseau.quitter();
            fermerModale();
            livreDesNoms().then(fini);
          } else formulaire(mode);
        }));
      };

      // Les deux navigateurs sont reliés : chacun ouvre le livre et y écrit sur sa page.
      const ouvrirLivre = () => {
        fermerModale();
        livreAdverse = null;
        livreDesNoms({ enLigne: true }).then((r) => {
          if (r) return fini(r);
          Reseau.quitter();
          menu('Ton adversaire a quitté la partie.');
        });
      };

      const formulaire = (mode) => {
        const creer = mode === 'creer';
        const m = ouvrirModale(`
          <h2>${creer ? 'Créer une partie en ligne' : 'Rejoindre une partie'}</h2>
          <form class="en-ligne">
            ${creer ? '<div class="en-ligne-code" role="status"></div>' : ''}
            ${creer ? '' : `<label>Code de la partie <input name="code" class="code" type="text" maxlength="${Reseau.LONGUEUR_CODE}" spellcheck="false" autocomplete="off" autocapitalize="characters" enterkeyhint="go" required></label>`}
            <p class="en-ligne-etat" role="status">${creer ? '<span class="attente">En attente de ton adversaire…</span>' : ''}</p>
            <div class="boutons">
              <button type="button" data-retour>Retour</button>
              ${creer ? '' : '<button type="submit">Rejoindre</button>'}
            </div>
          </form>`);
        $('.boite', m).classList.add('fenetre-3d');
        const form = $('form', m);
        const etat = $('.en-ligne-etat', m);
        let actif = true;   // le formulaire est encore à l'écran
        $('[data-retour]', m).addEventListener('click', () => { actif = false; Reseau.quitter(); menu(); });

        // Hôte : le code s'affiche aussitôt (son enregistrement se termine en arrière-plan) ;
        // le livre s'ouvre dès que l'adversaire est là.
        const afficherCode = () => {
          const code = Reseau.creer(() => {
            if (!actif) return;
            actif = false;
            ouvrirLivre();
          });
          const zone = $('.en-ligne-code', m);
          zone.innerHTML = `Envoie ce code à ton adversaire :
            <span class="code-partie">${code}</span>
            <button type="button" data-copier>Copier le code</button>
            <small class="code-etat">Connexion au service…</small>`;
          $('[data-copier]', zone).addEventListener('click', (ev) => {
            navigator.clipboard?.writeText(code).then(() => { ev.target.textContent = 'Copié !'; }, () => {});
          });
          const etatCode = $('.code-etat', zone);
          Reseau.pret().then(() => {
            if (actif) { etatCode.textContent = '✓ Prêt à recevoir ton adversaire'; etatCode.classList.add('ok'); }
          }, (err) => {
            if (!actif || err.type === 'abandon') return;
            etatCode.innerHTML = `<span class="erreur">${err.message}</span> <button type="button" data-reessayer>Nouveau code</button>`;
            $('[data-reessayer]', zone).addEventListener('click', () => { Reseau.quitter(); afficherCode(); });
          });
        };
        if (creer) return afficherCode();

        form.code.focus();
        const valider = $('[type="submit"]', m);
        form.addEventListener('submit', async (e) => {
          e.preventDefault();
          form.code.disabled = true;
          valider.disabled = true;
          etat.classList.remove('erreur');
          etat.textContent = 'Connexion…';
          try {
            await Reseau.rejoindre(form.code.value, () => {
              if (actif) etat.textContent = 'Partie pas encore prête, nouvel essai…';
            });
            if (!actif) return;
            actif = false;
            ouvrirLivre();
          } catch (err) {
            if (!actif) return;
            etat.classList.add('erreur');
            etat.textContent = err.message;
            form.code.disabled = false;
            valider.disabled = false;
            form.code.focus();
          }
        });
      };

      menu();
    });
  }

  // Un livre s'ouvre : page de gauche pour le joueur 1, page de droite pour le joueur 2.
  // Chacun écrit son nom (Entrée ou la coche le valide) et choisit sa couleur dans la palette ;
  // une couleur prise est grisée pour l'autre. La partie part quand les deux noms et les deux couleurs sont là.
  // Sur ce PC, les joueurs écrivent l'un après l'autre ; en ligne, chacun sur sa page, en même temps,
  // et l'on voit l'adversaire écrire. Rend { noms, couleurs, graine? }, ou null si l'adversaire en ligne s'en va.
  function livreDesNoms({ enLigne = false, titre = ['Cités', 'rivales'], jeu = null } = {}) {
    const moi = enLigne ? Reseau.moi() : null;
    const champ = (i) => `
      <div class="page-contenu">
        <h2>Joueur ${i + 1} :</h2>
        <div class="case-nom">
          <input data-i="${i}" type="text" maxlength="16" spellcheck="false" autocomplete="off" autocapitalize="words" enterkeyhint="done" aria-label="Nom du joueur ${i + 1}" disabled>
          <button class="coche" data-i="${i}" type="button" title="Valider" aria-label="Valider le nom du joueur ${i + 1}" disabled>✓</button>
        </div>
        <div class="palette" data-i="${i}" role="group" aria-label="Couleur du joueur ${i + 1}">
          ${COULEURS_JOUEURS.map((c) => `<button type="button" class="pastille" data-c="${c.id}" style="--c:${c.vive}" title="${c.nom}" aria-label="${c.nom}" disabled></button>`).join('')}
        </div>
        <p class="consigne"></p>
      </div>`;
    const livre = elem(`
      <div id="livre">
        <div class="livre-corps">
          <div class="page page-droite">${champ(1)}</div>
          <div class="volet">
            <div class="face couverture"><div class="titre-couverture">${titre.map((t) => `<span>${t}</span>`).join('')}</div></div>
            <div class="face page page-gauche">${champ(0)}</div>
          </div>
        </div>
      </div>`);
    document.body.append(livre);
    const corps = $('.livre-corps', livre);
    const volet = $('.volet', livre);
    const champs = [0, 1].map((i) => $(`input[data-i="${i}"]`, livre));
    const coches = [0, 1].map((i) => $(`.coche[data-i="${i}"]`, livre));
    const palettes = [0, 1].map((i) => $(`.palette[data-i="${i}"]`, livre));
    const pages = champs.map((c) => c.closest('.page'));
    const noms = [];
    const couleurs = [null, null];
    const signe = [false, false];
    const ouverte = [false, false];   // page où le joueur peut écrire et choisir
    let actif = -1;
    let termine = false;
    if (enLigne) pages[1 - moi].classList.add('distante');

    // Le curseur ne quitte pas la case du joueur qui écrit.
    livre.addEventListener('mousedown', (e) => { if (e.target !== champs[actif]) e.preventDefault(); });
    champs.forEach((c) => c.addEventListener('blur', () => {
      if (champs.indexOf(c) === actif) setTimeout(() => { if (champs.indexOf(c) === actif) c.focus(); });
    }));

    const demi = () => corps.offsetWidth / 4; // ferme, le livre est recentré sur sa couverture
    const ferme = (extra = '') => `translateX(${-demi()}px) ${extra}`;
    const secouer = (el) => el.animate([
      { transform: 'translateX(0)' }, { transform: 'translateX(-8px)' }, { transform: 'translateX(7px)' },
      { transform: 'translateX(-4px)' }, { transform: 'translateX(0)' },
    ], { duration: 350 });

    // Palettes, consignes et couleur du curseur d'après l'état des deux pages.
    const majPages = () => {
      [0, 1].forEach((i) => {
        palettes[i].querySelectorAll('.pastille').forEach((b) => {
          const prise = couleurs[1 - i] === b.dataset.c;
          b.classList.toggle('choisie', couleurs[i] === b.dataset.c);
          b.classList.toggle('prise', prise);
          b.disabled = !ouverte[i] || prise || (enLigne && i !== moi);
        });
        pages[i].style.setProperty('--encre', couleurJoueur(couleurs[i])?.vive || '#1f2a5a');
        const consigne = $('.consigne', pages[i]);
        const distante = enLigne && i !== moi;
        consigne.textContent = !ouverte[i] && !signe[i] ? ''
          : !signe[i] && !couleurs[i] ? (distante ? 'Écrit son nom…' : 'Écris ton nom, choisis ta couleur')
          : !signe[i] ? (distante ? 'Écrit son nom…' : 'Écris ton nom, puis Entrée')
          : !couleurs[i] ? (distante ? 'Choisit sa couleur…' : 'Choisis ta couleur')
          : (distante ? 'Prêt !' : '');
        pages[i].classList.toggle('consigne-visible', !!consigne.textContent);
      });
      [0, 1].forEach(sceller);
      const ici = enLigne ? moi : actif >= 0 ? actif : couleurs[1] ? 1 : 0;
      Curseurs.couleur(couleurJoueur(couleurs[ici])?.vive);
      if (enLigne) Curseurs.adverse({ couleur: couleurJoueur(couleurs[1 - moi])?.vive, nom: nettoyerNom(champs[1 - moi].value) });
    };

    // Sceau de cire : apposé dès que la page est signée et que sa couleur est choisie, avec le bruit d'un objet posé.
    // Il suit ensuite la couleur si elle change, et s'en va si elle est retirée.
    const sceaux = [null, null];
    const sceller = (i) => {
      const c = signe[i] && couleurJoueur(couleurs[i]);
      if (!c) {
        if (sceaux[i]) { sceaux[i].remove(); sceaux[i] = null; }
        pages[i].querySelector('.case-nom').classList.remove('scellee');
        return;
      }
      if (sceaux[i]) return sceaux[i].style.setProperty('--cire', c.vive);
      const s = elem(`<div class="sceau" style="--cire: ${c.vive}">${sceauSVG(i, (noms[i] || '?')[0].toUpperCase())}</div>`);
      sceaux[i] = s;
      const caseNom = pages[i].querySelector('.case-nom');
      caseNom.append(s);
      caseNom.classList.add('scellee');
      s.animate([
        { transform: 'translateY(-50%) scale(2.3) rotate(-30deg)', opacity: 0 },
        { transform: 'translateY(-50%) scale(.9) rotate(-12deg)', opacity: 1, offset: 0.7 },
        { transform: 'translateY(-50%) scale(1) rotate(-12deg)', opacity: 1 },
      ], { duration: 420, easing: 'cubic-bezier(.5, 0, .75, .4)' });
      Sons.jouer('poser', 290, { volume: 1.1 });
    };

    const envoyerEtat = () => {
      if (enLigne) Reseau.envoyer({ t: 'livre', nom: nettoyerNom(champs[moi].value), signe: signe[moi], couleur: couleurs[moi], ...(jeu ? { jeu } : {}) });
    };

    return new Promise((fini) => {
      const nettoyer = () => {
        termine = true;
        surLivre = null;
        livreQuitte = null;
        attenteDebut = null;
      };

      // Les deux noms sont écrits : le livre se referme puis s'envole hors du champ.
      const fermer = async (resultat) => {
        if (termine) return;
        nettoyer();
        actif = -1;
        champs.forEach((c) => { c.readOnly = true; c.blur(); });
        await attendre(650);
        const temps = { duration: 1100, easing: 'cubic-bezier(.5, 0, .25, 1)', fill: 'forwards' };
        Sons.jouer('livreFerme', 1060);   // la couverture claque en se rabattant
        volet.animate([{ transform: 'rotateY(-180deg)' }, { transform: 'rotateY(0deg)' }], temps);
        await finAnimation(corps.animate([{ transform: 'translateX(0)' }, { transform: ferme() }], temps));
        await attendre(250);
        livre.animate([{ backgroundColor: 'rgba(8, 6, 4, .55)' }, { backgroundColor: 'rgba(8, 6, 4, 0)' }],
          { duration: 900, easing: 'ease-in', fill: 'forwards' });
        await finAnimation(corps.animate([
          { transform: ferme() },
          { transform: ferme('translateY(20px) rotateX(8deg) scale(.98)'), offset: 0.2 },
          { transform: ferme('translateY(-130vh) rotateX(40deg) rotateZ(-14deg) scale(.55)') },
        ], { duration: 950, easing: 'cubic-bezier(.55, 0, .7, .4)', fill: 'forwards' }));
        livre.remove();
        fini(resultat);
      };

      // Tout est là ? Sur ce PC, on part ; en ligne, l'hôte tire la graine et donne le départ aux deux livres.
      const verifier = () => {
        if (!signe[0] || !signe[1] || !couleurs[0] || !couleurs[1] || couleurs[0] === couleurs[1]) return;
        if (!enLigne) return fermer({ noms: [...noms], couleurs: [...couleurs] });
        if (moi !== 0) return;
        const config = { noms: [...noms], couleurs: [...couleurs], graine: Math.floor(Math.random() * 2 ** 32) };
        Reseau.envoyer({ t: 'debut', ...config, ...(jeu ? { jeu } : {}) });
        fermer(config);
      };

      const activer = (i) => {
        actif = i;
        ouverte[i] = true;
        champs[i].disabled = false;
        coches[i].disabled = false;
        pages[i].classList.add('active');
        champs[i].focus();
        majPages();
      };
      const valider = (i) => {
        if (i !== actif) return;
        const nom = nettoyerNom(champs[i].value);
        if (!nom) return secouer(champs[i].closest('.case-nom'));
        noms[i] = nom;
        signe[i] = true;
        champs[i].value = nom;
        champs[i].readOnly = true;
        pages[i].classList.remove('active');
        pages[i].classList.add('signee');
        coches[i].disabled = true;
        Sons.jouer('ecrire');
        actif = -1;
        champs[i].blur();
        envoyerEtat();
        if (!enLigne && i === 0) activer(1);
        majPages();
        if (!couleurs[i]) secouer(palettes[i]);
        verifier();
      };
      const choisir = (i, id) => {
        if (!ouverte[i] || (enLigne && i !== moi) || couleurs[1 - i] === id || termine) return;
        couleurs[i] = id;
        majPages();
        envoyerEtat();
        verifier();
      };
      champs.forEach((c, i) => {
        c.addEventListener('keydown', (e) => { if (e.key === 'Enter') { e.preventDefault(); valider(i); } });
        c.addEventListener('input', () => { envoyerEtat(); if (enLigne) majPages(); });
      });
      coches.forEach((b, i) => b.addEventListener('click', () => valider(i)));
      palettes.forEach((p, i) => p.addEventListener('click', (e) => {
        const b = e.target.closest('.pastille');
        if (b) choisir(i, b.dataset.c);
      }));

      // En ligne : la page de l'adversaire s'écrit sous nos yeux.
      if (enLigne) {
        const a = 1 - moi;
        surLivre = (msg) => {
          if (termine) return;
          livreAdverse = msg;
          champs[a].value = nettoyerNom(String(msg.nom || ''));
          if (msg.signe && !signe[a]) {
            signe[a] = true;
            noms[a] = champs[a].value || `Joueur ${a + 1}`;
            pages[a].classList.add('signee');
            Sons.jouer('ecrire');
          }
          const c = couleurJoueur(msg.couleur) ? msg.couleur : null;
          couleurs[a] = c;
          // Les deux ont pris la même couleur au même instant : l'invité cède la sienne.
          if (c && c === couleurs[moi] && moi === 1) {
            couleurs[moi] = null;
            secouer(palettes[moi]);
            envoyerEtat();
          }
          majPages();
          verifier();
        };
        livreQuitte = () => {
          if (termine) return;
          nettoyer();
          livre.remove();
          Curseurs.adverse(null);
          fini(null);
        };
        if (moi === 1) attenteDebut = (msg) => fermer({ noms: msg.noms, couleurs: msg.couleurs, graine: msg.graine });
        ouverte[a] = true;
        if (livreAdverse) surLivre(livreAdverse);
      } else {
        // sur ce PC : le livre se range si l'on quitte le jeu pendant qu'il est ouvert
        livreQuitte = () => { if (termine) return; nettoyer(); livre.remove(); fini(null); };
      }
      majPages();

      // Le livre arrive ferme, puis la couverture s'ouvre. (Page gelée, dans le casque par exemple : finAnimation.)
      volet.style.transform = 'rotateY(0deg)';
      corps.style.transform = ferme();
      finAnimation(corps.animate([
        { transform: ferme('translateY(60px) scale(.8)'), opacity: 0 },
        { transform: ferme(), opacity: 1 },
      ], { duration: 650, easing: 'cubic-bezier(.2, .8, .3, 1)' }))
        .then(() => attendre(250))
        .then(() => {
          const temps = { duration: 1200, easing: 'cubic-bezier(.45, 0, .2, 1)', fill: 'forwards' };
          Sons.jouer('livreOuvre', 450);    // le froissement tombe quand la couverture passe à la verticale
          volet.animate([{ transform: 'rotateY(0deg)' }, { transform: 'rotateY(-180deg)' }], temps);
          return finAnimation(corps.animate([{ transform: ferme() }, { transform: 'translateX(0)' }], temps));
        })
        .then(() => {
          if (termine) return;
          volet.style.transform = 'rotateY(-180deg)';
          corps.style.transform = 'none';
          volet.getAnimations().forEach((a) => a.cancel());
          corps.getAnimations().forEach((a) => a.cancel());
          activer(enLigne ? moi : 0);
        });
    });
  }

  const attendre = (ms) => new Promise((r) => setTimeout(r, ms));

  // Le livre des noms sert aussi aux Dés des Neuf Royaumes (orlog/jeu.js).
  window.LivreDesNoms = {
    ouvrir: (opts) => livreDesNoms(opts),
    // l'adversaire en ligne est parti (ou s'est trompé de jeu) : le livre ouvert se range et rend null
    quitter: () => { if (livreQuitte) livreQuitte(); },
    get ouvert() { return !!$('#livre'); },
  };

  // « <nom> COMMENCE » en grand au milieu de l'écran.
  // Fin d'une animation CSS, ou au pire de sa durée : page en arrière-plan, le navigateur peut la geler.
  const finAnimation = (anim) => Promise.race([anim.finished, attendre(anim.effect.getTiming().duration + 100)]);

  async function annoncer(nom, mot = 'commence') {
    const a = elem('<div class="annonce"><span class="annonce-nom"></span><span class="annonce-mot"></span></div>');
    $('.annonce-nom', a).textContent = nom;
    $('.annonce-mot', a).textContent = mot;
    document.body.append(a);
    await finAnimation(a.animate([
      { opacity: 0, transform: 'translate(-50%, -50%) scale(.6)', filter: 'blur(8px)' },
      { opacity: 1, transform: 'translate(-50%, -50%) scale(1.06)', filter: 'blur(0)', offset: 0.6 },
      { opacity: 1, transform: 'translate(-50%, -50%) scale(1)', filter: 'blur(0)' },
    ], { duration: 650, easing: 'cubic-bezier(.2, .8, .3, 1)', fill: 'forwards' }));
    await attendre(1300);
    await finAnimation(a.animate([
      { opacity: 1, transform: 'translate(-50%, -50%) scale(1)' },
      { opacity: 0, transform: 'translate(-50%, -60%) scale(1.08)' },
    ], { duration: 500, easing: 'ease-in', fill: 'forwards' }));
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
    selectionner(null);
    fermerModale();
    Biblio.entrer();
  });
  $('#biblio-retour').addEventListener('click', () => Biblio.retour());
  ['#biblio-prec', '#biblio-suiv'].forEach((s) => $(s).addEventListener('click', (e) => Biblio.ouvrir(e.currentTarget.dataset.livre)));
  $('#biblio-pages').querySelectorAll('button').forEach((b) => b.addEventListener('click', () => Biblio.tourner(Number(b.dataset.sens))));

  $('#btn-stats').addEventListener('click', () => {
    Stats.afficher();
    const d = $('#stats');
    d.showModal();
    d.scrollTop = 0;
  });
  $('#btn-regles').addEventListener('click', () => {
    const d = $('#regles');
    d.showModal();
    d.scrollTop = 0;   // le bouton Fermer, en bas, prend le focus : on garde le début du texte à l'écran
  });

  // Téléphone : les boutons de l'en-tête sont rangés dans un menu ; le journal est un tiroir.
  // L'un comme l'autre se referme dès qu'on touche ailleurs (ou qu'on choisit une entrée du menu).
  const menuOuvert = (ouvert) => {
    document.body.classList.toggle('menu-ouvert', ouvert);
    $('#btn-menu').setAttribute('aria-expanded', String(ouvert));
  };
  $('#btn-menu').addEventListener('click', () => menuOuvert(!document.body.classList.contains('menu-ouvert')));
  $('#menu').addEventListener('click', (e) => { if (e.target.closest('button')) menuOuvert(false); });
  document.addEventListener('pointerdown', (e) => {
    if (!e.target.closest('#menu, #btn-menu')) menuOuvert(false);
    if (!e.target.closest('#journal, #btn-journal')) document.body.classList.remove('journal-ouvert');
  }, { capture: true });
  const pleinEcran = $('#btn-plein-ecran');
  pleinEcran.hidden = !MOBILE || !document.fullscreenEnabled;
  pleinEcran.addEventListener('click', () => {
    if (document.fullscreenElement) document.exitFullscreen().catch(() => {});
    // En plein écran, le téléphone reste en hauteur (Android ; ailleurs, le verrou est simplement refusé).
    else {
      document.documentElement.requestFullscreen({ navigationUI: 'hide' })
        .then(() => screen.orientation?.lock?.('portrait'))
        .catch(() => {});
    }
  });
  document.addEventListener('fullscreenchange', () => {
    pleinEcran.textContent = document.fullscreenElement ? 'Quitter le plein écran' : 'Plein écran';
  });
  // Le jeu est pensé pour un téléphone tenu en hauteur : les deux cités se font face de haut en bas de l'écran,
  // comme sur le plateau, et le clavier laisse le livre des noms visible. Tenu en largeur, il reste jouable ;
  // un conseil le rappelle une fois, sans bloquer.
  if (MOBILE) {
    const paysage = matchMedia('(orientation: landscape)');
    let conseille = false;
    const conseiller = () => {
      if (conseille || !paysage.matches) return;
      conseille = true;
      const c = elem(`<div id="conseil-orientation" role="status">
        <svg viewBox="0 0 24 24" aria-hidden="true"><rect x="7" y="2.5" width="10" height="19" rx="2" fill="none" stroke="currentColor" stroke-width="1.8"/>
          <path d="M2.5 9.5a8 8 0 0 1 3-5.5M2 4.5v2.7h2.7" fill="none" stroke="currentColor" stroke-width="1.6" stroke-linecap="round"/></svg>
        <span>Le jeu est pensé pour un téléphone tenu en hauteur.</span></div>`);
      document.body.append(c);
      const retirer = () => c.remove();
      c.addEventListener('click', retirer);
      setTimeout(retirer, 6000);
      paysage.addEventListener('change', retirer, { once: true });
    };
    paysage.addEventListener('change', conseiller);
    conseiller();
    $('#aide-camera').textContent = 'Touche : choisir · Glisse un doigt : survoler · Deux doigts : tourner et zoomer · Double toucher : recentrer';
  }
  const majBoutonSon = () => {
    const b = $('#btn-son');
    b.textContent = Sons.estMuet() ? 'Son : non' : 'Son : oui';
    b.setAttribute('aria-pressed', String(Sons.estMuet()));
  };
  majBoutonSon();
  $('#btn-son').addEventListener('click', () => { Sons.basculer(); majBoutonSon(); });
  // Décor complet ou léger (salle cachée, rendu allégé) : pour les petits ordinateurs.
  const majBoutonDecor = () => {
    const b = $('#btn-decor');
    b.textContent = Table3D.estLeger() ? 'Décor : léger' : 'Décor : complet';
    b.setAttribute('aria-pressed', String(Table3D.estLeger()));
  };
  majBoutonDecor();
  $('#btn-decor').addEventListener('click', () => { Table3D.leger(!Table3D.estLeger()); majBoutonDecor(); });
  // Petit message en haut de l'écran, qui s'efface tout seul.
  let minuterieAvis = null;
  const avis = (texte) => {
    const a = $('#avis');
    a.textContent = texte;
    a.hidden = false;
    clearTimeout(minuterieAvis);
    minuterieAvis = setTimeout(() => { a.hidden = true; }, 6000);
  };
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
    // Dés des Neuf Royaumes : retour au choix du jeu (une partie en cours est abandonnée).
    if (window.Orlog && Orlog.actif) {
      if (Orlog.enPartie && !confirm(Reseau.enLigne() ? 'Quitter la partie en ligne ?' : 'Abandonner la partie en cours ?')) return;
      Orlog.quitter();
      return;
    }
    if (!confirm(Reseau.enLigne() ? 'Quitter la partie en ligne ?' : 'Abandonner la partie en cours ?')) return;
    if (!Reseau.enLigne()) Sauvegarde.effacer();
    Reseau.envoyer({ t: 'quitte' });
    Reseau.quitter();
    deconnexion = null;
    nouvelle();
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
    if (e.key === 'Escape' && selection) { selectionner(null); fermerModale(); }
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

  // ---------- Réalité virtuelle (voir vr.js) ----------
  // Dans le casque, la carte se prend en main au lieu de s'ouvrir dans la fenêtre d'action : mêmes coups, même réseau.
  VR.brancherJeu({
    joueur: () => (Reseau.enLigne() ? Reseau.moi() : Jeu.etat()?.courant ?? 0),
    peutJouer: () => {
      const s = Jeu.etat();
      return !!s && !enIntro && !deconnexion && s.phase === 'jeu' && aMoi(s);
    },
    jouer: (r, k, action, mi) => {
      selection = null;
      fermerModale();
      agir('jouer', r, k, action, mi);
    },
    marquer: marquerChoix,
    avis,
  });

  // Les icônes de ressource sont prêtes avant de dessiner la moindre carte.
  Icones.charger().catch(() => {}).then(() => {
    Table3D.init($('#scene'), {
      onSurvolDoigt: (x, y) => Curseurs.doigt(x, y),
      // La machine rame même au plus bas de la qualité : la table est passée d'elle-même en mode léger.
      surLegerAuto: () => {
        majBoutonDecor();
        avis('Ton ordinateur avait du mal : décor allégé pour que le jeu reste fluide. Le bouton « Décor » le remet.');
      },
      onClic: (r, k) => {
        if (enIntro || Jeu.etat().phase !== 'jeu' || !aMoi(Jeu.etat())) return;
        selectionner({ r, k });
        renderModale(Jeu.etat());
      },
    });
    brancherVues();
    Curseurs.demarrer();
    VR.demarrer();
    nouvelle();
  });
})();
