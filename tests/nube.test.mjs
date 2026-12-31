// Pruebas de la conexión con la base de datos compartida (js/datos.js) contra PostgreSQL real.
// Necesita una base con supabase/auth-local.sql, supabase/esquema.sql y supabase/permisos-local.sql cargados
// (variables PGHOST, PGPORT, PGUSER). Si no hay PostgreSQL, estas pruebas se saltan.
import test from "node:test";
import assert from "node:assert/strict";
import { createRequire } from "node:module";
import { readFileSync } from "node:fs";
import { crearFetchSimulado, psql } from "./servidor-simulado.mjs";
import { Motor, congregacion, AJUSTES, cargarProgramas, azar } from "./ayudantes.mjs";

const require = createRequire(import.meta.url);
const Datos = require("../js/datos.js");
const Solicitudes = require("../js/solicitudes.js");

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

test("el equipo anota ausencias y protege meses, pero no cambia nombramientos, capacidades, lista ni ajustes", opts, async () => {
  const D = conexion(); await D.iniciarSesion("super@x", "s");
  let S = await D.cargar(); const h = S.hermanos.find(x => x.id === "varon-17");
  h.ausencias = [{ desde: "2027-03-01", hasta: "2027-03-07" }]; S.ajustes.mesesFijos = ["2027-01"];
  assert.ok((await D.sincronizar(S)).enviado);
  S = await D.cargar();
  assert.deepEqual(S.hermanos.find(x => x.id === "varon-17").ausencias, [{ desde: "2027-03-01", hasta: "2027-03-07" }]);
  assert.deepEqual(S.ajustes.mesesFijos, ["2027-01"]);
  const intentos = [s => { s.hermanos[0].nom = "publicador"; }, s => { s.hermanos[0].caps = {}; }, s => { s.hermanos.pop(); }, s => { s.hermanos.push({ ...s.hermanos[0], id: "nuevo" }); }, s => { s.ajustes.hora = "19:00"; }, s => { s.ajustes.mesesFijos = []; }];
  for (const cambio of intentos) { const s = await D.cargar(); cambio(s); await assert.rejects(D.sincronizar(s), /permiso/); }
  // Aunque alguien se salte la app, la base de datos tampoco lo deja
  psql(`update hermanos set nombramiento='publicador' where congregacion_id='${CID}'; update congregaciones set ajustes='{}'; update usuarios set rol='admin'`, U.super);
  assert.equal(+psql(`select count(*) from hermanos where congregacion_id='${CID}' and nombramiento='anciano'`), 8);
  assert.equal(psql(`select ajustes->>'hora' from congregaciones where id='${CID}'`), "18:30");
  assert.equal(psql(`select rol from usuarios where user_id='${U.super}'`), "superintendente");
  assert.throws(() => psql(`select guardar_ausencias('varon-1', '[]', '')`, U.lector));
  assert.throws(() => psql(`select proteger_mes('2027-02')`, U.lector));
});

test("modo administrador: pide su contraseña, cambia hermanos y al salir vuelve el usuario del equipo", opts, async () => {
  const D = conexion(); await D.iniciarSesion("super@x", "s"); const S = await D.cargar();
  await assert.rejects(D.subirAAdmin("admin@x", "mala"), /incorrectos/); assert.equal(D.yo.rol, "superintendente");
  await assert.rejects(D.subirAAdmin("lector@x", "l"), /no es administrador/); assert.equal(D.yo.rol, "superintendente"); assert.equal(D.enAdmin, false);
  await D.subirAAdmin("admin@x", "a"); assert.equal(D.yo.rol, "admin");
  S.hermanos.find(x => x.id === "varon-16").activo = false; assert.ok((await D.sincronizar(S)).enviado);
  D.salirDeAdmin(); assert.equal(D.yo.rol, "superintendente");
  S.hermanos.find(x => x.id === "varon-16").activo = true; await assert.rejects(D.sincronizar(S), /permiso/);
});

test("solicitudes: el equipo pide, solo el administrador aprueba y el lector no las ve", opts, async () => {
  psql(`delete from solicitudes where congregacion_id='${CID}'`);
  const D = conexion(); await D.iniciarSesion("super@x", "s"); let S = await D.cargar();
  const h = S.hermanos.find(x => x.id === "varon-15");
  await D.solicitar({ ...Solicitudes.cambiar(h, { ...h, nom: "siervo" }), pide: "Prueba", motivo: "" });
  const [s] = await D.solicitudes(); assert.equal(s.estado, "pendiente");
  await assert.rejects(D.solicitar({ ...Solicitudes.quitar(h), pide: "Prueba", estado: "aprobada" }), /permiso/);
  await assert.rejects(D.resolver(s.id, "aprobada"));
  assert.equal(psql(`select estado from solicitudes where id='${s.id}'`), "pendiente");
  const L = conexion(); await L.iniciarSesion("lector@x", "l"); assert.deepEqual(await L.solicitudes(), []);
  await assert.rejects(L.solicitar({ ...Solicitudes.quitar(h), pide: "Lector" }), /permiso/);
  const A = conexion(); await A.iniciarSesion("admin@x", "a"); S = await A.cargar();
  Solicitudes.aplicar(S, (await A.solicitudes())[0]); await A.sincronizar(S); await A.resolver(s.id, "aprobada");
  assert.equal((await D.cargar()).hermanos.find(x => x.id === "varon-15").nom, "siervo");
  assert.equal((await D.solicitudes())[0].estado, "aprobada");
});

test("migración 005: no deja la app sin administrador y baja al equipo a su rol", opts, () => {
  const sql = readFileSync(new URL("../supabase/migraciones/005_modo_administrador.sql", import.meta.url), "utf8");
  const EQ = "00000000-0000-0000-0000-0000000000e1", AD = "00000000-0000-0000-0000-0000000000f1";
  psql(`alter table auth.users add column if not exists email text; delete from auth.users where id in ('${EQ}','${AD}');
        insert into auth.users (id, email) values ('${EQ}','equipoescuela@congregacionpradera.app'); insert into usuarios values ('${EQ}','${CID}','Equipo','admin');`);
  assert.throws(() => psql(sql)); assert.equal(psql(`select rol from usuarios where user_id='${EQ}'`), "admin", "sin usuario administrador no cambia nada");
  psql(`insert into auth.users (id, email) values ('${AD}','administrador@congregacionpradera.app')`);
  psql(sql); psql(sql);
  assert.equal(psql(`select string_agg(rol, ',' order by rol) from usuarios where user_id in ('${EQ}','${AD}')`), "admin,superintendente");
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
