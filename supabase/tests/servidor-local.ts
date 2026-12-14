// Servidor local para probar la página de punta a punta sin Supabase ni Google reales:
//   - Edge Functions en http://localhost:54321/functions/v1/<nombre> (mismo código que en Supabase)
//   - PostgreSQL local con la misma migración
//   - Google Calendar falso (verifica la firma de la cuenta de servicio)
// Rutas extra solo para las pruebas: /_prueba/google (ver/agregar eventos), /_prueba/turno (crear turno con hora libre)
// Uso: deno run -A supabase/tests/servidor-local.ts   (SITE=http://localhost:8765)
import pg from "npm:pg@8.13.1";
import negocio from "../functions/_shared/negocio.json" with { type: "json" };
import { GoogleCalendar } from "../functions/_shared/google.ts";
import { crearHandlers } from "../functions/_shared/handlers.ts";
import type { Negocio } from "../functions/_shared/logica.ts";
import { credencialesFalsas, dbPg, GoogleFalso, PGURL } from "./apoyo.ts";

const SITE = Deno.env.get("SITE") || "http://localhost:8765";
const PUERTO = Number(Deno.env.get("PUERTO") || 54321);
const CAL = "barberia@gmail.com";
const pool = new pg.Pool({ connectionString: PGURL, max: 20 });
const db = dbPg(pool);
const cred = await credencialesFalsas();
const google = new GoogleFalso(cred.publica, CAL);
const avisos: unknown[] = [];
export const CLAVE_PANEL = Deno.env.get("PANEL_CLAVE") || "clave-panel-de-prueba";
const h = crearHandlers({
  neg: negocio as unknown as Negocio, db, siteUrl: SITE, origenes: [SITE],
  panelClave: CLAVE_PANEL, avisar: async (a) => { avisos.push(a); },
  calendario: new GoogleCalendar({ credenciales: cred, calendarId: CAL, fetch: google.fetch }),
});
const json = (b: unknown, status = 200) => new Response(JSON.stringify(b), { status, headers: { "content-type": "application/json", "access-control-allow-origin": "*" } });

Deno.serve({ port: PUERTO, onListen: () => console.log(`Funciones locales en http://localhost:${PUERTO}/functions/v1/`) }, async (req) => {
  const p = new URL(req.url).pathname;
  const fn = p.match(/^\/functions\/v1\/(disponibilidad|reservar|cancelar|panel)\/?$/)?.[1] as keyof typeof h | undefined;
  if (fn) return h[fn](req);
  if (p === "/_prueba/avisos") return json(avisos);
  if (p === "/_prueba/google" && req.method === "DELETE") { google.eventos.delete(new URL(req.url).searchParams.get("id")!); return json({ ok: true }); }
  if (p === "/_prueba/google" && req.method === "GET") return json([...google.eventos.values()]);
  if (p === "/_prueba/google" && req.method === "POST") return json({ id: google.agregar(await req.json()) });
  if (p === "/_prueba/turno" && req.method === "POST") {
    const b = await req.json();
    const r = await db.reservar({ ...b, inicio: new Date(b.inicio), fin: new Date(b.fin), limitePorDia: 99 });
    return json(r);
  }
  if (p === "/_prueba/reset" && req.method === "POST") { await pool.query("truncate turnos, bloqueos"); google.eventos.clear(); avisos.length = 0; return json({ ok: true }); }
  return json({ error: "no existe" }, 404);
});
