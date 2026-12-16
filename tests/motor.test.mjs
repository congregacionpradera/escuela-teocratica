// Pruebas del motor de asignaciones. Se corren con:  node --test tests/
import test from "node:test";
import assert from "node:assert/strict";
import { Motor, nuevoContexto, conteo, meses } from "./ayudantes.mjs";

const generarTodo = (ctx) => { for (const m of meses(ctx)) Motor.generarMes(ctx, m); return ctx; };
const per = (ctx, id) => ctx.hermanos.find(h => h.id === id);
const semanaCon = (ctx, f) => ctx.semanas.find(f);

test("el programa público tiene semanas desde enero de 2027, ordenadas y sin repetir", () => {
  const ctx = nuevoContexto();
  assert.ok(ctx.semanas.length >= 8);
  assert.equal(ctx.semanas[0].fecha, "2027-01-04");
  const ids = ctx.semanas.map(w => w.id);
  assert.deepEqual(ids, [...ids].sort());
  assert.equal(new Set(ids).size, ids.length);
});

test("casillas: semana normal con sala auxiliar, visita del superintendente y Conmemoración", () => {
  const ctx = nuevoContexto();
  const w = ctx.semanas[0];
  const L = Motor.casillas(w, ctx.ajustes);
  assert.ok(L.some(c => c.k === "presidente"));
  assert.ok(L.some(c => c.k === "consejero"), "con sala auxiliar hay consejero");
  assert.ok(L.some(c => c.k === "p3B"), "la lectura también se da en la sala auxiliar");
  const visita = { ...w, tipoSemana: "visita" };
  const LV = Motor.casillas(visita, ctx.ajustes);
  assert.ok(!LV.some(c => c.k === "consejero"), "en la visita no hay sala auxiliar");
  assert.ok(!LV.some(c => c.cap === "conductor"), "en la visita el estudio lo reemplaza el discurso del superintendente");
  assert.deepEqual(Motor.casillas({ ...w, tipoSemana: "conmemoracion" }, ctx.ajustes), []);
  assert.deepEqual(Motor.casillas({ ...w, tipoSemana: "asamblea" }, ctx.ajustes), []);
});

test("el programa generado cumple las reglas del S-38 en todas las semanas", () => {
  const ctx = generarTodo(nuevoContexto());
  for (const w of ctx.semanas) assert.deepEqual(Motor.validarSemana(ctx, w), [], `semana ${w.titulo}`);
});

test("ningún anciano recibe lectura de la Biblia, discurso de estudiante ni demostraciones", () => {
  const ctx = generarTodo(nuevoContexto());
  const R = conteo(ctx);
  for (const p of ctx.hermanos.filter(h => h.nom === "anciano")) {
    const r = R[p.id] || {};
    assert.equal(r.lectura || 0, 0, p.id); assert.equal(r.discurso || 0, 0, p.id); assert.equal(r.demo || 0, 0, p.id);
  }
});

test("lectura y discursos de estudiante solo para varones; ayudantes del mismo sexo o de la familia", () => {
  const ctx = generarTodo(nuevoContexto());
  for (const w of ctx.semanas) {
    const A = ctx.asignaciones[w.id] || {};
    for (const c of Motor.casillas(w, ctx.ajustes)) {
      const a = A[c.k]; if (!a || !a.p) continue;
      const p = per(ctx, a.p);
      if (c.cap === "lectura" || c.cap === "discurso") assert.equal(p.sexo, "H", `${w.titulo} ${c.lbl}`);
      if (a.a) {
        const q = per(ctx, a.a);
        assert.ok(q.sexo === p.sexo || (c.familia && p.familia && p.familia === q.familia), `${w.titulo} ${c.lbl}`);
      }
    }
  }
});

test("las partes a cargo del presidente (y la oración inicial) las hace el presidente", () => {
  const ctx = generarTodo(nuevoContexto());
  let vistas = 0;
  for (const w of ctx.semanas) {
    const A = ctx.asignaciones[w.id] || {};
    for (const c of Motor.casillas(w, ctx.ajustes)) if (c.cap === "=presidente") { assert.equal(A[c.k].p, A.presidente.p); vistas++; }
  }
  assert.ok(vistas > 0);
});

