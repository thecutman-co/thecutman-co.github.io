#!/usr/bin/env node
/*
 * Revisa que data.js esté bien escrito ANTES de publicar la página.
 * Lo ejecuta GitHub automáticamente en cada cambio (ver .github/workflows/publicar.yml).
 * Si encuentra un error, la página NO se actualiza y la versión anterior sigue funcionando.
 *
 * Uso local: node scripts/validar-datos.js
 */
"use strict";
const fs = require("fs");
const path = require("path");
const vm = require("vm");

const raiz = path.join(__dirname, "..");
const errores = [];
const err = (m) => errores.push(m);

// 1. Que data.js se pueda leer (comas, comillas, llaves)
let D;
try {
  const ctx = { window: {} };
  vm.runInNewContext(fs.readFileSync(path.join(raiz, "data.js"), "utf8"), ctx, { filename: "data.js" });
  D = ctx.window.CUTMAN;
} catch (e) {
  const linea = (e.stack || "").match(/data\.js:(\d+)/);
  console.error("❌ data.js tiene un error de escritura" + (linea ? " cerca de la línea " + linea[1] : "") + ":");
  console.error("   " + e.message);
  console.error("   Revisá que no falte o sobre una coma, una comilla o una llave { }.");
  process.exit(1);
}
if (!D) { console.error("❌ data.js no define window.CUTMAN"); process.exit(1); }

const esNum = (x) => typeof x === "number" && isFinite(x);
const lista = (x, nombre) => { if (!Array.isArray(x) || !x.length) { err(`Falta la lista "${nombre}" o está vacía.`); return []; } return x; };
const idsUnicos = (arr, nombre) => {
  const vistos = new Set();
  arr.forEach((x) => {
    if (!x || typeof x.id !== "string" || !/^[a-z0-9-]+$/.test(x.id)) err(`${nombre}: el id "${x && x.id}" no es válido (solo minúsculas, números y guiones, sin espacios ni acentos).`);
    else if (vistos.has(x.id)) err(`${nombre}: el id "${x.id}" está repetido.`);
    else vistos.add(x.id);
  });
  return vistos;
};

