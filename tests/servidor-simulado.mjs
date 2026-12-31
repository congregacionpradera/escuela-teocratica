// Servidor simulado de Supabase para pruebas: imita /auth/v1/token y lo básico de /rest/v1 (PostgREST)
// sobre un PostgreSQL real con supabase/esquema.sql cargado. Cada petición se ejecuta como el usuario
// que inició sesión (rol "authenticated" + su id), así que la seguridad por filas se prueba de verdad.
import { execFileSync } from "node:child_process";

const PK = { solicitudes: ["id"], progreso: ["congregacion_id", "semana_id", "casilla"], hermanos: ["congregacion_id", "id"], semanas: ["congregacion_id", "id"], asignaciones: ["congregacion_id", "semana_id", "casilla"], congregaciones: ["id"], usuarios: ["user_id"], registro_cambios: ["id"] };
const lit = v => `'${String(v).replace(/'/g, "''")}'`;
const ident = s => { if (!/^[a-z_]+$/.test(s)) throw new Error("columna inválida " + s); return s; };

export function psql(sql, usuario = null) {
  const pre = usuario ? `select set_config('request.jwt.claim.sub', ${lit(usuario)}, false); set role authenticated;` : "";
  const out = execFileSync("psql", ["-v", "ON_ERROR_STOP=1", "-tAq", "-c", pre + sql], { encoding: "utf8", env: process.env }).trim();
  return usuario ? out.split("\n").slice(1).join("\n").trim() : out;   // quita la línea que imprime set_config
}

function filtros(params) {
  const w = [];
  for (const [k, v] of params) {
    if (["select", "order", "limit", "on_conflict"].includes(k)) continue;
    const m = v.match(/^(eq|gt|lt|gte|lte)\.(.*)$/); if (!m) continue;
    const op = { eq: "=", gt: ">", lt: "<", gte: ">=", lte: "<=" }[m[1]];
    w.push(`${ident(k)}::text ${op} ${lit(decodeURIComponent(m[2]))}`);
  }
  return w.length ? " where " + w.join(" and ") : "";
}

export function crearFetchSimulado(usuarios) {
  // usuarios: { "correo": { password, id } }
  return async (url, { method = "GET", headers = {}, body } = {}) => {
    const u = new URL(url);
    const responder = (status, datos) => ({ ok: status < 400, status, text: async () => datos === undefined ? "" : JSON.stringify(datos) });
    try {
      if (u.pathname === "/auth/v1/token") {
        const b = JSON.parse(body);
        if (u.searchParams.get("grant_type") === "refresh_token") return responder(200, { access_token: b.refresh_token, refresh_token: b.refresh_token, expires_in: 3600 });
        const x = usuarios[b.email];
        if (!x || x.password !== b.password) return responder(400, { error: "invalid_grant", error_description: "Invalid login credentials" });
        return responder(200, { access_token: x.id, refresh_token: x.id, expires_in: 3600, user: { id: x.id, email: b.email } });
      }
      if (u.pathname === "/auth/v1/logout") return responder(204);
      const rpc = u.pathname.match(/^\/rest\/v1\/rpc\/([a-z_]+)$/);
      if (rpc) {
        const s = (headers.Authorization || "").replace("Bearer ", "") || null;
        const args = Object.entries(JSON.parse(body)).map(([k, v]) => `${ident(k)} => ${lit(typeof v === "object" ? JSON.stringify(v) : v)}`).join(", ");
        psql(`select ${ident(rpc[1])}(${args})`, s); return responder(204);
      }
      const t = u.pathname.replace("/rest/v1/", ""); if (!PK[t]) return responder(404, { message: "tabla desconocida" });
      const sub = (headers.Authorization || "").replace("Bearer ", "") || null;
      const p = u.searchParams;
      if (method === "GET") {
        const order = p.get("order") ? ` order by ${ident(p.get("order").split(".")[0])} ${p.get("order").endsWith(".desc") ? "desc" : "asc"}` : "";
        const limit = p.get("limit") ? ` limit ${+p.get("limit")}` : "";
        const out = psql(`select coalesce(json_agg(x), '[]') from (select * from ${t}${filtros(p)}${order}${limit}) x`, sub);
        return responder(200, JSON.parse(out));
      }
      if (method === "POST") {
        const filas = JSON.parse(body); const cols = Object.keys(filas[0]).map(ident);
        const json = JSON.stringify(filas).replace(/\$j\$/g, "");
        const upd = cols.filter(c => !PK[t].includes(c)).map(c => `${c} = excluded.${c}`).join(", ");
        psql(`insert into ${t} (${cols.join(",")}) select ${cols.join(",")} from json_populate_recordset(null::${t}, $j$${json}$j$) ${/merge-duplicates/.test(headers.Prefer || "") ? `on conflict (${PK[t].join(",")}) do update set ${upd}` : ""}`, sub);
        return responder(201);
      }
      if (method === "PATCH") {
        const b = JSON.parse(body);
        const sets = Object.entries(b).map(([k, v]) => `${ident(k)} = ${typeof v === "object" ? lit(JSON.stringify(v)) + "::jsonb" : lit(v)}`).join(", ");
        const n = psql(`with x as (update ${t} set ${sets}${filtros(p)} returning 1) select count(*) from x`, sub);
        return +n ? responder(204) : responder(403, { message: "permission denied (row-level security)" });
      }
      if (method === "DELETE") { psql(`delete from ${t}${filtros(p)}`, sub); return responder(204); }
      return responder(405, { message: "método no soportado" });
    } catch (e) {
      const msg = String(e.stderr || e.message);
      return responder(/row-level security|permission denied/i.test(msg) ? 403 : 400, { message: msg.split("\n").find(l => /ERROR/.test(l)) || msg });
    }
  };
}
