// Utilidades para las pruebas: congregación ficticia (sin nombres reales), programa público y azar repetible.
import { readFileSync } from "node:fs";
import vm from "node:vm";
import { createRequire } from "node:module";

const require = createRequire(import.meta.url);
export const Motor = require("../js/motor.js");

// Carga data/programa.js y data/programa-auto.js (contenido público de la Guía de actividades)
export function cargarProgramas() {
  const ctx = { window: {} };
  vm.createContext(ctx);
  for (const f of ["../data/programa-auto.js", "../data/programa.js"]) vm.runInContext(readFileSync(new URL(f, import.meta.url), "utf8"), ctx);
  return { auto: ctx.window.PROGRAMA_AUTO || [], base: ctx.window.PROGRAMA_BASE || [] };
}

// Azar repetible (mulberry32): las pruebas dan siempre el mismo resultado
export function azar(semilla = 2027) {
  let a = semilla >>> 0;
  return () => { a = (a + 0x6d2b79f5) >>> 0; let t = a; t = Math.imul(t ^ (t >>> 15), t | 1); t ^= t + Math.imul(t ^ (t >>> 7), t | 61); return ((t ^ (t >>> 14)) >>> 0) / 4294967296; };
}

// Congregación ficticia con la misma forma que la real
export function congregacion() {
  const H = [];
  const add = (id, nom, sexo, caps, familia = "") => H.push({ id, nombre: id, nom, sexo, familia, activo: true, caps: Object.fromEntries(caps.map(c => [c, true])), ausencias: [] });
  const ANC = ["presidente", "oracion", "tesoros", "perlas", "auditorio", "vida", "necesidades", "conductor", "consejero", "lector"];
  for (let i = 1; i <= 7; i++) add(`anciano-${i}`, "anciano", "H", ANC, `fam-a${i}`);
  // Un anciano mayor: no preside, no conduce, no es consejero ni lector
  add("anciano-mayor", "anciano", "H", ["oracion", "tesoros", "perlas", "auditorio", "vida", "necesidades"], "fam-a8");
  const SIE = ["oracion", "tesoros", "perlas", "auditorio", "consejero", "lector", "discurso"];
  for (let i = 1; i <= 5; i++) add(`siervo-${i}`, "siervo", "H", SIE, `fam-s${i}`);
  add("siervo-limitado", "siervo", "H", ["oracion", "perlas", "auditorio", "discurso"]);
  for (let i = 1; i <= 18; i++) add(`varon-${i}`, "publicador", "H", ["lectura", "discurso", "demo", "ayudante", ...(i <= 10 ? ["oracion", "lector"] : [])], i <= 4 ? `fam-a${i}` : "");
  for (let i = 1; i <= 60; i++) add(`hermana-${i}`, "publicador", "M", i > 52 ? ["ayudante"] : ["demo", "ayudante"], i <= 8 ? `fam-a${i}` : "");
  return H;
}

export const AJUSTES = { hora: "18:30", presOracion: true, salaAux: true, preferir: { perlas: "siervo", consejero: "siervo" }, diaReunion: "jueves" };

export function nuevoContexto(semilla = 2027) {
  const { auto, base } = cargarProgramas();
  return { hermanos: congregacion(), asignaciones: {}, ajustes: structuredClone(AJUSTES), semanas: Motor.combinarSemanas(auto, base, {}), rand: azar(semilla) };
}

// Cuenta asignaciones por persona y rol (sin contar las casillas automáticas del presidente)
export function conteo(ctx) {
  const R = {};
  for (const w of ctx.semanas) {
    const A = ctx.asignaciones[w.id]; if (!A) continue;
    for (const c of Motor.casillas(w, ctx.ajustes)) {
      const a = A[c.k]; if (!a || c.cap === "=presidente") continue;
      const rol = c.cap.replace("=", "");
      for (const [id, r] of [[a.p, rol], [a.a, "ayudante"]]) if (id) { (R[id] ||= { total: 0 }); R[id][r] = (R[id][r] || 0) + 1; R[id].total++; }
    }
  }
  return R;
}
export const meses = ctx => [...new Set(ctx.semanas.map(Motor.mesDe))];
