// Prueba: varias computadoras y celulares usando el panel al mismo tiempo, mientras clientes reservan.
// Antes: PostgreSQL de prueba, `deno run -A supabase/tests/servidor-local.ts` y
// `python3 -m http.server 8765` en la carpeta del sitio. Después: node supabase/tests/varias-compus.e2e.cjs
const { chromium, devices } = require("playwright");
const SITE = "http://localhost:8765/", FUN = "http://localhost:54321", F = FUN + "/functions/v1";
let pass = 0, fail = 0;
const ok = (c, m) => { if (c) { pass++; console.log("  ✓", m); } else { fail++; console.log("  ✗", m); } };
const post = async (ruta, body) => { const r = await fetch(F + ruta, { method: "POST", headers: { "content-type": "application/json" }, body: JSON.stringify(body) }); return { status: r.status, body: await r.json() }; };
const panelApi = (b) => post("/panel", { clave: "clave-panel-de-prueba", ...b });
const google = async () => (await fetch(FUN + "/_prueba/google")).json();

const fechaAR = (d) => new Date(d.getTime() - 3 * 3600e3).toISOString().slice(0, 10);
const sumar = (f, n) => { const d = new Date(f + "T00:00:00Z"); d.setUTCDate(d.getUTCDate() + n); return d.toISOString().slice(0, 10); };
let DIA = sumar(fechaAR(new Date()), 2); while (new Date(DIA + "T00:00:00Z").getUTCDay() !== 3) DIA = sumar(DIA, 1); // un miércoles
const PX = 56;

const COMPUS = [
  ["Compu VEN", { viewport: { width: 1366, height: 820 } }],
  ["Compu Vila Terra", { viewport: { width: 1280, height: 800 } }],
  ["Notebook del dueño", { viewport: { width: 1440, height: 900 } }],
  ["Celu de Javier", devices["iPhone 13"]],
  ["Celu de Tadeo", devices["Pixel 7"]],
  ["Tablet", devices["iPad (gen 7)"]],
];

