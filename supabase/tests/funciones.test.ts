// Pruebas de las Edge Functions con PostgreSQL local (misma migración que Supabase) y Google Calendar falso.
// Uso: deno test -A supabase/tests/funciones.test.ts   (con la base de prueba levantada, ver base.test.mjs)
import { assert, assertEquals, assertMatch } from "jsr:@std/assert@1";
import pg from "npm:pg@8.13.1";
import negocio from "../functions/_shared/negocio.json" with { type: "json" };
import { GoogleCalendar } from "../functions/_shared/google.ts";
import { crearHandlers } from "../functions/_shared/handlers.ts";
import type { Negocio } from "../functions/_shared/logica.ts";
import { diaSemana, fechaAR, instante, sumarDias } from "../functions/_shared/tiempo.ts";
import { credencialesFalsas, dbPg, GoogleFalso, PGURL } from "./apoyo.ts";

const neg = negocio as unknown as Negocio;
const CAL = "barberia@gmail.com", SITE = "https://thecutman-co.github.io";
const pool = new pg.Pool({ connectionString: PGURL, max: 30 });
const cred = await credencialesFalsas();
const google = new GoogleFalso(cred.publica, CAL);
const calendario = new GoogleCalendar({ credenciales: cred, calendarId: CAL, fetch: google.fetch });
const logs: unknown[] = [];
const avisos: { titulo: string; mensaje: string; link?: string }[] = [];
let avisosCaidos = false;
const CLAVE = "clave-de-prueba-larga-123";
const h = crearHandlers({
  neg, db: dbPg(pool), calendario, siteUrl: SITE, origenes: [SITE], log: (...a) => logs.push(a), panelClave: CLAVE,
  avisar: async (a) => { if (avisosCaidos) throw new Error("ntfy caído"); avisos.push(a); },
});
const db = dbPg(pool);

// Un martes entre 3 y 9 días adelante (abierto de 10 a 20).
let DIA = sumarDias(fechaAR(new Date()), 3);
while (diaSemana(DIA) !== 2) DIA = sumarDias(DIA, 1);
const DOMINGO = (() => { let d = DIA; while (diaSemana(d) !== 0) d = sumarDias(d, 1); return d; })();

const pedir = async (fn: (r: Request) => Promise<Response>, metodo: string, params: Record<string, unknown>, origen = SITE) => {
  const url = new URL("https://x.supabase.co/functions/v1/f");
  const init: RequestInit = { method: metodo, headers: { origin: origen, "content-type": "application/json" } };
  if (metodo === "GET") Object.entries(params).forEach(([k, v]) => url.searchParams.set(k, String(v)));
  else init.body = JSON.stringify(params);
  const r = await fn(new Request(url, init));
  return { status: r.status, headers: r.headers, body: r.status === 204 ? null : await r.json() };
};
const libres = async (sucursal = "ven", servicio = "shaver", fecha = DIA) =>
  (await pedir(h.disponibilidad, "GET", { sucursal, servicio, fecha })).body.dias[fecha] as { hora: string; barberos: string[] }[];
const reserva = (o: Record<string, unknown> = {}) => ({
  sucursal: "ven", servicio: "shaver", barbero: "javier", fecha: DIA, hora: "11:00",
  nombre: "Martín Ruiz", telefono: "11 4444 5555", nota: "", acepta: true, empresa: "", ...o,
});
let tel = 1000;
const telNuevo = () => "11" + String(++tel).padStart(8, "0");

await pool.query("truncate turnos, bloqueos");

Deno.test("Google: la cuenta de servicio firma el JWT y el token se reutiliza", async () => {
  await calendario.eventos(instante(DIA), instante(sumarDias(DIA, 1)));
  await calendario.eventos(instante(DIA), instante(sumarDias(DIA, 1)));
  assertEquals(google.pedidosOauth, 1);
});

