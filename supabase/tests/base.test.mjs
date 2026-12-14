// Pruebas de la base de datos (PostgreSQL local con la migración aplicada).
// Uso: PGURL=postgres://postgres@localhost:54329/turnos_test deno run -A supabase/tests/base.test.mjs
// Correr con Deno: deno run -A supabase/tests/base.test.mjs
import pg from "npm:pg@8.13.1";
import assert from "node:assert/strict";
import { randomBytes } from "node:crypto";

const URL = process.env.PGURL || "postgres://postgres@localhost:54329/turnos_test";
const nuevo = () => new pg.Client({ connectionString: URL });
const db = nuevo(); await db.connect();
const token = () => randomBytes(32).toString("base64url");
let ok = 0;
const t = async (nombre, fn) => { await fn(); ok++; console.log("✓", nombre); };
const reservar = (c, o) => c.query(
  "select * from reservar_turno($1,$2,$3,$4,$5,$6,$7,$8,$9)",
  [o.barbero || "javier", "ven", "shaver", o.inicio, o.fin, o.nombre || "Cliente Prueba", o.tel || "1144445555", o.nota || "", o.token || token()]);
const errorCode = async (p) => { try { await p; return null; } catch (e) { return e.code + ":" + e.message; } };

await db.query("truncate turnos, bloqueos");
const dia = new Date(Date.now() + 3 * 864e5).toISOString().slice(0, 10);
const h = (hh, mm = 0) => `${dia}T${String(hh).padStart(2, "0")}:${String(mm).padStart(2, "0")}:00-03:00`;

