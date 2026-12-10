/* =====================================================================
   Bianchi Automotores · Capa de datos del Panel Admin — FIREBASE (Auth + Firestore)
   ---------------------------------------------------------------------
   SDK modular v10 por CDN (import dinámico, funciona en sitio estático en Vercel sin npm).

   Colecciones de Firestore:
     vehiculos/{id}           datos internos del vehículo (staff)            <- UI: "vehicles"
     operaciones/{id}         señas / reservas / operaciones / pagos (staff) <- UI: "reservations"
     deudas/{id}              cuentas corrientes de clientes (staff)         <- UI: "receivables"
     archivos/{vehId__tipo}   comprobantes PDF/PNG/JPG adjuntos (staff)
     costos/{id}              costo de toma y venta final (SOLO admin)       <- costoARS/costoUSD/precioVentaUSD
     catalogo/{id}            espejo PÚBLICO sin datos internos; lo lee index.html en vivo
     galeria/{id}             galería pública bajo demanda
     fotos/{id}               galería completa para el CRM (staff)
     config/general           tipo de cambio y ajustes
   Reglas de seguridad: ver firestore.rules
   ===================================================================== */
(function (global) {
  'use strict';

  const FB_BASE = 'https://www.gstatic.com/firebasejs/10.14.1/';
  const COL = { vehicles: 'vehiculos', reservations: 'operaciones', receivables: 'deudas' };
  const COST_FIELDS = ['costoARS', 'costoUSD', 'precioVentaUSD'];
  const DEFAULT_SETTINGS = { tc: 1400 };
  const PUBLIC_STATES = ['disponible', 'senado']; // lo que se muestra en index.html

  const pad = n => String(n).padStart(2, '0');
  const isoDate = d => `${d.getFullYear()}-${pad(d.getMonth() + 1)}-${pad(d.getDate())}`;
  const addDays = n => { const d = new Date(); d.setDate(d.getDate() + n); return isoDate(d); };
  const uid = p => p + '_' + Date.now().toString(36) + Math.random().toString(36).slice(2, 7);
  const clone = o => JSON.parse(JSON.stringify(o));

  function isFirebaseConfigured() {
    const c = global.BIANCHI_FIREBASE_CONFIG;
    return !!(c && c.apiKey && c.projectId && !/^PEGAR_/i.test(c.apiKey) && !/^PEGAR_/i.test(c.projectId));
  }

  /* ---------- modelo ---------- */
  function blankVehicle() {
    return {
      dominio: '', marca: '', modelo: '', version: '', anio: new Date().getFullYear(), km: 0,
      color: '', chasis: '', motor: '', ubicacion: '', segundaLlave: false,
      estado: 'disponible', origen: 'propio', consignante: '', fechaIngreso: isoDate(new Date()), fechaVenta: '',
      listaARS: 0, listaUSD: 0, minARS: 0, minUSD: 0, gastosARS: 0, gastosUSD: 0,
      costoARS: 0, costoUSD: 0, precioVentaUSD: 0,
      categoria: 'auto', foto: '', nfotos: 0, etiqueta: '', extra: '', orden: 0,
      docs: { titulo: false, cedula: false, f08: false, f12: false, informe: false, informeMulta: false, duplicado: false, manuales: false },
      gastosItems: [], archivos: {},
      deudaPatentes: { monto: 0, paga: 'agencia' },
      deudaMultas: { monto: 0, paga: 'agencia' }
    };
  }
  function normalizeVehicle(v) {
    const b = blankVehicle();
    const docs = Object.assign(b.docs, v.docs);
    delete docs.libreDeudaPrenda; // ítem eliminado del checklist
    return Object.assign(b, v, {
      docs: docs,
      deudaPatentes: Object.assign(b.deudaPatentes, v.deudaPatentes),
      deudaMultas: Object.assign(b.deudaMultas, v.deudaMultas)
    });
  }
  /** Título público: "TOYOTA COROLLA XLI CVT" (respeta 120i y 4x4). */
  function publicTitle(v) {
    return [v.marca, v.modelo, v.version].filter(Boolean).join(' ').toUpperCase()
      .replace(/(\d)I\b/g, '$1i').replace(/(\d)X(\d)/g, '$1x$2');
  }
  /** Espejo público LIVIANO: SOLO datos aptos para la web, con la portada en miniatura (o ruta). null = no se publica.
   *  La galería completa va aparte en `galeria/{id}` y se carga bajo demanda, para que el listado pese pocos KB. */
  function toPublic(v) {
    if (PUBLIC_STATES.indexOf(v.estado) < 0) return null;
    return {
      marca: v.marca || '',
      modelo: v.modelo || '',
      version: v.version || '',
      titulo: publicTitle(v),
      categoria: v.categoria || 'auto',
      anio: v.anio || '',
      km: v.km || 0,
      foto: v.foto || '',
      nfotos: v.nfotos || 0,
      etiqueta: v.etiqueta || '',
      extra: v.extra || '',
      estado: v.estado,
      orden: v.orden || 0
    };
  }

  /* Catálogo base inicial (10 unidades) */
  const SEED = [
    ['cat01', 'Nissan', 'March', 'Active', 2016, 0, 'auto', '', '', 'CAT22.png', 1],
    ['cat02', 'Toyota', 'Corolla', 'XLI CVT', 2025, 0, 'auto', '', '', 'CAT25.jpg', 2],
    ['cat03', 'Toyota', 'Etios', '', 2018, 0, 'auto', '', '', 'CAT23.jpg', 3],
    ['cat04', 'Ford', 'EcoSport', 'Titanium', 2016, 0, 'auto', '', 'Nafta 1.6', 'CAT10.png', 4],
    ['cat05', 'Volkswagen', 'Gol Trend', '', 2017, 0, 'auto', '', '', 'CAT30.jpg', 5],
    ['cat06', 'Volkswagen', 'Amarok', 'V6', 2023, 0, 'pickup', '', '', 'CAT26.jpg', 6],
    ['cat07', 'Volkswagen', 'Amarok', 'V6 Highline', 2021, 80000, 'pickup', '', '80.000 km', 'CAT28.png', 7],
    ['cat08', 'Volkswagen', 'Amarok', 'Comfortline 4x2', 2020, 0, 'pickup', '', '', 'CAT29.png', 8],
    ['cat09', 'Volkswagen', 'Amarok', 'Highline', 2017, 0, 'pickup', '', 'Pick-up 4x4', 'CAT3.png', 9],
    ['cat10', 'GasGas', '250', '', 2024, 0, 'moto', '', '35 horas', 'CAT21.png', 10]
  ];

  /* Nuevos ingresos cargados desde archivos del repositorio (se importan una sola vez a Firestore al abrir el CRM) */
  const EXTRA_SEEDS = [
    ['cat31', 'Ford', 'Ranger', 'XLT AT', 2025, 20000, 'pickup', '', '20.000 km', 'CAT31.jpg', -4],
    ['cat32', 'Peugeot', '208', 'Allure 1.6 16v', '', 100000, 'auto', '', '100.000 km', 'CAT32.jpg', -3],
    ['cat33', 'Ford', 'Ka', 'S', 2018, 80000, 'auto', '', '80.000 km', 'CAT33.jpg', -2],
    ['cat34', 'Toyota', 'Etios', 'Versión X', 2018, 117000, 'auto', '', '117.000 km', 'CAT34.jpg', -1]
  ];

  /* ---------- Firebase (carga perezosa) ---------- */
  let fbPromise = null;
  function getFb() {
    if (!fbPromise) {
      fbPromise = (async () => {
        if (!isFirebaseConfigured()) {
          throw new Error('Configurá tus credenciales de Firebase en firebase-config.js antes de ingresar.');
        }
        const [app, auth, fs] = await Promise.all([
          import(FB_BASE + 'firebase-app.js'),
          import(FB_BASE + 'firebase-auth.js'),
          import(FB_BASE + 'firebase-firestore.js')
        ]);
        const a = app.initializeApp(global.BIANCHI_FIREBASE_CONFIG);
        // Caché persistente (IndexedDB): las aperturas siguientes muestran los datos al instante y solo se bajan los cambios.
        let db;
        try { db = fs.initializeFirestore(a, { localCache: fs.persistentLocalCache({ tabManager: fs.persistentMultipleTabManager() }) }); }
        catch (e) { db = fs.getFirestore(a); }
        return { auth, fs, authI: auth.getAuth(a), db };
      })().catch(e => { fbPromise = null; throw e; });
    }
    return fbPromise;
  }

  /* ---------- Auth ---------- */
  function sessionFrom(u) {
    const email = u.email || '';
    const admin = /admin/i.test(email);
    return {
      uid: u.uid, user: email, role: admin ? 'admin' : 'vendedor',
      label: admin ? 'Administrador / Dueño' : 'Vendedor / Gestoría'
    };
  }
  function authMsg(e) {
    const m = {
      'auth/invalid-credential': 'Email o contraseña incorrectos.',
      'auth/wrong-password': 'Email o contraseña incorrectos.',
      'auth/user-not-found': 'Email o contraseña incorrectos.',
      'auth/invalid-email': 'El email no es válido.',
      'auth/user-disabled': 'Este usuario está deshabilitado.',
      'auth/too-many-requests': 'Demasiados intentos. Probá de nuevo en unos minutos.',
      'auth/network-request-failed': 'Sin conexión. Revisá tu internet.'
    };
    return m[e && e.code] || ('No se pudo iniciar sesión (' + ((e && e.code) || (e && e.message) || 'error') + ').');
  }
  const Auth = {
    async login({ user, password }) {
      if (!user || !password) throw new Error('Ingresá email y contraseña.');
      const f = await getFb();
      try { await f.auth.signInWithEmailAndPassword(f.authI, user.trim(), password); }
      catch (e) { throw new Error(authMsg(e)); }
    },
    async logout() { const f = await getFb(); await f.auth.signOut(f.authI); },
    /** cb(session | null) cada vez que cambia la sesión (también al recargar la página). */
    async onChange(cb) {
      const f = await getFb();
      f.auth.onAuthStateChanged(f.authI, u => cb(u ? sessionFrom(u) : null));
    }
  };

  /* ---------- estado local sincronizado en vivo ---------- */
  const st = { role: 'vendedor', raw: { vehicles: [], reservations: [], receivables: [] }, costos: {}, settings: Object.assign({}, DEFAULT_SETTINGS), unsubs: [], ready: false };
  const listeners = {};
  function emit(name) { (listeners[name] || []).forEach(fn => { try { fn(); } catch (e) { console.error(e); } }); }
  function subscribe(name, fn) {
    (listeners[name] = listeners[name] || []).push(fn);
    return () => { listeners[name] = listeners[name].filter(f => f !== fn); };
  }
  function view(col) {
    if (col !== 'vehicles') return st.raw[col];
    return st.raw.vehicles.map(v => {
      const n = normalizeVehicle(v);
      if (st.role === 'admin') return Object.assign(n, st.costos[v.id] || {});
      COST_FIELDS.forEach(k => delete n[k]);
      return n;
    });
  }

  function seedToVehicle(s) {
    const v = Object.assign(blankVehicle(), {
      marca: s[1], modelo: s[2], version: s[3], anio: s[4], km: s[5], categoria: s[6],
      etiqueta: s[7] || '', extra: s[8] || '', foto: s[9], orden: s[10], creadoEn: Date.now()
    });
    COST_FIELDS.forEach(k => delete v[k]);
    return v;
  }

  async function seedVehicles(f) {
    const { fs, db } = f, batch = fs.writeBatch(db);
    [...EXTRA_SEEDS, ...SEED].forEach(s => {
      const id = s[0], v = seedToVehicle(s);
      batch.set(fs.doc(db, 'vehiculos', id), v);
      batch.set(fs.doc(db, 'catalogo', id), toPublic(v));
    });
    await batch.commit();
  }

  /** Importa una sola vez los ingresos nuevos agregados por archivo (EXTRA_SEEDS) sin recrear unidades ya borradas. */
  async function syncExtraSeeds(f, session) {
    const { fs, db } = f;
    const imported = Array.isArray(st.settings.importedSeeds) ? st.settings.importedSeeds : [];
    const existingIds = new Set(st.raw.vehicles.map(v => v.id));
    const existingFotos = new Set(st.raw.vehicles.map(v => v.foto));
    const pending = EXTRA_SEEDS.filter(s => !imported.includes(s[0]) && !existingIds.has(s[0]) && !existingFotos.has(s[9]));
    if (!pending.length) return;
    const batch = fs.writeBatch(db);
    pending.forEach(s => {
      const id = s[0], v = seedToVehicle(s);
      batch.set(fs.doc(db, 'vehiculos', id), v);
      batch.set(fs.doc(db, 'catalogo', id), toPublic(v));
    });
    if (session.role === 'admin') {
      const nextImported = Array.from(new Set(imported.concat(EXTRA_SEEDS.map(s => s[0]))));
      batch.set(fs.doc(db, 'config', 'general'), { importedSeeds: nextImported }, { merge: true });
    }
    await batch.commit();
  }

  /** Inicia las suscripciones en vivo. Resuelve cuando llegaron los primeros datos. Seed automático si no hay vehículos. */
  async function start(session) {
    const f = await getFb(), { fs, db } = f;
    stop();
    st.role = session.role; st.ready = false;
    const watch = (key, ref, onData, extraCheck) => new Promise((resolve, reject) => {
      let first = true, seeding = false;
      const un = fs.onSnapshot(ref, async snap => {
        onData(snap);
        if (extraCheck && snap.empty && !snap.metadata.fromCache && !seeding) {
          seeding = true;
          try { await seedVehicles(f); } catch (e) { first = false; return reject(e); }
          return; // el siguiente snapshot (ya con datos) resuelve
        }
        if (first) { first = false; resolve(); } else if (st.ready) emit(key);
      }, err => { if (first) { first = false; reject(err); } else console.error(err); });
      st.unsubs.push(un);
    });

    const jobs = [
      watch('vehicles', fs.collection(db, COL.vehicles), s => { st.raw.vehicles = s.docs.map(d => ({ id: d.id, ...d.data() })); }, true),
      watch('reservations', fs.collection(db, COL.reservations), s => { st.raw.reservations = s.docs.map(d => ({ id: d.id, ...d.data() })); }),
      watch('receivables', fs.collection(db, COL.receivables), s => { st.raw.receivables = s.docs.map(d => ({ id: d.id, ...d.data() })); }),
      watch('settings', fs.doc(db, 'config', 'general'), s => { st.settings = Object.assign({}, DEFAULT_SETTINGS, s.exists() ? s.data() : {}); })
    ];
    if (session.role === 'admin') {
      jobs.push(watch('vehicles', fs.collection(db, 'costos'), s => { st.costos = {}; s.docs.forEach(d => { st.costos[d.id] = d.data(); }); }));
    }
    try { await Promise.all(jobs); } catch (e) { stop(); throw e; }
    st.ready = true;
    try { await syncExtraSeeds(f, session); } catch (e) { console.warn('No se pudieron importar nuevos seeds:', e); }
  }
  function stop() {
    st.unsubs.forEach(u => { try { u(); } catch (e) { /* noop */ } });
    st.unsubs = []; st.ready = false; st.costos = {};
    st.raw = { vehicles: [], reservations: [], receivables: [] };
  }

  /* ---------- Db ---------- */
  const Db = {
    start, stop, subscribe,
    list(col) { return Promise.resolve(clone(view(col))); },
    get(col, id) { return Promise.resolve(clone(view(col).find(x => x.id === id) || null)); },

    /** Inserta (sin id) o actualiza. Para vehículos mantiene sincronizados costos (admin) y el espejo público. */
    async save(col, obj) {
      const { fs, db } = await getFb();
      const rec = clone(obj), isNew = !rec.id;
      const ref = isNew ? fs.doc(fs.collection(db, COL[col])) : fs.doc(db, COL[col], rec.id);
      rec.id = ref.id;
      if (col !== 'vehicles') { const { id, ...data } = rec; await fs.setDoc(ref, data); return rec; }

      if (isNew) { rec.orden = -Math.floor(Date.now() / 1000); rec.creadoEn = Date.now(); } // nuevos primero en la web
      const costs = {};
      COST_FIELDS.forEach(k => { if (k in rec) { costs[k] = rec[k]; delete rec[k]; } });
      // Galería: array = reemplazar; undefined = no tocar. Las fotos viven en `fotos/{id}` (staff) y `galeria/{id}` (público).
      const gal = Array.isArray(rec.imagenes) ? rec.imagenes.slice() : null;
      delete rec.imagenes;
      if (gal) { rec.nfotos = gal.length; if (!rec.foto) rec.foto = gal[0] || ''; }
      const { id, ...data } = rec; data.actualizado = Date.now();
      const batch = fs.writeBatch(db);
      batch.set(ref, data);
      if (st.role === 'admin' && Object.keys(costs).length) batch.set(fs.doc(db, 'costos', ref.id), costs);
      const fref = fs.doc(db, 'fotos', ref.id), gref = fs.doc(db, 'galeria', ref.id);
      if (gal) { if (gal.length) batch.set(fref, { imagenes: gal }); else batch.delete(fref); }
      const pub = toPublic(rec), cref = fs.doc(db, 'catalogo', ref.id);
      if (pub) {
        batch.set(cref, pub);
        if (gal) { if (gal.length > 1) batch.set(gref, { imagenes: gal }); else batch.delete(gref); }
      } else { batch.delete(cref); batch.delete(gref); }
      await batch.commit();
      return Object.assign({}, rec, costs);
    },
    /** Galería completa de un vehículo (se pide solo al abrir la ficha). null si no existe. */
    async getFotos(vehicleId) {
      const { fs, db } = await getFb();
      const s = await fs.getDoc(fs.doc(db, 'fotos', vehicleId));
      return s.exists() && Array.isArray(s.data().imagenes) ? s.data().imagenes : null;
    },
    async remove(col, id) {
      const { fs, db } = await getFb();
      if (col !== 'vehicles') return fs.deleteDoc(fs.doc(db, COL[col], id));
      const batch = fs.writeBatch(db);
      batch.delete(fs.doc(db, 'vehiculos', id));
      batch.delete(fs.doc(db, 'catalogo', id));
      batch.delete(fs.doc(db, 'fotos', id));
      batch.delete(fs.doc(db, 'galeria', id));
      ['titulo', 'informe', 'informeMulta'].forEach(t => batch.delete(fs.doc(db, 'archivos', id + '__' + t)));
      if (st.role === 'admin') batch.delete(fs.doc(db, 'costos', id));
      await batch.commit();
    },

    /* Comprobantes (Título, Informe de dominio, Informe de multa): un documento por archivo en `archivos/{vehiculoId__tipo}` */
    async saveArchivo(vehicleId, tipo, obj) {
      const f = await getFb(), { fs, db } = f;
      const u = f.authI.currentUser;
      await fs.setDoc(fs.doc(db, 'archivos', vehicleId + '__' + tipo),
        Object.assign({}, obj, { vehicleId, tipo, subidoPor: u ? u.email : '' }));
    },
    async getArchivo(vehicleId, tipo) {
      const { fs, db } = await getFb();
      const s = await fs.getDoc(fs.doc(db, 'archivos', vehicleId + '__' + tipo));
      return s.exists() ? s.data() : null;
    },
    async removeArchivo(vehicleId, tipo) {
      const { fs, db } = await getFb();
      await fs.deleteDoc(fs.doc(db, 'archivos', vehicleId + '__' + tipo));
    },

    getSettings() { return Promise.resolve(Object.assign({}, st.settings)); },
    async saveSettings(patch) {
      const { fs, db } = await getFb();
      await fs.setDoc(fs.doc(db, 'config', 'general'), patch, { merge: true });
      return Object.assign({}, st.settings, patch);
    },

    exportAll() {
      return Promise.resolve({
        exportedAt: new Date().toISOString(), settings: st.settings,
        vehicles: clone(view('vehicles')), reservations: clone(st.raw.reservations), receivables: clone(st.raw.receivables)
      });
    },
    /** Reconstruye el catálogo público desde `vehiculos` (y borra huérfanos). */
    async resyncCatalog() {
      const { fs, db } = await getFb();
      const batch = fs.writeBatch(db), keep = {};
      st.raw.vehicles.forEach(v => {
        const pub = toPublic(normalizeVehicle(v)), cref = fs.doc(db, 'catalogo', v.id);
        if (pub) { batch.set(cref, pub); keep[v.id] = 1; } else batch.delete(cref);
      });
      const snap = await fs.getDocs(fs.collection(db, 'catalogo'));
      snap.docs.forEach(d => { if (!keep[d.id]) batch.delete(d.ref); });
      await batch.commit();
    },
    /** Migración única (solo Administrador): saca fotos embebidas de `vehiculos`/`catalogo` y las pasa a `fotos`/`galeria`. */
    async migrateFotos(makeThumb, progress) {
      const { fs, db } = await getFb();
      const HEAVY = 120000;
      const todo = st.raw.vehicles.map(v => {
        const gal = Array.isArray(v.imagenes) && v.imagenes.length ? v.imagenes.slice()
          : (typeof v.foto === 'string' && v.foto.indexOf('data:') === 0 && v.foto.length > HEAVY ? [v.foto] : null);
        return gal ? { v, gal } : null;
      }).filter(Boolean);
      let n = 0;
      for (const { v, gal } of todo) {
        const foto = await makeThumb(gal[0]);
        const b = fs.writeBatch(db), id = v.id;
        b.set(fs.doc(db, 'fotos', id), { imagenes: gal });
        b.update(fs.doc(db, 'vehiculos', id), { imagenes: fs.deleteField(), foto: foto, nfotos: gal.length });
        const pub = toPublic(Object.assign(normalizeVehicle(v), { foto: foto, nfotos: gal.length }));
        const cref = fs.doc(db, 'catalogo', id), gref = fs.doc(db, 'galeria', id);
        if (pub) { b.set(cref, pub); if (gal.length > 1) b.set(gref, { imagenes: gal }); else b.delete(gref); }
        else { b.delete(cref); b.delete(gref); }
        await b.commit();
        n++; if (progress) progress(n, todo.length);
      }
      return n;
    },
    newVehicle() { return blankVehicle(); },
    get backend() { return 'Firebase Firestore'; },
    get projectId() { return global.BIANCHI_FIREBASE_CONFIG ? global.BIANCHI_FIREBASE_CONFIG.projectId : '—'; }
  };

  global.BianchiData = { Auth, Db, addDays, isoDate, uid, isFirebaseConfigured };
})(window);
