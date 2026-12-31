import test from "node:test";
import assert from "node:assert/strict";
import { createRequire } from "node:module";
const Q = createRequire(import.meta.url)("../js/solicitudes.js");
const t = { caps: { demo: "Demostración", lectura: "Lectura", perlas: "Perlas" }, nomb: { anciano: "Anciano", siervo: "Siervo ministerial", publicador: "Publicador" }, mes: m => m };
const estado = () => ({ congregacion: "Prueba", ajustes: { hora: "18:30", salaAux: true, mesesFijos: ["2027-01", "2027-02"] }, hermanos: [
  { id: "v1", nombre: "Varón 1", sexo: "H", nom: "publicador", familia: "", activo: true, caps: { lectura: true }, ausencias: [], notas: "" },
  { id: "m1", nombre: "Hermana 1", sexo: "M", nom: "publicador", familia: "", activo: true, caps: { demo: true }, ausencias: [], notas: "" }] });

test("un cambio guarda solo lo que cambia y no pisa lo que otros hicieron", () => {
  const S = estado(), v = S.hermanos[0], s = Q.cambiar(v, { ...v, nom: "siervo", caps: { lectura: true, perlas: true } });
  assert.deepEqual(s.datos, { nom: "siervo", caps: { perlas: true } });
  v.ausencias = [{ desde: "2027-02-01", hasta: "" }]; v.familia = "Nueva";
  Q.aplicar(S, s); Q.aplicar(S, s);
  assert.deepEqual(S.hermanos[0], { ...v, nom: "siervo", caps: { lectura: true, perlas: true } });
  assert.deepEqual(Q.renglones(s, t), ["Nombramiento: Publicador → Siervo ministerial", "Podrá hacer: Perlas"]);
  assert.equal(Q.cambiar(v, { ...v }), null);
});
test("respeta el S-38: un anciano no queda con partes de estudiante ni una hermana con partes de varón", () => {
  const S = estado(), [v, m] = S.hermanos;
  Q.aplicar(S, Q.cambiar(v, { ...v, nom: "anciano" })); assert.deepEqual(S.hermanos[0].caps, {});
  assert.deepEqual(Q.agregar({ ...m, id: "m2", caps: { demo: true, lectura: true } }).datos.caps, { demo: true });
});
test("agregar y quitar se pueden repetir sin duplicar; cambiar a alguien que ya no está avisa", () => {
  const S = estado(), n = Q.agregar({ ...S.hermanos[1], id: "m2", nombre: "Hermana 2" }), v = S.hermanos[0];
  Q.aplicar(S, n); Q.aplicar(S, n); assert.equal(S.hermanos.length, 3);
  Q.aplicar(S, Q.quitar(v)); Q.aplicar(S, Q.quitar(v)); assert.equal(S.hermanos.length, 2);
  assert.throws(() => Q.aplicar(S, Q.cambiar(v, { ...v, nombre: "X" })), /ya no está/);
});
test("ajustes: solo cambia lo pedido y desprotege un solo mes", () => {
  const S = estado(), s = Q.ajustes(S, "Prueba", { hora: "19:00", salaAux: true });
  assert.deepEqual(s.datos, { hora: "19:00" });
  Q.aplicar(S, s); Q.aplicar(S, Q.desproteger("2027-01"));
  assert.deepEqual(S.ajustes, { hora: "19:00", salaAux: true, mesesFijos: ["2027-02"] });
});
test("aviso de WhatsApp: número de Colombia y sin el nombre de la persona del cambio", () => {
  assert.equal(Q.celular("300 000 0000"), "573000000000"); assert.equal(Q.celular("123"), "");
  assert.equal(Q.enlaceWhatsApp("", "Ana", "https://x/"), "");
  const u = new URL(Q.enlaceWhatsApp("+57 300 000 0000", "Ana & Luz", "https://x/"));
  assert.equal(u.pathname, "/573000000000"); assert.match(u.searchParams.get("text"), /soy Ana & Luz\..*https:\/\/x\/#aprobar$/);
});