await t("reservar devuelve id y código de 6 caracteres sin letras confusas", async () => {
  const r = (await reservar(db, { inicio: h(10), fin: h(10, 30) })).rows[0];
  assert.match(r.codigo, /^[A-HJ-NP-Z2-9]{6}$/);
});
await t("mismo barbero, horario superpuesto → rechazado por la base (23P01)", async () => {
  const e = await errorCode(reservar(db, { inicio: h(10, 15), fin: h(10, 45), tel: "1100000001" }));
  assert.match(e, /^23P01/);
});
await t("otro barbero a la misma hora → OK", async () => {
  await reservar(db, { barbero: "diego", inicio: h(10), fin: h(10, 30), tel: "1100000002" });
});
await t("turno que empieza justo cuando termina otro → OK", async () => {
  await reservar(db, { inicio: h(10, 30), fin: h(11), tel: "1100000003" });
});
await t("20 personas reservando el MISMO horario al mismo tiempo → solo 1 lo consigue", async () => {
  const clientes = await Promise.all(Array.from({ length: 20 }, async () => { const c = nuevo(); await c.connect(); return c; }));
  const res = await Promise.allSettled(clientes.map((c, i) => reservar(c, { barbero: "tadeo", inicio: h(15), fin: h(15, 45), tel: "11555500" + String(i).padStart(2, "0") })));
  await Promise.all(clientes.map((c) => c.end()));
  assert.equal(res.filter((r) => r.status === "fulfilled").length, 1);
  assert.ok(res.filter((r) => r.status === "rejected").every((r) => r.reason.code === "23P01"), res.filter((r) => r.status === "rejected").map((r) => r.reason.code + " " + r.reason.message).join("; "));
  assert.equal((await db.query("select count(*)::int n from turnos where barbero='tadeo' and estado='confirmado'")).rows[0].n, 1);
});
await t("cancelar libera el horario y se puede volver a reservar", async () => {
  const tk = token();
  await reservar(db, { barbero: "emiliano", inicio: h(12), fin: h(12, 30), tel: "1100000004", token: tk });
  const c = (await db.query("select * from cancelar_turno($1, 120)", [tk])).rows[0];
  assert.equal(c.resultado, "cancelado");
  assert.equal((await db.query("select * from cancelar_turno($1, 120)", [tk])).rows[0].resultado, "ya_cancelado");
  await reservar(db, { barbero: "emiliano", inicio: h(12), fin: h(12, 30), tel: "1100000005" });
});
await t("cancelar dentro de las 2 horas previas → fuera_de_plazo (y el turno sigue confirmado)", async () => {
  const tk = token(), ini = new Date(Date.now() + 60 * 60000), fin = new Date(ini.getTime() + 30 * 60000);
  await reservar(db, { barbero: "diego", inicio: ini.toISOString(), fin: fin.toISOString(), tel: "1100000006", token: tk });
  assert.equal((await db.query("select * from cancelar_turno($1, 120)", [tk])).rows[0].resultado, "fuera_de_plazo");
  assert.equal((await db.query("select estado from turnos where token_cancelacion=$1", [tk])).rows[0].estado, "confirmado");
});
await t("token inexistente → no_encontrado", async () => {
  assert.equal((await db.query("select * from cancelar_turno($1, 120)", [token()])).rows[0].resultado, "no_encontrado");
});
await t("ver turno por token devuelve los datos para la página de cancelación", async () => {
  const tk = token();
  await reservar(db, { barbero: "javier", inicio: h(17), fin: h(17, 30), tel: "1100000007", token: tk, nombre: "Ana Gómez" });
  const v = (await db.query("select * from turno_por_token($1)", [tk])).rows[0];
  assert.equal(v.nombre, "Ana Gómez"); assert.equal(v.estado, "confirmado");
});
await t("máximo 3 reservas por teléfono por día (la 4ª se rechaza)", async () => {
  for (let i = 0; i < 3; i++) await reservar(db, { barbero: "javier", inicio: h(13 + i), fin: h(13 + i, 30), tel: "1199999999" });
  assert.match(await errorCode(reservar(db, { barbero: "javier", inicio: h(18), fin: h(18, 30), tel: "1199999999" })), /limite_telefono/);
});
await t("5 reservas simultáneas con el mismo teléfono → como mucho 3", async () => {
  const clientes = await Promise.all(Array.from({ length: 5 }, async () => { const c = nuevo(); await c.connect(); return c; }));
  const res = await Promise.allSettled(clientes.map((c, i) => reservar(c, { barbero: "diego", inicio: h(11 + i), fin: h(11 + i, 30), tel: "1188888888" })));
  await Promise.all(clientes.map((c) => c.end()));
  assert.equal(res.filter((r) => r.status === "fulfilled").length, 3);
});
await t("datos inválidos los frena la base (teléfono con letras, nombre de 1 letra)", async () => {
  assert.match(await errorCode(reservar(db, { barbero: "x1", inicio: h(9), fin: h(9, 30), tel: "11-4444" })), /^23514/);
  assert.match(await errorCode(reservar(db, { barbero: "x2", inicio: h(9), fin: h(9, 30), nombre: "A", tel: "1100000010" })), /^23514/);
});
await t("turnos_ocupados devuelve solo confirmados, solo horarios", async () => {
  const r = await db.query("select * from turnos_ocupados($1,$2,$3)", [h(0), h(23), ["emiliano"]]);
  assert.equal(r.rows.length, 1); assert.deepEqual(Object.keys(r.rows[0]).sort(), ["barbero", "fin", "inicio"]);
});
await t("RLS: con la clave pública (rol anon) no se puede leer ni escribir la tabla", async () => {
  await db.query("begin; set local role anon");
  assert.match(await errorCode(db.query("select * from turnos")), /^42501/);
  await db.query("rollback; begin; set local role anon");
  assert.match(await errorCode(db.query("insert into turnos (barbero) values ('x')")), /^42501/);
  await db.query("rollback");
});
await t("RLS: el rol anon tampoco puede usar las funciones de reservar/cancelar", async () => {
  await db.query("begin; set local role anon");
  assert.match(await errorCode(db.query("select * from cancelar_turno('x', 120)")), /^42501/);
  await db.query("rollback; begin; set local role authenticated");
  assert.match(await errorCode(db.query("select * from turno_por_token('x')")), /^42501/);
  await db.query("rollback");
});
await t("el rol de las Edge Functions (service_role) sí puede reservar", async () => {
  await db.query("begin; set local role service_role");
  await reservar(db, { barbero: "tadeo", inicio: h(19), fin: h(19, 30), tel: "1100000011" });
  await db.query("rollback");
});
await t("panel: buscar turno por código + teléfono (últimos 8 dígitos), con datos equivocados no aparece", async () => {
  const tk = token();
  const r = (await reservar(db, { barbero: "javier", inicio: h(16), fin: h(16, 30), tel: "1133332222", token: tk })).rows[0];
  const buscar = async (c, tel) => (await db.query("select turno_token_por_codigo($1,$2) as t", [c, tel])).rows[0].t;
  assert.equal(await buscar(r.codigo, "11 3333-2222"), tk);
  assert.equal(await buscar(r.codigo.toLowerCase(), "+54 9 11 3333 2222"), tk);
  assert.equal(await buscar(r.codigo, "1133332223"), null);
  assert.equal(await buscar("ZZZZZZ", "1133332222"), null);
  assert.equal(await buscar(r.codigo, "2222"), null);
});
await t("panel: la barbería cancela sin plazo (aunque falte 1 hora), queda registrado quién canceló", async () => {
  const ini = new Date(Date.now() + 60 * 60000), fin = new Date(ini.getTime() + 30 * 60000);
  const r = (await reservar(db, { barbero: "emiliano", inicio: ini.toISOString(), fin: fin.toISOString(), tel: "1100000020" })).rows[0];
  const c = (await db.query("select * from panel_cancelar($1,'barberia')", [r.id])).rows[0];
  assert.equal(c.resultado, "cancelado"); assert.equal(c.telefono, "1100000020");
  const v = (await db.query("select estado, cancelado_por from turnos where id=$1", [r.id])).rows[0];
  assert.deepEqual(v, { estado: "cancelado", cancelado_por: "barberia" });
  assert.equal((await db.query("select * from panel_cancelar($1,'barberia')", [r.id])).rows[0].resultado, "ya_cancelado");
  assert.match(await errorCode(db.query("select * from panel_cancelar($1,'cliente')", [r.id])), /^22023/);
  // el horario quedó libre
  await reservar(db, { barbero: "emiliano", inicio: ini.toISOString(), fin: fin.toISOString(), tel: "1100000021" });
});
await t("panel: el cliente que cancela queda como 'cliente'; aparece en cancelaciones recientes", async () => {
  const tk = token();
  await reservar(db, { barbero: "tadeo", inicio: h(18), fin: h(18, 30), tel: "1100000022", token: tk });
  await db.query("select * from cancelar_turno($1, 120)", [tk]);
  assert.equal((await db.query("select cancelado_por from turnos where token_cancelacion=$1", [tk])).rows[0].cancelado_por, "cliente");
  const rec = (await db.query("select * from panel_cancelaciones(now() - interval '1 hour')")).rows;
  assert.ok(rec.some((x) => x.cancelado_por === "cliente") && rec.some((x) => x.cancelado_por === "barberia"));
});
await t("panel: lista de turnos del día con datos de contacto, confirmados y cancelados", async () => {
  const r = (await db.query("select * from panel_turnos($1,$2)", [h(0), h(23, 59)])).rows;
  assert.ok(r.length >= 5 && r.every((x) => x.telefono && x.nombre));
  assert.ok(r.some((x) => x.estado === "cancelado") && r.some((x) => x.estado === "confirmado"));
});
await t("RLS: el rol anon no puede usar las funciones del panel", async () => {
  for (const sql of ["select * from panel_turnos(now(), now())", "select * from panel_cancelaciones(now())",
    "select turno_token_por_codigo('AAAAAA','11111111')", "select * from turnos_con_evento(now(), now())",
    "select * from panel_cancelar(gen_random_uuid(), 'barberia')"]) {
    await db.query("begin; set local role anon");
    assert.match(await errorCode(db.query(sql)), /^42501/, sql);
    await db.query("rollback");
  }
});
const panelTurno = (o) => db.query("select * from panel_crear_turno($1,$2,$3,$4,$5,$6,$7,$8,$9,$10)",
  [o.barbero, o.sucursal || "ven", "shaver", o.inicio, o.fin, o.nombre || "Cliente Local", o.tel ?? "", "", token(), !!o.sobre]);
