// Convierte un respaldo de la app (Ajustes → "Respaldo sin cifrar") en SQL para cargar en Supabase.
// Uso:  node tools/a-supabase.mjs respaldo.json > carga.sql      y luego pegar carga.sql en Supabase → SQL Editor.
// El archivo de salida tiene los nombres de los hermanos: no lo subas a GitHub.
import { readFileSync } from "node:fs";

const [, , archivo, congregacionId = "11111111-1111-1111-1111-111111111111"] = process.argv;
if (!archivo) { console.error("Uso: node tools/a-supabase.mjs respaldo.json [id-de-congregacion] > carga.sql"); process.exit(1); }
const S = JSON.parse(readFileSync(archivo, "utf8"));
const q = v => v === null || v === undefined ? "null" : `'${String(v).replace(/'/g, "''")}'`;
const j = v => `${q(JSON.stringify(v ?? {}))}::jsonb`;
const out = ["begin;",
  `insert into congregaciones (id, nombre, ajustes) values (${q(congregacionId)}, ${q(S.congregacion || "Congregación Pradera")}, ${j(S.ajustes)})`,
  `  on conflict (id) do update set nombre = excluded.nombre, ajustes = excluded.ajustes;`];
for (const h of S.hermanos) {
  const caps = { ...(h.caps || {}) };
  if (h.sexo === "M") ["presidente","oracion","tesoros","perlas","auditorio","vida","necesidades","conductor","lector","consejero","lectura","discurso"].forEach(k => delete caps[k]);
  if (h.nom === "anciano") ["lectura", "discurso", "demo"].forEach(k => delete caps[k]);
  out.push(`insert into hermanos (id, congregacion_id, nombre, sexo, nombramiento, familia, activo, caps, ausencias, notas) values (${[q(h.id), q(congregacionId), q(h.nombre), q(h.sexo), q(h.nom), q(h.familia || ""), h.activo ? "true" : "false", j(caps), j(h.ausencias || []), q(h.notas || "")].join(", ")})` +
    ` on conflict (congregacion_id, id) do update set nombre = excluded.nombre, sexo = excluded.sexo, nombramiento = excluded.nombramiento, familia = excluded.familia, activo = excluded.activo, caps = excluded.caps, ausencias = excluded.ausencias, notas = excluded.notas;`);
}
for (const [id, datos] of Object.entries(S.semanas || {}))
  out.push(`insert into semanas (id, congregacion_id, datos) values (${q(id)}, ${q(congregacionId)}, ${j(datos)}) on conflict (congregacion_id, id) do update set datos = excluded.datos;`);
for (const [semana, A] of Object.entries(S.asignaciones || {}))
  for (const [casilla, a] of Object.entries(A))
    out.push(`insert into asignaciones (congregacion_id, semana_id, casilla, persona, ayudante, fijo) values (${[q(congregacionId), q(semana), q(casilla), q(a.p || null), q(a.a || null), a.lock ? "true" : "false"].join(", ")}) on conflict (congregacion_id, semana_id, casilla) do update set persona = excluded.persona, ayudante = excluded.ayudante, fijo = excluded.fijo;`);
out.push("commit;");
console.log(out.join("\n"));
console.error(`Listo: ${S.hermanos.length} hermanos, ${Object.keys(S.asignaciones || {}).length} semanas con asignaciones.`);