Deno.test("disponibilidad: horarios del local, domingo cerrado, sin datos personales", async () => {
  const l = await libres();
  assertEquals(l[0].hora, "10:00"); assertEquals(l.at(-1)!.hora, "19:30");
  assertEquals(new Set(l.flatMap((x) => x.barberos)), new Set(["javier", "diego"]));
  assertEquals(await libres("ven", "shaver", DOMINGO), []);
  const r = await pedir(h.disponibilidad, "GET", { sucursal: "ven", servicio: "shaver", desde: DIA, dias: 3 });
  assertEquals(Object.keys(r.body.dias).length, 3);
  assertEquals(r.headers.get("cache-control"), "no-store");
});

Deno.test("disponibilidad: rechaza parámetros inválidos", async () => {
  assertEquals((await pedir(h.disponibilidad, "GET", { sucursal: "x", servicio: "shaver", fecha: DIA })).status, 400);
  assertEquals((await pedir(h.disponibilidad, "GET", { sucursal: "ven", servicio: "shaver", barbero: "tadeo", fecha: DIA })).status, 400);
  assertEquals((await pedir(h.disponibilidad, "GET", { sucursal: "ven", servicio: "shaver", fecha: "2020-01-01" })).status, 400);
});

Deno.test("reservar: crea el turno, el evento en Google y guarda el google_event_id", async () => {
  const r = await pedir(h.reservar, "POST", reserva({ telefono: telNuevo() }));
  assertEquals(r.status, 201);
  assertMatch(r.body.codigo, /^[A-HJ-NP-Z2-9]{6}$/);
  assertMatch(r.body.cancelarUrl, new RegExp("^" + SITE + "/cancelar/\\?t=[A-Za-z0-9_-]{43}$"));
  assertEquals(r.body.enCalendario, true);
  const ev = [...google.eventos.values()].find((e) => e.extendedProperties?.private?.codigo === r.body.codigo)!;
  assert(ev, "evento creado");
  assertEquals(ev.summary, `Javier · Corte & Barba Shaver (express) + Limpieza Facial — Martín Ruiz [${r.body.codigo}]`);
  assertEquals(Date.parse(ev.start!.dateTime!), instante(DIA, "11:00").getTime());
  const fila = (await pool.query("select google_event_id, telefono from turnos where codigo=$1", [r.body.codigo])).rows[0];
  assertEquals(fila.google_event_id, ev.id);
  assertMatch(fila.telefono, /^\d+$/);
});

Deno.test("reservar: el horario desaparece para ese barbero (el otro sigue)", async () => {
  const slot = (await libres()).find((x) => x.hora === "11:00")!;
  assertEquals(slot.barberos, ["diego"]);
  const slot1030 = (await libres()).find((x) => x.hora === "10:30")!; // 10:30-11:00 no choca (30 min)
  assertEquals(slot1030.barberos.includes("javier"), true);
});

Deno.test("reservar: 10 personas al mismo tiempo en el mismo horario → 1 lo consigue, 9 reciben el aviso", async () => {
  const rs = await Promise.all(Array.from({ length: 10 }, () => pedir(h.reservar, "POST", reserva({ barbero: "diego", hora: "15:00", telefono: telNuevo() }))));
  assertEquals(rs.filter((r) => r.status === 201).length, 1);
  const rechazadas = rs.filter((r) => r.status === 409);
  assertEquals(rechazadas.length, 9);
  assertEquals(rechazadas[0].body.mensaje, "Ese horario se acaba de ocupar. Elegí otro, por favor.");
  assertEquals([...google.eventos.values()].filter((e) => e.start?.dateTime === instante(DIA, "15:00").toISOString()).length, 1);
});

Deno.test("Google: lo bloqueado a mano desaparece de la página", async () => {
  google.agregar({ summary: "Almuerzo Javier", start: { dateTime: instante(DIA, "13:00").toISOString() }, end: { dateTime: instante(DIA, "14:00").toISOString() } });
  const l = await libres();
  assertEquals(l.find((x) => x.hora === "13:00")!.barberos, ["diego"]);
  assertEquals(l.find((x) => x.hora === "12:30")!.barberos, ["javier", "diego"]); // 12:30-13:00 no choca
  // y no se puede reservar encima del bloqueo
  const r = await pedir(h.reservar, "POST", reserva({ hora: "13:30", telefono: telNuevo() }));
  assertEquals(r.status, 409);
});

