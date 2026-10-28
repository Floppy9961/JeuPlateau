// Jeu en ligne : connexion directe entre deux navigateurs (WebRTC, via PeerJS), sans serveur à nous.
// L'hôte crée la partie et reçoit un code ; l'invité saisit ce code pour le rejoindre.
// Les deux navigateurs font tourner le même moteur à partir de la même graine : seules les actions voyagent.
const Reseau = (() => {
  const PREFIXE = 'cites-rivales-';
  // Pas de 0/O ni de 1/I/L : un code qui se lit et se dicte sans erreur.
  const LETTRES = 'ABCDEFGHJKMNPQRSTUVWXYZ23456789';
  const LONGUEUR_CODE = 5;

  let peer = null;
  let ouverture = null;    // promesse tenue quand le service de connexion a accepté notre identifiant
  let mode = null;         // 'creer' | 'rejoindre' : ce pour quoi le peer a été ouvert
  let code = null;         // code de la partie, côté hôte
  let quandInvite = null;  // hôte : appelé quand l'adversaire se présente
  let conn = null;
  let moi = null;          // 0 : hôte (joueur 1), 1 : invité (joueur 2) ; null hors ligne
  let surMessage = () => {};
  let surFermeture = () => {};

  const genererCode = () => Array.from({ length: LONGUEUR_CODE },
    () => LETTRES[Math.floor(Math.random() * LETTRES.length)]).join('');
  const normaliser = (c) => c.toUpperCase().replace(/[^A-Z0-9]/g, '');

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

  // Ouvre la liaison avec le service de connexion dès que le joueur choisit « créer » ou « rejoindre » :
  // elle est prête le temps qu'il écrive son nom, et le code de l'hôte s'affiche aussitôt.
  function preparer(m) {
    if (peer && mode === m && !peer.destroyed && !peer.disconnected) return;
    quitter();
    mode = m;
    code = m === 'creer' ? genererCode() : null;
    const p = m === 'creer' ? new Peer(PREFIXE + code) : new Peer();
    peer = p;
    ouverture = new Promise((ok, ko) => {
      p.on('open', ok);
      p.on('error', (e) => ko(erreur(e)));
    });
    ouverture.catch(() => {});
    if (m === 'creer') {
      p.on('connection', (c) => {
        // Une seule partie à la fois : un deuxième visiteur est éconduit.
        if (conn) return c.on('open', () => c.close());
        c.on('open', () => {
          moi = 0;
          brancher(c);
        });
        c.on('data', (msg) => { if (msg && msg.t === 'salut' && quandInvite) quandInvite(msg.nom); });
      });
    }
  }

  // Rend le code de la partie ; quand(nom) est appelé quand l'adversaire se présente.
  async function creer(quand) {
    quandInvite = quand;
    preparer('creer');
    try {
      await ouverture;
    } catch (e) {
      // Code déjà pris (rarissime) : on en tire un autre.
      quitter();
      quandInvite = quand;
      preparer('creer');
      await ouverture;
    }
    return code;
  }

  async function rejoindre(c, nom) {
    preparer('rejoindre');
    await ouverture;
    const p = peer;
    return new Promise((ok, ko) => {
      // « Aucune partie avec ce code » arrive par le peer, pas par la connexion.
      const echec = (e) => ko(erreur(e));
      p.once('error', echec);
      const cx = p.connect(PREFIXE + normaliser(c), { reliable: true, serialization: 'json' });
      cx.on('open', () => {
        p.off('error', echec);
        moi = 1;
        brancher(cx);
        cx.send({ t: 'salut', nom });
        ok();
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
    ouverture = null;
    mode = null;
    code = null;
    quandInvite = null;
    moi = null;
    if (p) p.destroy();
  }

  return {
    preparer, creer, rejoindre, envoyer, quitter, normaliser,
    LONGUEUR_CODE,
    enLigne: () => moi !== null,
    moi: () => moi,
    surMessage: (f) => { surMessage = f; },
    surFermeture: (f) => { surFermeture = f; },
  };
})();
