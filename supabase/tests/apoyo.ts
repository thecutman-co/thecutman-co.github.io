// Herramientas de prueba: base de datos PostgreSQL local y un Google Calendar falso.
import pg from "npm:pg@8.13.1";
import { type Db, ErrorBase, filaBloqueo, filaPanel } from "../functions/_shared/db.ts";
import type { EventoGoogle } from "../functions/_shared/logica.ts";

export const PGURL = Deno.env.get("PGURL") || "postgres://postgres@localhost:54329/turnos_test?host=/tmp";

/** Implementación de Db que llama a las mismas funciones SQL que usa Supabase, pero con PostgreSQL directo. */
export function dbPg(pool: pg.Pool): Db {
  // deno-lint-ignore no-explicit-any
  const q = async (sql: string, args: unknown[]): Promise<any[]> => {
    try { return (await pool.query(sql, args)).rows; }
    catch (e) { const x = e as { code?: string; message: string }; throw new ErrorBase(x.code || "?", x.message); }
  };
  return {
    async ocupados(desde, hasta, barberos) {
      return (await q("select * from turnos_ocupados($1,$2,$3)", [desde, hasta, barberos])).map((r) => ({ barbero: r.barbero, inicio: r.inicio, fin: r.fin }));
    },
    async reservar(r) {
      return (await q("select * from reservar_turno($1,$2,$3,$4,$5,$6,$7,$8,$9,$10)",
        [r.barbero, r.sucursal, r.servicio, r.inicio, r.fin, r.nombre, r.telefono, r.nota, r.token, r.limitePorDia]))[0];
    },
    async guardarEvento(id, eventId) { await q("select turno_guardar_evento($1,$2)", [id, eventId]); },
    async turnoPorToken(token) { return (await q("select * from turno_por_token($1)", [token]))[0] ?? null; },
    async cancelar(token, plazo) { return (await q("select * from cancelar_turno($1,$2)", [token, plazo]))[0]; },
    async tokenPorCodigo(codigo, telefono) { return (await q("select turno_token_por_codigo($1,$2) as t", [codigo, telefono]))[0].t; },
    async panelTurnos(desde, hasta) { return (await q("select * from panel_turnos($1,$2)", [desde, hasta])).map(filaPanel); },
    async panelCancelaciones(desde) { return (await q("select * from panel_cancelaciones($1)", [desde])).map(filaPanel); },
    async panelCancelar(id, por) { return (await q("select * from panel_cancelar($1,$2)", [id, por]))[0]; },
    async turnosConEvento(desde, hasta) { return await q("select * from turnos_con_evento($1,$2)", [desde, hasta]); },
    async panelCrear(t) {
      return (await q("select * from panel_crear_turno($1,$2,$3,$4,$5,$6,$7,$8,$9,$10)",
        [t.barbero, t.sucursal, t.servicio, t.inicio, t.fin, t.nombre, t.telefono, t.nota, t.token, t.sobreturno]))[0];
    },
    async conflicto(barbero, inicio, fin) { return (await q("select * from panel_conflicto($1,$2,$3)", [barbero, inicio, fin]))[0] ?? null; },
    async bloquear(sucursal, barbero, inicio, fin, motivo) { return (await q("select panel_bloquear($1,$2,$3,$4,$5) as id", [sucursal, barbero, inicio, fin, motivo]))[0].id; },
    async bloqueoEvento(id, eventId) { await q("select panel_bloqueo_evento($1,$2)", [id, eventId]); },
    async desbloquear(id) { return (await q("select panel_desbloquear($1) as e", [id]))[0]?.e ?? null; },
    async bloqueosEn(desde, hasta) { return (await q("select * from bloqueos_en($1,$2)", [desde, hasta])).map(filaBloqueo); },
    async estadisticas(hoy) { return (await q("select panel_estadisticas($1) as e", [hoy]))[0].e; },
  };
}

const pem = (der: ArrayBuffer, tipo: string) =>
  `-----BEGIN ${tipo}-----\n${btoa(String.fromCharCode(...new Uint8Array(der))).match(/.{1,64}/g)!.join("\n")}\n-----END ${tipo}-----\n`;