Deno.test("Google: un evento de todo el día sin nombre (Feriado) cierra el día para todos", async () => {
  const otro = sumarDias(DIA, 1);
  const id = google.agregar({ summary: "Feriado", start: { date: otro }, end: { date: sumarDias(otro, 1) } });
  assertEquals(await libres("ven", "shaver", otro), []);
  assertEquals(await libres("vila", "nino", otro), []);
  google.eventos.delete(id);
  assert((await libres("ven", "shaver", otro)).length > 0);
});

Deno.test("Google: eventos 'Disponible' (transparentes) o con 'Diego' bloquean como corresponde", async () => {
  const otro = sumarDias(DIA, 2);
  google.agregar({ summary: "Recordatorio", transparency: "transparent", start: { dateTime: instante(otro, "10:00").toISOString() }, end: { dateTime: instante(otro, "20:00").toISOString() } });
  google.agregar({ summary: "Médico Diego", start: { dateTime: instante(otro, "10:00").toISOString() }, end: { dateTime: instante(otro, "12:00").toISOString() } });
  const l = await libres("ven", "shaver", otro);
  assertEquals(l.find((x) => x.hora === "10:00")!.barberos, ["javier"]);
  assertEquals(l.find((x) => x.hora === "12:00")!.barberos, ["javier", "diego"]);
});

Deno.test("reservar: anti-spam (honeypot) rechaza sin guardar nada", async () => {
  const antes = (await pool.query("select count(*)::int n from turnos")).rows[0].n;
  const r = await pedir(h.reservar, "POST", reserva({ hora: "16:00", empresa: "Spam SA", telefono: telNuevo() }));
  assertEquals(r.status, 400); assertEquals(r.body.error, "rechazado");
  assertEquals((await pool.query("select count(*)::int n from turnos")).rows[0].n, antes);
});

Deno.test("reservar: valida los datos también en la función", async () => {
  const casos: [Record<string, unknown>, RegExp][] = [
    [{ nombre: "A" }, /nombre/], [{ nombre: "<script>" }, /nombre/],
    [{ telefono: "123" }, /WhatsApp/], [{ acepta: false }, /privacidad/], [{ acepta: "true" }, /privacidad/],
    [{ barbero: "tadeo" }, /Barbero/], [{ servicio: "x" }, /Servicio/], [{ hora: "10:15" }, /horario/],
    [{ hora: "20:00" }, /horario/], [{ fecha: DOMINGO }, /horario/], [{ fecha: "2020-01-01" }, /fecha/],
    [{ nota: "x".repeat(301) }, /comentario/],
  ];
  for (const [cambio, msg] of casos) {
    const r = await pedir(h.reservar, "POST", reserva({ ...cambio, hora: cambio.hora ?? "17:00", telefono: cambio.telefono ?? telNuevo() }));
    assertEquals(r.status, 400, JSON.stringify(cambio)); assertMatch(r.body.mensaje, msg);
  }
  const malJson = await h.reservar(new Request("https://x/f", { method: "POST", body: "{no es json", headers: { origin: SITE } }));
  assertEquals(malJson.status, 400);
});

Deno.test("reservar: máximo 3 reservas por teléfono por día", async () => {
  const t = telNuevo();
  for (const hora of ["16:00", "16:30", "17:00"]) assertEquals((await pedir(h.reservar, "POST", reserva({ barbero: "diego", hora, telefono: t }))).status, 201);
  const r = await pedir(h.reservar, "POST", reserva({ barbero: "diego", hora: "17:30", telefono: t }));
  assertEquals(r.status, 429); assertMatch(r.body.mensaje, /WhatsApp/);
});

