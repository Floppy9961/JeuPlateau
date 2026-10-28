// Emblèmes des liens (chaînages) : un par carte constructible gratuitement.
// Le même emblème figure dans l'effet de la carte qui donne le lien et dans le prix de celle qu'il libère.
const Liens = (() => {
  // Pictogrammes tracés dans un carré de 24 : f = formes pleines, s = traits.
  const EMBLEMES = {
    "Tour d'archers":          { couleur: '#b8432f', s: 'M5 19 L18 6 M12.5 5.5 H18.5 V11.5 M5 19 L5 15.5 M5 19 L8.5 19 M7.5 16.5 L7.5 13 M7.5 16.5 L11 16.5' },
    'Remparts':                { couleur: '#6b7a8a', f: 'M4 20 V8 H7.5 V11 H10.2 V8 H13.8 V11 H16.5 V8 H20 V20 Z' },
    'Caserne fortifiée':       { couleur: '#8c2f3d', f: 'M12 3 L20 6 V12 C20 16.8 16.4 19.8 12 21.5 C7.6 19.8 4 16.8 4 12 V6 Z' },
    'Bibliothèque des sables': { couleur: '#2f6f9e', f: 'M3 6 C6 5 9 5 11.3 7 V20 C9 18.3 6 18.2 3 19 Z M12.7 7 C15 5 18 5 21 6 V19 C18 18.2 15 18.3 12.7 20 Z' },
    'Hospice':                 { couleur: '#2f9a6a', f: 'M9.5 4 H14.5 V9.5 H20 V14.5 H14.5 V20 H9.5 V14.5 H4 V9.5 H9.5 Z' },
    'Grand marché':            { couleur: '#c7901c', f: 'M9 3.5 H15 L13.4 7 C17.6 8.8 20 12.6 20 16 C20 19.3 16.8 21 12 21 C7.2 21 4 19.3 4 16 C4 12.6 6.4 8.8 10.6 7 Z' },
    'Thermes':                 { couleur: '#2a9bb8', f: 'M12 3 C16 8.8 19 12 19 15.3 C19 19.3 15.8 22 12 22 C8.2 22 5 19.3 5 15.3 C5 12 8 8.8 12 3 Z' },
    'Temple solaire':          { couleur: '#e07a1f', f: 'M12 7.3 A4.7 4.7 0 1 1 11.99 7.3 Z', s: 'M12 2 V4.6 M12 19.4 V22 M2 12 H4.6 M19.4 12 H22 M4.9 4.9 L6.8 6.8 M17.2 17.2 L19.1 19.1 M4.9 19.1 L6.8 17.2 M17.2 6.8 L19.1 4.9' },
    'Colisée':                 { couleur: '#9a6b3e', f: 'M3 21 V10 C3 5.4 7 3 12 3 C17 3 21 5.4 21 10 V21 H16 V12.5 C16 10 14.2 8.3 12 8.3 C9.8 8.3 8 10 8 12.5 V21 Z' },
    'Machines de siège':       { couleur: '#57616e', s: 'M12 4 A8 8 0 1 1 11.99 4 Z M12 4 V20 M4 12 H20 M6.4 6.4 L17.6 17.6 M6.4 17.6 L17.6 6.4' },
    'Cirque':                  { couleur: '#a8327a', s: 'M7 20.5 V12 A5 5 0 0 1 17 12 V20.5', large: true },
    'Trésorerie':              { couleur: '#7b8f1f', s: 'M8.5 4.5 A4 4 0 1 1 8.49 4.5 Z M11.3 11.3 L20 20 M16.2 16.2 L18.6 13.8 M18.4 18.4 L20.8 16' },
    'Mausolée':                { couleur: '#5b4a9e', f: 'M12 3 L22 20.5 H2 Z' },
    'Panthéon céleste':        { couleur: '#1f4f9c', f: 'M12 2.5 L14.6 9 L21.5 9.3 L16.1 13.6 L18 20.5 L12 16.5 L6 20.5 L7.9 13.6 L2.5 9.3 L9.4 9 Z' },
    'Sénat':                   { couleur: '#3d3d47', f: 'M2.5 8.5 L12 3 L21.5 8.5 Z M5 10 H8 V18 H5 Z M10.5 10 H13.5 V18 H10.5 Z M16 10 H19 V18 H16 Z M3 19.3 H21 V21.5 H3 Z' },
  };

  // Carte qui donne le lien, pour chaque carte libérée.
  const SOURCES = {};
  [...AGE_I, ...AGE_II, ...AGE_III, ...GUILDES].forEach((c) => c.liens.forEach((l) => { SOURCES[l] = c.name; }));

  const chemins = new Map();
  const chemin = (d) => {
    if (!chemins.has(d)) chemins.set(d, new Path2D(d));
    return chemins.get(d);
  };

  const teinte = (hex, f) => {
    const n = parseInt(hex.slice(1), 16);
    const c = [n >> 16, (n >> 8) & 255, n & 255].map((v) => Math.round(f > 0 ? v + (255 - v) * f : v * (1 + f)));
    return `rgb(${c.join(',')})`;
  };

  // Sceau rond centré en (cx, cy) : disque à la couleur du lien, cerclé d'or, pictogramme clair.
  function dessiner(ctx, cx, cy, r, cible) {
    const em = EMBLEMES[cible] || { couleur: '#6b5a45', s: 'M8 12 H16' };
    ctx.save();
    const g = ctx.createRadialGradient(cx - r * 0.35, cy - r * 0.35, r * 0.1, cx, cy, r);
    g.addColorStop(0, teinte(em.couleur, 0.32));
    g.addColorStop(1, teinte(em.couleur, -0.28));
    ctx.fillStyle = g;
    ctx.beginPath(); ctx.arc(cx, cy, r, 0, Math.PI * 2); ctx.fill();
    const or = ctx.createLinearGradient(cx - r, cy - r, cx + r, cy + r);
    or.addColorStop(0, '#f6dc8a');
    or.addColorStop(0.5, '#b8862e');
    or.addColorStop(1, '#f0cf6e');
    ctx.strokeStyle = or;
    ctx.lineWidth = Math.max(1, r * 0.16);
    ctx.beginPath(); ctx.arc(cx, cy, r - ctx.lineWidth / 2, 0, Math.PI * 2); ctx.stroke();

    // Le pictogramme occupe un peu plus de la moitié du disque.
    const k = (r * 1.2) / 24;
    ctx.translate(cx - 12 * k, cy - 12 * k);
    ctx.scale(k, k);
    ctx.shadowColor = 'rgba(0,0,0,.35)';
    ctx.shadowBlur = r * 0.12;
    ctx.shadowOffsetY = r * 0.05;
    ctx.fillStyle = '#fbf3df';
    ctx.strokeStyle = '#fbf3df';
    ctx.lineWidth = em.large ? 3.6 : 2.3;
    ctx.lineCap = 'round';
    ctx.lineJoin = 'round';
    if (em.f) ctx.fill(chemin(em.f));
    if (em.s) ctx.stroke(chemin(em.s));
    ctx.restore();
  }

  // Image (data URL) de l'emblème, pour l'interface HTML.
  const images = new Map();
  function image(cible) {
    if (!images.has(cible)) {
      const t = 64;
      const cv = document.createElement('canvas');
      cv.width = cv.height = t;
      dessiner(cv.getContext('2d'), t / 2, t / 2, t / 2 - 1, cible);
      images.set(cible, cv.toDataURL('image/png'));
    }
    return images.get(cible);
  }

  // Liens qu'un joueur possède sans avoir encore construit la carte qu'ils libèrent.
  function enAttente(j) {
    const construites = new Set(j.cartes.map((c) => c.name));
    return j.cartes.flatMap((c) => c.liens).filter((l) => !construites.has(l));
  }

  return {
    dessiner, image, enAttente,
    source: (cible) => SOURCES[cible] || null,
    titre: (cible) => `Lien : ${SOURCES[cible]} → ${cible} gratuit`,
  };
})();
