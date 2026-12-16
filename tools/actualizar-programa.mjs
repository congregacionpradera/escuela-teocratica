// Lee la Guía de actividades en jw.org y genera data/programa-auto.js con las semanas nuevas.
// Lo ejecuta GitHub Actions cada semana (.github/workflows/actualizar-programa.yml).
// No guarda nombres de nadie: solo el contenido público del programa.
import { writeFileSync, readFileSync, existsSync } from "node:fs";

const BASE = "https://www.jw.org";
const INDICE = "/es/biblioteca/guia-actividades-reunion-testigos-jehova/";
const MESES = ["enero", "febrero", "marzo", "abril", "mayo", "junio", "julio", "agosto", "septiembre", "octubre", "noviembre", "diciembre"];
// La congregación empieza a usar la app con el programa de enero de 2027.
const DESDE = "2027-01-04";
const UA = { "User-Agent": "Mozilla/5.0 (escuela-teocratica; programa de la congregación)", "Accept-Language": "es" };

export const texto = h => h.replace(/<[^>]+>/g, "").replace(/&nbsp;/g, " ").replace(/&amp;/g, "&").replace(/&quot;/g, '"')
  .replace(/&#(\d+);/g, (_, n) => String.fromCharCode(+n)).replace(/&#x([0-9a-f]+);/gi, (_, n) => String.fromCharCode(parseInt(n, 16)))
  .replace(/\s+/g, " ").trim();

// "1-a-7-de-marzo-de-2027" o "29-de-marzo-a-4-de-abril-de-2027" -> "2027-03-01"
export function fechaDeEnlace(url) {
  const s = decodeURIComponent(url).toLowerCase();
  // Semana que cruza el año: "28-de-diciembre-de-2026-a-3-de-enero-de-2027"
  let m = s.match(/(?:^|[/-])(\d{1,2})-de-([a-z]+)-de-(\d{4})-a-\d{1,2}-de-[a-z]+-de-\d{4}/)
    || s.match(/(?:^|[/-])(\d{1,2})-de-([a-z]+)-a-\d{1,2}-de-[a-z]+-de-(\d{4})/)
    || s.match(/(?:^|[/-])(\d{1,2})-a-\d{1,2}-de-([a-z]+)-de-(\d{4})/);
  if (!m) return null;
  const mes = MESES.indexOf(m[2]); if (mes < 0) return null;
  const anio = +m[3];
  return `${anio}-${String(mes + 1).padStart(2, "0")}-${String(+m[1]).padStart(2, "0")}`;
}

const AMBIENTES = ["DE CASA EN CASA", "PREDICACIÓN INFORMAL", "PREDICACIÓN PÚBLICA"];
function ambiente(resto) {
  const a = [];
  if (/análisis con el auditorio/i.test(resto)) a.push("Análisis con el auditorio");
  for (const x of AMBIENTES) if (resto.toUpperCase().includes(x)) a.push(x.charAt(0) + x.slice(1).toLowerCase());
  if (/^discurso\b/i.test(resto)) { const t = resto.match(/^Discurso\.?\s*([^.(]*)/i); a.push(t && t[1] ? "Discurso: " + t[1].trim() : "Discurso"); }
  if (/^escenificación/i.test(resto)) a.push("Escenificación");
  if (/^demostración/i.test(resto)) a.push("Demostración");
  if (/presidente/i.test(resto)) a.push("Discurso a cargo del presidente");
  if (/superintendente de servicio/i.test(resto)) a.push("Superintendente de servicio");
  return a.join(" · ") || undefined;
}

// Convierte el HTML de una semana en el objeto que usa la app.
export function leerSemana(html, url) {
  const fecha = fechaDeEnlace(url);
  const els = [...html.matchAll(/<(h1|h2|h3|p)\b([^>]*\bid="p\d+"[^>]*)>([\s\S]*?)<\/\1>/g)].map(m => ({ tag: m[1], cls: m[2], t: texto(m[3]) }));
  const w = { id: fecha, fecha, titulo: "", lecturaSemanal: "", canciones: [], tipoSemana: "normal", partes: [], fuente: BASE + url };
  let sec = "", ultima = null;
  for (const e of els) {
    if (e.tag === "h1" && !w.titulo) { w.titulo = e.t; continue; }
    if (e.tag === "h2" && !/du-color--/.test(e.cls) && !w.lecturaSemanal) { w.lecturaSemanal = e.t.replace(/,\s*$/, "").replace(/\b([A-ZÁÉÍÓÚÑ]{2,})\b/g, s => s.charAt(0) + s.slice(1).toLowerCase()); continue; }
    if (e.tag === "h2" && /du-color--teal/.test(e.cls)) { sec = "T"; continue; }
    if (e.tag === "h2" && /du-color--gold/.test(e.cls)) { sec = "M"; continue; }
    if (e.tag === "h2" && /du-color--maroon/.test(e.cls)) { sec = "V"; continue; }
    const c = e.t.match(/^Canción (\d+)/); if (c && e.tag === "p") { w.canciones.push(+c[1]); continue; }
    const h = e.tag === "h3" && sec && e.t.match(/^(\d+)\.\s*(.+)$/);
    if (h) { ultima = { n: +h[1], sec, tipo: "", titulo: h[2].trim(), min: 0 }; w.partes.push(ultima); continue; }
    if (ultima && !ultima.min && e.tag === "p") {
      const mm = e.t.match(/^\((\d+)\s*min/); if (!mm) continue;
      ultima.min = +mm[1];
      const resto = e.t.replace(/^\([^)]*\)\s*/, "");
      const p = ultima, tit = p.titulo.toLowerCase();
      // Lección que trabaja el estudiante: th (Seamos mejores lectores y maestros) o lmd (Ame a las personas), con su punto
      const lec = resto.match(/\b(th|lmd)\s+lecci[oó]n\s+(\d{1,2})(?:\s+punto\s+(\d{1,2}))?/i);
      if (lec) { p.leccion = (lec[1].toLowerCase() === "lmd" ? 100 : 0) + +lec[2]; if (lec[3]) p.punto = +lec[3]; }
      if (p.sec === "T") {
        p.tipo = /perlas/.test(tit) ? "perlas" : /lectura de la biblia/.test(tit) ? "lectura" : "tesoros";
        if (p.tipo === "lectura") { const r = resto.match(/^([^()]+?)\s*\(/); if (r) p.ref = r[1].replace(/\.$/, "").trim(); }
      } else if (p.sec === "M") {
        if (/análisis con el auditorio/i.test(resto)) p.tipo = "auditorio";
        else if (/presidente/i.test(resto)) { p.tipo = "presidente_parte"; }
        else if (/^discurso\b/i.test(resto) || tit === "discurso") p.tipo = "discurso_est";
        else p.tipo = "demo";
        if (p.tipo === "demo" && /empecemos conversaciones|expliquemos nuestras creencias/.test(tit)) p.familia = true;
        const a = p.tipo === "presidente_parte" ? "Discurso a cargo del presidente" : ambiente(resto); if (a) p.amb = a;
      } else {
        if (/necesidades de la congregación/.test(tit)) p.tipo = "necesidades";
        else if (/estudio bíblico de la congregación/.test(tit)) { p.tipo = "estudio"; p.ref = resto.replace(/\.$/, "").trim(); }
        else if (/superintendente de servicio/i.test(resto)) { p.tipo = "anciano"; p.amb = "Superintendente de servicio"; }
        else p.tipo = "vida";
      }
      ultima = null;
    }
  }
  w.partes = w.partes.filter(p => p.tipo);
  return w;
}

async function bajar(path) {
  for (let i = 0; i < 3; i++) {
    try { const r = await fetch(BASE + path, { headers: UA }); if (r.ok) return await r.text(); } catch { }
    await new Promise(r => setTimeout(r, 2000 * (i + 1)));
  }
  throw new Error("No se pudo leer " + path);
}

async function principal() {
  const hoy = new Date().toISOString().slice(0, 10);
  const indice = await bajar(INDICE);
  const numeros = [...new Set([...indice.matchAll(/href="(\/es\/biblioteca\/guia-actividades-reunion-testigos-jehova\/([a-z]+)-([a-z]+)-(\d{4})-mwb\/)"/g)].map(m => m[1]))];
  // Solo los números cuyo segundo mes aún no ha terminado
  const vigentes = numeros.filter(u => {
    const m = u.match(/\/([a-z]+)-([a-z]+)-(\d{4})-mwb\//); const mes2 = MESES.indexOf(m[2]);
    const fin = new Date(+m[3], mes2 + 1, 1).toISOString().slice(0, 10);
    return fin > hoy;
  });
  const semanas = [];
  for (const num of vigentes) {
    const html = await bajar(num);
    const enlaces = [...new Set([...html.matchAll(new RegExp(`href="(${num.replace(/[/-]/g, "\\$&")}[^"]+)"`, "g"))].map(m => m[1]))];
    let anterior = null;
    for (const e of enlaces) {
      if (/Conmemoraci/i.test(decodeURIComponent(e))) {
        // Semana de la Conmemoración: la reunión de entre semana se cancela
        if (anterior) {
          const d = new Date(anterior + "T12:00:00Z"); d.setUTCDate(d.getUTCDate() + 7); const f = d.toISOString().slice(0, 10);
          semanas.push({ id: f, fecha: f, titulo: "Semana de la Conmemoración", lecturaSemanal: "", canciones: [], tipoSemana: "conmemoracion", partes: [], fuente: BASE + e });
          anterior = f;
        }
        continue;
      }
      if (!/Vida-y-Ministerio-Cristianos/.test(e)) continue;
      const w = leerSemana(await bajar(e), e);
      if (w.fecha && w.partes.length) { semanas.push(w); anterior = w.fecha; }
    }
  }
  // Solo semanas desde la actual (y nunca antes de DESDE)
  const lunes = new Date(); lunes.setUTCDate(lunes.getUTCDate() - ((lunes.getUTCDay() + 6) % 7));
  const minimo = [DESDE, lunes.toISOString().slice(0, 10)].sort()[1];
  const finales = semanas.filter(w => w.fecha >= minimo);
  semanas.length = 0; semanas.push(...finales);
  semanas.sort((a, b) => a.fecha.localeCompare(b.fecha));
  const salida = "// Generado automáticamente desde la Guía de actividades (jw.org). No editar a mano.\n" +
    `// Última revisión: ${hoy}\nwindow.PROGRAMA_AUTO = ${JSON.stringify(semanas, null, 1)};\n`;
  const ruta = new URL("../data/programa-auto.js", import.meta.url);
  const antes = existsSync(ruta) ? readFileSync(ruta, "utf8").replace(/^\/\/ Última revisión.*$/m, "") : "";
  if (antes !== salida.replace(/^\/\/ Última revisión.*$/m, "")) { writeFileSync(ruta, salida); console.log(`Actualizado: ${semanas.length} semanas.`); }
  else console.log("Sin cambios.");
}

if (process.argv[1] && import.meta.url.endsWith(process.argv[1].split("/").pop())) principal().catch(e => { console.error(e); process.exit(1); });
