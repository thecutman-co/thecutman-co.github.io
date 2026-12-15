// Prueba de punta a punta: la página real en un navegador contra el sistema de turnos local.
// Antes: levantar PostgreSQL de prueba, `deno run -A supabase/tests/servidor-local.ts` y
// `python3 -m http.server 8765` en la carpeta del sitio. Después: node supabase/tests/pagina.e2e.cjs
const { chromium, devices } = require("playwright");
const SITE = "http://localhost:8765/", FUN = "http://localhost:54321";
const NUM = "5491162258491";
let pass = 0, fail = 0;
const ok = (c, m) => { if (c) { pass++; console.log("  ✓", m); } else { fail++; console.log("  ✗", m); } };
const api = async (ruta, body) => (await fetch(FUN + ruta, body ? { method: "POST", headers: { "content-type": "application/json" }, body: JSON.stringify(body) } : {})).json();

// Fecha de Argentina (YYYY-MM-DD) y un martes entre 2 y 8 días adelante (abierto de 10 a 20).
const fechaAR = (d) => new Date(d.getTime() - 3 * 3600e3).toISOString().slice(0, 10);
const sumar = (f, n) => { const d = new Date(f + "T00:00:00Z"); d.setUTCDate(d.getUTCDate() + n); return d.toISOString().slice(0, 10); };
let DIA = sumar(fechaAR(new Date()), 2); while (new Date(DIA + "T00:00:00Z").getUTCDay() !== 2) DIA = sumar(DIA, 1);

