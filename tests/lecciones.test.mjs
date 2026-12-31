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

test("calificación: si no fue excelente, en la siguiente parte se le recuerda solo la lección anterior", () => {
  const ctx = nuevoContexto();
  const [w1, w2, w3] = ctx.semanas;
  ctx.asignaciones = { [w1.id]: { p3: { p: "varon-1" } }, [w2.id]: { p3: { p: "varon-1" } }, [w3.id]: { p3: { p: "varon-1" } } };
  const casillasDe = w => Motor.casillas(w, ctx.ajustes);
  const H = pr => Lecciones.historialEstudiante("varon-1", ctx.semanas, ctx.asignaciones, pr, casillasDe);
  // Lección 5 regular → en la siguiente se le recuerda
  let pr = { [w1.id]: { p3: { leccion: 5, resultado: "regular", nota: "Subir el volumen" } } };
  assert.equal(Lecciones.recordatorio(H(pr), w2.fecha).leccion, 5);
  // La siguiente (lección 10) fue excelente → en la tercera ya no hay nada que recordar
  pr[w2.id] = { p3: { leccion: 10, resultado: "excelente" } };
  assert.equal(Lecciones.recordatorio(H(pr), w3.fecha), null, "solo se mira la inmediatamente anterior");
  assert.equal(Lecciones.resumen(H(pr)).recordar, null);
  // Si la segunda fue buena, en la tercera se recuerda la segunda
  pr[w2.id] = { p3: { leccion: 10, resultado: "bueno" } };
  assert.equal(Lecciones.recordatorio(H(pr), w3.fecha).leccion, 10);
  assert.equal(Lecciones.resumen(H(pr)).recordar.leccion, 10);
  // Las anotaciones antiguas se leen con la nueva escala
  assert.equal(Lecciones.nivel("logrado"), "excelente");
  assert.equal(Lecciones.nivel("seguir"), "regular");
});

test("últimas dos lecciones: las más recientes primero, con cualquier calificación y sin contar lo futuro", () => {
  const ctx = nuevoContexto();
  const [w1, w2, w3, w4] = ctx.semanas;
  const casillasDe = w => Motor.casillas(w, ctx.ajustes);
  ctx.asignaciones = Object.fromEntries([w1, w2, w3, w4].map(w => [w.id, { p3: { p: "varon-1" } }]));
  const pr = { [w1.id]: { p3: { leccion: 5, resultado: "regular" } }, [w2.id]: { p3: { leccion: 10, resultado: "excelente" } },
    [w3.id]: { p3: { leccion: 11, resultado: "bueno" } }, [w4.id]: { p3: { leccion: 2 } } };
  const H = Lecciones.historialEstudiante("varon-1", ctx.semanas, ctx.asignaciones, pr, casillasDe);
  const lec = L => L.map(h => h.leccion);
  assert.deepEqual(lec(Lecciones.ultimas(H, w4.fecha)), [11, 10]);
  assert.deepEqual(lec(Lecciones.ultimas(H, w2.fecha)), [5], "si solo ha tenido una, se muestra una");
  assert.deepEqual(lec(Lecciones.ultimas(H, w1.fecha)), []);
  assert.deepEqual(lec(Lecciones.resumen(H, w3.fecha).ultimas), [11, 10], "la parte futura aún no cuenta");
});
