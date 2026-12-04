/* Bianchi Automotores · Catálogo público sincronizado en vivo con Firestore.
   - Si firebase-config.js todavía tiene valores de ejemplo, respeta el catálogo estático actual de index.html.
   - Con Firebase configurado, escucha la colección pública `catalogo` (con caché local IndexedDB)
     y renderiza las tarjetas con el mismo diseño, filtros, botón "Ver más", WhatsApp y Meta Pixel de Bianchi.
   - Las galerías (`galeria/{id}`) se cargan bajo demanda cuando cada tarjeta entra en pantalla. */
(function () {
  'use strict';
  const cfg = window.BIANCHI_FIREBASE_CONFIG;
  const grid = document.getElementById('catalogGrid');
  if (!cfg || !grid || !cfg.apiKey || !cfg.projectId || /^PEGAR_/i.test(cfg.apiKey) || /^PEGAR_/i.test(cfg.projectId)) {
    return;
  }

  const BASE = 'https://www.gstatic.com/firebasejs/10.14.1/';
  const WA_NUMBER = '5493814670641';
  const nf = new Intl.NumberFormat('es-AR');
  const esc = s => String(s == null ? '' : s).replace(/[&<>"']/g, c => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]));

  function mapCat(c) {
    if (c === 'pickup' || c === 'moto' || c === 'utilitario' || c === 'auto') return c;
    return 'auto';
  }

  function slide(src, alt, lazy) {
    return `<img src="${esc(src)}" alt="${esc(alt)}"${lazy ? ' loading="lazy"' : ''} decoding="async" draggable="false">`;
  }

  function card(c, idx) {
    const reservado = c.estado === 'senado';
    const cat = mapCat(c.categoria);
    const brand = c.marca || '';
    const model = [c.modelo, c.version].filter(Boolean).join(' ')
      || (c.titulo || '').replace(new RegExp('^' + brand.replace(/[.*+?^${}()|[\]\\]/g, '\\$&') + '\\s*', 'i'), '').trim()
      || c.titulo || '';
    const anio = c.anio ? String(c.anio) : '';
    const extraText = c.extra ? c.extra : (Number(c.km) > 0 ? nf.format(c.km) + ' km' : '');
    const subParts = [anio ? 'Mod. ' + anio : '', extraText].filter(Boolean);
    const subText = subParts.join(' · ');
    const ovSmall = [anio ? 'MOD. ' + anio : '', extraText ? extraText.toUpperCase() : ''].filter(Boolean).join(' · ');
    const fullTitle = [brand, model, anio].filter(Boolean).join(' ');
    const waText = encodeURIComponent('Hola, vi la web y quiero información sobre el ' + fullTitle);
    const badgeHTML = reservado
      ? '<span class="cat-badge cat-badge--res">Reservado / Señado</span>'
      : `<span class="cat-badge">${esc(c.etiqueta || 'Disponible')}</span>`;
    const n = Math.min(8, Number(c.nfotos) || (Array.isArray(c.imagenes) ? c.imagenes.length : 0) || 0);
    const extraCls = idx >= 4 ? ' cat-extra' : '';
    const delay = ((idx % 4) * 0.08).toFixed(2) + 's';

    return `
      <div class="cat-card${extraCls}${reservado ? ' cat-card--res' : ''}" data-category="${esc(cat)}" data-id="${esc(c.id)}" data-n="${n}" data-aos="fade-up" style="--delay:${delay}">
        <div class="cat-img-wrap">
          <div class="cat-media">${slide(c.foto || 'LOGO.png', fullTitle, idx > 3)}</div>
          ${badgeHTML}
          <span class="cat-watermark">Bianchi Automotores</span>
          <div class="cat-overlay">
            <p class="cat-ov-brand">${esc(brand)}</p>
            <h3 class="cat-ov-name">${esc(model.toUpperCase())}${ovSmall ? `<br><small>${esc(ovSmall)}</small>` : ''}</h3>
          </div>
        </div>
        <div class="cat-info">
          <div class="cat-brand">${esc(brand)}</div>
          <p class="cat-model">${esc(model)}${subText ? ` <span>${esc(subText)}</span>` : ''}</p>
          <a href="https://wa.me/${WA_NUMBER}?text=${waText}" target="_blank" class="btn-cat-wa">
            <i class="fab fa-whatsapp"></i> Quiero información
          </a>
        </div>
      </div>`;
  }

  /* ---------- Carrusel multi-foto (delegado) ---------- */
  function go(box, to) {
    const n = box.querySelectorAll('.cat-track img').length;
    if (n < 2) return;
    const i = (to + n) % n;
    box.dataset.i = i;
    box.querySelector('.cat-track').style.transform = 'translateX(-' + (i * 100) + '%)';
    box.querySelectorAll('.cat-dots i').forEach((d, k) => d.classList.toggle('on', k === i));
  }
  grid.addEventListener('click', e => {
    const b = e.target.closest('.cat-nav');
    if (!b) return;
    e.preventDefault(); e.stopPropagation();
    const box = b.closest('.cat-img-wrap');
    go(box, (+box.dataset.i || 0) + (b.classList.contains('cat-nav--next') ? 1 : -1));
  });
  let tx = 0, ty = 0, tb = null, moved = false;
  grid.addEventListener('touchstart', e => {
    tb = e.target.closest('.has-gallery'); if (!tb) return;
    tx = e.touches[0].clientX; ty = e.touches[0].clientY; moved = false;
  }, { passive: true });
  grid.addEventListener('touchmove', e => { if (tb && Math.abs(e.touches[0].clientX - tx) > 10) moved = true; }, { passive: true });
  grid.addEventListener('touchend', e => {
    if (!tb) return;
    const t = e.changedTouches[0], dx = t.clientX - tx, dy = t.clientY - ty;
    if (Math.abs(dx) > 40 && Math.abs(dx) > Math.abs(dy) * 1.2) { e.stopPropagation(); go(tb, (+tb.dataset.i || 0) + (dx < 0 ? 1 : -1)); }
    tb = null;
  });
  grid.addEventListener('click', e => { if (moved && e.target.closest('.has-gallery')) { e.stopPropagation(); e.preventDefault(); } moved = false; }, true);

  function upgrade(cardEl, imgs) {
    const box = cardEl.querySelector('.cat-img-wrap');
    if (!box || box.classList.contains('has-gallery')) return;
    const media = box.querySelector('.cat-media'), first = media && media.querySelector('img');
    if (!media || !first || imgs.length < 2) return;
    const alt = first.getAttribute('alt') || '';
    media.innerHTML = '<div class="cat-track">' + slide(first.getAttribute('src'), alt, false)
      + imgs.slice(1, 8).map(s => slide(s, alt, true)).join('') + '</div>';
    box.classList.add('has-gallery');
    box.dataset.i = '0';
    const n = media.querySelectorAll('img').length;
    media.insertAdjacentHTML('afterend',
      '<button type="button" class="cat-nav cat-nav--prev" aria-label="Foto anterior">&#10094;</button>'
      + '<button type="button" class="cat-nav cat-nav--next" aria-label="Foto siguiente">&#10095;</button>'
      + '<div class="cat-dots">' + Array.from({ length: n }, (_, i) => `<i${i ? '' : ' class="on"'}></i>`).join('') + '</div>');
  }

  let lastSig = '', rendered = false, io = null, galFetch = null;
  const galCache = new Map();

  function observeGalleries() {
    if (io) io.disconnect();
    if (!('IntersectionObserver' in window)) return;
    io = new IntersectionObserver(es => es.forEach(e => {
      if (!e.isIntersecting) return;
      io.unobserve(e.target);
      loadGallery(e.target);
    }), { rootMargin: '300px 0px' });
    grid.querySelectorAll('.cat-card[data-n]').forEach(a => { if ((+a.dataset.n || 0) > 1) io.observe(a); });
  }

  async function loadGallery(cardEl) {
    const id = cardEl.dataset.id;
    if (!id || !galFetch) return;
    try {
      if (!galCache.has(id)) galCache.set(id, galFetch(id));
      const imgs = await galCache.get(id);
      if (imgs && imgs.length > 1 && cardEl.isConnected) upgrade(cardEl, imgs);
    } catch (e) { galCache.delete(id); }
  }

  function render(list) {
    if (!list.length) return; // si todavía no se cargó stock en Firestore, conservar vista actual
    const sig = JSON.stringify(list.map(c => [c.id, c.estado, c.foto && c.foto.length, c.nfotos, c.titulo, c.anio, c.km, c.etiqueta, c.extra, c.categoria, c.orden]));
    if (sig === lastSig && rendered) return;
    lastSig = sig; rendered = true;
    grid.innerHTML = list.map(card).join('');
    if (window.BianchiCatalog) window.BianchiCatalog.refresh();
    observeGalleries();
    list.forEach(c => {
      if (Array.isArray(c.imagenes) && c.imagenes.length > 1) {
        const el = grid.querySelector('.cat-card[data-id="' + c.id + '"]');
        if (el) upgrade(el, c.imagenes);
      }
    });
  }

  (async function () {
    try {
      const [{ initializeApp }, fs] = await Promise.all([
        import(BASE + 'firebase-app.js'),
        import(BASE + 'firebase-firestore.js')
      ]);
      const app = initializeApp(cfg);
      let db;
      try { db = fs.initializeFirestore(app, { localCache: fs.persistentLocalCache({ tabManager: fs.persistentMultipleTabManager() }) }); }
      catch (e) { db = fs.getFirestore(app); }
      galFetch = async id => {
        const s = await fs.getDoc(fs.doc(db, 'galeria', id));
        return s.exists() ? s.data().imagenes : null;
      };
      fs.onSnapshot(fs.collection(db, 'catalogo'), snap => {
        if (snap.empty && snap.metadata.fromCache) return;
        const list = snap.docs.map(d => Object.assign({ id: d.id }, d.data())).sort((a, b) => (a.orden || 0) - (b.orden || 0));
        render(list);
      }, err => { console.warn('Catálogo en vivo no disponible, se mantiene el catálogo estático.', err); });
    } catch (e) { console.warn('Firebase no pudo cargarse para el catálogo en vivo.', e); }
  })();
})();