// 2. Datos generales
if (typeof D.nombre !== "string" || !D.nombre.trim()) err('Falta "nombre".');
if (!/^\d{10,15}$/.test(String(D.whatsapp || ""))) err('"whatsapp" tiene que ser solo números con código de país, ej: "5491162258491".');
const R = D.reservas || {};
const linkAP = (u) => !u || /^https:\/\/[^\s"'<>]+$/.test(u);
if (!linkAP(R.agendaPro)) err('"reservas.agendaPro" tiene que ser un link que empiece con https:// (o dejarlo vacío).');
for (const s of D.sucursales || []) if (!linkAP(s.agendaPro)) err(`El link de AgendaPro de la sucursal "${s.id}" tiene que empezar con https://`);
if (R.funcionesUrl && !/^https:\/\/[a-z0-9-]+\.supabase\.co\/functions\/v1$/.test(R.funcionesUrl)) err('"reservas.funcionesUrl" tiene que ser como "https://abcdefgh.supabase.co/functions/v1" (sin barra al final).');
if (!esNum(R.plazoCancelacionHoras) || R.plazoCancelacionHoras < 0 || R.plazoCancelacionHoras > 72) err('"reservas.plazoCancelacionHoras" tiene que ser un número de horas entre 0 y 72.');
if (!esNum(R.anticipacionMinutos) || R.anticipacionMinutos < 0 || R.anticipacionMinutos > 1440) err('"reservas.anticipacionMinutos" tiene que ser un número de minutos.');
if (!esNum(R.maxReservasPorTelefonoDia) || R.maxReservasPorTelefonoDia < 1 || R.maxReservasPorTelefonoDia > 20) err('"reservas.maxReservasPorTelefonoDia" tiene que ser un número entre 1 y 20.');
if (!esNum(D.intervaloMin) || D.intervaloMin < 5 || D.intervaloMin > 120) err('"intervaloMin" tiene que ser un número entre 5 y 120.');
if (!esNum(D.diasVisibles) || D.diasVisibles < 1 || D.diasVisibles > 60) err('"diasVisibles" tiene que ser un número entre 1 y 60.');

const validarHorarios = (h, donde) => {
  if (!h || typeof h !== "object") { err(`${donde}: faltan los horarios.`); return; }
  Object.keys(h).forEach((dia) => {
    const v = h[dia];
    if (!/^[0-6]$/.test(dia)) err(`${donde}: el día "${dia}" no existe (0 = domingo ... 6 = sábado).`);
    else if (v !== null && !(Array.isArray(v) && v.length === 2 && esNum(v[0]) && esNum(v[1]) && v[0] >= 0 && v[1] <= 24 && v[0] < v[1]))
      err(`${donde}: el horario del día ${dia} tiene que ser [apertura, cierre], ej: [10, 20], o null si está cerrado.`);
  });
};
validarHorarios(D.horarios, "horarios");

// 3. Sucursales
const sucursales = lista(D.sucursales, "sucursales");
const idsSuc = idsUnicos(sucursales, "sucursales");
sucursales.forEach((s) => {
  if (!s.nombre) err(`Sucursal "${s.id}": falta el nombre.`);
  if (!s.direccion) err(`Sucursal "${s.id}": falta la dirección.`);
  if (!/^https?:\/\//.test(s.mapa || "")) err(`Sucursal "${s.id}": "mapa" tiene que ser un link que empiece con https://`);
});

// 4. Profesionales
const pros = lista(D.profesionales, "profesionales");
idsUnicos(pros, "profesionales");
pros.forEach((p) => {
  const q = `Profesional "${p.nombre || p.id}"`;
  if (!p.nombre) err(`${q}: falta el nombre.`);
  if (!Array.isArray(p.sucursales) || !p.sucursales.length) err(`${q}: falta "sucursales", ej: ["ven"].`);
  else p.sucursales.forEach((id) => { if (!idsSuc.has(id)) err(`${q}: la sucursal "${id}" no existe. Opciones: ${[...idsSuc].join(", ")}.`); });
  if (p.foto != null) {
    if (typeof p.foto !== "string") err(`${q}: "foto" tiene que ser una ruta entre comillas o null.`);
    else if (!fs.existsSync(path.join(raiz, p.foto))) err(`${q}: no se encontró la foto "${p.foto}". ¿Subiste el archivo a la carpeta img con ese nombre exacto (mayúsculas incluidas)?`);
  }
  if (p.horarios) validarHorarios(p.horarios, q);
});
sucursales.forEach((s) => { if (!pros.some((p) => (p.sucursales || []).includes(s.id))) err(`La sucursal "${s.nombre}" no tiene ningún profesional.`); });

// 5. Categorías y servicios
const cats = lista(D.categorias, "categorias");
const idsCat = idsUnicos(cats, "categorias");
const servicios = lista(D.servicios, "servicios");
idsUnicos(servicios, "servicios");
servicios.forEach((s) => {
  const q = `Servicio "${s.nombre || s.id}"`;
  if (!s.nombre) err(`${q}: falta el nombre.`);
  if (!idsCat.has(s.cat)) err(`${q}: la categoría "${s.cat}" no existe. Opciones: ${[...idsCat].join(", ")}.`);
  if (!esNum(s.min) || s.min < 5 || s.min > 240) err(`${q}: "min" (duración) tiene que ser un número de minutos, ej: 30.`);
  if (!esNum(s.precio)) err(`${q}: "precio" tiene que ser un número sin puntos ni $ (ej: 26000).`);
  // 26.000 escrito con punto se lee como 26: lo frenamos
  else if (s.precio < 1000 || !Number.isInteger(s.precio)) err(`${q}: el precio quedó en ${s.precio}. ¿Lo escribiste con punto? Va sin punto: 26000, no 26.000.`);
  if ("staff" in s || "senior" in s) err(`${q}: ahora hay un solo precio. Usá "precio: 26000" en lugar de "staff" y "senior".`);
});
cats.forEach((c) => { if (!servicios.some((s) => s.cat === c.id)) err(`La categoría "${c.nombre}" no tiene servicios (borrala o agregale uno).`); });

if (errores.length) {
  console.error(`❌ Se encontraron ${errores.length} problema(s) en data.js:\n`);
  errores.forEach((e) => console.error("  • " + e));
  console.error("\nLa página NO se actualizó. Corregí data.js y guardá de nuevo.");
  process.exit(1);
}
console.log(`✅ data.js está bien: ${sucursales.length} sucursales, ${pros.length} profesionales, ${servicios.length} servicios.`);
