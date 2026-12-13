// Servidor local que imita a Supabase sobre PostgreSQL, para probar la app completa en el navegador.
// Uso (desarrollo):  PGHOST=... node tests/servidor-http.mjs 8790 usuarios.json
import http from "node:http";
import { readFileSync } from "node:fs";
import { crearFetchSimulado } from "./servidor-simulado.mjs";

const [, , puerto = "8790", archivo] = process.argv;
const usuarios = archivo ? JSON.parse(readFileSync(archivo, "utf8")) : {};
const f = crearFetchSimulado(usuarios);
http.createServer((req, res) => {
  const cors = { "Access-Control-Allow-Origin": "*", "Access-Control-Allow-Headers": "*", "Access-Control-Allow-Methods": "GET,POST,PATCH,DELETE,OPTIONS" };
  if (req.method === "OPTIONS") { res.writeHead(204, cors); return res.end(); }
  let body = ""; req.on("data", c => body += c);
  req.on("end", async () => {
    const r = await f("https://simulado" + req.url, { method: req.method, headers: { Authorization: req.headers.authorization || "" }, body: body || undefined });
    res.writeHead(r.status, { ...cors, "Content-Type": "application/json" }); res.end(await r.text());
  });
}).listen(+puerto, () => console.log("Supabase simulado en http://localhost:" + puerto));
