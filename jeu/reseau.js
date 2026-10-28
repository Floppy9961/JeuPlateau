// Jeu en ligne : connexion directe entre deux navigateurs (WebRTC, via PeerJS), sans serveur à nous.
// L'hôte crée la partie et reçoit un code ; l'invité saisit ce code pour le rejoindre.
// Les deux navigateurs font tourner le même moteur à partir de la même graine : seules les actions voyagent.
const Reseau = (() => {
  const PREFIXE = 'cites-rivales-';
  // Pas de 0/O ni de 1/I/L : un code qui se lit et se dicte sans erreur.
  const LETTRES = 'ABCDEFGHJKMNPQRSTUVWXYZ23456789';
  const LONGUEUR_CODE = 5;

  let peer = null;
  let conn = null;
  let moi = null;          // 0 : hôte (joueur 1), 1 : invité (joueur 2) ; null hors ligne
  let surMessage = () => {};
  let surFermeture = () => {};

  const genererCode = () => Array.from({ length: LONGUEUR_CODE },
    () => LETTRES[Math.floor(Math.random() * LETTRES.length)]).join('');
  const normaliser = (code) => code.toUpperCase().replace(/[^A-Z0-9]/g, '');

  const MESSAGES_ERREUR = {
    'peer-unavailable': 'Aucune partie avec ce code.',
    'unavailable-id': 'Ce code est déjà pris, réessaie.',
    network: 'Connexion au service impossible. Vérifie ta connexion Internet.',
    'server-error': 'Le service de connexion ne répond pas.',
    'browser-incompatible': 'Ce navigateur ne permet pas le jeu en ligne.',
  };
  const erreur = (e) => new Error(MESSAGES_ERREUR[e && e.type] || 'La connexion a échoué.');

  function brancher(c) {
    conn = c;
    c.on('data', (msg) => surMessage(msg));
    c.on('close', () => {
      if (conn !== c) return;
      conn = null;
      surFermeture();
    });
  }

  // Ouvre la partie et rend son code ; quandInvite(nom) est appelé quand l'adversaire se présente.
  function creer(quandInvite) {
    quitter();
    const code = genererCode();
    return new Promise((ok, ko) => {
      peer = new Peer(PREFIXE + code);
      peer.on('open', () => ok(code));
      peer.on('error', (e) => ko(erreur(e)));
      peer.on('connection', (c) => {
        // Une seule partie à la fois : un deuxième visiteur est éconduit.
        if (conn) return c.on('open', () => c.close());
        c.on('open', () => {
          moi = 0;
          brancher(c);
        });
        c.on('data', (msg) => { if (msg && msg.t === 'salut') quandInvite(msg.nom); });
      });
    });
  }

  function rejoindre(code, nom) {
    quitter();
    return new Promise((ok, ko) => {
      peer = new Peer();
      peer.on('error', (e) => ko(erreur(e)));
      peer.on('open', () => {
        const c = peer.connect(PREFIXE + normaliser(code), { reliable: true });
        c.on('open', () => {
          moi = 1;
          brancher(c);
          c.send({ t: 'salut', nom });
          ok();
        });
      });
    });
  }

  function envoyer(msg) {
    if (conn && conn.open) conn.send(msg);
  }

  function quitter() {
    const p = peer;
    conn = null;
    peer = null;
    moi = null;
    if (p) p.destroy();
  }

  return {
    creer, rejoindre, envoyer, quitter, normaliser,
    LONGUEUR_CODE,
    enLigne: () => moi !== null,
    moi: () => moi,
    surMessage: (f) => { surMessage = f; },
    surFermeture: (f) => { surFermeture = f; },
  };
})();
