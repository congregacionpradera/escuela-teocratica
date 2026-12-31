/* Datos en la nube · Escuela Teocrática Pradera
 *
 * Conecta la app con la base de datos compartida (Supabase) usando su API REST, sin librerías externas:
 *   - inicio de sesión con correo y contraseña (cada superintendente tiene su usuario),
 *   - carga de hermanos, semanas y asignaciones con el mismo formato que usa la app,
 *   - guardado inteligente: solo se envía lo que cambió (diferencias), agrupado cada segundo,
 *   - actualización automática para ver lo que cambian los demás.
 * Los permisos los decide la base de datos (seguridad por filas): esta capa no puede saltárselos.
 * Funciona en el navegador (window.Datos) y en Node (pruebas con un servidor simulado).
 */
(function (raiz, fabrica) {
  if (typeof module === "object" && module.exports) module.exports = fabrica();
  else raiz.Datos = fabrica();
})(typeof self !== "undefined" ? self : this, function () {
  "use strict";

  function crear({ url, key, fetch: f = (typeof fetch !== "undefined" ? fetch.bind(globalThis) : null), almacen = null, ahora = () => Date.now() }) {
    const base = url.replace(/\/rest\/v1\/?$/, "").replace(/\/$/, "");
    let sesion = null;          // { access_token, refresh_token, expires_at, user: { id, email } }
    let yo = null;              // { user_id, congregacion_id, nombre, rol }
    let equipo = null;          // sesión del equipo, guardada mientras se usa el modo administrador
    let ultimo = null;          // copia de lo último sincronizado, para calcular diferencias
    const LS = "etp_nube_sesion";

    const guardarSesion = () => { if (equipo) return; /* la sesión de administrador nunca se guarda en el dispositivo */ try { almacen && (sesion ? almacen.setItem(LS, JSON.stringify(sesion)) : almacen.removeItem(LS)); } catch { } };
    try { const s = almacen && almacen.getItem(LS); if (s) sesion = JSON.parse(s); } catch { }

    async function pedir(ruta, { method = "GET", body, prefer, auth = true } = {}) {
      if (auth) await renovarSiHaceFalta();
      const h = { apikey: key, "Content-Type": "application/json" };
      if (auth && sesion) h.Authorization = `Bearer ${sesion.access_token}`;
      if (prefer) h.Prefer = prefer;
      const r = await f(base + ruta, { method, headers: h, body: body === undefined ? undefined : JSON.stringify(body) });
      const texto = await r.text();
      let datos = null; try { datos = texto ? JSON.parse(texto) : null; } catch { datos = texto; }
      if (!r.ok) {
        const msg = (datos && (datos.msg || datos.message || datos.error_description || datos.error)) || `Error ${r.status}`;
        const e = new Error(traducir(String(msg), r.status)); e.status = r.status; e.detalle = datos; throw e;
      }
      return datos;
    }
    function traducir(m, status) {
      if (/invalid login credentials/i.test(m)) return "Correo o contraseña incorrectos.";
      if (/email not confirmed/i.test(m)) return "El correo aún no está confirmado.";
      if (/row-level security|permission denied/i.test(m) || status === 403) return "No tienes permiso para hacer ese cambio.";
      if (/JWT expired/i.test(m)) return "La sesión venció. Vuelve a entrar.";
      return m;
    }

    async function iniciarSesion(email, password) {
      const d = await pedir("/auth/v1/token?grant_type=password", { method: "POST", body: { email: email.trim(), password }, auth: false });
      sesion = { access_token: d.access_token, refresh_token: d.refresh_token, expires_at: ahora() + (d.expires_in || 3600) * 1000, user: { id: d.user.id, email: d.user.email } };
      guardarSesion();
      return cargarPerfil();
    }
    async function renovarSiHaceFalta() {
      if (!sesion || sesion.expires_at - ahora() > 60_000) return;
      const d = await pedir("/auth/v1/token?grant_type=refresh_token", { method: "POST", body: { refresh_token: sesion.refresh_token }, auth: false });
      sesion = { ...sesion, access_token: d.access_token, refresh_token: d.refresh_token, expires_at: ahora() + (d.expires_in || 3600) * 1000 };
      guardarSesion();
    }
    async function cargarPerfil() {
      const filas = await pedir(`/rest/v1/usuarios?user_id=eq.${sesion.user.id}&select=*`);
      if (!filas || !filas.length) { const e = new Error("Tu usuario aún no tiene una congregación asignada. Pídele al administrador que te dé acceso."); e.sinPerfil = true; throw e; }
      yo = filas[0];
      return yo;
    }
    // scope=local: cierra solo la sesión de este dispositivo (el usuario del equipo es compartido)
    const cerrarEnServidor = t => { if (t) f(base + "/auth/v1/logout?scope=local", { method: "POST", headers: { apikey: key, Authorization: `Bearer ${t}` } }).catch(() => { }); };

    /* Modo administrador: entra con la contraseña de administrador sin perder la sesión del equipo */
    async function subirAAdmin(email, password) {
      if (equipo) return yo;
      const previo = { sesion, yo };
      equipo = previo;
      try {
        await iniciarSesion(email, password);
        if (yo.rol !== "admin" || yo.congregacion_id !== previo.yo.congregacion_id) throw new Error("Ese usuario no es administrador de esta congregación.");
        return yo;
      } catch (e) {
        if (sesion !== previo.sesion) cerrarEnServidor(sesion && sesion.access_token);
        sesion = previo.sesion; yo = previo.yo; equipo = null;
        throw e;
      }
    }
    function salirDeAdmin() {
      if (!equipo) return;
      cerrarEnServidor(sesion && sesion.access_token);
      sesion = equipo.sesion; yo = equipo.yo; equipo = null; guardarSesion();
    }
    function cerrarSesion() {
      salirDeAdmin();
      const t = sesion && sesion.access_token;
      sesion = null; yo = null; ultimo = null; guardarSesion();
      cerrarEnServidor(t);
    }

    /* ---------- Formatos: base de datos ⇄ app ---------- */
    const hermanoAApp = h => ({ id: h.id, nombre: h.nombre, sexo: h.sexo, nom: h.nombramiento, familia: h.familia || "", activo: h.activo, caps: h.caps || {}, ausencias: h.ausencias || [], notas: h.notas || "" });
    const hermanoABase = (h, cid) => ({ id: h.id, congregacion_id: cid, nombre: h.nombre, sexo: h.sexo, nombramiento: h.nom, familia: h.familia || "", activo: !!h.activo, caps: h.caps || {}, ausencias: h.ausencias || [], notas: h.notas || "" });
    const asigABase = (cid, sem, cas, a) => ({ congregacion_id: cid, semana_id: sem, casilla: cas, persona: a.p || null, ayudante: a.a || null, fijo: !!a.lock });
    const copia = o => JSON.parse(JSON.stringify(o));

    async function cargar() {
      if (!yo) await cargarPerfil();
      const cid = yo.congregacion_id;
      const [cong, hermanos, semanas, asign, prog] = await Promise.all([
        pedir(`/rest/v1/congregaciones?id=eq.${cid}&select=*`),
        pedir(`/rest/v1/hermanos?congregacion_id=eq.${cid}&select=*&order=nombre`),
        pedir(`/rest/v1/semanas?congregacion_id=eq.${cid}&select=*`),
        pedir(`/rest/v1/asignaciones?congregacion_id=eq.${cid}&select=*`),
        pedir(`/rest/v1/progreso?congregacion_id=eq.${cid}&select=*`).catch(() => [])
      ]);
      const S = { congregacion: (cong[0] || {}).nombre || "Congregación", ajustes: (cong[0] || {}).ajustes || {}, hermanos: hermanos.map(hermanoAApp), semanas: {}, asignaciones: {}, migraciones: {} };
      for (const s of semanas) S.semanas[s.id] = s.datos;
      for (const a of asign) {
        const r = (S.asignaciones[a.semana_id] ||= {});
        r[a.casilla] = Object.assign({}, a.persona ? { p: a.persona } : {}, a.ayudante ? { a: a.ayudante } : {}, a.fijo ? { lock: true } : {});
      }
      S.progreso = {};
      for (const p of prog || []) (S.progreso[p.semana_id] ||= {})[p.casilla] = { leccion: p.leccion, resultado: p.resultado || "", nota: p.nota || "" };
      ultimo = copia(S);
      return S;
    }

    /* Calcula qué cambió entre lo último sincronizado y el estado actual */
    function diferencias(antes, S) {
      const cid = yo.congregacion_id, d = { asigUpsert: [], asigBorrar: [], hermanosUpsert: [], hermanosBorrar: [], semanasUpsert: [], progUpsert: [], progBorrar: [], ajustes: null };
      const P0 = antes.progreso || {}, P1 = S.progreso || {};
      for (const sem of new Set([...Object.keys(P0), ...Object.keys(P1)])) {
        const x = P0[sem] || {}, y = P1[sem] || {};
        for (const cas of new Set([...Object.keys(x), ...Object.keys(y)])) {
          if (!y[cas]) { d.progBorrar.push({ sem, cas }); continue; }
          if (JSON.stringify(x[cas]) !== JSON.stringify(y[cas])) d.progUpsert.push({ congregacion_id: cid, semana_id: sem, casilla: cas, leccion: y[cas].leccion || null, resultado: y[cas].resultado || null, nota: y[cas].nota || "" });
        }
      }
      const A0 = antes.asignaciones || {}, A1 = S.asignaciones || {};
      for (const sem of new Set([...Object.keys(A0), ...Object.keys(A1)])) {
        const x = A0[sem] || {}, y = A1[sem] || {};
        for (const cas of new Set([...Object.keys(x), ...Object.keys(y)])) {
          const a = y[cas], b = x[cas];
          if (!a || (!a.p && !a.a)) { if (b && (b.p || b.a)) d.asigBorrar.push({ sem, cas }); continue; }
          if (!b || a.p !== b.p || a.a !== b.a || !!a.lock !== !!b.lock) d.asigUpsert.push(asigABase(cid, sem, cas, a));
        }
      }
      const H0 = new Map((antes.hermanos || []).map(h => [h.id, JSON.stringify(hermanoABase(h, cid))]));
      const ids1 = new Set();
      for (const h of S.hermanos || []) { ids1.add(h.id); const j = hermanoABase(h, cid); if (H0.get(h.id) !== JSON.stringify(j)) d.hermanosUpsert.push(j); }
      for (const id of H0.keys()) if (!ids1.has(id)) d.hermanosBorrar.push(id);
      const W0 = antes.semanas || {}, W1 = S.semanas || {};
      for (const id of Object.keys(W1)) if (JSON.stringify(W0[id]) !== JSON.stringify(W1[id])) d.semanasUpsert.push({ id, congregacion_id: cid, datos: W1[id] });
      if (JSON.stringify(antes.ajustes || {}) !== JSON.stringify(S.ajustes || {}) || antes.congregacion !== S.congregacion) d.ajustes = { nombre: S.congregacion, ajustes: S.ajustes };
      return d;
    }
    const vacio = d => !d.progUpsert.length && !d.progBorrar.length && !d.asigUpsert.length && !d.asigBorrar.length && !d.hermanosUpsert.length && !d.hermanosBorrar.length && !d.semanasUpsert.length && !d.ajustes;

    /* El equipo (sin ser administrador) solo puede anotar ausencias o notas y proteger meses.
       La base de datos lo exige; aquí se revisa todo antes de enviar para no dejar cambios a medias. */
    async function enviarComoEquipo(d) {
      const sinPermiso = () => { const e = new Error("No tienes permiso para hacer ese cambio: pídeselo al administrador."); e.status = 403; return e; };
      if (d.hermanosBorrar.length) throw sinPermiso();
      const antes = new Map((ultimo.hermanos || []).map(h => [h.id, h]));
      const resto = h => JSON.stringify({ ...h, ausencias: 0, notas: 0 });
      for (const h of d.hermanosUpsert) { const b = antes.get(h.id); if (!b || resto(hermanoABase(b, h.congregacion_id)) !== resto(h)) throw sinPermiso(); }
      let meses = [];
      if (d.ajustes) {
        const a0 = ultimo.ajustes || {}, a1 = d.ajustes.ajustes || {}, m0 = a0.mesesFijos || [], m1 = a1.mesesFijos || [];
        const otros = a => JSON.stringify(Object.entries(a).filter(([k]) => k !== "mesesFijos").sort());
        if (d.ajustes.nombre !== ultimo.congregacion || otros(a0) !== otros(a1) || m0.some(m => !m1.includes(m))) throw sinPermiso();
        meses = m1.filter(m => !m0.includes(m));
      }
      for (const h of d.hermanosUpsert) await pedir("/rest/v1/rpc/guardar_ausencias", { method: "POST", body: { p_hermano: h.id, p_ausencias: h.ausencias, p_notas: h.notas } });
      for (const m of meses) await pedir("/rest/v1/rpc/proteger_mes", { method: "POST", body: { p_mes: m } });
    }

    /* Envía las diferencias. Los hermanos van primero (las asignaciones los referencian). */
    async function sincronizar(S) {
      if (!yo || !ultimo) return { enviado: false };
      const d = diferencias(ultimo, S);
      if (vacio(d)) return { enviado: false };
      const cid = yo.congregacion_id, up = "resolution=merge-duplicates,return=minimal";
      if (yo.rol !== "admin") await enviarComoEquipo(d);
      if (d.hermanosUpsert.length && yo.rol === "admin") await pedir("/rest/v1/hermanos", { method: "POST", body: d.hermanosUpsert, prefer: up });
      if (d.semanasUpsert.length) await pedir("/rest/v1/semanas", { method: "POST", body: d.semanasUpsert, prefer: up });
      if (d.ajustes && yo.rol === "admin") await pedir(`/rest/v1/congregaciones?id=eq.${cid}`, { method: "PATCH", body: d.ajustes, prefer: "return=minimal" });
      if (d.asigUpsert.length) await pedir("/rest/v1/asignaciones", { method: "POST", body: d.asigUpsert, prefer: up });
      for (const { sem, cas } of d.asigBorrar) await pedir(`/rest/v1/asignaciones?congregacion_id=eq.${cid}&semana_id=eq.${encodeURIComponent(sem)}&casilla=eq.${encodeURIComponent(cas)}`, { method: "DELETE", prefer: "return=minimal" });
      if (d.progUpsert.length) await pedir("/rest/v1/progreso", { method: "POST", body: d.progUpsert, prefer: up });
      for (const { sem, cas } of d.progBorrar) await pedir(`/rest/v1/progreso?congregacion_id=eq.${cid}&semana_id=eq.${encodeURIComponent(sem)}&casilla=eq.${encodeURIComponent(cas)}`, { method: "DELETE", prefer: "return=minimal" });
      for (const id of d.hermanosBorrar) await pedir(`/rest/v1/hermanos?congregacion_id=eq.${cid}&id=eq.${encodeURIComponent(id)}`, { method: "DELETE", prefer: "return=minimal" });
      ultimo = copia(S);
      return { enviado: true, cambios: d };
    }

    /* Historial de cambios (solo administrador) */
    const usuarios = () => pedir(`/rest/v1/usuarios?congregacion_id=eq.${yo.congregacion_id}&select=user_id,nombre,rol`);
    const registro = (limite = 50) => pedir(`/rest/v1/registro_cambios?congregacion_id=eq.${yo.congregacion_id}&select=*&order=fecha.desc&limit=${limite}`);

    /* Solicitudes de cambio: el equipo pide, el administrador resuelve */
    const solicitudes = () => pedir(`/rest/v1/solicitudes?congregacion_id=eq.${yo.congregacion_id}&select=*&order=creada_en.desc&limit=60`);
    const solicitar = s => pedir("/rest/v1/solicitudes", { method: "POST", body: [{ ...s, congregacion_id: yo.congregacion_id }], prefer: "return=minimal" });
    const resolver = (id, estado) => pedir(`/rest/v1/solicitudes?id=eq.${id}&estado=eq.pendiente`, { method: "PATCH", body: { estado, resuelta_en: new Date(ahora()).toISOString() }, prefer: "return=minimal" });

    return {
      solicitudes, solicitar, resolver, iniciarSesion, cerrarSesion, subirAAdmin, salirDeAdmin, get enAdmin() { return !!equipo; }, cargar, sincronizar, diferencias, registro, usuarios, cargarPerfil,
      get sesion() { return sesion; }, get yo() { return yo; },
      haySesion: () => !!sesion,
      _fijarUltimo: S => { ultimo = copia(S); }
    };
  }

  return { crear };
});