Deno.test("cancelar: muestra el turno, cancela, borra el evento y libera el horario", async () => {
  const r = await pedir(h.reservar, "POST", reserva({ barbero: "javier", hora: "18:00", telefono: telNuevo() }));
  const token = new URL(r.body.cancelarUrl).searchParams.get("t")!;
  const ver = await pedir(h.cancelar, "GET", { t: token });
  assertEquals(ver.body.estado, "confirmado"); assertEquals(ver.body.puedeCancelar, true);
  assertEquals(ver.body.turno.codigo, r.body.codigo); assertEquals(ver.body.turno.nombre, "Martín");
  assertEquals(ver.body.turno.telefono, undefined);
  const eventosAntes = google.eventos.size;
  const c = await pedir(h.cancelar, "POST", { t: token });
  assertEquals(c.body.resultado, "cancelado");
  assertEquals(google.eventos.size, eventosAntes - 1);
  assert((await libres()).find((x) => x.hora === "18:00")!.barberos.includes("javier"));
  assertEquals((await pedir(h.cancelar, "POST", { t: token })).body.resultado, "ya_cancelado");
  assertEquals((await pedir(h.cancelar, "GET", { t: token })).body.puedeCancelar, false);
});

Deno.test("cancelar: dentro de las 2 horas previas → fuera de plazo (ofrecer WhatsApp)", async () => {
  const token = "T".repeat(43), ini = new Date(Date.now() + 90 * 60000);
  await db.reservar({ barbero: "tadeo", sucursal: "vila", servicio: "nino", inicio: ini, fin: new Date(ini.getTime() + 30 * 60000),
    nombre: "Ana Gómez", telefono: telNuevo(), nota: "", token, limitePorDia: 3 });
  assertEquals((await pedir(h.cancelar, "GET", { t: token })).body.puedeCancelar, false);
  const c = await pedir(h.cancelar, "POST", { t: token });
  assertEquals(c.body.ok, false); assertEquals(c.body.resultado, "fuera_de_plazo"); assertMatch(c.body.mensaje, /WhatsApp/);
  assertEquals((await pool.query("select estado from turnos where token_cancelacion=$1", [token])).rows[0].estado, "confirmado");
});

Deno.test("cancelar: token inválido o inexistente → no encontrado", async () => {
  assertEquals((await pedir(h.cancelar, "GET", { t: "corto" })).status, 404);
  assertEquals((await pedir(h.cancelar, "POST", { t: "Z".repeat(43) })).status, 404);
});

Deno.test("Google caído: se puede ver disponibilidad y reservar igual (la base manda)", async () => {
  google.caido = true;
  const d = await pedir(h.disponibilidad, "GET", { sucursal: "vila", servicio: "nino", fecha: DIA });
  assertEquals(d.status, 200); assertEquals(d.body.calendario, false);
  const r = await pedir(h.reservar, "POST", reserva({ sucursal: "vila", servicio: "nino", barbero: "emiliano", hora: "12:00", telefono: telNuevo() }));
  assertEquals(r.status, 201); assertEquals(r.body.enCalendario, false);
  google.caido = false;
});

Deno.test("CORS: solo el sitio de la barbería", async () => {
  const pre = await h.reservar(new Request("https://x/f", { method: "OPTIONS", headers: { origin: SITE } }));
  assertEquals(pre.status, 204); assertEquals(pre.headers.get("access-control-allow-origin"), SITE);
  const otro = await pedir(h.disponibilidad, "GET", { sucursal: "ven", servicio: "shaver", fecha: DIA }, "https://otro-sitio.com");
  assertEquals(otro.headers.get("access-control-allow-origin"), SITE);
});

Deno.test("las respuestas nunca incluyen teléfonos ni tokens de otros clientes", async () => {
  const d = JSON.stringify((await pedir(h.disponibilidad, "GET", { sucursal: "ven", servicio: "shaver", desde: DIA, dias: 7 })).body);
  assert(!/\d{8,}/.test(d.replace(/\d{4}-\d{2}-\d{2}/g, "")) && !/Martín/.test(d) && !/token/.test(d));
});