test("nadie tiene dos partes en la misma semana (salvo lo que hace el presidente)", () => {
  const ctx = generarTodo(nuevoContexto());
  for (const w of ctx.semanas) {
    const A = ctx.asignaciones[w.id] || {}; const n = new Map();
    for (const c of Motor.casillas(w, ctx.ajustes)) { const a = A[c.k]; if (!a || c.cap === "=presidente") continue; for (const id of [a.p, a.a]) if (id) n.set(id, (n.get(id) || 0) + 1); }
    for (const [id, k] of n) assert.ok(k === 1, `${w.titulo}: ${id} tiene ${k} partes`);
  }
});

test("rotación equitativa: cada rol se reparte parejo entre quienes pueden hacerlo", () => {
  const ctx = generarTodo(nuevoContexto());
  const R = conteo(ctx);
  const ancianosCompletos = ctx.hermanos.filter(h => h.nom === "anciano" && h.caps.presidente);
  for (const rol of ["presidente", "conductor", "tesoros", "perlas", "vida"]) {
    const v = ancianosCompletos.map(p => (R[p.id] || {})[rol] || 0);
    assert.ok(Math.max(...v) - Math.min(...v) <= 2, `${rol}: ${v.join(",")}`);
  }
  const grupos = { varon: h => h.nom === "publicador" && h.sexo === "H" && h.caps.oracion, hermana: h => h.sexo === "M" && h.caps.demo };
  for (const [g, f] of Object.entries(grupos)) {
    const v = ctx.hermanos.filter(f).map(p => (R[p.id] || {}).total || 0);
    assert.ok(Math.max(...v) - Math.min(...v) <= 2, `${g}: ${v.join(",")}`);
  }
});

test("quien no hace un rol no recibe partes de más para compensar", () => {
  const ctx = generarTodo(nuevoContexto());
  const R = conteo(ctx);
  const mayor = R["anciano-mayor"] || { total: 0 };
  const otros = ctx.hermanos.filter(h => h.nom === "anciano" && h.caps.presidente).map(p => R[p.id].total);
  const prom = otros.reduce((a, b) => a + b, 0) / otros.length;
  assert.equal(mayor.presidente || 0, 0); assert.equal(mayor.conductor || 0, 0); assert.equal(mayor.lector || 0, 0);
  assert.ok(mayor.total < prom, `el anciano mayor tiene ${mayor.total}, el promedio es ${prom.toFixed(1)}`);
  const lim = R["siervo-limitado"] || {};
  assert.equal(lim.tesoros || 0, 0); assert.equal(lim.consejero || 0, 0); assert.equal(lim.lector || 0, 0);
});

test("el lector del estudio es casi siempre un siervo o un varón; los ancianos solo de respaldo", () => {
  const ctx = generarTodo(nuevoContexto());
  const R = conteo(ctx);
  const ancianos = ctx.hermanos.filter(h => h.nom === "anciano").reduce((t, p) => t + ((R[p.id] || {}).lector || 0), 0);
  assert.equal(ancianos, 0);
});

test("las ausencias se respetan", () => {
  const ctx = nuevoContexto();
  const w = ctx.semanas[0];
  for (const h of ctx.hermanos.filter(h => h.nom === "anciano").slice(0, 3)) h.ausencias = [{ desde: w.fecha, hasta: w.fecha }];
  Motor.generarSemana(ctx, w);
  const usados = Object.values(ctx.asignaciones[w.id]).flatMap(a => [a.p, a.a]);
  for (const h of ctx.hermanos.filter(h => h.ausencias.length)) assert.ok(!usados.includes(h.id), h.id);
});

test("rehacer el mes conserva lo fijado con candado", () => {
  const ctx = nuevoContexto();
  const w = ctx.semanas[0];
  Motor.generarSemana(ctx, w);
  const fijo = ctx.hermanos.find(h => h.nom === "anciano" && h.caps.presidente && h.id !== ctx.asignaciones[w.id].presidente.p);
  ctx.asignaciones[w.id].presidente = { p: fijo.id, lock: true };
  Motor.generarSemana(ctx, w, false);
  assert.equal(ctx.asignaciones[w.id].presidente.p, fijo.id);
  assert.equal(ctx.asignaciones[w.id].oracion_ini.p, fijo.id, "la oración inicial sigue al presidente fijado");
});