await t("agenda: la barbería carga un turno sin WhatsApp (cliente que llamó o vino al local)", async () => {
  const r = (await panelTurno({ barbero: "diego", inicio: h(19), fin: h(19, 30) })).rows[0];
  const v = (await db.query("select origen, telefono, sobreturno from turnos where id=$1", [r.id])).rows[0];
  assert.deepEqual(v, { origen: "panel", telefono: null, sobreturno: false });
});
await t("agenda: un turno común encima de otro se rechaza; como sobreturno se acepta", async () => {
  assert.match(await errorCode(panelTurno({ barbero: "diego", inicio: h(19), fin: h(19, 30) })), /^23P01/);
  const c = (await db.query("select * from panel_conflicto('diego',$1,$2)", [h(19), h(19, 30)])).rows[0];
  assert.equal(c.nombre, "Cliente Local");
  await panelTurno({ barbero: "diego", inicio: h(19), fin: h(19, 30), sobre: true, nombre: "Sobre Turno" });
  const n = (await db.query("select count(*)::int n from turnos where barbero='diego' and inicio=$1 and estado='confirmado'", [h(19)])).rows[0].n;
  assert.equal(n, 2);
});
await t("agenda: desde la página no se puede reservar un turno sin WhatsApp", async () => {
  assert.match(await errorCode(db.query("insert into turnos (barbero,sucursal,servicio,inicio,fin,nombre,token_cancelacion,codigo) values ('x','ven','s',now(),now()+interval '1 hour','Ana',$1,'ZZZZZ2')", [token()])), /^23514/);
});
await t("bloqueos: un horario bloqueado no se puede reservar desde la página (solo ese barbero)", async () => {
  const id = (await db.query("select panel_bloquear('ven','javier',$1,$2,'Médico') as id", [h(20), h(21)])).rows[0].id;
  assert.match(await errorCode(reservar(db, { barbero: "javier", inicio: h(20), fin: h(20, 30), tel: "1100000030" })), /bloqueado/);
  await reservar(db, { barbero: "diego", inicio: h(20), fin: h(20, 30), tel: "1100000031" });
  const lista = (await db.query("select * from bloqueos_en($1,$2)", [h(0), h(23, 59)])).rows;
  assert.ok(lista.some((b) => b.id === id && b.motivo === "Médico"));
  assert.equal((await db.query("select panel_desbloquear($1) as e", [id])).rows[0].e, "");
  await reservar(db, { barbero: "javier", inicio: h(20), fin: h(20, 30), tel: "1100000032" });
});
await t("bloqueos: bloquear toda la sucursal frena a todos sus barberos, no a los de la otra", async () => {
  const id = (await db.query("select panel_bloquear('vila',null,$1,$2,'Corte de luz') as id", [h(21), h(22)])).rows[0].id;
  assert.match(await errorCode(db.query("select * from reservar_turno($1,'vila','nino',$2,$3,'Ana Paz','1100000033','',$4)", ["tadeo", h(21), h(21, 30), token()])), /bloqueado/);
  await reservar(db, { barbero: "javier", inicio: h(21), fin: h(21, 30), tel: "1100000034" });
  await db.query("select panel_desbloquear($1)", [id]);
});
await t("RLS: el rol anon no puede ver bloqueos ni cargar turnos del panel", async () => {
  for (const sql of ["select * from bloqueos", "select * from bloqueos_en(now(), now())",
    "select panel_bloquear('ven','javier',now(),now()+interval '1 hour','x')"]) {
    await db.query("begin; set local role anon");
    assert.match(await errorCode(db.query(sql)), /^42501/, sql);
    await db.query("rollback");
  }
});

await db.end();
console.log(`\n${ok} pruebas de la base OK`);