const panel = (body: Record<string, unknown>) => pedir(h.panel, "POST", { clave: CLAVE, ...body });
const estadoDe = async (codigo: string) => (await pool.query("select estado, cancelado_por from turnos where codigo=$1", [codigo])).rows[0];

Deno.test("cancelar con código + número (si el cliente perdió el link)", async () => {
  const t = telNuevo();
  const r = await pedir(h.reservar, "POST", reserva({ barbero: "diego", hora: "18:30", telefono: t }));
  const ver = await pedir(h.cancelar, "GET", { codigo: r.body.codigo.toLowerCase(), telefono: "+54 9 " + t });
  assertEquals(ver.status, 200); assertEquals(ver.body.turno.codigo, r.body.codigo); assertEquals(ver.body.puedeCancelar, true);
  assertEquals(ver.body.t, new URL(r.body.cancelarUrl).searchParams.get("t"));
  assertEquals((await pedir(h.cancelar, "GET", { codigo: r.body.codigo, telefono: "1100000000" })).status, 404);
  assertEquals((await pedir(h.cancelar, "GET", { codigo: "AB", telefono: t })).status, 400);
  assertEquals((await pedir(h.cancelar, "GET", { codigo: r.body.codigo, telefono: "123" })).status, 400);
  assertEquals((await pedir(h.cancelar, "POST", { t: ver.body.t })).body.resultado, "cancelado");
});

Deno.test("cuando el cliente cancela, le llega un aviso a la barbería; si el aviso falla, igual se cancela", async () => {
  const antes = avisos.length;
  const r = await pedir(h.reservar, "POST", reserva({ barbero: "javier", hora: "19:00", nombre: "Lucía Paz", telefono: telNuevo() }));
  const tk = new URL(r.body.cancelarUrl).searchParams.get("t")!;
  await pedir(h.cancelar, "POST", { t: tk });
  assertEquals(avisos.length, antes + 1);
  const a = avisos.at(-1)!;
  assertMatch(a.titulo, /cancelado/i); assertMatch(a.mensaje, /Lucía Paz/); assertMatch(a.mensaje, new RegExp(r.body.codigo));
  assertMatch(a.mensaje, /19:00/); assertEquals(a.link, SITE + "/panel/");
  avisosCaidos = true;
  const r2 = await pedir(h.reservar, "POST", reserva({ barbero: "javier", hora: "19:30", telefono: telNuevo() }));
  const c2 = await pedir(h.cancelar, "POST", { t: new URL(r2.body.cancelarUrl).searchParams.get("t")! });
  avisosCaidos = false;
  assertEquals(c2.body.resultado, "cancelado"); assertEquals((await estadoDe(r2.body.codigo)).cancelado_por, "cliente");
});

Deno.test("panel: sin clave o con clave equivocada no muestra nada; sin PANEL_CLAVE está apagado", async () => {
  const mal = await pedir(h.panel, "POST", { clave: "otra-clave-cualquiera", accion: "listar" });
  assertEquals(mal.status, 401); assertEquals(mal.body.turnos, undefined);
  assertEquals((await pedir(h.panel, "POST", { accion: "listar" })).status, 401);
  assertEquals((await pedir(h.panel, "GET", {})).status, 405);
  const sinPanel = crearHandlers({ neg, db, calendario: null, siteUrl: SITE, origenes: [SITE] });
  assertEquals((await pedir(sinPanel.panel, "POST", { clave: "", accion: "listar" })).status, 503);
  assertEquals((await panel({ accion: "entrar" })).body.ok, true);
});