async function pagina(browser) {
  const ctx = await browser.newContext({ ...devices["iPhone 13"], timezoneId: "America/Argentina/Buenos_Aires" });
  // La página usa el sistema local en vez de Supabase (solo para la prueba)
  await ctx.route("**/data.js", async (r) => {
    const res = await r.fetch();
    r.fulfill({ response: res, body: (await res.text()).replace(/funcionesUrl: "[^"]*"/, `funcionesUrl: "${FUN}/functions/v1"`) });
  });
  await ctx.route("https://wa.me/**", (r) => r.fulfill({ contentType: "text/html", body: "<title>wa</title>" }));
  const p = await ctx.newPage(); p.errs = []; p.on("pageerror", (e) => p.errs.push(e.message));
  return p;
}
async function hastaDatos(p, { suc = "ven", srv = "shaver", hora = "11:00", pro = "javier" } = {}) {
  await p.goto(SITE); await p.locator(`[data-book-branch="${suc}"]`).click(); await p.waitForTimeout(300);
  await p.click(`[data-val="${srv}"]`); await p.click("#bk-next");
  await p.waitForSelector(".day");
  await p.click(`[data-day="${DIA}"]`); await p.click(`[data-hora="${hora}"]`); await p.click("#bk-next");
  await p.click(`[data-val="${pro}"]`); await p.click("#bk-next");
}
const completar = async (p, nombre = "Martín Ruiz", tel = "11 4444 5555") => {
  await p.fill("#in-nombre", nombre); await p.fill("#in-tel", tel); await p.check("#in-acepta");
};
const slotDe = async (p, hora) => {
  await p.goto(SITE); await p.locator('[data-book-branch="ven"]').click(); await p.waitForTimeout(300);
  await p.click('[data-val="shaver"]'); await p.click("#bk-next"); await p.waitForSelector(".day");
  await p.click(`[data-day="${DIA}"]`);
  return p.$eval(`[data-hora="${hora}"]`, (b) => !b.disabled);
};
const barberosLibres = async (p, hora) => {
  if (!(await slotDe(p, hora))) return [];
  await p.click(`[data-hora="${hora}"]`); await p.click("#bk-next");
  return p.$$eval(".opt[data-val]:not([disabled])", (e) => e.map((x) => x.dataset.val).filter((v) => v !== "any"));
};

(async () => {
  await api("/_prueba/reset", {});
  const b = await chromium.launch();
  let reservaInfo;

  console.log("Formulario: consentimiento y anti-spam");
  {
    const p = await pagina(b); await hastaDatos(p, { hora: "10:00" });
    const hp = await p.$eval("#in-empresa", (e) => ({ x: e.getBoundingClientRect().right, tab: e.tabIndex, oculto: e.closest("[aria-hidden=true]") !== null }));
    ok(hp.x < 0 && hp.tab === -1 && hp.oculto, "hay un campo trampa fuera de la pantalla, sin teclado ni lector de pantalla (honeypot)");
    ok(!(await p.isChecked("#in-acepta")), "el checkbox de privacidad empieza sin tildar");
    ok(await p.$eval("#f-acepta a", (a) => a.getAttribute("href")) === "privacidad/", "tiene link a la política de privacidad");
    await p.fill("#in-nombre", "Martín Ruiz"); await p.fill("#in-tel", "11 4444 5555"); await p.click("#bk-next");
    ok((await p.textContent("#bk-summary")).includes("Tenés que aceptar la política de privacidad.") && await p.evaluate(() => document.activeElement.id) === "in-acepta", "sin tildar: no reserva, avisa y lleva el cursor al checkbox");
    ok((await api("/_prueba/google")).length === 0, "no se creó nada");
    await p.context().close();
  }

  console.log("1) Reservar: el horario desaparece y aparece en Google Calendar");
  {
    const p = await pagina(b); await hastaDatos(p, { hora: "11:00", pro: "javier" }); await completar(p);
    await p.click("#bk-next"); await p.waitForSelector(".code-box");
    const codigo = await p.textContent("#codigo-turno");
    const link = await p.getAttribute("#link-cancelar", "href");
    ok(/^[A-HJ-NP-Z2-9]{6}$/.test(codigo), "muestra el código de turno: " + codigo);
    ok(/^http:\/\/localhost:8765\/cancelar\/\?t=[A-Za-z0-9_-]{43}$/.test(link), "muestra el link para cancelar con token largo y aleatorio");
    const ev = (await api("/_prueba/google")).find((e) => e.summary.includes(codigo));
    ok(ev && ev.summary.includes("Javier") && ev.summary.includes("Martín Ruiz"), "se creó el evento en Google Calendar: " + (ev && ev.summary));
    reservaInfo = { codigo, link, waTurno: await p.getAttribute("#wa-turno", "href"), waCancelar: await p.getAttribute("#wa-cancelar", "href") };
    ok(!p.errs.length, "sin errores de JavaScript");
    const p2 = await pagina(b);
    ok(JSON.stringify(await barberosLibres(p2, "11:00")) === '["diego"]', "a las 11:00 Javier ya no aparece para nadie (Diego sí)");
    await p.context().close(); await p2.context().close();
  }

  console.log("2) Dos pestañas reservando el mismo horario al mismo tiempo");
  {
    const [a, c] = [await pagina(b), await pagina(b)];
    await hastaDatos(a, { hora: "15:00", pro: "diego" }); await hastaDatos(c, { hora: "15:00", pro: "diego" });
    await completar(a, "Cliente Uno", "11 1111 1111"); await completar(c, "Cliente Dos", "11 2222 2222");
    await Promise.all([a.click("#bk-next"), c.click("#bk-next")]);
    await Promise.all([a.waitForSelector(".code-box, .alert"), c.waitForSelector(".code-box, .alert")]);
    const res = await Promise.all([a, c].map(async (p) => (await p.locator(".code-box").count()) ? "ok" : (await p.textContent(".alert"))));
    ok(res.filter((r) => r === "ok").length === 1, "una sola pestaña consiguió el turno");
    const perdedora = res.find((r) => r !== "ok") || "";
    ok(perdedora.includes("Ese horario se acaba de ocupar"), "la otra ve: " + perdedora);
    const pp = res[0] === "ok" ? c : a;
    ok((await pp.textContent("#bk-title")) === "Elegí día y horario", "y vuelve a elegir horario con los horarios recargados");
    ok((await api("/_prueba/google")).filter((e) => e.summary.startsWith("Diego") && e.start.dateTime.includes("T18:00:00")).length === 1, "en el calendario quedó un solo turno de Diego a las 15:00");
    await a.context().close(); await c.context().close();
  }

  console.log("3) Bloquear a mano en Google Calendar: desaparece de la página");
  {
    const p = await pagina(b);
    ok(JSON.stringify(await barberosLibres(p, "13:00")) === '["javier","diego"]', "antes: Javier y Diego libres a las 13:00");
    await api("/_prueba/google", { summary: "Almuerzo Javier", start: { dateTime: `${DIA}T13:00:00-03:00` }, end: { dateTime: `${DIA}T14:00:00-03:00` } });
    ok(JSON.stringify(await barberosLibres(p, "13:00")) === '["diego"]', "después de 'Almuerzo Javier': solo Diego");
    await api("/_prueba/google", { summary: "Cerrado por evento", start: { dateTime: `${DIA}T17:00:00-03:00` }, end: { dateTime: `${DIA}T18:00:00-03:00` } });
    ok(!(await slotDe(p, "17:00")), "con 'Cerrado por evento' (sin nombre) el horario desaparece para todos");
    await p.context().close();
  }

  console.log("4) Cancelar con el link: el horario vuelve y el evento se borra");
  {
    const p = await pagina(b);
    await p.goto(reservaInfo.link.replace("http://localhost:8765/", SITE));
    await p.waitForSelector("#btn-cancelar");
    ok((await p.textContent(".ticket")).includes(reservaInfo.codigo), "la página muestra el turno con su código");
    await p.click("#btn-cancelar");
    ok((await p.textContent("#acciones")).includes("¿Seguro que querés cancelar"), "pide confirmación");
    await p.click("#btn-confirmar"); await p.waitForSelector("h1:has-text('Turno cancelado')");
    ok(!(await api("/_prueba/google")).some((e) => e.summary.includes(reservaInfo.codigo)), "el evento se borró de Google Calendar");
    const p2 = await pagina(b);
    ok((await barberosLibres(p2, "11:00")).includes("javier"), "Javier vuelve a estar disponible a las 11:00");
    await p.reload(); await p.waitForSelector("h1");
    ok((await p.textContent("h1")) === "Este turno ya está cancelado", "si vuelve a abrir el link: 'ya está cancelado'");
    await p.context().close(); await p2.context().close();
  }

  console.log("5) Cancelar después del plazo: ofrece WhatsApp");
  {
    const token = "P".repeat(43), ini = new Date(Date.now() + 60 * 60000);
    await api("/_prueba/turno", { barbero: "tadeo", sucursal: "vila", servicio: "nino", inicio: ini.toISOString(), fin: new Date(ini.getTime() + 30 * 60000).toISOString(), nombre: "Ana Gómez", telefono: "1133334444", nota: "", token });
    const p = await pagina(b); await p.goto(SITE + "cancelar/?t=" + token); await p.waitForSelector("h1:has-text('Ya no se puede cancelar online')");
    const href = await p.getAttribute("#wa-cancelar", "href"), u = new URL(href);
    ok(u.origin + u.pathname === "https://wa.me/" + NUM && /^Hola, quiero cancelar mi turno [A-Z2-9]{6} del [A-ZÁÉÍÓÚ][a-záéíóú]+ \d{2}\/\d{2} a las \d{2}:\d{2}$/.test(u.searchParams.get("text")), "botón 'Cancelar por WhatsApp': " + u.searchParams.get("text"));
    ok(!(await p.locator("#btn-cancelar").count()), "no ofrece cancelar online");
    await p.goto(SITE + "cancelar/?t=corto"); await p.waitForSelector(".alert");
    ok((await p.textContent(".alert")).includes("no es válido"), "link roto o incompleto: avisa y ofrece WhatsApp");
    await p.context().close();
  }

  console.log("6) Botones de WhatsApp (en celular)");
  {
    const u = new URL(reservaInfo.waTurno), msg = u.searchParams.get("text");
    ok(u.origin + u.pathname === "https://wa.me/" + NUM, "'Recibir mi turno por WhatsApp' va al número de la barbería");
    ok(new RegExp("^Hola! Reservé un turno: Corte & Barba Shaver \\(express\\) \\+ Limpieza Facial el [A-ZÁÉÍÓÚ][a-záéíóú]+ \\d{2}/\\d{2} a las 11:00\\. Código " + reservaInfo.codigo + "\\. Link para cancelar: http://localhost:8765/cancelar/\\?t=[A-Za-z0-9_-]{43}$").test(msg), "mensaje: " + msg);
    ok(!/%20%20|\s{2}/.test(reservaInfo.waTurno) && reservaInfo.waTurno.includes("%26") && ![...msg].some((c) => c.codePointAt(0) > 0xffff), "texto codificado con encodeURIComponent (el & del servicio no corta el mensaje) y sin emojis");
    const c = new URL(reservaInfo.waCancelar).searchParams.get("text");
    ok(new RegExp("^Hola, quiero cancelar mi turno " + reservaInfo.codigo + " del [A-ZÁÉÍÓÚ][a-záéíóú]+ \\d{2}/\\d{2} a las 11:00$").test(c), "'Cancelar por WhatsApp' (confirmación): " + c);
    const p = await pagina(b); await hastaDatos(p, { hora: "16:30", pro: "javier" }); await completar(p, "Lucía Pérez", "11 5555 6666");
    await p.click("#bk-next"); await p.waitForSelector("#wa-turno");
    const [wa] = await Promise.all([p.context().waitForEvent("page"), p.click("#wa-turno")]);
    ok(wa.url().startsWith("https://wa.me/" + NUM + "?text=Hola!%20Reserv"), "al tocarlo se abre WhatsApp con el mensaje");
    await p.context().close();
  }

  console.log("Anti-spam: máximo 3 reservas por teléfono por día");
  {
    const t = "11 7777 8888";
    for (const hora of ["10:00", "10:30", "12:00"]) { const p = await pagina(b); await hastaDatos(p, { hora, pro: "diego" }); await completar(p, "Repetido", t); await p.click("#bk-next"); await p.waitForSelector(".code-box"); await p.context().close(); }
    const p = await pagina(b); await hastaDatos(p, { hora: "12:30", pro: "diego" }); await completar(p, "Repetido", t); await p.click("#bk-next"); await p.waitForSelector(".alert");
    ok((await p.textContent(".alert")).includes("Ya hiciste 3 reservas hoy"), "la 4ª reserva del mismo teléfono se rechaza con un mensaje claro");
    await p.context().close();
  }

  const reservarUI = async (hora, pro, nombre, tel) => {
    const p = await pagina(b); await hastaDatos(p, { hora, pro }); await completar(p, nombre, tel);
    await p.click("#bk-next"); await p.waitForSelector(".code-box");
    const codigo = await p.textContent("#codigo-turno"); await p.context().close(); return codigo;
  };

  console.log("7) El cliente cancela desde la página con código + número (sin el link) y le llega el aviso a la barbería");
  {
    const codigo = await reservarUI("14:00", "javier", "Lucía Paz", "11 5555 1212");
    const p = await pagina(b); await p.goto(SITE);
    ok(await p.locator('footer a[data-cancelar]').count() === 1 && await p.locator('.cta-sub a[data-cancelar]').count() === 1, "la página tiene 'Cancelar un turno' (abajo de todo y al final)");
    await p.click("footer a[data-cancelar]"); await p.waitForSelector("#in-codigo");
    ok(p.url().endsWith("/cancelar/"), "lleva a la página de cancelar");
    await p.fill("#in-codigo", codigo); await p.fill("#in-tel", "11 5555 0000"); await p.click("#btn-buscar");
    await p.waitForSelector("#buscar-error");
    ok((await p.textContent("#buscar-error")).includes("No encontramos"), "con otro número no muestra el turno");
    await p.fill("#in-codigo", codigo.toLowerCase()); await p.fill("#in-tel", "+54 9 11 5555-1212"); await p.click("#btn-buscar");
    await p.waitForSelector("#btn-cancelar");
    ok((await p.textContent(".ticket")).includes(codigo) && (await p.textContent("main")).includes("Lucía"), "con código + número muestra el turno");
    ok(/\?t=[A-Za-z0-9_-]{43}$/.test(p.url()), "la dirección pasa a ser el link del turno");
    await p.click("#btn-cancelar"); await p.click("#btn-confirmar"); await p.waitForSelector("text=Turno cancelado");
    ok(true, "se canceló");
    const av = (await api("/_prueba/avisos")).at(-1);
    ok(av && av.mensaje.includes("Lucía Paz") && av.mensaje.includes(codigo) && av.mensaje.includes("14:00"), "le llegó el aviso a la barbería: " + (av && av.mensaje));
    ok(JSON.stringify(await barberosLibres(p, "14:00")).includes("javier"), "el horario de las 14:00 volvió a estar libre");
    ok(!p.errs.length, "sin errores de JavaScript");
    await p.context().close();
  }

  console.log("8) Panel de la barbería: entrar, ver turnos, cancelar y avisar al cliente");
  {
    await reservarUI("15:00", "javier", "Pedro Sosa", "11 6666 3434");
    const p = await pagina(b); await p.goto(SITE + "panel/"); await p.waitForSelector("#in-clave");
    await p.fill("#in-clave", "cualquier-cosa"); await p.click("#btn-entrar"); await p.waitForSelector("#login-error");
    ok((await p.textContent("#login-error")).includes("clave"), "con clave equivocada no entra");
    await p.fill("#in-clave", "clave-panel-de-prueba"); await p.click("#btn-entrar"); await p.waitForSelector(".pn-dias");
    ok(true, "con la clave correcta entra");
    ok(await p.locator(".ag-col").count() === 4, "entra en la vista Agenda, con una columna por barbero");
    await p.click('[data-vista="lista"]');
    ok((await p.textContent(".pn-avisos")).includes("Lucía Paz") && (await p.textContent(".pn-avisos")).includes("Canceló el cliente"), "arriba muestra la cancelación que hizo el cliente");
    await p.click(`[data-dia="${DIA}"]`);
    const card = p.locator(".pn-turno", { hasText: "Pedro Sosa" });
    ok(await card.count() === 1, "el turno de Pedro aparece en el día");
    ok((await card.locator("a", { hasText: "WhatsApp" }).getAttribute("href")) === "https://wa.me/5491166663434", "botón WhatsApp al número del cliente (con +54 9)");
    ok(await p.locator(".pn-turno.es-cancelado", { hasText: "Lucía Paz" }).count() === 1, "el turno cancelado figura tachado");
    const avisosAntes = (await api("/_prueba/avisos")).length;
    await card.locator(".pn-cancelar").click(); await card.locator(".pn-si").click();
    await p.waitForSelector(".pn-turno.es-cancelado >> text=Pedro Sosa");
    const avisar = await p.locator(".pn-turno", { hasText: "Pedro Sosa" }).locator("a", { hasText: "Avisarle por WhatsApp" }).getAttribute("href");
    const msg = new URL(avisar).searchParams.get("text");
    ok(avisar.startsWith("https://wa.me/5491166663434?text=") && /^Hola Pedro, te escribimos de The Cutman Co\. Tuvimos que cancelar tu turno del .+ a las 15:00 hs\./.test(msg), "ofrece avisarle por WhatsApp: " + msg);
    ok((await api("/_prueba/avisos")).length === avisosAntes, "cuando cancela la barbería no se manda aviso a la barbería");
    ok(!(await api("/_prueba/google")).some((e) => e.summary.includes("Pedro Sosa")), "se borró del Google Calendar");
    await p.reload(); await p.waitForSelector(".pn-dias");
    ok(true, "al volver a abrir el panel sigue adentro (recordado en el celular)");
    await p.click("#pn-salir"); await p.waitForSelector("#in-clave");
    ok(true, "Salir pide la clave de nuevo");
    ok(!p.errs.length, "sin errores de JavaScript");
    const p2 = await pagina(b);
    ok(JSON.stringify(await barberosLibres(p2, "15:00")).includes("javier"), "el horario de las 15:00 quedó libre en la página");
    await p.context().close(); await p2.context().close();
  }

  console.log("9) La barbería borra el evento en Google Calendar: el turno se cancela solo");
  {
    const codigo = await reservarUI("16:00", "diego", "Juan Paz", "11 2121 3434");
    const p = await pagina(b);
    ok(!JSON.stringify(await barberosLibres(p, "16:00")).includes("diego"), "a las 16:00 Diego está ocupado");
    const ev = (await api("/_prueba/google")).find((e) => e.summary.includes(codigo));
    await fetch(FUN + "/_prueba/google?id=" + encodeURIComponent(ev.id), { method: "DELETE" });
    ok(JSON.stringify(await barberosLibres(p, "16:00")).includes("diego"), "después de borrar el evento, las 16:00 de Diego vuelven a estar libres");
    await p.goto(SITE + "panel/"); await p.fill("#in-clave", "clave-panel-de-prueba"); await p.click("#btn-entrar"); await p.waitForSelector(".pn-dias");
    await p.click('[data-vista="lista"]'); await p.click(`[data-dia="${DIA}"]`);
    ok((await p.locator(".pn-turno", { hasText: "Juan Paz" }).textContent()).includes("Borrado del Google Calendar"), "en el panel figura como borrado del Google Calendar");
    await p.context().close();
  }

  console.log("10) Agenda del panel: cargar turno, sobreturno, bloquear y quitar bloqueo");
  {
    const p = await pagina(b); await p.goto(SITE + "panel/");
    await p.fill("#in-clave", "clave-panel-de-prueba"); await p.click("#btn-entrar"); await p.waitForSelector(".ag-col");
    await p.click(`[data-dia="${DIA}"]`); await p.click('[data-suc="ven"]');
    ok(await p.locator(".ag-col").count() === 2 && (await p.textContent(".ag-grid")).includes("Javier"), "con VEN elegida muestra solo a Javier y Diego");
    const col = p.locator('.ag-col[data-barbero="javier"]');
    const desde = +(await col.getAttribute("data-desde"));
    await p.evaluate(() => { document.querySelector(".ag").scrollTop = 99999; });
    await col.click({ position: { x: 8, y: ((18 * 60 + 30 - desde) / 30) * 56 + 6 } });
    await p.waitForSelector("#f-turno");
    ok(await p.inputValue('[name="hora"]') === "18:30" && await p.inputValue('[name="barbero"]') === "javier" && await p.inputValue('[name="fecha"]') === DIA,
      "tocar un horario libre abre el formulario con barbero, día y hora puestos");
    await p.fill('[name="nombre"]', "Ramiro Mostrador"); await p.click('#f-turno [type="submit"]');
    await p.waitForSelector("#hj-titulo >> text=Turno cargado");
    ok((await p.textContent(".hj")).includes("solo la barbería lo puede cancelar"), "turno sin WhatsApp: avisa que solo la barbería lo cancela");
    await p.click(".hj [data-cerrar]");
    ok(await col.locator(".ag-turno", { hasText: "Ramiro Mostrador" }).count() === 1, "el turno aparece en la columna de Javier");
    ok((await api("/_prueba/google")).some((e) => e.summary.includes("Ramiro Mostrador")), "y en Google Calendar");
    const p2 = await pagina(b);
    ok(!JSON.stringify(await barberosLibres(p2, "18:30")).includes("javier"), "la página ya no ofrece a Javier a las 18:30");

    await p.click("#pn-nuevo"); await p.waitForSelector("#f-turno");
    await p.selectOption('#f-turno [name="sucursal"]', "ven"); await p.selectOption('#f-turno [name="barbero"]', "javier");
    await p.fill('[name="fecha"]', DIA); await p.fill('[name="hora"]', "18:30");
    await p.fill('[name="nombre"]', "Ezequiel Extra"); await p.fill('[name="telefono"]', "11 5555 7777"); await p.click('#f-turno [type="submit"]');
    await p.waitForSelector(".hj-sobre:not([hidden])");
    ok((await p.textContent(".hj-sobre")).includes("Javier ya tiene a Ramiro Mostrador a las 18:30"), "si el horario está ocupado avisa con quién choca");
    await p.click("#hj-sobreturno"); await p.waitForSelector("#hj-titulo >> text=Sobreturno cargado");
    const conf = new URL(await p.locator(".hj a", { hasText: "Mandarle la confirmación" }).getAttribute("href"));
    ok(conf.pathname === "/5491155557777" && /Código: \w+\..*cancelar\/\?t=/.test(conf.searchParams.get("text")), "ofrece mandarle la confirmación por WhatsApp con su link para cancelar");
    await p.click(".hj [data-cerrar]");
    ok(await col.locator(".ag-turno.es-sobre", { hasText: "Ezequiel Extra" }).count() === 1, "el sobreturno se ve al lado, marcado como sobreturno");
    ok((await api("/_prueba/google")).some((e) => e.summary.includes("Ezequiel Extra (sobreturno)")), "en Google Calendar figura como sobreturno");

    await p.click("#pn-bloquear"); await p.waitForSelector("#f-bloqueo");
    await p.selectOption('#f-bloqueo [name="sucursal"]', "ven"); await p.selectOption('#f-bloqueo [name="barbero"]', "diego");
    await p.fill('#f-bloqueo [name="fecha"]', DIA); await p.fill('[name="desde"]', "19:00"); await p.fill('[name="hasta"]', "20:00"); await p.fill('[name="motivo"]', "Trámite");
    await p.click('#f-bloqueo [type="submit"]'); await p.waitForSelector('.ag-col[data-barbero="diego"] .ag-bloqueo');
    ok((await p.textContent('.ag-col[data-barbero="diego"] .ag-bloqueo')).includes("Trámite"), "el bloqueo se ve en la columna de Diego");
    ok(!JSON.stringify(await barberosLibres(p2, "19:00")).includes("diego"), "la página deja de ofrecer a Diego a las 19:00");
    ok(JSON.stringify(await barberosLibres(p2, "19:00")).includes("javier"), "a Javier no lo toca");
    await p.click('.ag-col[data-barbero="diego"] .ag-bloqueo'); await p.click("#hj-quitar");
    await p.waitForSelector("text=vuelve a estar disponible");
    ok(await p.locator(".ag-bloqueo").count() === 0, "al quitar el bloqueo desaparece de la agenda");
    ok(JSON.stringify(await barberosLibres(p2, "19:00")).includes("diego"), "y la página vuelve a ofrecer a Diego a las 19:00");

    await col.locator(".ag-turno", { hasText: "Ramiro Mostrador" }).click(); await p.click("#hj-cancelar"); await p.click("#hj-si");
    await p.waitForSelector("#hj-titulo >> text=Turno cancelado");
    ok(await p.locator(".hj a", { hasText: "WhatsApp" }).count() === 0, "al cancelar un turno sin WhatsApp no ofrece mensaje");
    await p.click(".hj [data-cerrar]");
    ok(await col.locator(".ag-turno", { hasText: "Ramiro Mostrador" }).count() === 0, "el turno cancelado sale de la agenda");
    await p.click('[data-vista="lista"]');
    ok((await p.locator(".pn-turno", { hasText: "Ezequiel Extra" }).textContent()).includes("Sobreturno"), "en la Lista también figura el sobreturno");
    await p.click('[data-vista="numeros"]'); await p.waitForSelector(".nm-grande");
    const total = +(await p.textContent(".nm-grande")).replace(/\./g, "");
    ok(total >= 1 && (await p.textContent(".nm")).includes("Por barbero") && (await p.textContent(".nm")).includes("Javier"), "Números muestra el total del año (" + total + ") y por barbero");
    await p.click('[data-vista="agenda"]'); await p.click('[data-suc="todas"]');
    ok(await p.locator(".ag-col").count() === 4, "con Todas la agenda muestra a los 4 barberos");
    ok(!p.errs.length, "sin errores de JavaScript" + (p.errs.length ? ": " + p.errs.join(" | ") : ""));
    await p.context().close(); await p2.context().close();
  }

  await b.close();
  console.log(`\n${pass} OK, ${fail} fallas`); process.exit(fail ? 1 : 0);
})();
