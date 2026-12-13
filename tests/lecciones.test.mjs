// Pruebas del progreso de los estudiantes (js/lecciones.js)
import test from "node:test";
import assert from "node:assert/strict";
import { createRequire } from "node:module";
import { Motor, nuevoContexto } from "./ayudantes.mjs";

const Lecciones = createRequire(import.meta.url)("../js/lecciones.js");

test("el folleto th tiene sus 20 lecciones con título", () => {
  assert.equal(Object.keys(Lecciones.TH).length, 20);
  assert.equal(Lecciones.titulo(11), "th 11 · Hablar con entusiasmo");
  assert.equal(Lecciones.titulo(99), "");
});

test("historial y resumen de un estudiante: lección de la Guía, consejo y lo que le falta", () => {
  const ctx = nuevoContexto();
  const [w1, w2, w3] = ctx.semanas;
  w1.partes.find(p => p.tipo === "lectura").leccion = 5;
  w3.partes.find(p => p.tipo === "lectura").leccion = 11;
  ctx.asignaciones = { [w1.id]: { p3: { p: "varon-1" } }, [w2.id]: { p3: { p: "varon-2" } }, [w3.id]: { p3: { p: "varon-1" } } };
  const progreso = { [w1.id]: { p3: { resultado: "seguir", nota: "Más pausas al leer" } } };
  const casillasDe = w => Motor.casillas(w, ctx.ajustes);
  const H = Lecciones.historialEstudiante("varon-1", ctx.semanas, ctx.asignaciones, progreso, casillasDe);
  assert.equal(H.length, 2);
  assert.equal(H[0].leccion, 5); assert.equal(H[0].nota, "Más pausas al leer");
  assert.equal(H[1].leccion, 11);
  const R = Lecciones.resumen(H, w2.fecha);
  assert.deepEqual(R.pendientes, [5], "la lección 5 quedó para seguir trabajándola");
  assert.equal(R.ultimaConConsejo.nota, "Más pausas al leer");
  assert.equal(R.proxima.leccion, 11, "su próxima parte trabaja la lección 11");
  // El consejero puede cambiar la lección asignada y marcarla como lograda
  progreso[w3.id] = { p3: { leccion: 6, resultado: "logrado" } };
  const R2 = Lecciones.resumen(Lecciones.historialEstudiante("varon-1", ctx.semanas, ctx.asignaciones, progreso, casillasDe));
  assert.deepEqual(R2.logradas, [6]);
});

test("el ayudante no cuenta como parte de estudiante en su historial", () => {
  const ctx = nuevoContexto();
  const w = ctx.semanas[0];
  const demo = Motor.casillas(w, ctx.ajustes).find(c => c.cap === "demo");
  ctx.asignaciones = { [w.id]: { [demo.k]: { p: "hermana-1", a: "hermana-2" } } };
  const casillasDe = x => Motor.casillas(x, ctx.ajustes);
  assert.equal(Lecciones.historialEstudiante("hermana-1", ctx.semanas, ctx.asignaciones, {}, casillasDe).length, 1);
  assert.equal(Lecciones.historialEstudiante("hermana-2", ctx.semanas, ctx.asignaciones, {}, casillasDe).length, 0);
});