async function abrirPanel(browser, nombre, opts) {
  const ctx = await browser.newContext({ ...opts, timezoneId: "America/Argentina/Buenos_Aires", locale: "es-AR" });
  await ctx.route("**/data.js", async (r) => {
    const res = await r.fetch();
    r.fulfill({ response: res, body: (await res.text()).replace(/funcionesUrl: "[^"]*"/, `funcionesUrl: "${F}"`) });
  });
  await ctx.route("https://wa.me/**", (r) => r.fulfill({ contentType: "text/html", body: "<title>wa</title>" }));
  const p = await ctx.newPage(); p.nombre = nombre; p.errs = [];
  p.on("pageerror", (e) => p.errs.push(e.message));
  await p.goto(SITE + "panel/");
  await p.fill("#in-clave", "clave-panel-de-prueba"); await p.click("#btn-entrar"); await p.waitForSelector(".ag-col");
  await p.click(`[data-dia="${DIA}"]`);
  return p;
}
const actualizar = async (p) => { await p.click("#pn-actualizar"); await p.waitForFunction(() => !document.querySelector("#pn-actualizar").disabled); };
async function formTurno(p, { barbero, sucursal, hora, nombre, telefono = "" }) {
  await p.click("#pn-nuevo"); await p.waitForSelector("#f-turno");
  await p.selectOption('#f-turno [name="sucursal"]', sucursal); await p.selectOption('#f-turno [name="barbero"]', barbero);
  await p.fill('#f-turno [name="fecha"]', DIA); await p.fill('#f-turno [name="hora"]', hora);
  await p.fill('#f-turno [name="nombre"]', nombre); await p.fill('#f-turno [name="telefono"]', telefono);
}
const resultadoForm = (p) => p.waitForFunction(() => {
  const t = document.querySelector("#hj-titulo"); const s = document.querySelector(".hj-sobre:not([hidden])"); const e = document.querySelector(".hj-error:not([hidden])");
  return (t && /cargado/.test(t.textContent) && "cargado") || (s && "superpuesto") || (e && "error:" + e.textContent);
}).then((h) => h.jsonValue());

(async () => {
  await fetch(FUN + "/_prueba/reset", { method: "POST" });
  const b = await chromium.launch();

  console.log(`1) ${COMPUS.length} compus y celus entran al panel al mismo tiempo`);
  const t0 = Date.now();
  const ps = await Promise.all(COMPUS.map(([n, o]) => abrirPanel(b, n, o)));
  ok(true, `todos adentro en ${((Date.now() - t0) / 1000).toFixed(1)} s`);
  for (const p of ps) ok(await p.locator(".ag-col").count() === 4, `${p.nombre}: agenda con los 4 barberos`);
  const [ven, vila, duenio, celuJ, celuT, tablet] = ps;

  console.log("2) Dos compus cargan un turno para Javier a la misma hora en el mismo instante");
  await formTurno(ven, { barbero: "javier", sucursal: "ven", hora: "12:00", nombre: "Cliente Mostrador VEN" });
  await formTurno(duenio, { barbero: "javier", sucursal: "ven", hora: "12:00", nombre: "Cliente Teléfono Dueño" });
  await Promise.all([ven.click('#f-turno [type="submit"]'), duenio.click('#f-turno [type="submit"]')]);
  const res = await Promise.all([resultadoForm(ven), resultadoForm(duenio)]);
  ok(res.filter((r) => r === "cargado").length === 1 && res.filter((r) => r === "superpuesto").length === 1,
    "uno lo guarda y al otro le avisa que ya está ocupado (" + res.join(" / ") + ")");
  const perdedor = res[0] === "superpuesto" ? ven : duenio;
  ok(/Javier ya tiene a Cliente (Mostrador VEN|Teléfono Dueño) a las 12:00/.test(await perdedor.textContent(".hj-sobre")), "el aviso dice con quién choca");
  await perdedor.click("#hj-sobreturno"); await perdedor.waitForSelector("#hj-titulo >> text=Sobreturno cargado");
  ok(true, "el segundo lo puede cargar como sobreturno");
  for (const p of [ven, duenio]) await p.click(".hj [data-cerrar]");
  let lista = (await panelApi({ accion: "listar", desde: DIA, dias: 1 })).body.turnos.filter((t) => t.hora === "12:00" && t.barberoId === "javier" && t.estado === "confirmado");
  ok(lista.length === 2 && lista.filter((t) => t.sobreturno).length === 1, "en la base quedó 1 turno + 1 sobreturno, sin duplicados");
  ok((await google()).filter((e) => /Cliente (Mostrador VEN|Teléfono Dueño)/.test(e.summary)).length === 2, "los dos están en Google Calendar");

  console.log("3) Lo que carga una compu aparece en las demás");
  await Promise.all([vila, celuJ, tablet].map(actualizar));
  for (const p of [vila, celuJ, tablet]) {
    ok(await p.locator('.ag-col[data-barbero="javier"] .ag-turno', { hasText: "Cliente" }).count() === 2, `${p.nombre}: ve el turno y el sobreturno de Javier`);
  }
  ok(await vila.locator('.ag-col[data-barbero="javier"] .ag-turno.es-sobre').count() === 1, "y el sobreturno se ve marcado");

  console.log("4) Clientes reservando desde la página mientras las compus cargan turnos en el mismo horario");
  const reservas = Array.from({ length: 8 }, (_, i) => post("/reservar", {
    sucursal: "vila", servicio: "nino", barbero: "tadeo", fecha: DIA, hora: "15:00",
    nombre: "Cliente Web " + i, telefono: "11 70" + String(100000 + i), nota: "", acepta: true, empresa: "",
  }));
  await formTurno(vila, { barbero: "tadeo", sucursal: "vila", hora: "15:00", nombre: "Cliente Local Vila" });
  const [rs, rv] = await Promise.all([Promise.all(reservas), (async () => { await vila.click('#f-turno [type="submit"]'); return resultadoForm(vila); })()]);
  const ganaron = rs.filter((r) => r.status === 201).length + (rv === "cargado" ? 1 : 0);
  ok(ganaron === 1, `de 9 intentos a la misma hora (8 clientes + la compu) se guardó exactamente 1 (${rs.map((r) => r.status).join(",")} + compu: ${rv})`);
  ok(rs.every((r) => [201, 409].includes(r.status)), "a los clientes que no llegaron les dice que el horario se ocupó (sin errores)");
  await vila.click(".hj [data-cerrar]");

  console.log("5) Dos compus cancelan el mismo turno al mismo tiempo");
  const t = (await panelApi({ accion: "crear", sucursal: "ven", barbero: "diego", servicio: "shaver", fecha: DIA, hora: "16:00", nombre: "Doble Cancelación", telefono: "11 2222 4444" })).body.turno;
  await Promise.all([ven, duenio].map(actualizar));
  for (const p of [ven, duenio]) { await p.click(`[data-turno="${t.id}"]`); await p.click("#hj-cancelar"); }
  await Promise.all([ven.click("#hj-si"), duenio.click("#hj-si")]);
  const titulos = await Promise.all([ven, duenio].map((p) => p.waitForSelector("#hj-titulo >> text=/cancelado/i").then((e) => e.textContent())));
  ok(titulos.includes("Turno cancelado") && titulos.includes("Ya estaba cancelado"), "uno lo cancela y al otro le avisa que ya estaba cancelado (" + titulos.join(" / ") + ")");
  ok(!(await google()).some((e) => e.summary.includes("Doble Cancelación")), "se borró de Google Calendar una sola vez, sin errores");
  for (const p of [ven, duenio]) await p.click(".hj [data-cerrar]");

  console.log("6) Una compu bloquea un horario, otra lo ve y lo quita, y la primera también intenta quitarlo");
  const bl = (await panelApi({ accion: "bloquear", sucursal: "ven", barbero: "diego", fecha: DIA, desde: "18:00", hasta: "19:00", motivo: "Trámite" })).body.bloqueo;
  await Promise.all([ven, vila, duenio].map(actualizar));
  ok(await vila.locator('.ag-col[data-barbero="diego"] .ag-bloqueo').count() === 1, "Compu Vila Terra ve el bloqueo de Diego");
  for (const p of [vila, duenio]) await p.click(`[data-bloqueo="${bl.id}"]`);
  await vila.click("#hj-quitar"); await vila.waitForSelector("text=vuelve a estar disponible");
  await duenio.click("#hj-quitar"); await duenio.waitForSelector("text=ya lo había quitado otra persona");
  ok(true, "el segundo recibe un aviso claro, sin error");
  await ven.waitForTimeout(600); await actualizar(ven);
  ok(await ven.locator(".ag-bloqueo").count() === 0, "Compu VEN ya no lo ve");

  console.log("7) Carga: todas las compus actualizando a la vez + 40 clientes mirando horarios");
  const t1 = Date.now();
  const golpe = await Promise.all([
    ...Array.from({ length: 30 }, () => panelApi({ accion: "listar", dias: 14 }).then((r) => r.status)),
    ...Array.from({ length: 40 }, (_, i) => fetch(`${F}/disponibilidad?sucursal=${i % 2 ? "ven" : "vila"}&servicio=shaver&dias=14`).then((r) => r.status)),
    ...ps.map((p) => actualizar(p).then(() => 200)),
  ]);
  ok(golpe.every((s) => s === 200), `${golpe.length} pedidos al mismo tiempo, todos bien, en ${((Date.now() - t1) / 1000).toFixed(1)} s`);

  console.log("8) Se actualizan solas: una compu carga un turno y las demás lo ven sin tocar nada");
  await panelApi({ accion: "crear", sucursal: "vila", barbero: "emiliano", servicio: "nino", fecha: DIA, hora: "11:00", nombre: "Aparece Solo" });
  await tablet.waitForSelector('.ag-turno:has-text("Aparece Solo")', { timeout: 40000 });
  ok(true, "la tablet lo muestra sola en menos de 40 segundos (se actualiza cada 30)");

  for (const p of ps) ok(!p.errs.length, `${p.nombre}: sin errores de JavaScript` + (p.errs.length ? ": " + p.errs.join(" | ") : ""));
  await b.close();
  console.log(`\n${pass} OK, ${fail} fallas`); process.exit(fail ? 1 : 0);
})().catch((e) => { console.error(e); process.exit(1); });