Deno.test("panel: lista los turnos con nombre y WhatsApp, y las cancelaciones recientes", async () => {
  const t = telNuevo();
  const r = await pedir(h.reservar, "POST", reserva({ barbero: "tadeo", sucursal: "vila", servicio: "nino", hora: "10:00", nombre: "Pedro Sosa", telefono: t }));
  const l = await panel({ accion: "listar", desde: DIA, dias: 1 });
  assertEquals(l.status, 200);
  const x = l.body.turnos.find((y: { codigo: string }) => y.codigo === r.body.codigo);
  assertEquals([x.nombre, x.telefono, x.hora, x.barbero, x.sucursal, x.estado], ["Pedro Sosa", t, "10:00", "Tadeo", "Vila Terra", "confirmado"]);
  assert(l.body.cancelaciones.some((y: { canceladoPor: string }) => y.canceladoPor === "cliente"));
  assert(l.body.turnos.every((y: { fecha: string }) => y.fecha === DIA));
});

Deno.test("panel: la barbería cancela (sin plazo), se borra del Calendar, se libera el horario y no se manda aviso", async () => {
  const ini = new Date(Date.now() + 45 * 60000), token = "P".repeat(43);
  const t = await db.reservar({ barbero: "emiliano", sucursal: "vila", servicio: "nino", inicio: ini, fin: new Date(ini.getTime() + 30 * 60000),
    nombre: "Sol Díaz", telefono: telNuevo(), nota: "", token, limitePorDia: 3 });
  assertEquals((await pedir(h.cancelar, "POST", { t: token })).body.resultado, "fuera_de_plazo"); // el cliente ya no puede
  const r = await pedir(h.reservar, "POST", reserva({ barbero: "diego", hora: "14:30", telefono: telNuevo() }));
  const id = (await pool.query("select id from turnos where codigo=$1", [r.body.codigo])).rows[0].id;
  const eventos = google.eventos.size, antes = avisos.length;
  const c = await panel({ accion: "cancelar", id });
  assertEquals(c.body.resultado, "cancelado"); assert(c.body.turno.telefono.length >= 10);
  assertEquals(google.eventos.size, eventos - 1); assertEquals(avisos.length, antes);
  assertEquals((await estadoDe(r.body.codigo)).cancelado_por, "barberia");
  assert((await libres()).find((x) => x.hora === "14:30")!.barberos.includes("diego"));
  assertEquals((await panel({ accion: "cancelar", id: t.id })).body.resultado, "cancelado");
  assertEquals((await panel({ accion: "cancelar", id })).body.resultado, "ya_cancelado");
  assertEquals((await panel({ accion: "cancelar", id: "no-es-un-id" })).status, 400);
});

Deno.test("Google Calendar: si la barbería borra el evento del turno, el turno se cancela solo y el horario vuelve a aparecer", async () => {
  const r = await pedir(h.reservar, "POST", reserva({ barbero: "javier", hora: "12:30", telefono: telNuevo() }));
  assert(!(await libres()).find((x) => x.hora === "12:30")?.barberos.includes("javier"));
  const evId = (await pool.query("select google_event_id from turnos where codigo=$1", [r.body.codigo])).rows[0].google_event_id;
  google.eventos.delete(evId);
  assert((await libres()).find((x) => x.hora === "12:30")!.barberos.includes("javier"));
  assertEquals(await estadoDe(r.body.codigo), { estado: "cancelado", cancelado_por: "calendario" });
});

Deno.test("Google Calendar: si movieron el evento a otro día, el turno NO se cancela", async () => {
  const r = await pedir(h.reservar, "POST", reserva({ barbero: "diego", hora: "13:30", telefono: telNuevo() }));
  const evId = (await pool.query("select google_event_id from turnos where codigo=$1", [r.body.codigo])).rows[0].google_event_id;
  const ev = google.eventos.get(evId)!, otroDia = sumarDias(DIA, 1);
  ev.start = { dateTime: `${otroDia}T13:30:00-03:00` }; ev.end = { dateTime: `${otroDia}T14:00:00-03:00` };
  await libres();
  assertEquals((await estadoDe(r.body.codigo)).estado, "confirmado");
});

