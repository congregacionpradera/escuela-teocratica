/* Solicitudes de cambio · Escuela Teocrática Pradera
 * El equipo pide un cambio en la lista de hermanos o en los ajustes y el administrador lo aprueba.
 * Una solicitud guarda solo lo que se quiere cambiar, para no pisar lo que otros hayan cambiado mientras tanto.
 * Funciona en el navegador (window.Solicitudes) y en Node (pruebas). */
(function (raiz, fabrica) {
  if (typeof module === "object" && module.exports) module.exports = fabrica();
  else raiz.Solicitudes = fabrica();
})(typeof self !== "undefined" ? self : this, function () {
  "use strict";
  const igual = (a, b) => JSON.stringify(a) === JSON.stringify(b);
  const DE_VARON = ["presidente", "oracion", "tesoros", "perlas", "auditorio", "vida", "necesidades", "conductor", "lector", "consejero", "lectura", "discurso"];
  const DE_ESTUDIANTE = ["lectura", "discurso", "demo"];
  const CAMPOS = ["nombre", "sexo", "nom", "familia", "activo"];

  /* Quita las partes que el S-38 no permite según el sexo y el nombramiento */
  function limpiar(h) {
    const caps = { ...h.caps };
    if (h.sexo === "M") DE_VARON.forEach(k => delete caps[k]);
    if (h.nom === "anciano") DE_ESTUDIANTE.forEach(k => delete caps[k]);
    return { ...h, caps };
  }
  const agregar = h => ({ tipo: "agregar", clave: h.id, nombre: h.nombre, antes: {}, datos: limpiar(h) });
  const quitar = h => ({ tipo: "quitar", clave: h.id, nombre: h.nombre, antes: {}, datos: {} });
  function cambiar(viejo, nuevo) {
    nuevo = limpiar(nuevo);
    const antes = {}, datos = {};
    for (const k of CAMPOS) if (!igual(viejo[k], nuevo[k])) { antes[k] = viejo[k]; datos[k] = nuevo[k]; }
    const a = viejo.caps || {}, b = nuevo.caps, caps = {};
    for (const k of new Set([...Object.keys(a), ...Object.keys(b)])) if (!!a[k] !== !!b[k]) caps[k] = !!b[k];
    if (Object.keys(caps).length) datos.caps = caps;
    return Object.keys(datos).length ? { tipo: "cambiar", clave: viejo.id, nombre: viejo.nombre, antes, datos } : null;
  }
  function ajustes(S, congregacion, nuevos) {
    const antes = {}, datos = {};
    if (congregacion !== S.congregacion) { antes.congregacion = S.congregacion; datos.congregacion = congregacion; }
    for (const [k, v] of Object.entries(nuevos)) if (!igual(S.ajustes[k], v)) { antes[k] = S.ajustes[k]; datos[k] = v; }
    return Object.keys(datos).length ? { tipo: "ajustes", clave: "ajustes", nombre: "Ajustes", antes, datos } : null;
  }
  const desproteger = mes => ({ tipo: "ajustes", clave: "ajustes", nombre: "Ajustes", antes: {}, datos: { desproteger: mes } });

  /* Aplica la solicitud al estado. Repetirla no cambia nada más. */
  function aplicar(S, s) {
    const i = S.hermanos.findIndex(h => h.id === s.clave), d = s.datos || {};
    if (s.tipo === "agregar") { if (i < 0) S.hermanos.push(limpiar(d)); }
    else if (s.tipo === "quitar") { if (i >= 0) S.hermanos.splice(i, 1); }
    else if (s.tipo === "cambiar") {
      if (i < 0) throw new Error("Esa persona ya no está en la lista.");
      const h = { ...S.hermanos[i], caps: { ...S.hermanos[i].caps } };
      for (const k of CAMPOS) if (k in d) h[k] = d[k];
      for (const [k, v] of Object.entries(d.caps || {})) if (v) h.caps[k] = true; else delete h.caps[k];
      S.hermanos[i] = limpiar(h);
    } else if (s.tipo === "ajustes") {
      const { congregacion, desproteger: mes, ...resto } = d;
      if (congregacion !== undefined) S.congregacion = congregacion;
      Object.assign(S.ajustes, resto);
      if (mes) S.ajustes.mesesFijos = (S.ajustes.mesesFijos || []).filter(m => m !== mes);
    } else throw new Error("Solicitud desconocida.");
  }

  /* Explica la solicitud en renglones sencillos. t = { caps, nomb, mes } */
  const AJ = { congregacion: "Nombre de la congregación", hora: "Hora", diaReunion: "Día de la reunión", presOracion: "El presidente hace la oración inicial", salaAux: "Sala auxiliar", preferir: "Preferencia por siervos" };
  function renglones(s, t) {
    const d = s.datos || {}, a = s.antes || {}, si = v => v === true ? "sí" : v === false ? "no" : v === undefined || v === "" ? "(vacío)" : String(v);
    const cap = k => k === "sinCompensar" ? "Menos partes a propósito" : t.caps[k] || k;
    if (s.tipo === "agregar") return [`${t.nomb[d.nom] || d.nom} · ${d.sexo === "H" ? "Hombre" : "Mujer"}`, "Puede hacer: " + (Object.keys(d.caps || {}).filter(k => d.caps[k]).map(cap).join(", ") || "nada")];
    if (s.tipo === "quitar") return ["Sus asignaciones quedarán vacías."];
    if (s.tipo === "ajustes") return Object.keys(d).map(k => k === "desproteger" ? `Quitar la protección de ${t.mes(d[k])}`
      : k === "preferir" ? `${AJ[k]}: perlas ${d[k].perlas ? "sí" : "no"}, consejero ${d[k].consejero ? "sí" : "no"}` : `${AJ[k] || k}: ${si(a[k])} → ${si(d[k])}`);
    const L = [], N = { nombre: "Nombre", sexo: "Sexo", nom: "Nombramiento", familia: "Familia", activo: "Activo" };
    const ver = (k, v) => k === "nom" ? t.nomb[v] || v : k === "sexo" ? (v === "H" ? "Hombre" : "Mujer") : si(v);
    for (const k of CAMPOS) if (k in d) L.push(`${N[k]}: ${ver(k, a[k])} → ${ver(k, d[k])}`);
    const c = Object.entries(d.caps || {}), mas = c.filter(x => x[1]).map(x => cap(x[0])), menos = c.filter(x => !x[1]).map(x => cap(x[0]));
    if (mas.length) L.push("Podrá hacer: " + mas.join(", "));
    if (menos.length) L.push("Ya no podrá hacer: " + menos.join(", "));
    return L;
  }
  const titulo = s => ({ agregar: "Agregar a ", cambiar: "Cambiar a ", quitar: "Eliminar a " }[s.tipo] || "") + (s.tipo === "ajustes" ? "Cambiar los ajustes" : s.nombre);

  /* Celular en formato internacional: 10 dígitos que empiezan por 3 son de Colombia */
  function celular(t) { const n = String(t || "").replace(/\D/g, "").replace(/^00/, ""); return /^3\d{9}$/.test(n) ? "57" + n : n.length >= 11 && n.length <= 15 ? n : ""; }
  /* El aviso no lleva el nombre de la persona a la que se le hace el cambio: eso se ve dentro de la app */
  function enlaceWhatsApp(numero, pide, url) {
    const n = celular(numero); if (!n) return "";
    return `https://wa.me/${n}?text=${encodeURIComponent(`Hola, soy ${pide}. Pedí un cambio en la app de la Escuela Teocrática. Para revisarlo y aprobarlo: ${url}#aprobar`)}`;
  }
  return { limpiar, agregar, quitar, cambiar, ajustes, desproteger, aplicar, renglones, titulo, celular, enlaceWhatsApp };
});
