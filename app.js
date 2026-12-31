/* Escuela Teocrática · Congregación Pradera
   Asignaciones de la reunión Vida y Ministerio Cristianos con rotación automática.
   Los nombres viajan cifrados en data/congregacion.enc.json (AES-GCM); los cambios se guardan en este dispositivo. */
(() => {
"use strict";
const LS = "etp_estado_v1", LS_REC = "etp_recordar";
const $ = (s, el = document) => el.querySelector(s);
const esc = s => String(s ?? "").replace(/[&<>"']/g, c => ({ "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;", "'": "&#39;" }[c]));
let S = null;          // estado
// Guardado seguro: si el navegador no deja usar localStorage, se guarda en memoria.
const localStorage = (() => { try { const t = window.localStorage; t.setItem("_t", "1"); t.removeItem("_t"); return t; }
  catch { const m = {}; return { getItem: k => (k in m ? m[k] : null), setItem: (k, v) => { m[k] = String(v); }, removeItem: k => { delete m[k]; } }; } })();
let vista = "programa";

/* ---------- Nube (js/datos.js + js/config.js) ---------- */
const CFG = window.ETP_NUBE || {};
const NUBE = CFG.activa && window.Datos ? Datos.crear({ url: CFG.url, key: CFG.key, almacen: localStorage }) : null;
const puedePedir = () => !!NUBE && !admin && !soloLectura;   // el equipo pide; el administrador aprueba
let soloLectura = false, pendiente = null, sincronizando = false;
function estadoNube(t, tipo = "") { const e = document.getElementById("estadoNube"); if (e) { e.textContent = t; e.className = "estado-nube " + tipo; } }
function programarSync() {
  if (!NUBE || soloLectura) return;
  clearTimeout(pendiente); estadoNube("Guardando…", "guardando");
  pendiente = setTimeout(async () => {
    pendiente = null; sincronizando = true;
    try { await NUBE.sincronizar(S); estadoNube("☁ Guardado", "ok"); }
    catch (e) { estadoNube("Sin guardar", "error"); toast(e.message || "No se pudo guardar"); try { await recargarDeNube(true); } catch { } }
    finally { sincronizando = false; }
  }, 800);
}
// Envía de una vez lo que esté por guardarse (antes de cambiar de usuario)
async function vaciarSync() {
  for (let i = 0; sincronizando && i < 100; i++) await new Promise(r => setTimeout(r, 100));
  if (!pendiente) return;
  clearTimeout(pendiente); pendiente = null; sincronizando = true;
  try { await NUBE.sincronizar(S); estadoNube("☁ Guardado", "ok"); } finally { sincronizando = false; }
}
async function recargarDeNube(forzar = false) {
  if (!NUBE || (!forzar && (pendiente || sincronizando))) return;
  if (!forzar && document.querySelector("dialog[open]")) return;
  const nuevo = normalizar(await NUBE.cargar(), true);
  const firma = o => JSON.stringify([o.hermanos, o.asignaciones, o.semanas, o.ajustes]);
  if (forzar || firma(nuevo) !== firma(S)) { S = nuevo; NUBE._fijarUltimo(S); localStorage.setItem(LS, JSON.stringify(S)); render(); }
  estadoNube("☁ Al día", "ok");
}

/* ---------- Administrador ----------
   Cambiar nombramientos, capacidades, la lista de hermanos y los ajustes de la congregación pide la clave de administrador.
   En la nube, la contraseña es la del usuario administrador y el permiso lo da la base de datos.
   Sin nube, aquí solo se guarda su huella SHA-256, nunca la clave. Es un candado de la app: evita cambios por error,
   pero no reemplaza el cifrado de los datos. */
const ADMIN_HUELLA = "e831f2b9c2ff5993d9e4d9d0c1f8bd53a04ca8a00abe56c50d588ac3ed88f2cb";
const sesion = (() => { try { const t = window.sessionStorage; t.setItem("_t", "1"); t.removeItem("_t"); return t; } catch { const m = {}; return { getItem: k => (k in m ? m[k] : null), setItem: (k, v) => { m[k] = String(v); }, removeItem: k => { delete m[k]; } }; } })();
let admin = sesion.getItem("etp_admin") === "1";
async function huellaAdmin(t) {
  const b = await crypto.subtle.digest("SHA-256", new TextEncoder().encode("etp-admin|" + t.trim().toUpperCase()));
  return [...new Uint8Array(b)].map(x => x.toString(16).padStart(2, "0")).join("");
}
function pedirAdmin(despues) {
  const d = $("#dlg");
  d.innerHTML = `<header><h3>Modo administrador</h3></header><form class="cuerpo" id="admForm">
    <p class="muted" style="margin-top:0">Para cambiar nombramientos, capacidades, la lista de hermanos o los ajustes de la congregación.</p>
    <input type="password" id="admClave" placeholder="Clave de administrador" autocomplete="off" style="width:100%">
    <div id="admErr" style="color:var(--vida);min-height:20px;font-size:14px;margin:6px 0"></div>
    <div class="row" style="justify-content:flex-end"><button type="button" class="btn" id="admNo">Cancelar</button><button class="btn prim">Entrar como administrador</button></div></form>`;
  d.showModal(); $("#admClave").focus();
  $("#admNo").onclick = () => d.close();
  $("#admForm").onsubmit = async e => {
    e.preventDefault();
    if (NUBE) {
      $("#admErr").textContent = "Verificando…";
      try { await vaciarSync(); await NUBE.subirAAdmin(usuarioACorreo("administrador"), $("#admClave").value); }
      catch (err) { $("#admErr").textContent = err.status === 400 ? "Esa no es la contraseña de administrador." : err.message || "No se pudo entrar."; return; }
      admin = true; d.close(); render(); avisoSolicitudes(); toast("Modo administrador activo"); if (typeof despues === "function") despues(); return;
    }
    if (await huellaAdmin($("#admClave").value) !== ADMIN_HUELLA) { $("#admErr").textContent = "Esa no es la clave de administrador."; return; }
    admin = true; sesion.setItem("etp_admin", "1"); d.close(); render(); toast("Modo administrador activo");
  };
}
async function salirAdmin() {
  if (NUBE) { try { await vaciarSync(); } catch (e) { toast(e.message || "No se pudo guardar"); return; } NUBE.salirDeAdmin(); }
  admin = false; sesion.removeItem("etp_admin"); render(); if (NUBE) avisoSolicitudes(); toast("Saliste del modo administrador");
}
// Quien entra directamente con un usuario administrador no necesita el botón
const botonAdmin = () => NUBE && admin && !NUBE.enAdmin ? "" : admin ? `<button class="btn adm on" id="btnAdm" title="Salir del modo administrador">🔓 Administrador · Salir</button>` : `<button class="btn adm" id="btnAdm">🔑 Administrador</button>`;
const enlazarAdmin = () => { const b = $("#btnAdm"); if (b) b.onclick = () => admin ? salirAdmin() : pedirAdmin(); };
let mesSel = null;

/* ---------- Capacidades y reglas ---------- */
const CAPS = [
  ["presidente", "Presidir la reunión"], ["oracion", "Oración"], ["tesoros", "Discurso de Tesoros"],
  ["perlas", "Perlas escondidas"], ["auditorio", "¿Qué dirías? (análisis con el auditorio)"], ["vida", "Partes de Vida cristiana"],
  ["necesidades", "Necesidades de la congregación"], ["conductor", "Conductor del estudio"], ["lector", "Lector del estudio"],
  ["consejero", "Consejero de la sala auxiliar"], ["lectura", "Lectura de la Biblia"], ["discurso", "Discurso de estudiante"],
  ["demo", "Estudiante en demostraciones"], ["ayudante", "Ayudante"]
];
const CAP_CORTO = { presidente: "Presidir", oracion: "Oración", tesoros: "Tesoros", perlas: "Perlas", auditorio: "¿Qué dirías?", vida: "Vida crist.", necesidades: "Necesidades", conductor: "Conductor", lector: "Lector", consejero: "Consejero", lectura: "Lectura", discurso: "Discurso", demo: "Demostr.", ayudante: "Ayudante" };
const NOMB = { anciano: "Anciano", siervo: "Siervo ministerial", publicador: "Publicador" };
const TIPOS = {
  tesoros: "Discurso de Tesoros", perlas: "Perlas escondidas", lectura: "Lectura de la Biblia", demo: "Demostración (estudiante + ayudante)",
  discurso_est: "Discurso de estudiante (varón)", auditorio: "¿Qué dirías? (análisis con el auditorio)", presidente_parte: "A cargo del presidente",
  vida: "Vida cristiana (anciano)", necesidades: "Necesidades de la congregación", anciano: "Cualquier anciano", estudio: "Estudio bíblico (conductor + lector)"
};
const TIPO_SEMANA = { normal: "Normal", visita: "Visita del superintendente de circuito", asamblea: "Semana de asamblea (sin reunión)", conmemoracion: "Conmemoración (sin reunión)" };
const DIAS = ["lunes", "martes", "miércoles", "jueves", "viernes", "sábado", "domingo"];
const MESES = ["enero", "febrero", "marzo", "abril", "mayo", "junio", "julio", "agosto", "septiembre", "octubre", "noviembre", "diciembre"];

const AJUSTES_BASE = { hora: "18:30", presOracion: true, salaAux: true, preferir: { perlas: "siervo", consejero: "siervo" }, diaReunion: "jueves" };

/* ---------- Utilidades ---------- */
const toast = t => { const d = document.createElement("div"); d.className = "toast"; d.textContent = t; document.body.append(d); setTimeout(() => d.remove(), 2600); };
const guardar = () => { localStorage.setItem(LS, JSON.stringify(S)); programarSync(); };
const fechaD = f => new Date(f + "T12:00:00");
const semanasEntre = (a, b) => Math.round((fechaD(b) - fechaD(a)) / 6048e5);
const per = id => S.hermanos.find(h => h.id === id);
const nom = id => (per(id) || {}).nombre || "";
const corto = id => { const p = per(id); if (!p) return ""; const w = p.nombre.split(" "); return w.length > 2 ? w[0] + " " + w[w.length - (w.length > 3 ? 2 : 1)] : p.nombre; };
const b64 = { de: s => Uint8Array.from(atob(s), c => c.charCodeAt(0)), a: u => btoa(String.fromCharCode(...new Uint8Array(u))) };
function b64big(u) { let s = ""; const a = new Uint8Array(u); for (let i = 0; i < a.length; i += 0x8000) s += String.fromCharCode(...a.subarray(i, i + 0x8000)); return btoa(s); }

/* ---------- Cifrado ---------- */
async function derivar(clave, salt, iter) {
  const base = await crypto.subtle.importKey("raw", new TextEncoder().encode(clave), "PBKDF2", false, ["deriveKey"]);
  return crypto.subtle.deriveKey({ name: "PBKDF2", salt, iterations: iter, hash: "SHA-256" }, base, { name: "AES-GCM", length: 256 }, false, ["encrypt", "decrypt"]);
}
async function descifrar(f, clave) {
  const k = await derivar(clave, b64.de(f.salt), f.iter);
  const pt = await crypto.subtle.decrypt({ name: "AES-GCM", iv: b64.de(f.iv) }, k, b64.de(f.ct));
  return JSON.parse(new TextDecoder().decode(pt));
}
async function cifrar(obj, clave) {
  const salt = crypto.getRandomValues(new Uint8Array(16)), iv = crypto.getRandomValues(new Uint8Array(12)), iter = 250000;
  const k = await derivar(clave, salt, iter);
  const ct = await crypto.subtle.encrypt({ name: "AES-GCM", iv }, k, new TextEncoder().encode(JSON.stringify(obj)));
  return { v: 1, kdf: "PBKDF2-SHA256", iter, salt: b64.a(salt), iv: b64.a(iv), ct: b64big(ct) };
}

/* ---------- Motor (js/motor.js) ----------
   Las reglas y la rotación viven en el motor, separado de la pantalla y con pruebas automáticas.
   Aquí solo se conecta el motor con el estado de la app. */
const semanas = () => Motor.combinarSemanas(window.PROGRAMA_AUTO || [], window.PROGRAMA_BASE || [], S.semanas);
const mesDe = Motor.mesDe;
const nombreMes = k => { const [y, mo] = k.split("-"); return MESES[+mo - 1].replace(/^./, c => c.toUpperCase()) + " " + y; };
const hayReunion = Motor.hayReunion;
const conAux = w => Motor.conAux(w, S.ajustes);
const casillas = w => Motor.casillas(w, S.ajustes);
const puede = Motor.puede;
const grupoDe = Motor.grupoDe;
const ctxMotor = () => ({ hermanos: S.hermanos, asignaciones: S.asignaciones, ajustes: S.ajustes, semanas: semanas() });
const historial = antesDe => Motor.historial(ctxMotor(), antesDe);
const generarSemana = (w, soloVacias = true) => Motor.generarSemana(ctxMotor(), w, soloVacias);
function generarMes(mes, todo) { const av = Motor.generarMes(ctxMotor(), mes, todo); guardar(); return av; }

function fechaReunion(w) {
  const i = DIAS.indexOf((S.ajustes.diaReunion || "").toLowerCase().trim());
  if (i < 0) return "Semana del " + w.titulo;
  const d = new Date(fechaD(w.fecha).getTime() + i * 864e5);
  return `${DIAS[i]} ${d.getDate()} de ${MESES[d.getMonth()]} de ${d.getFullYear()}, ${(() => { const [h, m] = S.ajustes.hora.split(":").map(Number); return `${h > 12 ? h - 12 : h}:${String(m).padStart(2, "0")} ${h >= 12 ? "p. m." : "a. m."}`; })()}`;
}
/* ---------- Horario ---------- */
function horario(w) {
  let [h, m] = S.ajustes.hora.split(":").map(Number); let t = h * 60 + m;
  const f = () => { const hh = Math.floor(t / 60), mm = t % 60; return `${hh > 12 ? hh - 12 : hh}:${String(mm).padStart(2, "0")}`; };
  const out = { cancion1: f() }; t += 4; out.intro = f(); t += 2;
  let cancion2Hecha = false;
  for (const p of w.partes) {
    if (p.sec === "V" && !cancion2Hecha) { out.cancion2 = f(); t += 5; cancion2Hecha = true; }
    out[p.n] = f();
    if (p.tipo === "estudio" && w.tipoSemana === "visita") { t += 30; continue; }
    t += p.min + ((p.tipo === "demo" || p.tipo === "discurso_est") ? 1 : 0);
  }
  out.concl = f(); t += 3; out.cancion3 = f();
  return out;
}

/* ---------- Vistas ---------- */
const V = {};
function render() {
  document.querySelectorAll("#tabs button").forEach(b => b.classList.toggle("on", b.dataset.v === vista));
  $("#nombreCong").textContent = S.congregacion || "Congregación Pradera";
  $("#view").innerHTML = ""; V[vista]();
  window.scrollTo(0, 0);
}
function meses() { return [...new Set(semanas().map(mesDe))]; }
function selectorMes() {
  const ms = meses(); if (!mesSel || !ms.includes(mesSel)) mesSel = ms.find(m => m >= new Date().toISOString().slice(0, 7)) || ms[0];
  return `<select id="mes">${ms.map(m => `<option value="${m}" ${m === mesSel ? "selected" : ""}>${nombreMes(m)}</option>`).join("")}</select>`;
}
function enlazarMes() { const s = $("#mes"); if (s) s.onchange = () => { mesSel = s.value; render(); }; }

/* Confirmación dentro de la app (algunos lugares, como el panel, no muestran confirm() del navegador) */
function confirmar(texto, ok = "Sí", no = "Cancelar") {
  return new Promise(res => {
    let d = document.getElementById("conf");
    if (!d) { d = document.createElement("dialog"); d.id = "conf"; document.body.append(d); }
    d.innerHTML = `<div class="cuerpo" style="white-space:pre-line;font-size:15px">${esc(texto)}</div><footer><button class="btn" data-r="0">${esc(no)}</button><button class="btn prim" data-r="1">${esc(ok)}</button></footer>`;
    let r = false;
    d.querySelectorAll("button[data-r]").forEach(b => b.onclick = () => { r = b.dataset.r === "1"; d.close(); });
    d.onclose = () => res(r);
    d.showModal();
  });
}
/* Programa */
const mesFijo = (m = mesSel) => Motor.mesFijo(S.ajustes, m);
const semanasDelMes = () => semanas().filter(w => mesDe(w) === mesSel);
const nNoDisp = () => { const ws = semanasDelMes(); return S.hermanos.filter(p => p.activo && ws.some(w => Motor.ausente(p, w.fecha))).length; };
async function protegerMes() {
  const fijo = mesFijo(), n = nombreMes(mesSel);
  if (fijo && puedePedir()) return pedirCambio(Solicitudes.desproteger(mesSel));
  if (fijo && !admin) { toast("Para desproteger el mes hace falta el administrador"); return pedirAdmin(); }
  if (!await confirmar(fijo ? `¿Quitar la protección de ${n}? Se podrá volver a proponer y rehacer.` : `¿Proteger ${n}? La app no volverá a cambiar sus asignaciones; solo se podrán hacer cambios a mano.`, fijo ? "Quitar protección" : "🔒 Proteger")) return;
  const L = (S.ajustes.mesesFijos || []).filter(m => m !== mesSel);
  S.ajustes.mesesFijos = fijo ? L : [...L, mesSel].sort();
  guardar(); render(); toast(fijo ? "Mes sin protección" : n + " protegido");
}
/* No disponibles: quién no puede tener partes en todo el mes o en algunas semanas (se guarda como ausencias) */
function noDisponibles() {
  const ws = semanasDelMes().filter(hayReunion), d = $("#dlg");
  const E = new Map(S.hermanos.filter(p => p.activo).map(p => [p.id, new Set(ws.filter(w => Motor.ausente(p, w.fecha)).map(w => w.id))]));
  const antes = new Map([...E].map(([id, s]) => [id, [...s].sort().join()]));
  const sinTilde = s => s.toLowerCase().normalize("NFD").replace(/[\u0300-\u036f]/g, "");
  d.innerHTML = `<header><h3>No disponibles · ${esc(nombreMes(mesSel))}</h3><div style="font-size:13px;opacity:.85">Toca “Todo el mes” o las semanas en que no puede. No se le asignará nada en esas fechas.</div></header>
    <div class="cuerpo"><input type="text" id="ndQ" placeholder="Buscar hermano o hermana" style="width:100%;margin-bottom:10px"><div id="ndL"></div></div>
    <footer><button class="btn" id="ndNo">Cancelar</button><button class="btn prim" id="ndOk">Guardar</button></footer>`;
  const orden = S.hermanos.filter(p => p.activo).sort((a, b) => (E.get(b.id).size > 0) - (E.get(a.id).size > 0) || a.nombre.localeCompare(b.nombre, "es"));
  const dibujar = () => {
    const q = sinTilde($("#ndQ", d).value.trim());
    $("#ndL", d).innerHTML = orden.filter(p => !q || sinTilde(p.nombre).includes(q)).map(p => { const s = E.get(p.id);
      return `<div class="nd ${s.size ? "on" : ""}"><b>${esc(p.nombre)}</b><div class="nd-b"><button type="button" class="chip ${s.size === ws.length ? "on" : ""}" data-id="${p.id}" data-w="*">Todo el mes</button>${ws.map(w => `<button type="button" class="chip ${s.has(w.id) ? "on" : ""}" data-id="${p.id}" data-w="${w.id}">${esc(w.titulo.replace(/ de .*/, ""))}</button>`).join("")}</div></div>`; }).join("") || `<p class="muted">No hay nadie con ese nombre.</p>`;
  };
  dibujar(); $("#ndQ", d).oninput = dibujar;
  $("#ndL", d).onclick = e => { const b = e.target.closest(".chip"); if (!b) return; const s = E.get(b.dataset.id), w = b.dataset.w;
    if (w === "*") { const todo = s.size === ws.length; s.clear(); if (!todo) ws.forEach(x => s.add(x.id)); } else s.has(w) ? s.delete(w) : s.add(w);
    dibujar(); };
  d.showModal();
  $("#ndNo", d).onclick = () => d.close();
  $("#ndOk", d).onclick = () => {
    const avisos = [];
    for (const [id, s] of E) {
      if ([...s].sort().join() === antes.get(id)) continue;
      const p = per(id); if (!p) continue; p.ausencias = Motor.marcarAusencias(p.ausencias, ws, [...s]);
      for (const w of ws) if (s.has(w.id) && casillas(w).some(c => { const a = (S.asignaciones[w.id] || {})[c.k] || {}; return a.p === id || a.a === id; })) avisos.push(`${p.nombre} ya tiene parte en la semana del ${w.titulo}: usa ⇄ para reemplazarle.`);
    }
    guardar(); d.close(); render(); mostrarAvisos(avisos); toast("Guardado");
  };
}
/* Reemplazar a alguien: la app sugiere a los más indicados según la rotación */
function reemplazar(w, k, esAy) {
  const c = casillas(w).find(x => x.k === k), a = (S.asignaciones[w.id] || {})[k]; if (!c || !a) return;
  const L = Motor.sugerirReemplazo(ctxMotor(), w, k, esAy), d = $("#dlg");
  d.innerHTML = `<header><h3>Reemplazar a ${esc(nom(esAy ? a.a : a.p))}</h3><div style="font-size:13px;opacity:.85">${esc(w.titulo)} · ${esc(c.lbl)}${esAy ? " · Ayudante" : ""}</div></header><div class="cuerpo">
    <p class="muted" style="margin-top:0">Los más indicados según la rotación. Ninguno tiene otra parte esa semana.</p>
    ${L.map(x => `<button type="button" class="sug" data-id="${x.p.id}"><b>${esc(x.p.nombre)}</b><small>${x.total} ${x.total === 1 ? "asignación" : "asignaciones"} en los últimos 6 meses${x.ultima ? ` · última hace ${semanasEntre(x.ultima, w.fecha)} sem` : ""}</small></button>`).join("") || `<p>No hay nadie libre para esta parte en esa semana.</p>`}
  </div><footer><button class="btn" id="rNo">Cancelar</button></footer>`;
  d.showModal(); $("#rNo", d).onclick = () => d.close();
  d.querySelectorAll(".sug").forEach(b => b.onclick = () => {
    a[esAy ? "a" : "p"] = b.dataset.id; a.lock = true;
    if (k === "presidente") casillas(w).filter(x => x.cap === "=presidente").forEach(x => S.asignaciones[w.id][x.k] = { p: a.p, lock: true });
    guardar(); d.close();
    const t = document.querySelector(`.semana[data-id="${w.id}"]`); if (t) t.replaceWith(tarjetaSemana(semanas().find(x => x.id === w.id)));
    toast("Reemplazo hecho: " + nom(b.dataset.id));
  });
}
V.programa = () => {
  const ws = semanas().filter(w => mesDe(w) === mesSel || !mesSel);
  $("#view").innerHTML = `
  <div class="titulo-vista"><div><h2>Programa y asignaciones</h2><p>${soloLectura ? "Vista de solo lectura: aquí ves el programa y quién tiene cada parte." : "Propón el mes con un toque y ajusta lo que quieras. 🔒 fija una asignación para que no cambie."}</p></div>
    <div class="spacer"></div>${selectorMes()}
    ${mesFijo() ? "" : `<button class="btn oro" id="gen">Proponer asignaciones</button>
    <button class="btn" id="regen" title="Vuelve a calcular todo lo que no esté fijado">↻ Rehacer el mes</button>`}
    <button class="btn" id="noDisp">🚫 No disponibles${nNoDisp() ? ` (${nNoDisp()})` : ""}</button>
    <button class="btn" id="proteger">${mesFijo() ? "🔓 Desproteger el mes" : "🔒 Proteger el mes"}</button></div>
  ${mesFijo() ? `<div class="aviso" style="margin-bottom:14px">🔒 ${esc(nombreMes(mesSel))} está protegido: no se vuelve a asignar. Puedes hacer reemplazos con ⇄, y los meses siguientes sí tienen en cuenta a quienes ya participaron.</div>` : ""}
  <div id="avisos"></div><div id="sems"></div>`;
  enlazarMes();
  const cont = $("#sems");
  semanas().filter(w => mesDe(w) === mesSel).forEach(w => cont.append(tarjetaSemana(w)));
  $("#noDisp").onclick = noDisponibles;
  $("#proteger").onclick = protegerMes;
  if (!mesFijo()) $("#gen").onclick = () => { mostrarAvisos(generarMes(mesSel, false)); refrescar(); toast("Asignaciones propuestas"); };
  if (!mesFijo()) $("#regen").onclick = async () => { if (await confirmar("¿Rehacer todo el mes? Se conservan solo las asignaciones fijadas con 🔒.", "↻ Rehacer el mes")) { mostrarAvisos(generarMes(mesSel, true)); refrescar(); } };
  function refrescar() { cont.innerHTML = ""; semanas().filter(w => mesDe(w) === mesSel).forEach(w => cont.append(tarjetaSemana(w))); }
};
/* Semana especial: elegir cuál semana del mes es y qué hacer con ella */
function semanaEspecial(w0, tipo) {
  const ws = semanas().filter(w => mesDe(w) === mesDe(w0));
  const auto = tipo === "visita" ? "Ajustarla sola (el estudio pasa a ser el discurso del superintendente y no hay sala auxiliar)" : "Sin reunión: se quitan sus asignaciones";
  const d = $("#dlg");
  d.innerHTML = `<header><h3>${esc(TIPO_SEMANA[tipo])}</h3><div style="font-size:13px;opacity:.85">Afecta solo la semana que elijas; las demás siguen normales.</div></header><div class="cuerpo">
    <div class="campo"><label>¿Qué semana es?</label><div class="sem-tipos">${ws.map(w => `<label class="opc"><input type="radio" name="seEs" value="${w.id}" ${w.id === w0.id ? "checked" : ""}> ${esc(w.titulo)}${w.tipoSemana && w.tipoSemana !== "normal" ? ` <small class="muted">(${esc(TIPO_SEMANA[w.tipoSemana])})</small>` : ""}</label>`).join("")}</div></div>
    <div class="campo"><label>¿Qué hacemos con esa semana?</label><div class="sem-tipos">
      <label class="opc"><input type="radio" name="seHacer" value="auto" checked> ${auto}</label>
      <label class="opc"><input type="radio" name="seHacer" value="blanco"> Dejarla en blanco (sin asignaciones, para llenarla después)</label>
      <label class="opc"><input type="radio" name="seHacer" value="editar"> Editarla a mano (cambiar las partes de la semana)</label></div></div>
  </div><footer><button class="btn" id="seNo">Cancelar</button><button class="btn prim" id="seOk">Guardar</button></footer>`;
  d.showModal();
  $("#seNo", d).onclick = () => d.close();
  $("#seOk", d).onclick = () => {
    const id = d.querySelector("input[name=seEs]:checked").value, hacer = d.querySelector("input[name=seHacer]:checked").value;
    S.semanas[id] = Object.assign(S.semanas[id] || {}, { tipoSemana: tipo, enBlanco: hacer === "blanco" });
    const sinReunion = tipo === "asamblea" || tipo === "conmemoracion";
    if (hacer === "auto" && !sinReunion && mesFijo(mesDe(w0))) { guardar(); d.close(); render(); mostrarAvisos(["El mes está protegido: se conservaron las asignaciones. Revisa a mano las que cambien por la semana especial."]); return; }
    if (hacer === "blanco" || sinReunion) delete S.asignaciones[id];
    else if (hacer === "auto") mostrarAvisos(Motor.generarSemana(ctxMotor(), semanas().find(x => x.id === id), false));
    guardar(); d.close(); render();
    if (hacer === "editar") editarSemana(semanas().find(x => x.id === id));
    toast(`${TIPO_SEMANA[tipo]}: semana del ${semanas().find(x => x.id === id).titulo}`);
  };
}
function mostrarAvisos(av) { const d = $("#avisos"); if (d) d.innerHTML = av.length ? `<div class="aviso" style="margin-bottom:14px">${av.map(esc).join("<br>")}</div>` : ""; }

function tarjetaSemana(w) {
  const el = document.createElement("section"); el.className = "card semana"; el.dataset.id = w.id;
  const A = S.asignaciones[w.id] || {};
  const L = casillas(w);
  const hist = historial(w.fecha);
  let html = `<div class="semana-cab"><h3>${esc(w.titulo)}</h3><span class="lect">${esc(w.lecturaSemanal || "")}</span><div class="spacer"></div>
    <select class="tsem">${Object.entries(TIPO_SEMANA).map(([k, v]) => `<option value="${k}" ${w.tipoSemana === k ? "selected" : ""}>${v}</option>`).join("")}</select>
    ${admin ? `<button class="btn peq edsem">Editar partes</button>` : ""}</div><div class="semana-cuerpo">`;
  if (!hayReunion(w)) html += `<div class="sin-reunion">No hay reunión de entre semana esta semana.</div>`;
  else if (w.enBlanco) html += `<div class="sin-reunion">Semana en blanco: no se asigna automáticamente. Puedes llenarla a mano o <button class="btn peq volver-asignar">asignarla automáticamente</button></div>`;
  let secAct = "";
  const grupos = []; // agrupar por parte para mostrar sala principal y auxiliar en la misma fila
  for (const c of L) {
    const key = c.parte ? "p" + c.parte.n + (c.cap === "lector" ? "L" : "") : c.k;
    let g = grupos.find(x => x.key === key); if (!g) grupos.push(g = { key, c, items: [] }); g.items.push(c);
  }
  const NOMSEC = { G: "Generales de la semana", T: "Tesoros de la Biblia", M: "Seamos mejores maestros", V: "Nuestra vida cristiana" };
  for (const g of grupos) {
    if (g.c.sec !== secAct) { secAct = g.c.sec; html += `<div class="sec ${secAct}">${NOMSEC[secAct]}</div>`; }
    html += `<div class="slot"><div class="lbl">${esc(g.c.lbl)}${g.c.sub ? `<small>${esc(g.c.sub)}</small>` : ""}</div>`;
    const cols = g.items.length === 1 ? [g.items[0], null] : g.items;
    for (const c of cols) {
      if (!c) { html += `<div></div>`; continue; }
      html += `<div class="par">${selAsig(w, c, A[c.k], hist, false)}${c.ayud ? selAsig(w, c, A[c.k], hist, true) : ""}${lineaLeccion(w, c, A[c.k])}</div>`;
    }
    html += `</div>`;
  }
  if (w.tipoSemana === "visita") html += `<div class="sin-reunion">Visita del superintendente de circuito: el estudio bíblico se reemplaza por su discurso de servicio y no hay sala auxiliar.</div>`;
  el.innerHTML = html + "</div>";
  // Al marcar una semana especial se elige qué semana es y qué hacer con ella; las demás del mes siguen normales
  el.querySelector(".tsem").onchange = e => {
    const v = e.target.value;
    if (v === "normal") { S.semanas[w.id] = Object.assign(S.semanas[w.id] || {}, { tipoSemana: "normal", enBlanco: false }); guardar(); render(); return; }
    e.target.value = w.tipoSemana || "normal";
    semanaEspecial(w, v);
  };
  const vb = el.querySelector(".volver-asignar"); if (vb) vb.onclick = () => {
    S.semanas[w.id] = Object.assign(S.semanas[w.id] || {}, { enBlanco: false }); guardar();
    mostrarAvisos(Motor.generarSemana(ctxMotor(), semanas().find(x => x.id === w.id), true)); guardar(); render();
  };
  const ed = el.querySelector(".edsem"); if (ed) ed.onclick = () => admin ? editarSemana(w) : pedirAdmin();
  el.querySelectorAll("select[data-k]").forEach(s => s.onchange = () => {
    const k = s.dataset.k, ay = s.dataset.ay === "1";
    const AA = (S.asignaciones[w.id] = S.asignaciones[w.id] || {});
    const a = AA[k] || (AA[k] = {});
    if (ay) a.a = s.value || undefined; else a.p = s.value || undefined;
    a.lock = true;
    if (k === "presidente") casillas(w).filter(c => c.cap === "=presidente").forEach(c => AA[c.k] = { p: a.p, lock: true });
    guardar(); el.replaceWith(tarjetaSemana(semanas().find(x => x.id === w.id)));
  });
  el.querySelectorAll("button.rep").forEach(b => b.onclick = () => reemplazar(semanas().find(x => x.id === w.id), b.dataset.k, b.dataset.ay === "1"));
  el.querySelectorAll("button.consejo").forEach(b => b.onclick = () => abrirConsejo(w, b.dataset.k));
  el.querySelectorAll("button.lk").forEach(b => b.onclick = () => {
    const a = (S.asignaciones[w.id] || {})[b.dataset.k]; if (!a) return; a.lock = !a.lock; guardar(); b.classList.toggle("on", a.lock);
  });
  return el;
}
function selAsig(w, c, a, hist, esAy) {
  a = a || {};
  const val = esAy ? a.a : a.p;
  let cand;
  if (c.cap === "=presidente") cand = S.hermanos.filter(p => puede(p, "presidente", w));
  else if (esAy) { const t = per(a.p); cand = S.hermanos.filter(p => puede(p, "ayudante", w) && p.id !== a.p && (!t || p.sexo === t.sexo || (c.familia && p.familia && p.familia === t.familia))); }
  else cand = S.hermanos.filter(p => puede(p, c.cap, w));
  const tipo = esAy ? "ayudante" : c.cap.replace("=", "");
  const hace = id => { const h = hist.H[id]; const f = h && h.porTipo[tipo]; return f ? ` · hace ${semanasEntre(f, w.fecha)} sem` : " · nunca"; };
  cand.sort((x, y) => x.nombre.localeCompare(y.nombre, "es"));
  if (val && !cand.some(p => p.id === val) && per(val)) cand.unshift(per(val));
  const opts = `<option value="">${esAy ? "— Ayudante —" : "— Sin asignar —"}</option>` + cand.map(p => `<option value="${p.id}" ${p.id === val ? "selected" : ""}>${esc(p.nombre)}${hace(p.id)}</option>`).join("");
  const sala = c.sala === "B" ? "B" : (c.sala === "" ? "A" : "");
  const dis = c.cap === "=presidente" ? "disabled" : "";
  return `<div class="asig">${sala ? `<span class="sala" title="${sala === "A" ? "Auditorio principal" : "Sala auxiliar"}">${sala}</span>` : ""}<select data-k="${c.k}" data-ay="${esAy ? 1 : 0}" class="${val ? "" : "vacio"}" ${dis}>${opts}</select>${val && !dis ? `<button class="rep" data-k="${c.k}" data-ay="${esAy ? 1 : 0}" title="Reemplazar" aria-label="Reemplazar">⇄</button>` : ""}${esAy ? "" : `<button class="lk ${a.lock ? "on" : ""}" data-k="${c.k}" title="Fijar">🔒</button>`}</div>`;
}

/* ---------- Progreso de estudiantes (js/lecciones.js) ---------- */
function textoLeccion(id, w, c) {
  const n = leccionDe(w, c);
  const H = Lecciones.historialEstudiante(id, semanas(), S.asignaciones, S.progreso, casillasDe);
  const rec = Lecciones.recordatorio(H, w.fecha);
  let t = n ? `\nLección: ${tituloLeccion(w, c)}` : "";
  if (rec) t += `\nRecuerde seguir trabajando también en: ${Lecciones.titulo(rec.leccion)}${rec.nota ? ". Consejo: " + rec.nota : ""}`;
  return t;
}
const ICONO = { excelente: "★", bueno: "●", regular: "▲" };
const marcaNivel = r => r ? `<span class="niv niv-${r}" title="${Lecciones.RESULTADO[r]}">${ICONO[r]} ${Lecciones.RESULTADO[r]}</span>` : "";
const casillasDe = w => casillas(w);
// Las últimas dos lecciones que trabajó el estudiante, para tenerlas siempre presentes
const listaUltimas = L => L.length ? `<div class="ultimas"><b>Últimas lecciones</b>${L.map(h => `<div><span>${esc(Lecciones.titulo(h.leccion, h.parte && h.parte.leccion === h.leccion ? h.parte.punto : 0))} <small>(${esc(h.titulo)})</small></span>${marcaNivel(h.resultado) || `<span class="niv sin">Sin calificar</span>`}</div>`).join("")}</div>` : "";
const progresoDe = (w, k) => ((S.progreso || {})[w.id] || {})[k] || {};
function leccionDe(w, c) { return progresoDe(w, c.k).leccion || (c.parte && c.parte.leccion) || null; }
// Título de la lección de una casilla, con el punto que indica la Guía (en las demostraciones)
function tituloLeccion(w, c) { const n = leccionDe(w, c); return n ? Lecciones.titulo(n, c.parte && c.parte.leccion === n ? c.parte.punto : 0) : ""; }
function lineaLeccion(w, c, a) {
  if (!Lecciones.esEstudiante(c.cap) || !a || !a.p) return "";
  const n = leccionDe(w, c), pr = progresoDe(w, c.k);
  const H = Lecciones.historialEstudiante(a.p, semanas(), S.asignaciones, S.progreso, casillasDe);
  const rec = Lecciones.recordatorio(H, w.fecha);
  return `<div class="lec">${marcaNivel(Lecciones.nivel(pr.resultado))}<span>${n ? esc(tituloLeccion(w, c)) : "Sin lección"}</span><button class="btn peq consejo" data-k="${c.k}">✎ Calificar</button></div>`
    + (rec ? `<div class="lec rec">↩ Recordarle: ${esc(Lecciones.titulo(rec.leccion))} · ${Lecciones.RESULTADO[rec.resultado].toLowerCase()}${rec.nota ? ` · “${esc(rec.nota)}”` : ""}</div>` : "")
    + listaUltimas(Lecciones.ultimas(H, w.fecha));
}
function abrirConsejo(w, k) {
  const c = casillas(w).find(x => x.k === k); const a = (S.asignaciones[w.id] || {})[k]; if (!c || !a || !a.p) return;
  const pr = progresoDe(w, k), n = leccionDe(w, c);
  const prev = Lecciones.historialEstudiante(a.p, semanas(), S.asignaciones, S.progreso, casillasDe).filter(h => h.fecha < w.fecha).slice(-3).reverse();
  const d = $("#dlg");
  d.innerHTML = `<header><h3>${esc(nom(a.p))}</h3><div style="font-size:13px;opacity:.85">${esc(w.titulo)} · ${esc(c.lbl)}${c.sala === "B" ? " · Sala auxiliar" : ""}</div></header><div class="cuerpo">
    <div class="campo"><label>Lección que trabaja</label>
      <select id="cLec"><option value="">— Sin lección —</option>
        <optgroup label="Ame a las personas: haga discípulos (lmd)">${Object.entries(Lecciones.LMD).map(([i, t]) => `<option value="${100 + +i}" ${100 + +i === n ? "selected" : ""}>lmd ${i} · ${esc(t)}</option>`).join("")}</optgroup>
        <optgroup label="Seamos mejores lectores y maestros (th)">${Object.entries(Lecciones.TH).map(([i, t]) => `<option value="${i}" ${+i === n ? "selected" : ""}>th ${i} · ${esc(t)}</option>`).join("")}</optgroup></select>
      ${c.parte && c.parte.leccion ? `<small class="muted">La Guía de actividades indica: ${esc(Lecciones.titulo(c.parte.leccion, c.parte.punto))}.</small>` : ""}</div>
    <div class="campo"><label>Calificación de la lección</label><div class="row">
      <label><input type="radio" name="cRes" value="" ${!pr.resultado ? "checked" : ""}> Aún no se ha presentado</label>
      ${Object.entries(Lecciones.RESULTADO).map(([v, t]) => `<label><input type="radio" name="cRes" value="${v}" ${Lecciones.nivel(pr.resultado) === v ? "checked" : ""}> ${ICONO[v]} ${t}</label>`).join("")}</div>
      <small class="muted">Si queda en bueno o regular, en su próxima parte la app le recordará esta lección.</small></div>
    ${(() => { const r = Lecciones.recordatorio(Lecciones.historialEstudiante(a.p, semanas(), S.asignaciones, S.progreso, casillasDe), w.fecha);
      return r ? `<div class="aviso-rec"><b>↩ Recuérdale la vez anterior</b><br>${esc(Lecciones.titulo(r.leccion))} · quedó en <b>${Lecciones.RESULTADO[r.resultado].toLowerCase()}</b>${r.nota ? `<br>Consejo: “${esc(r.nota)}”` : ""}</div>` : ""; })()}
    <div class="campo"><label>Consejo (breve, para la próxima vez)</label><textarea id="cNota" rows="3" placeholder="Ej.: buen contacto visual; hacer más pausas antes de los textos">${esc(pr.nota || "")}</textarea></div>
    <div class="campo"><label>Sus partes anteriores</label>${prev.length ? `<table class="tabla">${prev.map(h => `<tr><td>${esc(h.titulo)}</td><td>${h.leccion ? esc(Lecciones.titulo(h.leccion)) : "—"}</td><td>${marcaNivel(h.resultado) || "—"}</td><td class="muted">${esc(h.nota)}</td></tr>`).join("")}</table>` : `<p class="muted" style="margin:0">Es su primera parte registrada.</p>`}</div>
  </div><footer><button class="btn" id="cNo">Cancelar</button><button class="btn prim" id="cOk">Guardar</button></footer>`;
  d.showModal();
  $("#cNo", d).onclick = () => d.close();
  $("#cOk", d).onclick = () => {
    const leccion = +$("#cLec", d).value || null, resultado = (d.querySelector("input[name=cRes]:checked") || {}).value || "", nota = $("#cNota", d).value.trim();
    S.progreso = S.progreso || {}; const P = (S.progreso[w.id] = S.progreso[w.id] || {});
    if (!resultado && !nota && (!leccion || leccion === (c.parte || {}).leccion)) delete P[k]; else P[k] = { leccion, resultado, nota };
    guardar(); d.close(); render(); toast("Calificación guardada");
  };
}

/* Pestaña Estudiantes: el progreso de cada uno */
V.estudiantes = () => {
  $("#view").innerHTML = `<div class="titulo-vista"><div><h2>Estudiantes</h2><p>Qué lección trabajó cada uno (folletos <i>Seamos mejores lectores y maestros</i> y <i>Ame a las personas</i>) y cómo le fue: excelente, bueno o regular. En cada uno se ven sus últimas dos lecciones. Si no fue excelente, se le recuerda en su próxima parte.</p></div>
  <div class="spacer"></div><select id="fe"><option value="">Todos</option><option value="varon">Varones</option><option value="hermana">Hermanas</option><option value="siervo">Siervos ministeriales</option></select><input type="text" id="buscaE" placeholder="Buscar"></div><div class="estudiantes" id="est"></div>`;
  const hoy = new Date().toISOString().slice(0, 10);
  const dibujar = () => {
    const fg = $("#fe").value, q = $("#buscaE").value.toLowerCase();
    const L = S.hermanos.filter(p => p.activo && (p.caps.lectura || p.caps.discurso || p.caps.demo)).filter(p => (!fg || grupoDe(p) === fg) && p.nombre.toLowerCase().includes(q))
      .map(p => ({ p, H: Lecciones.historialEstudiante(p.id, semanas(), S.asignaciones, S.progreso, casillasDe) })).map(x => ({ ...x, R: Lecciones.resumen(x.H, hoy) }))
      .sort((x, y) => x.p.nombre.localeCompare(y.p.nombre, "es"));
    $("#est").innerHTML = L.map(({ p, R }) => `<button class="card estudiante" data-id="${p.id}">
      <div class="row"><b>${esc(p.nombre)}</b><span class="spacer"></span><span class="badge" title="Lecciones excelentes">${R.logradas.length}/20</span></div>
      <div class="barra"><i style="width:${R.logradas.length * 5}%"></i></div>
      <div class="muted" style="font-size:13px">${R.proxima ? `Próxima: ${esc(R.proxima.titulo)} · ${R.proxima.leccion ? esc(Lecciones.titulo(R.proxima.leccion)) : "sin lección"}` : `${R.partes} partes registradas`}</div>
      ${listaUltimas(R.ultimas)}
      ${R.recordar ? `<div class="lec rec" style="margin:4px 0 0">↩ Recordarle: ${esc(Lecciones.titulo(R.recordar.leccion))} · ${Lecciones.RESULTADO[R.recordar.resultado].toLowerCase()}</div>` : ""}
      ${R.ultimaConConsejo && R.ultimaConConsejo.nota ? `<div class="nota">“${esc(R.ultimaConConsejo.nota)}”</div>` : ""}
    </button>`).join("") || `<p class="muted">No hay estudiantes con esos filtros.</p>`;
    document.querySelectorAll(".estudiante").forEach(b => b.onclick = () => fichaEstudiante(b.dataset.id));
  };
  dibujar(); $("#fe").onchange = dibujar; $("#buscaE").oninput = dibujar;
};
function fichaEstudiante(id) {
  const H = Lecciones.historialEstudiante(id, semanas(), S.asignaciones, S.progreso, casillasDe), R = Lecciones.resumen(H, new Date().toISOString().slice(0, 10));
  const d = $("#dlg");
  d.innerHTML = `<header><h3>${esc(nom(id))}</h3><div style="font-size:13px;opacity:.85">${R.logradas.length} lecciones en excelente</div></header><div class="cuerpo">
    <div class="th-grid">${Object.keys(Lecciones.TH).map(n => `<span class="th ${R.logradas.includes(+n) ? "ok" : R.pendientes.includes(+n) ? "seg" : ""}" title="${esc(Lecciones.TH[n])}">${n}</span>`).join("")}</div>
    ${H.length ? `<table class="tabla" style="margin-top:12px"><tr><th>Semana</th><th>Parte</th><th>Lección</th><th>Resultado</th><th>Consejo</th></tr>${H.map(h => `<tr><td>${esc(h.titulo)}</td><td>${esc(h.parte ? h.parte.titulo : "")}</td><td>${h.leccion ? esc(Lecciones.titulo(h.leccion)) : "—"}</td><td>${marcaNivel(h.resultado) || "—"}</td><td class="muted">${esc(h.nota)}</td></tr>`).join("")}</table>` : `<p class="muted">Todavía no tiene partes de estudiante.</p>`}
  </div><footer><button class="btn prim" id="fOk">Cerrar</button></footer>`;
  d.showModal(); $("#fOk", d).onclick = () => d.close();
}

/* Editor de semana */
function editarSemana(w) {
  const nueva = !w;
  w = w ? JSON.parse(JSON.stringify(w)) : { id: "", fecha: "", titulo: "", lecturaSemanal: "", canciones: [0, 0, 0], tipoSemana: "normal", partes: [
    { n: 1, sec: "T", tipo: "tesoros", titulo: "", min: 10 }, { n: 2, sec: "T", tipo: "perlas", titulo: "Busquemos perlas escondidas", min: 10 },
    { n: 3, sec: "T", tipo: "lectura", titulo: "Lectura de la Biblia", min: 4 }, { n: 4, sec: "M", tipo: "demo", titulo: "Empecemos conversaciones", min: 3 },
    { n: 5, sec: "M", tipo: "demo", titulo: "Hagamos revisitas", min: 4 }, { n: 6, sec: "M", tipo: "discurso_est", titulo: "Discurso", min: 5 },
    { n: 7, sec: "V", tipo: "vida", titulo: "", min: 15 }, { n: 8, sec: "V", tipo: "estudio", titulo: "Estudio bíblico de la congregación", min: 30 }] };
  const d = $("#dlg");
  const fila = p => `<div class="ed-parte"><input type="number" value="${p.n}" data-f="n"><select data-f="sec">${["T", "M", "V"].map(s => `<option ${p.sec === s ? "selected" : ""}>${s}</option>`).join("")}</select>
    <select data-f="tipo">${Object.entries(TIPOS).map(([k, v]) => `<option value="${k}" ${p.tipo === k ? "selected" : ""}>${v}</option>`).join("")}</select>
    <input class="tt" type="text" value="${esc(p.titulo)}" data-f="titulo" placeholder="Título · ambientación"><input type="number" value="${p.min}" data-f="min"><button type="button" class="btn peq quitar">✕</button>
    <input type="hidden" data-f="amb" value="${esc(p.amb || "")}"><input type="hidden" data-f="ref" value="${esc(p.ref || "")}"><input type="hidden" data-f="familia" value="${p.familia ? 1 : ""}"></div>`;
  d.innerHTML = `<header><h3>${nueva ? "Nueva semana" : "Editar " + esc(w.titulo)}</h3></header><div class="cuerpo">
    <div class="row"><div class="campo" style="flex:1"><label>Lunes de la semana</label><input type="date" id="ef" value="${w.fecha}"></div>
    <div class="campo" style="flex:1"><label>Título (ej. 1-7 de marzo)</label><input type="text" id="et" value="${esc(w.titulo)}"></div></div>
    <div class="row"><div class="campo" style="flex:2"><label>Lectura semanal</label><input type="text" id="el" value="${esc(w.lecturaSemanal)}"></div>
    <div class="campo" style="flex:1"><label>Canciones (3)</label><input type="text" id="ec" value="${w.canciones.join(", ")}"></div></div>
    <div class="muted" style="font-size:12px;margin-bottom:6px">Secciones: T = Tesoros, M = Seamos mejores maestros, V = Vida cristiana. Copia los títulos de la Guía de actividades.</div>
    <div class="ed-partes" id="ep">${w.partes.map(fila).join("")}</div>
    <button type="button" class="btn peq" id="addp" style="margin-top:8px">+ Parte</button></div>
    <footer>${nueva ? "" : `<button class="btn" id="borrar" style="margin-right:auto">Quitar cambios</button>`}<button class="btn" id="cancel">Cancelar</button><button class="btn prim" id="ok">Guardar</button></footer>`;
  d.showModal();
  const conQuitar = () => d.querySelectorAll(".quitar").forEach(b => b.onclick = () => b.parentElement.remove());
  conQuitar();
  $("#addp", d).onclick = () => { $("#ep", d).insertAdjacentHTML("beforeend", fila({ n: d.querySelectorAll(".ed-parte").length + 1, sec: "V", tipo: "vida", titulo: "", min: 15 })); conQuitar(); };
  $("#cancel", d).onclick = () => d.close();
  if (!nueva) $("#borrar", d).onclick = async () => { if (await confirmar("¿Volver al programa original de esta semana?")) { delete S.semanas[w.id]; guardar(); d.close(); render(); } };
  $("#ok", d).onclick = () => {
    const f = $("#ef", d).value; if (!f) return alert("Escribe la fecha del lunes de la semana.");
    const partes = [...d.querySelectorAll(".ed-parte")].map(r => { const o = {}; r.querySelectorAll("[data-f]").forEach(i => o[i.dataset.f] = i.value); return { n: +o.n, sec: o.sec, tipo: o.tipo, titulo: o.titulo, min: +o.min, amb: o.amb || undefined, ref: o.ref || undefined, familia: !!o.familia }; });
    const id = w.id || f;
    S.semanas[id] = { id, fecha: f, titulo: $("#et", d).value || f, lecturaSemanal: $("#el", d).value, canciones: $("#ec", d).value.split(/[ ,;]+/).filter(Boolean).map(Number), tipoSemana: w.tipoSemana, partes };
    guardar(); d.close(); mesSel = f.slice(0, 7); render();
  };
}

/* Hoja para compartir */
V.compartir = () => {
  $("#view").innerHTML = `<div class="titulo-vista"><div><h2>Programa para compartir</h2><p>El mismo formato que reciben los hermanos. Compártelo como imagen por WhatsApp, o imprímelo y guárdalo en PDF.</p></div>
    <div class="spacer"></div>${selectorMes()}<button class="btn prim" id="compImg">📷 Compartir imagen</button><button class="btn" onclick="print()">🖨️ Imprimir / PDF</button></div><div class="hojas" id="hojas"></div>`;
  enlazarMes();
  const ws = semanas().filter(w => mesDe(w) === mesSel && hayReunion(w));
  $("#hojas").innerHTML = ws.map(w => `<div class="hoja-caja">${hoja(w)}<button class="btn peq no-print img-sem" data-id="${w.id}">📷 Compartir esta semana</button></div>`).join("") || `<p class="muted">No hay semanas con reunión en este mes.</p>`;
  $("#compImg").onclick = () => compartirImagenes([...document.querySelectorAll("#hojas .hoja")], `Programa ${nombreMes(mesSel)}`);
  document.querySelectorAll(".img-sem").forEach(b => b.onclick = () => compartirImagenes([b.previousElementSibling], "Programa " + (semanas().find(w => w.id === b.dataset.id) || {}).titulo));
};
/* Convierte cada hoja en una imagen PNG y la comparte (WhatsApp en el celular) o la copia/descarga en el computador */
async function compartirImagenes(hojas, titulo) {
  if (!hojas.length) return;
  if (!window.htmlToImage) return toast("No se pudo preparar la imagen");
  toast("Preparando imagen…");
  try {
    const archivos = [];
    for (const [i, el] of hojas.entries()) {
      const blob = await htmlToImage.toBlob(el, { pixelRatio: 2, backgroundColor: "#ffffff", style: { boxShadow: "none", margin: "0" } });
      const sem = (el.querySelector(".h-sem") || {}).textContent || String(i + 1);
      archivos.push(new File([blob], `Programa ${sem.split("|")[0].trim()}.png`.replace(/[^\p{L}\p{N} ._-]/gu, ""), { type: "image/png" }));
    }
    if (navigator.canShare && navigator.canShare({ files: archivos })) {
      await navigator.share({ files: archivos, title: titulo });
      return;
    }
    if (archivos.length === 1 && navigator.clipboard && window.ClipboardItem) {
      try { await navigator.clipboard.write([new ClipboardItem({ "image/png": archivos[0] })]); toast("Imagen copiada: pégala en WhatsApp"); return; } catch (e) { /* se descarga */ }
    }
    for (const f of archivos) { const a = document.createElement("a"); a.href = URL.createObjectURL(f); a.download = f.name; a.click(); setTimeout(() => URL.revokeObjectURL(a.href), 4000); }
    toast(archivos.length > 1 ? "Imágenes descargadas" : "Imagen descargada");
  } catch (e) {
    if (e && e.name === "AbortError") return;
    toast("No se pudo crear la imagen");
  }
}
function hoja(w) {
  const A = S.asignaciones[w.id] || {}; const t = horario(w); const g = k => esc(nom((A[k] || {}).p));
  const par = k => { const a = A[k] || {}; return a.p ? esc(nom(a.p)) + (a.a ? " – " + esc(nom(a.a)) : "") : ""; };
  const aux = conAux(w);
  let h = `<article class="hoja"><div class="hoja-cab"><div class="cong">${esc(S.congregacion || "Congregación Pradera")}</div><div class="tit">Programa para la reunión de entre semana</div></div>
  <div class="h-top"><div class="h-sem">${esc(w.titulo)} | ${esc(w.lecturaSemanal || "")}</div><div class="lab">Presidente:</div><div class="nm">${g("presidente")}</div>
  ${aux ? `<div></div><div class="lab">Consejero de la sala auxiliar:</div><div class="nm">${g("consejero")}</div>` : ""}</div>
  <div class="h-row"><div class="t">${t.cancion1}</div><div class="dot">Canción ${w.canciones[0] || ""}</div><div class="lab">Oración:</div><div class="nm wide">${g("oracion_ini")}</div></div>
  <div class="h-row"><div class="t">${t.intro}</div><div class="dot">Palabras de introducción (1 min.)</div></div>`;
  let sec = "";
  const BAR = { T: "Tesoros de la Biblia", M: "Seamos mejores maestros", V: "Nuestra vida cristiana" };
  for (const p of w.partes) {
    if (p.sec !== sec) {
      sec = p.sec;
      const dosCol = aux && (sec === "M" || sec === "T");
      h += `<div class="h-bar ${sec}"><div><b>${BAR[sec]}</b></div><div></div><div class="col">${sec !== "V" ? "Auditorio principal" : ""}</div><div class="col">${dosCol && sec === "M" ? "Sala auxiliar" : ""}</div></div>`;
      if (sec === "V") h += `<div class="h-row"><div class="t">${t.cancion2}</div><div class="dot">Canción ${w.canciones[1] || ""}</div></div>`;
    }
    const tit = `${p.n}. ${esc(p.titulo)} (${p.min} min.)${p.amb && p.tipo !== "presidente_parte" ? `<br><small style="color:#666">${esc(p.amb)}</small>` : ""}`;
    const k = "p" + p.n;
    if (p.tipo === "lectura" || p.tipo === "discurso_est") h += `<div class="h-row"><div class="t">${t[p.n]}</div><div>${tit}</div><div class="lab">Estudiante:</div><div class="nm">${g(k)}</div><div class="nm">${aux ? g(k + "B") : ""}</div></div>`;
    else if (p.tipo === "demo") h += `<div class="h-row"><div class="t">${t[p.n]}</div><div>${tit}</div><div class="lab">Estudiante/Ayudante:</div><div class="nm">${par(k)}</div><div class="nm">${aux ? par(k + "B") : ""}</div></div>`;
    else if (p.tipo === "estudio") h += w.tipoSemana === "visita"
      ? `<div class="h-row"><div class="t">${t[p.n]}</div><div>Discurso del superintendente de circuito (30 min.)</div></div>`
      : `<div class="h-row"><div class="t">${t[p.n]}</div><div>${tit}</div><div class="lab">Conductor/Lector:</div><div class="nm wide">${g(k)}${A[k + "L"] ? " – " + g(k + "L") : ""}</div></div>`;
    else h += `<div class="h-row"><div class="t">${t[p.n]}</div><div>${tit}</div><div></div><div class="nm wide">${g(k)}</div></div>`;
  }
  h += `<div class="h-row"><div class="t">${t.concl}</div><div class="dot">Palabras de conclusión (3 min.)</div></div>
  <div class="h-row"><div class="t">${t.cancion3}</div><div class="dot">Canción ${w.canciones[2] || ""}</div><div class="lab">Oración:</div><div class="nm wide">${g("oracion_fin")}</div></div></article>`;
  return h;
}
function textoSemana(w) {
  const A = S.asignaciones[w.id] || {}; const n = k => nom((A[k] || {}).p) || "—"; const pr = k => { const a = A[k] || {}; return a.p ? nom(a.p) + (a.a ? " y " + nom(a.a) : "") : "—"; };
  const aux = conAux(w);
  const L = [`*${w.titulo.toUpperCase()} | ${w.lecturaSemanal || ""}*`, `Presidente: ${n("presidente")}`];
  if (aux) L.push(`Consejero sala auxiliar: ${n("consejero")}`);
  L.push(`Oración: ${n("oracion_ini")}`, "", "*TESOROS DE LA BIBLIA*");
  let sec = "T";
  for (const p of w.partes) {
    if (p.sec !== sec) { sec = p.sec; L.push("", sec === "M" ? "*SEAMOS MEJORES MAESTROS*" : "*NUESTRA VIDA CRISTIANA*"); }
    const k = "p" + p.n;
    if (p.tipo === "lectura" || p.tipo === "discurso_est") L.push(`${p.n}. ${p.titulo}: ${n(k)}${aux ? " | Sala B: " + n(k + "B") : ""}`);
    else if (p.tipo === "demo") L.push(`${p.n}. ${p.titulo}: ${pr(k)}${aux ? " | Sala B: " + pr(k + "B") : ""}`);
    else if (p.tipo === "estudio") L.push(w.tipoSemana === "visita" ? "Discurso del superintendente de circuito" : `${p.n}. ${p.titulo}: ${n(k)} (lector: ${n(k + "L")})`);
    else L.push(`${p.n}. ${p.titulo}: ${n(k)}`);
  }
  L.push(`Oración final: ${n("oracion_fin")}`);
  return L.join("\n");
}

/* Asignaciones individuales (estilo S-89) */
V.mensajes = () => {
  $("#view").innerHTML = `<div class="titulo-vista"><div><h2>Asignaciones individuales</h2><p>Un mensaje por hermano o hermana con todos sus datos, listo para copiar o enviar por WhatsApp.</p></div>
  <div class="spacer"></div>${selectorMes()}<input type="text" id="buscaM" placeholder="Buscar nombre"></div><div class="msgs" id="msgs"></div>`;
  enlazarMes();
  const porPersona = new Map();
  for (const w of semanas().filter(x => mesDe(x) === mesSel)) {
    const A = S.asignaciones[w.id] || {};
    for (const c of casillas(w)) {
      const a = A[c.k]; if (!a || !a.p || !c.parte) continue;
      if (!["lectura", "demo", "discurso"].includes(c.cap)) continue;
      const sala = c.sala === "B" ? "Sala auxiliar" : "Auditorio principal";
      const add = (id, rol, otro) => { if (!porPersona.has(id)) porPersona.set(id, []); porPersona.get(id).push({ w, c, sala, rol, otro }); };
      add(a.p, "Estudiante", a.a); if (a.a) add(a.a, "Ayudante", a.p);
    }
  }
  const html = [...porPersona.entries()].sort((x, y) => nom(x[0]).localeCompare(nom(y[0]), "es")).map(([id, L]) => {
    const txt = L.map(x => `ASIGNACIÓN PARA LA REUNIÓN VIDA Y MINISTERIO CRISTIANOS
Nombre: ${nom(id)}${x.rol === "Ayudante" ? " (ayudante)" : ""}
${x.otro ? (x.rol === "Ayudante" ? "Estudiante" : "Ayudante") + ": " + nom(x.otro) + "\n" : ""}Fecha: ${fechaReunion(x.w)}
Intervención: ${x.c.parte.n}. ${x.c.parte.titulo}${x.c.parte.amb ? " · " + x.c.parte.amb : ""}${x.c.parte.ref ? " · " + x.c.parte.ref : ""}
Se presentará en: ${x.sala}${x.rol === "Estudiante" ? textoLeccion(id, x.w, x.c) : ""}`).join("\n\n") + `\n\nPrepare su intervención con la Guía de actividades y las Instrucciones para la reunión Vida y Ministerio Cristianos (S-38).`;
    return `<div class="card msg" data-n="${esc(nom(id).toLowerCase())}"><b>${esc(nom(id))}</b> <span class="badge">${L.length}</span><pre>${esc(txt)}</pre>
      <div class="row"><button class="btn peq cp">Copiar</button><a class="btn peq" target="_blank" rel="noopener" href="https://wa.me/?text=${encodeURIComponent(txt)}">WhatsApp</a></div></div>`;
  }).join("");
  $("#msgs").innerHTML = html || `<p class="muted">Aún no hay asignaciones de estudiantes en este mes. Ve a Programa y pulsa “Proponer asignaciones”.</p>`;
  $("#msgs").querySelectorAll(".cp").forEach(b => b.onclick = () => { navigator.clipboard.writeText(b.closest(".msg").querySelector("pre").textContent); toast("Copiado"); });
  $("#buscaM").oninput = e => { const q = e.target.value.toLowerCase(); document.querySelectorAll(".msg").forEach(m => m.style.display = m.dataset.n.includes(q) ? "" : "none"); };
};

/* Hermanos */
V.hermanos = () => {
  $("#view").innerHTML = `<div class="titulo-vista"><div><h2>Hermanos y hermanas</h2><p>${admin ? "Modo administrador: puedes cambiar nombramientos, capacidades y la lista." : "Toca un nombre para ver lo que puede hacer o anotar sus ausencias. Los nombramientos, capacidades y la lista cambian cuando el administrador lo aprueba."}</p></div>
  <div class="spacer"></div><input type="text" id="busca" placeholder="Buscar">${botonAdmin()}${admin || puedePedir() ? `<button class="btn prim" id="addH">+ Agregar</button>` : ""}</div><div class="grupos" id="grupos"></div>`;
  const G = [["anciano", "Ancianos", p => p.nom === "anciano"], ["siervo", "Siervos ministeriales", p => p.nom === "siervo"],
    ["varon", "Varones", p => p.nom === "publicador" && p.sexo === "H"], ["hermana", "Hermanas", p => p.sexo === "M"]];
  const dibujar = q => {
    $("#grupos").innerHTML = G.map(([cls, tit, f]) => {
      const L = S.hermanos.filter(f).filter(p => !q || p.nombre.toLowerCase().includes(q)).sort((a, b) => (b.activo - a.activo) || a.nombre.localeCompare(b.nombre, "es"));
      return `<div class="grupo g-${cls}"><h3>${tit}<span>${S.hermanos.filter(f).filter(p => p.activo).length}</span></h3>${L.map(p => `<button class="persona ${p.activo ? "" : "inactivo"}" data-id="${p.id}"><b>${esc(p.nombre)}</b>
        <div class="tags">${CAPS.filter(([k]) => p.caps[k]).map(([k]) => `<span class="tag">${CAP_CORTO[k]}</span>`).join("")}${p.caps.sinCompensar ? `<span class="tag no">Menos partes</span>` : ""}${(p.ausencias || []).length ? `<span class="tag no">Ausencias</span>` : ""}</div></button>`).join("")}</div>`;
    }).join("");
    document.querySelectorAll(".persona").forEach(b => b.onclick = () => editarPersona(per(b.dataset.id)));
  };
  dibujar("");
  $("#busca").oninput = e => dibujar(e.target.value.toLowerCase());
  enlazarAdmin();
  if (admin || puedePedir()) $("#addH").onclick = () => editarPersona(null);
};
function editarPersona(p) {
  const nuevo = !p, pide = puedePedir();
  if (nuevo && !admin && !pide) return pedirAdmin();
  const bloq = admin || pide ? "" : "disabled";
  p = p ? JSON.parse(JSON.stringify(p)) : { id: "", nombre: "", sexo: "M", nom: "publicador", familia: "", activo: true, caps: { demo: true, ayudante: true }, notas: "", ausencias: [] };
  const d = $("#dlg");
  d.innerHTML = `<header><h3>${nuevo ? "Agregar hermano o hermana" : esc(p.nombre)}</h3></header><div class="cuerpo">
    ${admin ? "" : pide ? `<div class="aviso" style="margin-bottom:12px">${nuevo ? "Se agregará cuando el administrador lo apruebe." : "Las ausencias y notas se guardan enseguida. Lo demás se le pide al administrador y cambia cuando lo apruebe."}</div>` : `<div class="aviso" style="margin-bottom:12px">Aquí puedes anotar ausencias y notas. El nombre, el nombramiento y lo que puede hacer los cambia el administrador.</div>`}
    <fieldset class="bloque" ${bloq}>
    <div class="campo"><label>Nombre completo</label><input type="text" id="hn" value="${esc(p.nombre)}"></div>
    <div class="row"><div class="campo" style="flex:1"><label>Sexo</label><select id="hs"><option value="H" ${p.sexo === "H" ? "selected" : ""}>Hombre</option><option value="M" ${p.sexo === "M" ? "selected" : ""}>Mujer</option></select></div>
    <div class="campo" style="flex:1.4"><label>Nombramiento</label><select id="hm">${Object.entries(NOMB).map(([k, v]) => `<option value="${k}" ${p.nom === k ? "selected" : ""}>${v}</option>`).join("")}</select></div></div>
    <div class="row"><div class="campo" style="flex:1"><label>Grupo familiar (para parejas de la misma familia)</label><input type="text" id="hf" value="${esc(p.familia)}" list="familias"></div>
    <label style="display:flex;gap:6px;align-items:center;margin-top:10px"><input type="checkbox" id="ha" ${p.activo ? "checked" : ""}> Activo</label></div>
    <datalist id="familias">${[...new Set(S.hermanos.map(x => x.familia).filter(Boolean))].map(f => `<option value="${esc(f)}">`).join("")}</datalist>
    <div class="campo"><label>Puede hacer</label><div class="caps">${CAPS.map(([k, v]) => `<label><input type="checkbox" data-cap="${k}" ${p.caps[k] ? "checked" : ""}> ${v}</label>`).join("")}</div></div>
    <div class="campo"><label><input type="checkbox" data-cap="sinCompensar" ${p.caps.sinCompensar ? "checked" : ""}> Menos partes a propósito</label><small class="muted">Si no puede hacer alguna parte, no se le compensa con más de las otras.</small></div>
    </fieldset>
    <div class="campo"><label>Ausencias (no se le asigna en esas fechas)</label><div id="aus">${(p.ausencias || []).map(a => filaAus(a)).join("")}</div><button type="button" class="btn peq" id="addAus">+ Ausencia</button></div>
    <div class="campo"><label>Notas</label><textarea id="hno" rows="2">${esc(p.notas)}</textarea></div></div>
    <footer>${nuevo || !(admin || pide) ? "" : `<button class="btn" id="del" style="margin-right:auto;color:var(--vida)">${pide ? "Pedir eliminarlo" : "Eliminar"}</button>`}<button class="btn" id="cancel">Cancelar</button><button class="btn prim" id="ok">Guardar</button></footer>`;
  d.showModal();
  const conQ = () => d.querySelectorAll(".qa").forEach(b => b.onclick = () => b.parentElement.remove()); conQ();
  $("#addAus", d).onclick = () => { $("#aus", d).insertAdjacentHTML("beforeend", filaAus({ desde: "", hasta: "" })); conQ(); };
  $("#cancel", d).onclick = () => d.close();
  if (!nuevo && pide) $("#del", d).onclick = () => pedirCambio(Solicitudes.quitar(p));
  if (!nuevo && admin) $("#del", d).onclick = async () => { if (await confirmar(`¿Eliminar a ${p.nombre}? Si solo dejó de asistir, mejor desmarca “Activo”.`, "Eliminar")) { S.hermanos = S.hermanos.filter(x => x.id !== p.id); guardar(); d.close(); render(); } };
  $("#ok", d).onclick = () => {
    if (!admin && !pide) {
      const o = { ...per(p.id), notas: $("#hno", d).value, ausencias: [...d.querySelectorAll(".fa")].map(r => ({ desde: r.querySelector(".d").value, hasta: r.querySelector(".h").value })).filter(a => a.desde) };
      S.hermanos[S.hermanos.findIndex(x => x.id === p.id)] = o; guardar(); d.close(); render(); toast("Guardado"); return;
    }
    const n = $("#hn", d).value.trim(); if (!n) return toast("Escribe el nombre.");
    let o = { ...p, nombre: n, sexo: $("#hs", d).value, nom: $("#hm", d).value, familia: $("#hf", d).value.trim(), activo: $("#ha", d).checked, notas: $("#hno", d).value, caps: {} };
    d.querySelectorAll("[data-cap]").forEach(c => { if (c.checked) o.caps[c.dataset.cap] = true; });
    o.ausencias = [...d.querySelectorAll(".fa")].map(r => ({ desde: r.querySelector(".d").value, hasta: r.querySelector(".h").value })).filter(a => a.desde);
    o = Solicitudes.limpiar(o);
    if (nuevo) o.id = n.toLowerCase().normalize("NFKD").replace(/[^a-z0-9]+/g, "-").replace(/^-|-$/g, "") + "-" + Date.now().toString(36);
    if (pide) {
      if (nuevo) return pedirCambio(Solicitudes.agregar(o));
      const viejo = per(p.id), s = Solicitudes.cambiar(viejo, o);
      if (JSON.stringify([viejo.ausencias || [], viejo.notas || ""]) !== JSON.stringify([o.ausencias, o.notas])) { S.hermanos[S.hermanos.findIndex(x => x.id === p.id)] = { ...viejo, ausencias: o.ausencias, notas: o.notas }; guardar(); toast("Ausencias y notas guardadas"); }
      if (s) return pedirCambio(s);
      d.close(); render(); return;
    }
    if (nuevo) S.hermanos.push(o);
    else S.hermanos[S.hermanos.findIndex(x => x.id === p.id)] = o;
    guardar(); d.close(); render(); toast("Guardado");
  };
}
const filaAus = a => `<div class="row fa" style="margin-bottom:6px"><input type="date" class="d" value="${a.desde}"> a <input type="date" class="h" value="${a.hasta || ""}"><button type="button" class="btn peq qa">✕</button></div>`;

/* Historial */
// Semanas que ya tienen asignaciones, y los meses programados a partir de ellas
const semanasConAsig = () => semanas().filter(w => S.asignaciones[w.id] && Object.keys(S.asignaciones[w.id]).length);
function rangoMeses(a, b) {
  const [ya, ma] = a.split("-"), [yb, mb] = b.split("-"), na = MESES[+ma - 1], nb = MESES[+mb - 1];
  if (a === b) return nombreMes(a);
  const ini = na.replace(/^./, c => c.toUpperCase());
  if (ya === yb) return (+mb - +ma === 1 ? `${ini} y ${nb}` : `${ini} a ${nb}`) + ` ${yb}`;
  return `${ini} ${ya} a ${nb} ${yb}`;
}
function opcionesPeriodo() {
  const ms = [...new Set(semanasConAsig().map(w => w.fecha.slice(0, 7)))].sort();
  if (!ms.length) return `<option value="">Aún no hay meses programados</option>`;
  const ult = ms[ms.length - 1], op = [];
  // Primero lo programado completo; luego tramos que terminan en el último mes; luego cada mes por separado
  for (let i = 0; i < ms.length; i++) op.push([`${ms[i]}|${ult}`, rangoMeses(ms[i], ult) + (i === 0 && ms.length > 1 ? " (todo lo programado)" : "")]);
  for (const m of ms.slice(0, -1).reverse()) op.push([`${m}|${m}`, nombreMes(m)]);
  return op.map(([v, t], i) => `<option value="${v}" ${i === 0 ? "selected" : ""}>${t}</option>`).join("");
}
V.historial = () => {
  $("#view").innerHTML = `<div class="titulo-vista"><div><h2>Historial</h2><p>Cuántas asignaciones ha tenido cada uno. La app reparte para que, dentro de cada grupo, todos tengan más o menos la misma cantidad.</p></div>
  <div class="spacer"></div><select id="fp" title="Meses programados">${opcionesPeriodo()}</select>
  <select id="fg"><option value="">Todos</option><option value="anciano">Ancianos</option><option value="siervo">Siervos ministeriales</option><option value="varon">Varones</option><option value="hermana">Hermanas</option></select></div><div id="resumen"></div><div id="tab"></div>`;
  const NG = { anciano: "Ancianos", siervo: "Siervos ministeriales", varon: "Varones", hermana: "Hermanas" };
  const dibujar = () => {
    const fg = $("#fg").value, [desde, hasta] = ($("#fp").value || "|").split("|");
    // Cuenta solo los meses programados que se eligieron (por ejemplo, enero y febrero)
    const reg = {};
    for (const w of semanasConAsig()) {
      const m = w.fecha.slice(0, 7); if (desde && (m < desde || m > hasta)) continue;
      const A = S.asignaciones[w.id];
      for (const c of casillas(w)) { const a = A[c.k]; if (!a || c.cap === "=presidente") continue;
        const add = (id, que) => { if (!id) return; const r = reg[id] || (reg[id] = { n: 0, ult: "", que: "" }); r.n++; if (w.fecha >= r.ult) { r.ult = w.fecha; r.que = que; } };
        add(a.p, c.lbl.replace(/^\d+\.\s*/, "")); add(a.a, "Ayudante: " + (c.parte ? c.parte.titulo : "")); } }
    const activos = S.hermanos.filter(p => p.activo);
    const res = Object.keys(NG).map(g => { const v = activos.filter(p => grupoDe(p) === g).map(p => (reg[p.id] || {}).n || 0); if (!v.length) return "";
      const mn = Math.min(...v), mx = Math.max(...v), pr = v.reduce((x, y) => x + y, 0) / v.length;
      return `<div class="card" style="padding:10px 14px"><b>${NG[g]}</b><div class="muted" style="font-size:13px">Promedio ${pr.toFixed(1)} · mínimo ${mn} · máximo ${mx}</div></div>`; }).join("");
    $("#resumen").innerHTML = `<div style="display:grid;grid-template-columns:repeat(auto-fit,minmax(200px,1fr));gap:10px;margin-bottom:14px">${res}</div>`;
    const L = activos.filter(p => !fg || grupoDe(p) === fg)
      .sort((a, b) => ((reg[a.id] || {}).n || 0) - ((reg[b.id] || {}).n || 0) || a.nombre.localeCompare(b.nombre, "es"));
    $("#tab").innerHTML = `<table class="tabla"><tr><th>Nombre</th><th>Nombramiento</th><th class="num">Asignaciones</th><th>Última</th><th>Qué hizo</th></tr>${L.map(p => { const r = reg[p.id] || {}; return `<tr><td>${esc(p.nombre)}</td><td>${p.nom === "publicador" ? (p.sexo === "H" ? "Varón" : "Hermana") : NOMB[p.nom]}</td><td class="num">${r.n || 0}</td><td>${r.ult ? fechaD(r.ult).toLocaleDateString("es-CO", { day: "numeric", month: "short" }) : "—"}</td><td class="muted">${esc(r.que || "")}</td></tr>`; }).join("")}</table>`;
  };
  dibujar(); $("#fg").onchange = dibujar; $("#fp").onchange = dibujar;
};

/* Pautas e instrucciones (resumen del S-38, ver data/pautas.js) */
const SEC_PAUTAS = { G: ["Inicio de la reunión", "G"], T: ["Tesoros de la Biblia", "T"], M: ["Seamos mejores maestros", "M"], V: ["Nuestra vida cristiana", "V"], O: ["Organización y casos especiales", "G"] };
function pautasHTML() {
  const P = window.PAUTAS; if (!P) return "";
  return `<h3 style="margin:26px 0 10px">Pautas e instrucciones de la reunión</h3>
  <div class="card pautas" style="max-width:720px">
    <p style="margin-top:0">Resumen de las <b>Instrucciones para la reunión Vida y Ministerio Cristianos (${esc(P.version)})</b>, con el número de párrafo. Es un resumen para consultar rápido: ante cualquier duda, manda el texto oficial.</p>
    <div class="row" style="margin-bottom:12px"><a class="btn prim" href="${P.fuente}" target="_blank" rel="noopener">Abrir las instrucciones oficiales en jw.org ↗</a><a class="btn" href="${P.guia}" target="_blank" rel="noopener">Guía de actividades ↗</a></div>
    <input type="text" id="pa-q" placeholder="Buscar: ayudante, hermana, tiempo, asamblea, consejo…" style="width:100%;margin-bottom:10px">
    <div id="pa-lista">${Object.entries(SEC_PAUTAS).map(([k, [nom, col]]) => {
      const L = P.items.filter(i => i.sec === k); if (!L.length) return "";
      return `<div class="pa-grupo"><div class="sec ${col}">${nom}</div>${L.map(i => `<details class="pa-item"><summary><span class="pa-n">párr. ${esc(i.p)}</span> ${esc(i.t)}</summary><ul>${i.x.map(l => `<li>${esc(l)}</li>`).join("")}</ul></details>`).join("")}</div>`;
    }).join("")}</div>
    <div class="muted" id="pa-nada" style="display:none;padding:8px 0">No hay pautas con esas palabras. Búscalo en el documento oficial.</div>
    <p class="muted" style="font-size:13px;margin:12px 0 0">Versión ${esc(P.version)} · revisado el ${esc(P.revisado)}. Si sale una versión nueva del S-38, hay que actualizar este resumen.</p>
  </div>`;
}
function enlazarPautas() {
  const q = $("#pa-q"); if (!q) return;
  const sinTilde = s => s.toLowerCase().normalize("NFD").replace(/[̀-ͯ]/g, "");
  q.oninput = () => {
    const t = sinTilde(q.value.trim()); let hay = 0;
    document.querySelectorAll(".pa-grupo").forEach(g => {
      let n = 0;
      g.querySelectorAll(".pa-item").forEach(d => { const ok = !t || sinTilde(d.textContent).includes(t); d.style.display = ok ? "" : "none"; d.open = !!t && ok; if (ok) n++; });
      g.style.display = n ? "" : "none"; hay += n;
    });
    $("#pa-nada").style.display = hay ? "none" : "";
  };
}

/* Ajustes */
V.ajustes = () => {
  const a = S.ajustes;
  $("#view").innerHTML = `<div class="titulo-vista"><div><h2>Ajustes</h2><p>Datos de la congregación, respaldo y archivo cifrado para GitHub.</p></div><div class="spacer"></div>${botonAdmin()}</div>
  ${admin ? "" : `<div class="aviso" style="max-width:720px;margin-bottom:10px">Los datos de la congregación ${puedePedir() ? "cambian cuando el administrador lo aprueba" : "solo los cambia el administrador"}.</div>`}
  <fieldset class="bloque card" style="max-width:720px;display:grid;gap:4px" ${admin || puedePedir() ? "" : "disabled"}>
    <div class="row"><div class="campo" style="flex:2"><label>Nombre de la congregación</label><input type="text" id="aj-c" value="${esc(S.congregacion)}"></div>
    <div class="campo" style="flex:1"><label>Hora de inicio</label><input type="time" id="aj-h" value="${a.hora}"></div>
    <div class="campo" style="flex:1"><label>Día de la reunión</label><input type="text" id="aj-d" value="${esc(a.diaReunion)}" placeholder="ej. jueves"></div></div>
    <label style="display:flex;gap:8px;margin:4px 0"><input type="checkbox" id="aj-po" ${a.presOracion ? "checked" : ""}> El presidente hace la oración inicial</label>
    <label style="display:flex;gap:8px;margin:4px 0"><input type="checkbox" id="aj-sa" ${a.salaAux ? "checked" : ""}> Tenemos sala auxiliar</label>
    <label style="display:flex;gap:8px;margin:4px 0"><input type="checkbox" id="aj-pp" ${a.preferir.perlas === "siervo" ? "checked" : ""}> Preferir siervos ministeriales en “Busquemos perlas escondidas”</label>
    <label style="display:flex;gap:8px;margin:4px 0 12px"><input type="checkbox" id="aj-pc" ${a.preferir.consejero === "siervo" ? "checked" : ""}> Preferir siervos ministeriales como consejero de la sala auxiliar</label>
    ${NUBE && admin ? `<div class="campo"><label>WhatsApp del administrador</label><input type="tel" id="aj-wa" value="${esc(a.avisoWhatsApp || "")}" placeholder="ej. 300 000 0000"><small class="muted">A este número le avisa el equipo cuando pide un cambio.</small></div>` : ""}
    <div><button class="btn prim" id="aj-ok">${puedePedir() ? "Pedir estos cambios" : "Guardar ajustes"}</button></div>
  </fieldset>
  ${NUBE ? seccionNube() : `<h3 style="margin:26px 0 10px">Compartir los cambios con los demás superintendentes</h3>
  <div class="card" style="max-width:720px">
    <p style="margin-top:0">Lo que cambias se guarda <b>solo en este dispositivo</b>. Para que todos vean lo mismo, descarga el archivo cifrado y súbelo a GitHub reemplazando <code>data/congregacion.enc.json</code>. Los nombres van protegidos con la clave.</p>
    <div class="row"><button class="btn prim" id="aj-enc">⬇ Descargar archivo cifrado</button><button class="btn" id="aj-json">⬇ Respaldo sin cifrar</button>
    ${admin ? `<label class="btn">⬆ Cargar respaldo<input type="file" id="aj-imp" accept=".json" hidden></label>` : ""}<button class="btn" id="aj-rel">↻ Traer la versión de GitHub</button></div>
  </div>`}
  ${pautasHTML()}
  <h3 style="margin:26px 0 10px">Sesión</h3>
  <div class="card" style="max-width:720px"><div class="row">${instalada() ? "" : `<button class="btn instalar">📲 Instalar en el celular</button>`}<button class="btn" id="aj-salir">Cerrar sesión en este dispositivo</button></div></div>`;
  enlazarPautas();
  enlazarAdmin();
  $("#aj-ok").onclick = () => {
    if (!admin && !puedePedir()) return pedirAdmin();
    const cong = $("#aj-c").value.trim() || "Congregación Pradera", nuevos = { hora: $("#aj-h").value || "18:30", diaReunion: $("#aj-d").value.trim(), presOracion: $("#aj-po").checked, salaAux: $("#aj-sa").checked,
      preferir: { perlas: $("#aj-pp").checked ? "siervo" : "", consejero: $("#aj-pc").checked ? "siervo" : "" } };
    if (puedePedir()) { const s = Solicitudes.ajustes(S, cong, nuevos); return s ? pedirCambio(s) : toast("No cambiaste nada"); }
    const wa = $("#aj-wa");
    if (wa) { if (wa.value.trim() && !Solicitudes.celular(wa.value)) return toast("Revisa el número de WhatsApp"); nuevos.avisoWhatsApp = Solicitudes.celular(wa.value); }
    S.congregacion = cong; Object.assign(a, nuevos);
    guardar(); render(); toast("Ajustes guardados");
  };
  const bajar = (obj, nombre) => { const u = URL.createObjectURL(new Blob([JSON.stringify(obj, null, 1)], { type: "application/json" })); const l = document.createElement("a"); l.href = u; l.download = nombre; l.click(); setTimeout(() => URL.revokeObjectURL(u), 1e3); };
  if (NUBE) enlazarNube();
  if (!NUBE) $("#aj-enc").onclick = async () => {
    const c = prompt("Clave con la que se protegerá el archivo (la misma que usan para entrar, o una nueva):"); if (!c) return;
    S.actualizado = new Date().toISOString(); guardar();
    bajar(await cifrar(S, c), "congregacion.enc.json"); toast("Archivo cifrado descargado");
  };
  if (!NUBE) $("#aj-json").onclick = async () => { if (await confirmar("Este archivo tiene los nombres sin protección. Guárdalo en un lugar privado.", "Descargar")) bajar(S, "respaldo-escuela-pradera.json"); };
  if (admin && !NUBE) $("#aj-imp").onchange = async e => { try { const o = JSON.parse(await e.target.files[0].text()); if (!o.hermanos) throw 0; S = normalizar(o); guardar(); render(); toast("Respaldo cargado"); } catch { alert("Ese archivo no es un respaldo válido."); } };
  if (!NUBE) $("#aj-rel").onclick = async () => {
    if (!await confirmar("Se reemplazará lo que hay en este dispositivo por la versión publicada en GitHub. ¿Continuar?")) return;
    const c = prompt("Clave:"); if (!c) return;
    try { const f = await (await fetch("data/congregacion.enc.json?t=" + Date.now())).json(); S = normalizar(await descifrar(f, c)); guardar(); render(); toast("Versión de GitHub cargada"); } catch { alert("No se pudo: revisa la clave o la conexión."); }
  };
  $("#aj-salir").onclick = async () => { if (NUBE) { NUBE.cerrarSesion(); localStorage.removeItem(LS); location.reload(); return; } if (await confirmar("Se borrarán los datos guardados en este dispositivo (descarga antes el archivo cifrado si hiciste cambios). ¿Cerrar sesión?")) { localStorage.removeItem(LS); localStorage.removeItem(LS_REC); location.reload(); } };
};

/* ---------- Solicitudes de cambio (js/solicitudes.js) ---------- */
let solicitudes = [];
const textos = () => ({ caps: Object.fromEntries(CAPS), nomb: NOMB, mes: nombreMes });
const urlApp = () => location.origin + location.pathname;
const tarjetaSolicitud = (s, pie = "") => `<div class="card" style="margin-bottom:10px"><b>${esc(Solicitudes.titulo(s))}</b>${Solicitudes.renglones(s, textos()).map(r => `<div>${esc(r)}</div>`).join("")}${s.motivo ? `<div class="muted">Motivo: ${esc(s.motivo)}</div>` : ""}${pie}</div>`;
async function cargarSolicitudes() {
  if (!NUBE || soloLectura) return;
  try { solicitudes = await NUBE.solicitudes() || []; } catch { solicitudes = []; }   // la tabla se crea con la migración 005
  avisoSolicitudes();
}
function avisoSolicitudes() {
  let b = document.getElementById("pend");
  if (!b) { b = document.createElement("div"); b.id = "pend"; $("#view").before(b); }
  const n = solicitudes.filter(s => s.estado === "pendiente").length;
  b.innerHTML = n ? `<button class="pend">${admin ? "🔔" : "⏳"} <b>${n} ${n === 1 ? "cambio" : "cambios"} ${admin ? "por aprobar" : `esperando aprobación`}</b><span>${admin ? "Revisar" : "Ver"}</span></button>` : "";
  if (n) b.firstChild.onclick = verSolicitudes;
}
function botonWhatsApp(pide) {
  const u = Solicitudes.enlaceWhatsApp(S.ajustes.avisoWhatsApp, pide, urlApp());
  return u ? `<a class="btn prim" id="solWa" href="${esc(u)}" target="_blank" rel="noopener">Avisar por WhatsApp</a>` : "";
}
function pedirCambio(s) {
  const d = $("#dlg"), abierto = d.open;
  d.innerHTML = `<header><h3>Pedir el cambio</h3></header><form class="cuerpo" id="solForm">${tarjetaSolicitud(s)}
    <div class="campo"><label>¿Quién lo pide?</label><input type="text" id="solQuien" maxlength="80" required value="${esc(localStorage.getItem("etp_pide") || "")}" placeholder="Tu nombre"></div>
    <div class="campo"><label>Motivo (opcional)</label><textarea id="solMotivo" rows="2" maxlength="500"></textarea></div>
    <div class="row" style="justify-content:flex-end"><button type="button" class="btn" id="solNo">Cancelar</button><button class="btn prim" id="solOk">Enviar al administrador</button></div></form>`;
  if (!abierto) d.showModal();
  $("#solNo").onclick = () => { d.close(); render(); };
  $("#solForm").onsubmit = async e => {
    e.preventDefault();
    const pide = $("#solQuien").value.trim(); if (!pide) return toast("Escribe tu nombre.");
    $("#solOk").disabled = true;
    try { await NUBE.solicitar({ ...s, pide, motivo: $("#solMotivo").value.trim() }); }
    catch (err) { $("#solOk").disabled = false; return toast(err.message || "No se pudo enviar"); }
    localStorage.setItem("etp_pide", pide); await cargarSolicitudes(); render();
    const wa = botonWhatsApp(pide);
    d.innerHTML = `<header><h3>Solicitud guardada</h3></header><div class="cuerpo"><p style="margin:0">${wa ? "Falta un paso: avísale al administrador. Se abre WhatsApp con el mensaje listo y solo tocas enviar." : "El administrador la verá al abrir la app."} Nada cambia hasta que la apruebe.</p></div><footer><button class="btn" id="solFin">Cerrar</button>${wa}</footer>`;
    $("#solFin").onclick = () => d.close(); if (wa) $("#solWa").onclick = () => setTimeout(() => d.close(), 300);
  };
}
function verSolicitudes() {
  const d = $("#dlg"), P = solicitudes.filter(s => s.estado === "pendiente").reverse(), R = solicitudes.filter(s => s.estado !== "pendiente").slice(0, 5);
  const cuando = f => new Date(f).toLocaleString("es-CO", { day: "numeric", month: "short", hour: "numeric", minute: "2-digit" });
  const pie = s => `<div class="muted" style="margin-top:4px">Lo pide ${esc(s.pide)} · ${cuando(s.creada_en)}</div>${admin ? `<div class="row" style="margin-top:8px"><button class="btn prim" data-si="${s.id}">Aprobar</button><button class="btn" data-no="${s.id}">Rechazar</button></div>` : ""}`;
  d.innerHTML = `<header><h3>${admin ? "Cambios por aprobar" : "Cambios pedidos"}</h3></header><div class="cuerpo">${P.map(s => tarjetaSolicitud(s, pie(s))).join("") || `<p class="muted">No hay cambios pendientes.</p>`}
    ${R.length ? `<p class="muted" style="margin:14px 0 4px">Últimos resueltos</p>${R.map(s => `<div>${s.estado === "aprobada" ? "✅" : "✖️"} ${esc(Solicitudes.titulo(s))} · ${s.estado}</div>`).join("")}` : ""}</div>
    <footer>${admin ? "" : `<button class="btn" id="solAdm" style="margin-right:auto">Soy el administrador</button>`}<button class="btn" id="solFin">Cerrar</button>${!admin && P.length ? botonWhatsApp(P[P.length - 1].pide) : ""}</footer>`;
  if (!d.open) d.showModal();
  $("#solFin").onclick = () => d.close();
  if (!admin) $("#solAdm").onclick = () => { d.close(); pedirAdmin(verSolicitudes); };
  d.querySelectorAll("[data-si],[data-no]").forEach(b => b.onclick = async () => {
    d.querySelectorAll("[data-si],[data-no]").forEach(x => { x.disabled = true; });
    await resolverSolicitud(b.dataset.si || b.dataset.no, !!b.dataset.si); verSolicitudes();
  });
}
async function resolverSolicitud(id, si) {
  try {
    await cargarSolicitudes();
    const s = solicitudes.find(x => x.id === id && x.estado === "pendiente"); if (!s) return toast("Ese cambio ya estaba resuelto");
    if (si) { await vaciarSync(); await recargarDeNube(true); Solicitudes.aplicar(S, s); guardar(); await vaciarSync(); }
    await NUBE.resolver(id, si ? "aprobada" : "rechazada");
    toast(si ? "Cambio aprobado y aplicado" : "Cambio rechazado");
  } catch (e) { toast(e.message || "No se pudo aplicar"); try { await recargarDeNube(true); } catch { } }
  await cargarSolicitudes(); render();
}

/* ---------- Ajustes en modo nube ---------- */
const ROLES = { admin: "Administrador", superintendente: "Equipo", lector: "Solo lectura" };
function seccionNube() {
  const yo = NUBE.yo || {};
  return `<h3 style="margin:26px 0 10px">Base de datos compartida</h3>
  <div class="card" style="max-width:720px">
    <p style="margin-top:0">Todo se guarda en la nube al momento y los demás superintendentes lo ven en menos de un minuto. Entraste como <b>${esc(yo.nombre || "")}</b> · ${esc(ROLES[yo.rol] || yo.rol || "")}.</p>
    <div class="row"><button class="btn" id="aj-json">⬇ Respaldo sin cifrar</button><button class="btn" id="aj-recargar">↻ Recargar ahora</button>${admin ? `<button class="btn" id="aj-registro">Registro de cambios</button>` : ""}</div>
    <div id="registro"></div>
  </div>`;
}
function enlazarNube() {
  const bajar = (obj, nombre) => { const u = URL.createObjectURL(new Blob([JSON.stringify(obj, null, 1)], { type: "application/json" })); const l = document.createElement("a"); l.href = u; l.download = nombre; l.click(); setTimeout(() => URL.revokeObjectURL(u), 1e3); };
  $("#aj-json").onclick = async () => { if (await confirmar("Este archivo tiene los nombres sin protección. Guárdalo en un lugar privado.", "Descargar")) bajar(S, "respaldo-escuela-pradera.json"); };
  $("#aj-recargar").onclick = () => recargarDeNube(true).then(() => toast("Datos al día")).catch(e => toast(e.message));
  const r = $("#aj-registro"); if (r) r.onclick = async () => {
    $("#registro").innerHTML = `<p class="muted">Cargando…</p>`;
    try {
      const [L, U] = await Promise.all([NUBE.registro(60), NUBE.usuarios()]);
      window.__usuarios = Object.fromEntries(U.map(u => [u.user_id, u.nombre]));
      const quien = id => { const u = (window.__usuarios || {})[id]; return u || "—"; };
      const que = x => x.tabla === "asignaciones" ? `${x.accion === "delete" ? "Quitó" : "Asignó"} ${esc((x.clave || "").replace("/", " · "))}${x.despues && x.despues.persona ? ": " + esc(nom(x.despues.persona)) : ""}`
        : x.tabla === "hermanos" ? `${x.accion === "insert" ? "Agregó" : x.accion === "delete" ? "Eliminó" : "Cambió"} a ${esc(nom(x.clave) || x.clave)}` : `${esc(x.tabla)}: ${esc(x.accion)}`;
      $("#registro").innerHTML = `<table class="tabla" style="margin-top:12px"><tr><th>Fecha</th><th>Quién</th><th>Qué</th></tr>${L.map(x => `<tr><td>${new Date(x.fecha).toLocaleString("es-CO", { day: "numeric", month: "short", hour: "2-digit", minute: "2-digit" })}</td><td>${esc(quien(x.user_id))}</td><td>${que(x)}</td></tr>`).join("")}</table>`;
    } catch (e) { $("#registro").innerHTML = `<p class="muted">${esc(e.message)}</p>`; }
  };
}

/* ---------- Arranque ---------- */
function normalizar(o, enNube = false) {
  o.ajustes = Object.assign({}, AJUSTES_BASE, o.ajustes || {}); o.ajustes.preferir = Object.assign({}, AJUSTES_BASE.preferir, (o.ajustes || {}).preferir || {});
  o.asignaciones = o.asignaciones || {}; o.semanas = o.semanas || {}; o.progreso = o.progreso || {}; o.congregacion = o.congregacion || "Congregación Pradera";
  o.hermanos.forEach(h => { h.caps = h.caps || {}; h.ausencias = h.ausencias || []; });
  if (enNube) return o;
  // Cambios de reglas que se aplican una sola vez a los datos guardados (sin borrar lo que el administrador cambió)
  o.migraciones = o.migraciones || {};
  if (!o.migraciones.ancianosLector) {
    o.hermanos.forEach(h => { if (h.nom === "anciano") { h.caps.lector = true; delete h.caps.lectura; delete h.caps.discurso; } });
    o.migraciones.ancianosLector = true;
  }
  return o;
}
function iniciar() {
  $("#lock").classList.add("hidden");
  document.querySelectorAll("#tabs button").forEach(b => b.onclick = () => { vista = b.dataset.v; render(); });
  render();
}
const DOMINIO_USUARIOS = "congregacionpradera.app";
const usuarioACorreo = u => { u = u.trim(); return u.includes("@") ? u : u.toLowerCase().normalize("NFD").replace(/[\u0300-\u036f]/g, "").replace(/[^a-z0-9]/g, "") + "@" + DOMINIO_USUARIOS; };
async function entrarNube() {
  $("#lockErr").textContent = "Verificando…";
  try {
    const yo = await NUBE.iniciarSesion(usuarioACorreo($("#correo").value), $("#clave").value);
    S = normalizar(await NUBE.cargar(), true); NUBE._fijarUltimo(S); localStorage.setItem(LS, JSON.stringify(S));
    // El equipo programa y asigna; hermanos, nombramientos y ajustes piden la contraseña de administrador
    admin = yo.rol === "admin"; soloLectura = yo.rol === "lector";
    document.body.classList.toggle("solo-lectura", soloLectura);
    iniciar(); estadoNube("☁ Al día", "ok");
    cargarSolicitudes().then(() => { if (location.hash === "#aprobar") { history.replaceState(null, "", location.pathname); verSolicitudes(); } });
    setInterval(() => { if (document.visibilityState === "visible") { cargarSolicitudes(); recargarDeNube().catch(() => estadoNube("Sin conexión", "error")); } }, 30000);
    document.addEventListener("visibilitychange", () => { if (document.visibilityState === "visible") { cargarSolicitudes(); recargarDeNube().catch(() => { }); } });
  } catch (err) { $("#lockErr").textContent = err.message || "No se pudo entrar."; }
}
async function entrarDemo() {
  // Demostración para el panel: muestra la app como la vería un usuario de solo lectura.
  $("#lockErr").textContent = "Entrando…";
  try {
    const f = await (await fetch("data/congregacion.enc.json", { cache: "no-cache" })).json();
    S = normalizar(await descifrar(f, CFG.demo.clave));
    const ctx = ctxMotor(); ctx.rand = (() => { let x = 7; return () => (x = (x * 16807) % 2147483647) / 2147483647; })();
    for (const m of ["2027-01", "2027-02"]) Motor.generarMes(ctx, m);
    admin = true; soloLectura = false; document.body.classList.remove("solo-lectura");
    iniciar(); estadoNube("Demostración", "ok");
  } catch { $("#lockErr").textContent = "No se pudo abrir la demostración."; }
}
async function entrar(e) {
  e.preventDefault();
  if (CFG.demo) return entrarDemo();
  if (NUBE) return entrarNube();
  const c = $("#clave").value; $("#lockErr").textContent = "Verificando…";
  try {
    const f = await (await fetch("data/congregacion.enc.json", { cache: "no-cache" })).json();
    const remoto = normalizar(await descifrar(f, c));
    const local = localStorage.getItem(LS);
    S = local ? normalizar(JSON.parse(local)) : remoto;
    if (local && remoto.actualizado && (!S.actualizado || remoto.actualizado > S.actualizado) && confirm("Hay una versión más reciente en GitHub. ¿Cargarla en este dispositivo?")) S = remoto;
    guardar();
    iniciar();
  } catch (err) { $("#lockErr").textContent = "Clave incorrecta o sin conexión."; }
}
$("#lockForm").onsubmit = entrar;
if (NUBE || CFG.demo) {
  const c = document.createElement("input"); c.type = "text"; c.id = "correo"; c.placeholder = "Usuario"; c.autocomplete = "username"; c.autocapitalize = "none"; c.required = true;
  $("#clave").before(c); $("#clave").placeholder = "Contraseña";
}
// Siempre se abre en la pantalla de entrada (con la imagen); los datos guardados se conservan.
localStorage.removeItem(LS_REC);
setTimeout(() => { try { $("#clave").focus(); } catch {} }, 50);
if ("serviceWorker" in navigator && location.protocol === "https:") navigator.serviceWorker.register("sw.js").catch(() => {});

/* ---------- Instalar en el celular ---------- */
let avisoInstalar = null;
const instalada = () => matchMedia("(display-mode: standalone)").matches || navigator.standalone === true;
window.addEventListener("beforeinstallprompt", e => { e.preventDefault(); avisoInstalar = e; });
window.addEventListener("appinstalled", () => { document.querySelectorAll(".instalar").forEach(b => b.remove()); toast("App instalada"); });
document.addEventListener("click", async e => {
  if (!e.target.closest(".instalar")) return;
  e.preventDefault();
  if (avisoInstalar) { avisoInstalar.prompt(); await avisoInstalar.userChoice; avisoInstalar = null; return; }
  const ios = /iphone|ipad|ipod/i.test(navigator.userAgent);
  const d = $("#dlg");
  d.innerHTML = `<header><h3>Instalar en el celular</h3></header><div class="cuerpo">${ios
    ? `<ol style="margin:0;padding-left:20px;line-height:1.7"><li>Abre este enlace en <b>Safari</b>.</li><li>Toca el botón <b>Compartir</b> (el cuadrado con la flecha hacia arriba).</li><li>Elige <b>Agregar a pantalla de inicio</b> y luego <b>Agregar</b>.</li></ol>`
    : `<ol style="margin:0;padding-left:20px;line-height:1.7"><li>Abre este enlace en <b>Chrome</b>.</li><li>Toca el menú <b>⋮</b> (arriba a la derecha).</li><li>Elige <b>Instalar app</b> o <b>Agregar a pantalla principal</b>.</li></ol>`}
    <p class="muted" style="margin-bottom:0">Quedará un ícono en tu pantalla de inicio y la app se abrirá como cualquier otra, también sin internet.</p></div>
    <footer><button class="btn prim" id="instOk">Entendido</button></footer>`;
  d.showModal(); $("#instOk").onclick = () => d.close();
});
if (instalada()) document.querySelectorAll(".instalar").forEach(b => b.remove());
})();
