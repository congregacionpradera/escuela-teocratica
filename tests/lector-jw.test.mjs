// Pruebas del lector de la Guía de actividades (tools/actualizar-programa.mjs) con un HTML de muestra.
import test from "node:test";
import assert from "node:assert/strict";
import { leerSemana, fechaDeEnlace } from "../tools/actualizar-programa.mjs";

test("fechas de los enlaces, incluidas las semanas que cruzan de mes y de año", () => {
  assert.equal(fechaDeEnlace("/x/Vida-y-Ministerio-Cristianos-1-a-7-de-marzo-de-2027/"), "2027-03-01");
  assert.equal(fechaDeEnlace("/x/Vida-y-Ministerio-Cristianos-29-de-marzo-a-4-de-abril-de-2027/"), "2027-03-29");
  assert.equal(fechaDeEnlace("/x/Vida-y-Ministerio-Cristianos-28-de-diciembre-de-2026-a-3-de-enero-de-2027/"), "2026-12-28");
  assert.equal(fechaDeEnlace("/x/Lectura-b%C3%ADblica-para-la-Conmemoraci%C3%B3n-del-2027/"), null);
});

const muestra = `
<h1 class="x" id="p1">25-31 de enero</h1>
<h2 class="du-fontSize--base" id="p2"><a><strong>EZEQUIEL 17,</strong></a><a> <strong>18</strong></a></h2>
<p class="p3" id="p3">Canción 30 y oración | Palabras de introducción (1 min.)</p>
<h2 class="du-color--teal-700" id="p4">TESOROS DE LA BIBLIA</h2>
<h3 class="du-color--teal-700" id="p5">1. “Somos responsables ante Jehová”</h3>
<p id="p6">(10 mins.)</p>
<h3 class="du-color--teal-700" id="p7">2. Busquemos perlas escondidas</h3>
<p id="p8">(10 mins.)</p>
<h3 class="du-color--teal-700" id="p9">3. Lectura de la Biblia</h3>
<p id="p10">(4 mins.) Eze 18:1-13 (th lección 5).</p>
<h2 class="du-color--gold-700" id="p11">SEAMOS MEJORES MAESTROS</h2>
<h3 class="du-color--gold-700" id="p12">4. Hagamos discípulos</h3>
<p id="p13">(2 mins.) Discurso a cargo del presidente de la reunión.</p>
<h3 class="du-color--gold-700" id="p14">5. Empecemos conversaciones</h3>
<p id="p15">(3 mins.) PREDICACIÓN INFORMAL. Habla de un tema. (lmd lección 7 punto 4).</p>
<h3 class="du-color--gold-700" id="p16">6. ¿Qué dirías?</h3>
<p id="p17">(5 mins.) Análisis con el auditorio. DE CASA EN CASA.</p>
<h3 class="du-color--gold-700" id="p18">7. Discurso</h3>
<p id="p19">(5 mins.) ijwbq artículo 12 (th lección 7).</p>
<h2 class="du-color--maroon-600" id="p20">NUESTRA VIDA CRISTIANA</h2>
<p id="p21">Canción 3</p>
<h3 class="du-color--maroon-600" id="p22">8. Necesidades de la congregación</h3>
<p id="p23">(15 mins.)</p>
<h3 class="du-color--maroon-600" id="p24">9. Estudio bíblico de la congregación</h3>
<p id="p25">(30 mins.) gwt libro 26 párrs. 1-6.</p>
<p id="p26">Canción 94 y oración</p>`;

test("lee una semana completa de la Guía de actividades", () => {
  const w = leerSemana(muestra, "/x/Vida-y-Ministerio-Cristianos-25-a-31-de-enero-de-2027/");
  assert.equal(w.fecha, "2027-01-25");
  assert.equal(w.titulo, "25-31 de enero");
  assert.equal(w.lecturaSemanal, "Ezequiel 17, 18");
  assert.deepEqual(w.canciones, [30, 3, 94]);
  const t = Object.fromEntries(w.partes.map(p => [p.n, p.tipo]));
  assert.deepEqual(t, { 1: "tesoros", 2: "perlas", 3: "lectura", 4: "presidente_parte", 5: "demo", 6: "auditorio", 7: "discurso_est", 8: "necesidades", 9: "estudio" });
  const p = Object.fromEntries(w.partes.map(x => [x.n, x]));
  assert.equal(p[3].ref, "Eze 18:1-13");
  assert.equal(p[3].leccion, 5, "la lectura trae la lección th 5");
  assert.equal(p[7].leccion, 7, "el discurso trae la lección th 7");
  assert.equal(p[1].leccion, undefined);
  assert.equal(p[5].leccion, 107, "la demostración trae lmd lección 7");
  assert.equal(p[5].punto, 4, "…y su punto 4");
  assert.equal(p[5].familia, true, "en Empecemos conversaciones el ayudante puede ser de la familia");
  assert.equal(p[5].amb, "Predicación informal");
  assert.equal(p[9].ref, "gwt libro 26 párrs. 1-6");
  assert.equal(p[1].sec, "T"); assert.equal(p[5].sec, "M"); assert.equal(p[8].sec, "V");
});
