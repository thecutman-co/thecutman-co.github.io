#!/usr/bin/env node
/*
 * Copia de data.js a las Edge Functions solo lo que necesitan para validar y calcular horarios
 * (servicios y duraciones, barberos y sucursales, horarios, plazos). Así hay un solo lugar
 * donde se cargan los datos: data.js.
 *
 * Uso:  node scripts/generar-config-funciones.js
 * Correrlo cada vez que cambien servicios, duraciones, barberos u horarios, y volver a subir las funciones.
 * (Los precios no hacen falta: no los usa el sistema de turnos.)
 */
"use strict";
const fs = require("fs"), path = require("path"), vm = require("vm");
const raiz = path.join(__dirname, "..");

function leerNegocio() {
  const ctx = { window: {} };
  vm.runInNewContext(fs.readFileSync(path.join(raiz, "data.js"), "utf8"), ctx);
  return ctx.window.CUTMAN || ctx.window.NEGOCIO;
}

function configFunciones(D) {
  const R = D.reservas || {};
  return {
    nombre: D.nombre,
    whatsapp: D.whatsapp,
    zonaHoraria: "America/Argentina/Buenos_Aires",
    intervaloMin: D.intervaloMin,
    diasVisibles: D.diasVisibles,
    anticipacionMin: R.anticipacionMinutos ?? 30,
    plazoCancelacionMin: Math.round((R.plazoCancelacionHoras ?? 2) * 60),
    maxReservasPorTelefonoDia: R.maxReservasPorTelefonoDia ?? 3,
    horarios: D.horarios,
    sucursales: D.sucursales.map((s) => ({ id: s.id, nombre: s.nombre, direccion: s.direccion })),
    profesionales: D.profesionales.map((p) => ({ id: p.id, nombre: p.nombre, sucursales: p.sucursales, ...(p.horarios ? { horarios: p.horarios } : {}) })),
    servicios: D.servicios.map((s) => ({ id: s.id, nombre: s.nombre, min: s.min })),
  };
}

const destino = path.join(raiz, "supabase", "functions", "_shared", "negocio.json");
const texto = JSON.stringify(configFunciones(leerNegocio()), null, 2) + "\n";

if (require.main === module) {
  if (process.argv.includes("--revisar")) {
    // Para la revisión automática: avisa si data.js cambió y faltó regenerar.
    const actual = fs.existsSync(destino) ? fs.readFileSync(destino, "utf8") : "";
    if (actual !== texto) {
      console.error("❌ Los datos del sistema de turnos no coinciden con data.js.");
      console.error("   Corré: node scripts/generar-config-funciones.js y volvé a subir las funciones.");
      process.exit(1);
    }
    console.log("✅ Los datos del sistema de turnos coinciden con data.js.");
  } else {
    fs.mkdirSync(path.dirname(destino), { recursive: true });
    fs.writeFileSync(destino, texto);
    console.log("✅ Generado " + path.relative(raiz, destino));
  }
}
module.exports = { configFunciones, leerNegocio };