/** Credenciales de una cuenta de servicio de prueba (clave RSA generada en el momento). */
export async function credencialesFalsas() {
  const par = await crypto.subtle.generateKey(
    { name: "RSASSA-PKCS1-v1_5", modulusLength: 2048, publicExponent: new Uint8Array([1, 0, 1]), hash: "SHA-256" }, true, ["sign", "verify"]);
  return {
    client_email: "turnos@proyecto-prueba.iam.gserviceaccount.com",
    private_key: pem(await crypto.subtle.exportKey("pkcs8", par.privateKey), "PRIVATE KEY"),
    publica: par.publicKey,
  };
}

/**
 * Google Calendar falso: responde como la API real (oauth2 + events list/insert/delete).
 * Verifica la firma del JWT con la clave pública: si la firma está mal, rechaza como Google.
 */
export class GoogleFalso {
  eventos = new Map<string, EventoGoogle>();
  tokens = new Set<string>();
  pedidosOauth = 0;
  caido = false;
  private n = 0;
  constructor(private publica: CryptoKey, private calendarId: string) {}

  agregar(ev: EventoGoogle) { const id = "manual" + (++this.n); this.eventos.set(id, { id, status: "confirmed", ...ev }); return id; }

  fetch = async (input: string | URL | Request, init: RequestInit = {}): Promise<Response> => {
    const url = new URL(typeof input === "string" ? input : input instanceof URL ? input.href : input.url);
    if (this.caido) return new Response("Service Unavailable", { status: 503 });
    const res = (status: number, body?: unknown) => new Response(body === undefined ? null : JSON.stringify(body), { status, headers: { "content-type": "application/json" } });

    if (url.pathname.endsWith("/token")) {
      this.pedidosOauth++;
      const form = new URLSearchParams(String(init.body));
      const [h, p, s] = (form.get("assertion") || "").split(".");
      const firma = Uint8Array.from(atob(s.replace(/-/g, "+").replace(/_/g, "/") + "==".slice(0, (4 - s.length % 4) % 4)), (c) => c.charCodeAt(0));
      const valida = await crypto.subtle.verify("RSASSA-PKCS1-v1_5", this.publica, firma, new TextEncoder().encode(h + "." + p));
      const claims = JSON.parse(atob(p.replace(/-/g, "+").replace(/_/g, "/")));
      if (!valida || form.get("grant_type") !== "urn:ietf:params:oauth:grant-type:jwt-bearer" || !String(claims.scope).includes("calendar")) return res(400, { error: "invalid_grant" });
      const token = "ya29." + crypto.randomUUID(); this.tokens.add(token);
      return res(200, { access_token: token, expires_in: 3600, token_type: "Bearer" });
    }

    const auth = new Headers(init.headers).get("authorization")?.replace("Bearer ", "");
    if (!auth || !this.tokens.has(auth)) return res(401, { error: { code: 401 } });
    const base = "/calendar/v3/calendars/" + encodeURIComponent(this.calendarId) + "/events";
    if (!url.pathname.startsWith(base)) return res(404, { error: { code: 404, message: "calendar not found" } });
    const resto = url.pathname.slice(base.length);

    if (init.method === "POST" && resto === "") {
      const id = "ev" + (++this.n); const ev = { id, status: "confirmed", ...JSON.parse(String(init.body)) };
      this.eventos.set(id, ev); return res(200, ev);
    }
    if (init.method === "DELETE") {
      const id = decodeURIComponent(resto.slice(1));
      if (!this.eventos.has(id)) return res(410, { error: { code: 410 } });
      this.eventos.delete(id); return res(204);
    }
    if ((!init.method || init.method === "GET") && resto.startsWith("/")) {
      const ev = this.eventos.get(decodeURIComponent(resto.slice(1)));
      return ev ? res(200, ev) : res(404, { error: { code: 404 } });
    }
    if (!init.method || init.method === "GET") {
      const min = Date.parse(url.searchParams.get("timeMin")!), max = Date.parse(url.searchParams.get("timeMax")!);
      const ini = (e: EventoGoogle) => Date.parse(e.start?.dateTime || e.start?.date + "T00:00:00-03:00");
      const fin = (e: EventoGoogle) => Date.parse(e.end?.dateTime || e.end?.date + "T00:00:00-03:00");
      return res(200, { items: [...this.eventos.values()].filter((e) => ini(e) < max && fin(e) > min) });
    }
    return res(400, {});
  };
}