Deno.test("panel: con Google caído igual muestra los turnos", async () => {
  google.caido = true;
  const l = await panel({ accion: "listar", desde: DIA, dias: 2 });
  google.caido = false;
  assertEquals(l.status, 200); assertEquals(l.body.calendario, false); assert(l.body.turnos.length > 0);
});

const nuevoTurno = (o: Record<string, unknown> = {}) => panel({ accion: "crear", sucursal: "vila", barbero: "tadeo", servicio: "nino", fecha: DIA, hora: "17:00", nombre: "Carlos Local", telefono: "", ...o });

Deno.test("agenda: la barbería carga un turno desde el panel (sin WhatsApp) y aparece en Calendar y ocupa el horario", async () => {
  const r = await nuevoTurno();
  assertEquals(r.status, 201); assertEquals(r.body.turno.origen, "panel"); assertEquals(r.body.cancelarUrl, null);
  assertEquals(r.body.enCalendario, true);
  const ev = [...google.eventos.values()].find((e) => e.summary?.includes(r.body.codigo))!;
  assertMatch(ev.summary!, /Tadeo · .* — Carlos Local \[/);
  assert(!(await libres("vila", "nino")).find((x) => x.hora === "17:00")?.barberos.includes("tadeo"));
  const l = await panel({ accion: "listar", desde: DIA, dias: 1 });
  const x = l.body.turnos.find((y: { codigo: string }) => y.codigo === r.body.codigo);
  assertEquals([x.telefono, x.whatsapp, x.sobreturno, x.origen], ["", "", false, "panel"]);
});

Deno.test("agenda: encima de otro turno avisa con quién choca; como sobreturno queda registrado", async () => {
  const r = await nuevoTurno({ nombre: "Otro Cliente", telefono: "11 2222 3333" });
  assertEquals(r.status, 409); assertEquals(r.body.error, "superpuesto"); assertMatch(r.body.mensaje, /Tadeo ya tiene a Carlos Local a las 17:00/);
  const s = await nuevoTurno({ nombre: "Otro Cliente", telefono: "11 2222 3333", sobreturno: true });
  assertEquals(s.status, 201); assertEquals(s.body.turno.sobreturno, true); assertMatch(s.body.cancelarUrl, /cancelar\/\?t=/);
  assertMatch([...google.eventos.values()].find((e) => e.summary?.includes(s.body.codigo))!.summary!, /\(sobreturno\)/);
});

Deno.test("agenda: valida los datos del turno del panel", async () => {
  assertEquals((await nuevoTurno({ barbero: "javier" })).status, 400);       // Javier no es de Vila Terra
  assertEquals((await nuevoTurno({ servicio: "nada" })).status, 400);
  assertEquals((await nuevoTurno({ nombre: "A" })).status, 400);
  assertEquals((await nuevoTurno({ telefono: "123" })).status, 400);
  assertEquals((await nuevoTurno({ hora: "25:00" })).status, 400);
  assertEquals((await pedir(h.panel, "POST", { clave: "mal-clave-larga-xx", accion: "crear" })).status, 401);
});

Deno.test("bloqueos: sacar un horario lo oculta en la página y frena reservas; al quitarlo vuelve", async () => {
  const antes = await libres();
  const sinJavier = (xs: { hora: string; barberos: string[] }[]) => JSON.stringify(xs.map((x) => [x.hora, x.barberos.filter((y) => y !== "javier")]).filter((x) => (x[1] as string[]).length));
  const b = await panel({ accion: "bloquear", sucursal: "ven", barbero: "javier", fecha: DIA, desde: "17:00", hasta: "18:00", motivo: "Médico" });
  assertEquals(b.status, 201);
  const ev = [...google.eventos.values()].find((e) => e.extendedProperties?.private?.bloqueo_id === b.body.bloqueo.id)!;
  assertMatch(ev.summary!, /Bloqueado · Javier — Médico/);
  const l = await libres();
  const conJavier = (hora: string) => !!l.find((x) => x.hora === hora)?.barberos.includes("javier");
  assert(!conJavier("17:00") && !conJavier("17:30") && conJavier("16:30"));
  assertEquals(sinJavier(l), sinJavier(antes)); // a Diego no lo toca
  assert(l.find((x) => x.hora === "18:00")!.barberos.includes("javier"));
  assertEquals((await pedir(h.reservar, "POST", reserva({ barbero: "javier", hora: "17:00", telefono: telNuevo() }))).status, 409);
  const lista = await panel({ accion: "listar", desde: DIA, dias: 1 });
  assert(lista.body.bloqueos.some((x: { id: string; motivo: string }) => x.id === b.body.bloqueo.id && x.motivo === "Médico"));
  assert(!lista.body.eventosGoogle.some((e: { titulo: string }) => e.titulo.includes("Bloqueado")));
  assertEquals((await panel({ accion: "desbloquear", id: b.body.bloqueo.id })).body.ok, true);
  assert(![...google.eventos.values()].some((e) => e.extendedProperties?.private?.bloqueo_id === b.body.bloqueo.id));
  assert((await libres()).find((x) => x.hora === "17:00")!.barberos.includes("javier"));
  assertEquals((await panel({ accion: "desbloquear", id: b.body.bloqueo.id })).status, 404);
});

Deno.test("bloqueos: todo el día para toda la sucursal; datos inválidos", async () => {
  const b = await panel({ accion: "bloquear", sucursal: "vila", fecha: DIA, todoElDia: true, motivo: "Capacitación" });
  assertEquals(b.status, 201); assertEquals(b.body.bloqueo.todoElDia, true);
  assertEquals((await libres("vila", "nino")).length, 0);
  assert((await libres("ven", "shaver")).length > 0);
  await panel({ accion: "desbloquear", id: b.body.bloqueo.id });
  assertEquals((await panel({ accion: "bloquear", sucursal: "ven", barbero: "tadeo", fecha: DIA, desde: "10:00", hasta: "11:00" })).status, 400);
  assertEquals((await panel({ accion: "bloquear", sucursal: "ven", fecha: DIA, desde: "11:00", hasta: "10:00" })).status, 400);
});

Deno.test("agenda: los eventos cargados a mano en Google se muestran con su barbero", async () => {
  google.agregar({ summary: "Almuerzo Diego", start: { dateTime: `${DIA}T14:00:00-03:00` }, end: { dateTime: `${DIA}T15:00:00-03:00` } });
  const l = await panel({ accion: "listar", desde: DIA, dias: 1 });
  const e = l.body.eventosGoogle.find((x: { titulo: string }) => x.titulo === "Almuerzo Diego");
  assertEquals(e.barberos, ["diego"]); assertEquals(e.todoElDia, false);
});

Deno.test("números: cuenta los turnos del año sin los cancelados y los agrupa por barbero", async () => {
  const r = await panel({ accion: "estadisticas" });
  assertEquals(r.status, 200);
  const { rows } = await pool.query("select count(*)::int n from turnos where estado='confirmado' and extract(year from inicio at time zone 'America/Argentina/Buenos_Aires') = extract(year from now() at time zone 'America/Argentina/Buenos_Aires')");
  assertEquals(r.body.turnosAnio, rows[0].n);
  assertEquals(r.body.porMes.length, 12);
  assertEquals(r.body.porBarbero.reduce((a: number, x: { n: number }) => a + x.n, 0), rows[0].n);
  assert(r.body.porBarbero.every((x: { nombre: string }) => /^[A-Z]/.test(x.nombre)));
  assertMatch(r.body.hoy, /^\d{4}-\d{2}-\d{2}$/);
  assertEquals((await pedir(h.panel, "POST", { clave: "mal-clave-larga-xx", accion: "estadisticas" })).status, 401);
});

Deno.test({ name: "cerrar", fn: async () => { await pool.end(); }, sanitizeResources: false, sanitizeOps: false });
