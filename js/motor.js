/* Motor de asignaciones · Escuela Teocrática Pradera
 *
 * Toda la lógica que decide quién hace cada parte vive aquí, separada de la pantalla:
 *   - qué casillas tiene cada semana (según la Guía y las Instrucciones S-38),
 *   - quién puede hacer cada parte (nombramiento, capacidades, ausencias),
 *   - el historial y la rotación equitativa por roles.
 *
 * Funciona igual en el navegador (window.Motor) y en Node (pruebas automáticas):
 * ninguna función toca el DOM ni localStorage. Todo lo que necesita llega en `ctx`:
 *   ctx = { hermanos, asignaciones, ajustes, semanas, rand? }
 */
(function (raiz, fabrica) {
  if (typeof module === "object" && module.exports) module.exports = fabrica();
  else raiz.Motor = fabrica();
})(typeof self !== "undefined" ? self : this, function () {
  "use strict";

  const VERSION = "2.0.0";

  /* ---------- Fechas ---------- */
  const fechaD = f => new Date(f + "T12:00:00");
  const semanasEntre = (a, b) => Math.round((fechaD(b) - fechaD(a)) / 6048e5);
  const mesDe = w => w.fecha.slice(0, 7);

  /* ---------- Semanas ---------- */
  // Une las semanas leídas de jw.org, las cargadas a mano y los cambios locales (en ese orden de prioridad).
  function combinarSemanas(auto = [], base = [], locales = {}) {
    const m = new Map();
    auto.forEach(w => m.set(w.id, JSON.parse(JSON.stringify(w))));
    // Las lecciones (th y lmd, con su punto) siempre salen de la Guía leída de jw.org,
    // aunque la semana se haya cargado o editado a mano
    const conLecciones = (w, guia) => {
      if (guia) for (const p of w.partes || []) { const q = (guia.partes || []).find(x => x.n === p.n); if (q && q.leccion) { p.leccion = q.leccion; if (q.punto) p.punto = q.punto; else delete p.punto; } }
      return w;
    };
    const guia = new Map(auto.map(w => [w.id, w]));
    base.forEach(w => m.set(w.id, conLecciones(JSON.parse(JSON.stringify(w)), guia.get(w.id))));
    Object.entries(locales || {}).forEach(([id, w]) => m.set(id, conLecciones(Object.assign(m.get(id) || {}, JSON.parse(JSON.stringify(w))), guia.get(id))));
    return [...m.values()].sort((a, b) => a.fecha.localeCompare(b.fecha));
  }
  const hayReunion = w => !["asamblea", "conmemoracion"].includes(w.tipoSemana);
  const conAux = (w, ajustes) => !!ajustes.salaAux && w.tipoSemana !== "visita";

  /* Lista de casillas a llenar en una semana.
     cap = capacidad que debe tener la persona; "=presidente" la hace el presidente; "=anciano" cualquier anciano. */
  function casillas(w, ajustes) {
    if (!hayReunion(w)) return [];
    const L = [];
    const aux = conAux(w, ajustes);
    L.push({ k: "presidente", cap: "presidente", lbl: "Presidente", sec: "G" });
    if (aux) L.push({ k: "consejero", cap: "consejero", lbl: "Consejero de la sala auxiliar", sec: "G" });
    L.push({ k: "oracion_ini", cap: ajustes.presOracion ? "=presidente" : "oracion", lbl: "Oración inicial", sec: "G" });
    for (const p of w.partes || []) {
      const b = { parte: p, sec: p.sec, lbl: `${p.n}. ${p.titulo}`, sub: [p.min + " min.", p.amb, p.ref].filter(Boolean).join(" · ") };
      const salas = aux ? ["", "B"] : [""];
      switch (p.tipo) {
        case "tesoros": case "perlas": case "auditorio": case "vida": case "necesidades": L.push({ ...b, k: "p" + p.n, cap: p.tipo }); break;
        case "anciano": L.push({ ...b, k: "p" + p.n, cap: "=anciano" }); break;
        case "presidente_parte": L.push({ ...b, k: "p" + p.n, cap: "=presidente" }); break;
        case "lectura": salas.forEach(s => L.push({ ...b, k: "p" + p.n + s, cap: "lectura", sala: s })); break;
        case "discurso_est": salas.forEach(s => L.push({ ...b, k: "p" + p.n + s, cap: "discurso", sala: s })); break;
        case "demo": salas.forEach(s => L.push({ ...b, k: "p" + p.n + s, cap: "demo", sala: s, ayud: true, familia: !!p.familia })); break;
        case "estudio":
          if (w.tipoSemana === "visita") break;
          L.push({ ...b, k: "p" + p.n, cap: "conductor", lbl: b.lbl + " · Conductor" });
          L.push({ ...b, k: "p" + p.n + "L", cap: "lector", lbl: b.lbl + " · Lector" });
          break;
      }
    }
    L.push({ k: "oracion_fin", cap: "oracion", lbl: "Oración final", sec: "V" });
    return L;
  }

  /* ---------- Elegibilidad ---------- */
  function ausente(p, fecha) {
    const fin = new Date(fechaD(fecha).getTime() + 6 * 864e5).toISOString().slice(0, 10);
    return (p.ausencias || []).some(a => a.desde <= fin && (a.hasta || a.desde) >= fecha);
  }
  /* Marca en qué semanas de una lista no está disponible una persona y devuelve sus ausencias nuevas.
     Solo toca las semanas que cambian: las ausencias de otras fechas se conservan. */
  const dia = (f, n) => new Date(fechaD(f).getTime() + n * 864e5).toISOString().slice(0, 10);
  function marcarAusencias(ausencias, semanas, idsAusente) {
    let L = (ausencias || []).map(a => ({ ...a, hasta: a.hasta || a.desde }));
    const nuevas = [];
    for (const w of [...semanas].sort((a, b) => a.fecha.localeCompare(b.fecha))) {
      const ini = w.fecha, fin = dia(ini, 6), estaba = ausente({ ausencias: L }, ini), quiere = idsAusente.includes(w.id);
      if (quiere && !estaba) {
        const u = nuevas[nuevas.length - 1];
        if (u && dia(u.hasta, 1) === ini) u.hasta = fin; else nuevas.push({ desde: ini, hasta: fin });
      } else if (!quiere && estaba) {
        L = L.flatMap(a => a.desde > fin || a.hasta < ini ? [a] : [
          ...(a.desde < ini ? [{ ...a, hasta: dia(ini, -1) }] : []), ...(a.hasta > fin ? [{ ...a, desde: dia(fin, 1) }] : [])]);
      }
    }
    return [...L, ...nuevas].sort((a, b) => a.desde.localeCompare(b.desde));
  }
  function puede(p, cap, w) {
    if (!p.activo || ausente(p, w.fecha)) return false;
    if (cap === "=anciano") return p.nom === "anciano";
    return !!(p.caps || {})[cap];
  }
  const grupoDe = p => p.nom === "publicador" ? (p.sexo === "H" ? "varon" : "hermana") : p.nom;

  /* ---------- Historial ---------- */
  function historial(ctx, antesDe) {
    const H = {}; const pares = new Set();
    const reg = (id, tipo, fecha) => {
      if (!id) return; const h = H[id] || (H[id] = { ult: null, porTipo: {}, total: 0, rec: 0, rt: {} });
      if (!h.ult || fecha > h.ult) h.ult = fecha;
      if (!h.porTipo[tipo] || fecha > h.porTipo[tipo]) h.porTipo[tipo] = fecha;
      h.total++; if (semanasEntre(fecha, antesDe) <= 26) { h.rec++; h.rt[tipo] = (h.rt[tipo] || 0) + 1; }
    };
    for (const w of ctx.semanas) {
      if (w.fecha >= antesDe) continue;
      const A = (ctx.asignaciones || {})[w.id]; if (!A) continue;
      for (const c of casillas(w, ctx.ajustes)) {
        const a = A[c.k]; if (!a) continue;
        if (c.cap === "=presidente") continue;   // oración inicial y partes del presidente ya cuentan en "presidente"
        reg(a.p, c.cap.replace("=", ""), w.fecha);
        if (a.a) { reg(a.a, "ayudante", w.fecha); pares.add([a.p, a.a].sort().join("|")); }
      }
    }
    const prom = {}, n = {};
    // El promedio del grupo no cuenta a quienes tienen menos partes a propósito (caps.sinCompensar)
    for (const p of ctx.hermanos) { if (!p.activo || (p.caps || {}).sinCompensar) continue; const g = grupoDe(p); prom[g] = (prom[g] || 0) + ((H[p.id] || {}).rec || 0); n[g] = (n[g] || 0) + 1; }
    for (const g in prom) prom[g] /= n[g];
    return { H, pares, prom };
  }

  /* ---------- Rotación equitativa por roles ----------
     Regla estricta: nadie repite un rol (presidir, conducir, Tesoros…) mientras otro que puede hacerlo
     lleve menos veces ese rol. Solo cuando todos lo hicieron se "da la vuelta" y se empieza de nuevo.
     Cada parte rota entre todos los que pueden hacerla. Entre ancianos y siervos, el total también se empareja:
     a quien no puede hacer cierta parte se le compensa con más de las que sí puede (puede repetir un rol).
     Excepción: quien está marcado "sin compensar" (caps.sinCompensar) se queda con menos partes a propósito. */
  const cuenta = (hist, id, tipo) => ((hist.H[id] || {}).rt || {})[tipo] || 0;
  const promedioTipo = (lista, tipo, hist) => lista.length ? lista.reduce((t, p) => t + cuenta(hist, p.id, tipo), 0) / lista.length : 0;
  const PESOS = { rol: 100, total: 1.2, compensar: 60, variedadRol: 0.4, descanso: 0.3, azar: 0.8, preferencia: 120, varonEnDemo: -1000, lectorSiervo: 6, lectorAnciano: -1000, parRepetido: 6 };

  function puntaje(p, tipo, fecha, hist, pref, promTipo = 0, rand = Math.random) {
    const h = hist.H[p.id];
    const gapAll = h && h.ult ? Math.min(12, semanasEntre(h.ult, fecha)) : 12;
    const gapTipo = h && h.porTipo[tipo] ? Math.min(16, semanasEntre(h.porTipo[tipo], fecha)) : 16;
    const defTipo = promTipo - cuenta(hist, p.id, tipo);
    const g = grupoDe(p), sinComp = !!(p.caps || {}).sinCompensar;
    const defTotal = sinComp ? 0 : (hist.prom[g] || 0) - (h ? h.rec : 0);
    const pesoTotal = (g === "anciano" || g === "siervo") ? PESOS.compensar : PESOS.total;
    let s = defTipo * PESOS.rol + defTotal * pesoTotal + gapTipo * PESOS.variedadRol + gapAll * PESOS.descanso + rand() * PESOS.azar;
    if (pref && p.nom === pref) s += PESOS.preferencia;
    if (tipo === "demo" && p.sexo === "H") s += PESOS.varonEnDemo;      // los varones se reservan para lectura y discursos
    if (tipo === "lector") s += p.nom === "siervo" ? PESOS.lectorSiervo : p.nom === "anciano" ? PESOS.lectorAnciano : 0;
    return s;
  }

  /* Llena las casillas de una semana. Respeta lo fijado (lock) y, si soloVacias, lo ya asignado.
     Modifica ctx.asignaciones[w.id] y devuelve la lista de avisos. */
  function generarSemana(ctx, w, soloVacias = true) {
    if (w.enBlanco) return [];   // semana dejada en blanco a propósito: no se asigna automáticamente
    const rand = ctx.rand || Math.random;
    const A = (ctx.asignaciones[w.id] = ctx.asignaciones[w.id] || {});
    const L = casillas(w, ctx.ajustes);
    const usados = new Map();
    const usar = id => usados.set(id, (usados.get(id) || 0) + 1);
    for (const c of L) {
      const a = A[c.k]; if (!a) continue;
      if (a.lock || (soloVacias && a.p)) { if (a.p) usar(a.p); if (a.a) usar(a.a); }
      else delete A[c.k];
    }
    const hist = historial(ctx, w.fecha);
    const orden = L.filter(c => !A[c.k]).map(c => ({ c, n: c.cap.startsWith("=") ? 0 : ctx.hermanos.filter(p => puede(p, c.cap, w)).length }))
      .sort((x, y) => x.n - y.n).map(x => x.c);
    orden.sort((x, y) => (y.k === "presidente") - (x.k === "presidente"));   // el presidente siempre primero
    const avisos = [];
    for (const c of orden) {
      if (c.cap === "=presidente") continue;
      const tipo = c.cap.replace("=", "");
      const cand = ctx.hermanos.filter(p => puede(p, c.cap, w));
      let libres = cand.filter(p => !usados.has(p.id));
      if (!libres.length) { libres = cand; if (cand.length) avisos.push(`${w.titulo}: se repitió a alguien en “${c.lbl}”.`); }
      if (!libres.length) { avisos.push(`${w.titulo}: nadie disponible para “${c.lbl}”.`); continue; }
      const pref = (ctx.ajustes.preferir || {})[tipo];
      const pt = promedioTipo(cand, tipo, hist);
      const sc = new Map(libres.map(p => [p.id, puntaje(p, tipo, w.fecha, hist, pref, pt, rand)]));
      libres.sort((a, b) => sc.get(b.id) - sc.get(a.id));
      const elegido = libres[0];
      const reg = { p: elegido.id };
      usar(elegido.id);
      if (c.ayud) {
        const ay = ctx.hermanos.filter(p => p.id !== elegido.id && puede(p, "ayudante", w) &&
          (p.sexo === elegido.sexo || (c.familia && p.familia && p.familia === elegido.familia)));
        let ayl = ay.filter(p => !usados.has(p.id)); if (!ayl.length) ayl = ay;
        const pa = promedioTipo(ay, "ayudante", hist);
        const sa = new Map(ayl.map(p => [p.id, puntaje(p, "ayudante", w.fecha, hist, "", pa, rand) - (hist.pares.has([elegido.id, p.id].sort().join("|")) ? PESOS.parRepetido : 0)]));
        ayl.sort((a, b) => sa.get(b.id) - sa.get(a.id));
        if (ayl[0]) { reg.a = ayl[0].id; usar(ayl[0].id); }
      }
      A[c.k] = reg;
    }
    const pres = (A.presidente || {}).p;
    for (const c of L) if (c.cap === "=presidente" && !(A[c.k] || {}).lock) A[c.k] = { p: pres };
    return avisos;
  }

  function generarMes(ctx, mes, todo = false) {
    if (mesFijo(ctx.ajustes, mes)) return [];
    const av = [];
    ctx.semanas.filter(w => mesDe(w) === mes).forEach(w => av.push(...generarSemana(ctx, w, !todo)));
    return av;
  }

  /* ---------- Reemplazos ----------
     Quiénes pueden reemplazar a la persona de una casilla, del más indicado al menos indicado, con la misma
     rotación del programa. No incluye a nadie que ya tenga parte esa semana ni a quien esté ausente. */
  function sugerirReemplazo(ctx, w, k, deAyudante = false, n = 5) {
    const c = casillas(w, ctx.ajustes).find(x => x.k === k); if (!c || c.cap === "=presidente") return [];
    const A = (ctx.asignaciones || {})[w.id] || {}, a = A[k] || {};
    // Solo cuentan las casillas vigentes (pueden quedar guardadas las de una sala auxiliar que ya no se usa)
    const ocupados = new Set(casillas(w, ctx.ajustes).flatMap(x => [(A[x.k] || {}).p, (A[x.k] || {}).a]).filter(Boolean));
    const otro = ctx.hermanos.find(h => h.id === (deAyudante ? a.p : a.a));
    const compatible = p => !otro || p.sexo === otro.sexo || (c.familia && p.familia && p.familia === otro.familia);
    const cap = deAyudante ? "ayudante" : c.cap, tipo = cap.replace("=", "");
    const cand = ctx.hermanos.filter(p => puede(p, cap, w) && compatible(p));
    const hist = historial(ctx, w.fecha), pt = promedioTipo(cand, tipo, hist), pref = (ctx.ajustes.preferir || {})[tipo];
    return cand.filter(p => !ocupados.has(p.id))
      .map(p => ({ p, s: puntaje(p, tipo, w.fecha, hist, pref, pt, () => 0), total: (hist.H[p.id] || {}).rec || 0, veces: cuenta(hist, p.id, tipo), ultima: (hist.H[p.id] || {}).ult || null }))
      .sort((x, y) => y.s - x.s || x.p.nombre.localeCompare(y.p.nombre, "es")).slice(0, n);
  }

  /* ---------- Meses protegidos: ni "Proponer" ni "Rehacer" los tocan ---------- */
  const mesFijo = (ajustes, mes) => ((ajustes || {}).mesesFijos || []).includes(mes);

  /* ---------- Validación: revisa un programa ya armado contra las reglas ---------- */
  function validarSemana(ctx, w) {
    const A = (ctx.asignaciones || {})[w.id] || {};
    const per = id => ctx.hermanos.find(h => h.id === id);
    const errores = [];
    const vistos = new Map();
    for (const c of casillas(w, ctx.ajustes)) {
      const a = A[c.k]; if (!a || !a.p) continue;
      const p = per(a.p);
      if (!p) { errores.push(`${c.lbl}: la persona asignada ya no está en la lista.`); continue; }
      if (c.cap === "=presidente") { if (a.p !== (A.presidente || {}).p) errores.push(`${c.lbl}: debería hacerla el presidente.`); continue; }
      if (!puede(p, c.cap, w)) errores.push(`${c.lbl}: ${p.nombre} no tiene asignada esa capacidad o está ausente.`);
      if (a.a) {
        const q = per(a.a);
        if (q && q.sexo !== p.sexo && !(c.familia && p.familia && p.familia === q.familia)) errores.push(`${c.lbl}: el ayudante debe ser del mismo sexo${c.familia ? " o de la familia" : ""}.`);
      }
      if (c.cap !== "=presidente") for (const id of [a.p, a.a]) if (id) vistos.set(id, (vistos.get(id) || 0) + 1);
    }
    for (const [id, n] of vistos) if (n > 1 && id !== (A.presidente || {}).p) errores.push(`${(per(id) || {}).nombre || id} tiene ${n} partes en la misma semana.`);
    return errores;
  }

  return { VERSION, PESOS, fechaD, semanasEntre, mesDe, combinarSemanas, hayReunion, conAux, casillas, ausente, marcarAusencias, sugerirReemplazo, mesFijo, puede, grupoDe,
    historial, cuenta, promedioTipo, puntaje, generarSemana, generarMes, validarSemana };
});
