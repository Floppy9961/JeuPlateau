// Bruitages du jeu (fichiers de sons/), joués par Web Audio.
// Sons.jouer(nom, delai, reglages) programme le son `delai` ms plus tard, à l'horloge audio : précis même en cascade.
// Chaque lecture est indépendante : un son relancé avant la fin du précédent s'y superpose sans le couper.
const Sons = (() => {
  // volume : gain appliqué au fichier (certains sont enregistrés très bas) ; debut : blanc à sauter, en secondes ;
  // varie : écart aléatoire de hauteur et de volume, pour qu'un son répété ne sonne pas mécanique ;
  // filtre : fréquence de coupure (Hz) d'un passe-bas qui arrondit un son trop brillant.
  const SONS = {
    carte: { fichier: 'putSomething', volume: 0.3, varie: 0.08 },
    poser: { fichier: 'putSomething', volume: 0.8, varie: 0.04 },
    scie: { fichier: 'saw', volume: 0.32 },
    marteau: { fichier: 'hammer', volume: 0.3 },
    vente: { fichier: 'coinDrop', volume: 0.45 },
    achat: { fichier: 'ding', volume: 0.17, filtre: 1800, vitesse: 0.9 },
    tapisTombe: { fichier: 'loudWalkCarpet', volume: 0.32, varie: 0.05 },
    tapisDeroule: { fichier: 'unrollingCarpet', volume: 1.2, debut: 0.4, varie: 0.04 },
    livreOuvre: { fichier: 'bookPage', volume: 0.4 },
    livreFerme: { fichier: 'bookClosing', volume: 0.75 },
    ecrire: { fichier: 'write', volume: 2.5, debut: 0.1 },
  };

  let ctx = null;
  let sortie = null;
  let muet = false;
  try { muet = localStorage.getItem('sons-muet') === '1'; } catch { /* stockage indisponible */ }

  // Les fichiers sont téléchargés et décodés dès le chargement de la page, par un contexte hors ligne
  // (qui n'attend pas de geste de l'utilisateur) : ils sont prêts au premier son.
  const tampons = {};
  const decodeur = new (window.OfflineAudioContext || window.webkitOfflineAudioContext)(1, 1, 44100);
  // La version en un seul fichier (outils/construire-jeu.js) embarque les sons : SONS_INTEGRES.
  const integres = window.SONS_INTEGRES || {};
  for (const [nom, s] of Object.entries(SONS)) {
    fetch(integres[s.fichier] || `sons/${s.fichier}.mp3`).then((r) => r.arrayBuffer())
      .then((b) => decodeur.decodeAudioData(b))
      .then((t) => { tampons[nom] = t; })
      .catch(() => { /* fichier absent ou illisible : son muet */ });
  }

  // Le navigateur n'autorise le son qu'après un geste de l'utilisateur.
  function contexte() {
    if (!ctx) {
      const AC = window.AudioContext || window.webkitAudioContext;
      if (!AC) return null;
      ctx = new AC();
      // Le compresseur évite la saturation quand plusieurs sons forts se superposent.
      const comp = ctx.createDynamicsCompressor();
      comp.threshold.value = -10;
      comp.ratio.value = 6;
      sortie = ctx.createGain();
      sortie.gain.value = 0.8;
      sortie.connect(comp).connect(ctx.destination);
    }
    if (ctx.state === 'suspended') ctx.resume();
    return ctx;
  }
  // Safari sur iPhone ne débloque le son qu'à la fin d'un toucher.
  ['pointerdown', 'keydown', 'touchend', 'click'].forEach((t) => window.addEventListener(t, contexte, { capture: true }));

  const hasard = (ecart) => 1 + (Math.random() * 2 - 1) * ecart;

  // reglages.volume et reglages.vitesse multiplient ceux du son (ex. un plateau plus lourd qu'un socle) ;
  // reglages.duree (ms) coupe le son en fondu pour le caler sur une animation plus courte que lui.
  function jouer(nom, delai = 0, { volume = 1, vitesse = 1, duree } = {}) {
    const s = SONS[nom];
    if (muet || !s || !contexte() || ctx.state !== 'running' || !tampons[nom]) return;
    const t = ctx.currentTime + Math.max(0, delai) / 1000;
    const src = ctx.createBufferSource();
    src.buffer = tampons[nom];
    src.playbackRate.value = vitesse * (s.vitesse || 1) * hasard(s.varie || 0);
    const g = ctx.createGain();
    g.gain.value = s.volume * volume * hasard((s.varie || 0) * 2);
    let entree = src;
    if (s.filtre) {
      const f = ctx.createBiquadFilter();
      f.type = 'lowpass';
      f.frequency.value = s.filtre;
      f.Q.value = 0.5;
      entree = src.connect(f);
    }
    entree.connect(g).connect(sortie);
    src.start(t, s.debut || 0);
    if (duree) {
      const fin = t + duree / 1000;
      g.gain.setValueAtTime(g.gain.value, Math.max(t, fin - 0.15));
      g.gain.linearRampToValueAtTime(0.0001, fin);
      src.stop(fin + 0.02);
    }
  }

  function basculer() {
    muet = !muet;
    try { localStorage.setItem('sons-muet', muet ? '1' : '0'); } catch { /* stockage indisponible */ }
    return muet;
  }

  return { jouer, basculer, estMuet: () => muet };
})();