test("validarSemana detecta errores", () => {
  const ctx = nuevoContexto();
  const w = ctx.semanas[0];
  Motor.generarSemana(ctx, w);
  const anciano = ctx.hermanos.find(h => h.nom === "anciano");
  ctx.asignaciones[w.id].p3 = { p: anciano.id };     // un anciano en la lectura de la Biblia
  assert.ok(Motor.validarSemana(ctx, w).some(e => e.includes("Lectura")));
});

test("con la misma semilla el resultado es idéntico (reproducible)", () => {
  const a = generarTodo(nuevoContexto(7)), b = generarTodo(nuevoContexto(7));
  assert.deepEqual(a.asignaciones, b.asignaciones);
});

test("las semanas cargadas a mano heredan la lección (th) de la Guía leída de jw.org", () => {
  const auto = [{ id: "2027-01-04", fecha: "2027-01-04", partes: [{ n: 3, tipo: "lectura", leccion: 11 }] }];
  const base = [{ id: "2027-01-04", fecha: "2027-01-04", titulo: "a mano", partes: [{ n: 3, tipo: "lectura" }, { n: 4, tipo: "demo" }] }];
  const [w] = Motor.combinarSemanas(auto, base, {});
  assert.equal(w.titulo, "a mano");
  assert.equal(w.partes[0].leccion, 11);
  assert.equal(w.partes[1].leccion, undefined);
});

test("variedad: ningún anciano repite un rol hasta que todos los que pueden lo hayan hecho (se da la vuelta)", () => {
  const ctx = nuevoContexto(3);
  for (const m of ["2027-01", "2027-02"]) Motor.generarMes(ctx, m);
  const R = conteo(ctx);
  // perlas y consejero prefieren siervos; el lector solo usa ancianos de respaldo
  const grupo = { perlas: "siervo", consejero: "siervo" };
  for (const rol of ["presidente", "conductor", "tesoros", "perlas", "vida", "consejero", "lector"]) {
    const pueden = ctx.hermanos.filter(h => h.activo && h.caps[rol] && (grupo[rol] ? h.nom === grupo[rol] : true) && !(rol === "lector" && h.nom === "anciano"));
    const v = pueden.map(p => (R[p.id] || {})[rol] || 0);
    assert.ok(Math.max(...v) - Math.min(...v) <= 1, `${rol}: ${v.join(",")}`);
  }
});

test("compensación: el siervo que no puede hacer ciertas partes queda parejo en total; el marcado 'sin compensar' no", () => {
  const ctx = nuevoContexto(5);
  const sv = ctx.hermanos.filter(h => h.activo && h.nom === "siervo");
  const [lim, menos] = sv;
  for (const k of ["tesoros", "lector", "consejero"]) { delete lim.caps[k]; delete menos.caps[k]; }
  menos.caps.sinCompensar = true;
  for (const m of ["2027-01", "2027-02"]) Motor.generarMes(ctx, m);
  const R = conteo(ctx), tot = id => Object.values(R[id] || {}).reduce((a, b) => a + b, 0);
  const otros = sv.filter(h => h !== lim && h !== menos).map(h => tot(h.id));
  const prom = otros.reduce((a, b) => a + b, 0) / otros.length;
  assert.ok(tot(lim.id) >= Math.floor(prom) - 1, `limitado ${tot(lim.id)} vs promedio ${prom}`);
  assert.ok(tot(menos.id) < tot(lim.id), `sin compensar ${tot(menos.id)} < compensado ${tot(lim.id)}`);
});

test("lecciones: siempre se toman de la Guía, aunque la semana se haya editado a mano", () => {
  const auto = [{ id: "2027-01-04", fecha: "2027-01-04", partes: [{ n: 3, tipo: "lectura", leccion: 11 }, { n: 4, tipo: "demo", leccion: 107, punto: 4 }] }];
  const locales = { "2027-01-04": { tipoSemana: "visita", partes: [{ n: 3, tipo: "lectura", titulo: "Lectura" }, { n: 4, tipo: "demo", titulo: "Revisita" }] } };
  const [w] = Motor.combinarSemanas(auto, [], locales);
  assert.equal(w.tipoSemana, "visita");
  assert.equal(w.partes[0].leccion, 11);
  assert.equal(w.partes[1].leccion, 107);
  assert.equal(w.partes[1].punto, 4);
});
