// Pruebas de la conexión con la base de datos compartida (js/datos.js) contra PostgreSQL real.
// Necesita una base con supabase/auth-local.sql, supabase/esquema.sql y supabase/permisos-local.sql cargados
// (variables PGHOST, PGPORT, PGUSER). Si no hay PostgreSQL, estas pruebas se saltan.
import test from "node:test";
import assert from "node:assert/strict";
import { createRequire } from "node:module";
import { crearFetchSimulado, psql } from "./servidor-simulado.mjs";
import { Motor, congregacion, AJUSTES, cargarProgramas, azar } from "./ayudantes.mjs";

const require = createRequire(import.meta.url);
const Datos = require("../js/datos.js");

let hayBase = false;
try { psql("select 1"); hayBase = true; } catch { }
const opts = { skip: hayBase ? false : "no hay PostgreSQL disponible" };

const CID = "33333333-3333-3333-3333-333333333333";
const U = { admin: "00000000-0000-0000-0000-0000000000a1", super: "00000000-0000-0000-0000-0000000000b1", lector: "00000000-0000-0000-0000-0000000000c1", sinPerfil: "00000000-0000-0000-0000-0000000000d1" };
const usuarios = { "admin@x": { password: "a", id: U.admin }, "super@x": { password: "s", id: U.super }, "lector@x": { password: "l", id: U.lector }, "nuevo@x": { password: "n", id: U.sinPerfil } };
const conexion = () => Datos.crear({ url: "https://simulado.supabase.co/rest/v1/", key: "sb_publishable_prueba", fetch: crearFetchSimulado(usuarios) });

test("preparar congregación de prueba en la base", opts, () => {
  psql(`delete from asignaciones where congregacion_id='${CID}'; delete from hermanos where congregacion_id='${CID}'; delete from usuarios where congregacion_id='${CID}'; delete from congregaciones where id='${CID}';`);
  psql(`insert into auth.users values ${Object.values(U).map(id => `('${id}')`).join(",")} on conflict do nothing;`);
  psql(`insert into congregaciones (id, nombre, ajustes) values ('${CID}', 'Prueba', '${JSON.stringify(AJUSTES)}');
        insert into usuarios values ('${U.admin}','${CID}','Admin','admin'), ('${U.super}','${CID}','Super','superintendente'), ('${U.lector}','${CID}','Lector','lector');`);
  const valores = congregacion().map(h => `('${h.id}','${CID}','${h.id}','${h.sexo}','${h.nom}','${h.familia}',true,'${JSON.stringify(h.caps)}')`).join(",");
  psql(`insert into hermanos (id, congregacion_id, nombre, sexo, nombramiento, familia, activo, caps) values ${valores};`);
  assert.equal(+psql(`select count(*) from hermanos where congregacion_id='${CID}'`), congregacion().length);
});

test("inicio de sesión: contraseña incorrecta y usuario sin congregación", opts, async () => {
  await assert.rejects(conexion().iniciarSesion("super@x", "mala"), /incorrectos/);
  await assert.rejects(conexion().iniciarSesion("nuevo@x", "n"), /no tiene una congregación/);
});

test("el superintendente carga los datos, genera un mes y solo se envían las diferencias", opts, async () => {
  const D = conexion();
  const yo = await D.iniciarSesion("super@x", "s");
  assert.equal(yo.rol, "superintendente");
  const S = await D.cargar();
  assert.equal(S.hermanos.length, congregacion().length);
  const { auto, base } = cargarProgramas();
  const ctx = { hermanos: S.hermanos, asignaciones: S.asignaciones, ajustes: S.ajustes, semanas: Motor.combinarSemanas(auto, base, S.semanas), rand: azar(1) };
  Motor.generarMes(ctx, "2027-01");
  const r = await D.sincronizar(S);
  assert.ok(r.enviado && r.cambios.asigUpsert.length > 50, "se enviaron las asignaciones de enero");
  assert.equal(r.cambios.hermanosUpsert.length, 0, "no se reenvían hermanos que no cambiaron");
  assert.deepEqual((await D.sincronizar(S)).enviado, false, "si no hay cambios, no se envía nada");
  // Lo que quedó en la base es exactamente lo que generó el motor
  const L = conexion(); await L.iniciarSesion("lector@x", "l"); const vista = await L.cargar();
  assert.deepEqual(vista.asignaciones, S.asignaciones);
  // Cambiar una sola casilla envía una sola fila
  const w = Object.keys(S.asignaciones)[0];
  S.asignaciones[w].presidente = { ...S.asignaciones[w].presidente, lock: true };
  const r2 = await D.sincronizar(S);
  assert.equal(r2.cambios.asigUpsert.length, 1);
  // Borrar una casilla la borra en la base
  delete S.asignaciones[w].oracion_fin;
  await D.sincronizar(S);
  assert.equal(+psql(`select count(*) from asignaciones where congregacion_id='${CID}' and semana_id='${w}' and casilla='oracion_fin'`), 0);
});

test("la base de datos impide que el superintendente cambie hermanos y que el lector asigne", opts, async () => {
  const D = conexion(); await D.iniciarSesion("super@x", "s"); const S = await D.cargar();
  S.hermanos[0].activo = false;
  await assert.rejects(D.sincronizar(S), /permiso|row-level|violates/i);
  const L = conexion(); await L.iniciarSesion("lector@x", "l"); const V = await L.cargar();
  const w = Object.keys(V.asignaciones)[0];
  V.asignaciones[w].presidente = { p: "anciano-2" };
  await assert.rejects(L.sincronizar(V), /permiso|row-level|violates/i);
});

test("el administrador cambia hermanos y ve el registro de cambios con autor", opts, async () => {
  const D = conexion(); await D.iniciarSesion("admin@x", "a"); const S = await D.cargar();
  const h = S.hermanos.find(x => x.id === "varon-18");
  h.ausencias = [{ desde: "2027-02-01", hasta: "2027-02-14" }];
  const r = await D.sincronizar(S);
  assert.equal(r.cambios.hermanosUpsert.length, 1);
  const reg = await D.registro(200);
  assert.ok(reg.some(x => x.tabla === "hermanos" && x.clave === "varon-18" && x.user_id === U.admin));
  assert.ok(reg.some(x => x.tabla === "asignaciones" && x.user_id === U.super), "también registra lo que hizo el superintendente");
});

test("los consejos de los estudiantes se guardan en la nube y el usuario de solo lectura no los ve", opts, async () => {
  const D = conexion(); await D.iniciarSesion("super@x", "s"); const S = await D.cargar();
  const w = Object.keys(S.asignaciones)[0];
  S.progreso[w] = { p3: { leccion: 5, resultado: "seguir", nota: "Más pausas" } };
  const r = await D.sincronizar(S);
  assert.equal(r.cambios.progUpsert.length, 1);
  const otra = conexion(); await otra.iniciarSesion("admin@x", "a");
  assert.deepEqual((await otra.cargar()).progreso[w].p3, { leccion: 5, resultado: "seguir", nota: "Más pausas" });
  const L = conexion(); await L.iniciarSesion("lector@x", "l");
  assert.deepEqual((await L.cargar()).progreso, {}, "el lector no ve los consejos");
  delete S.progreso[w].p3; await D.sincronizar(S);
  assert.equal(+psql(`select count(*) from progreso where congregacion_id='${CID}'`), 0);
});
