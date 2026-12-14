// Lógica del sistema de turnos, sin dependencias externas (fácil de probar).
import { aMinutos, deMinutos, diaSemana, esFecha, esHora, fechaAR, instante, sumarDias } from "./tiempo.ts";

export type Horario = [number, number] | null;
export interface Profesional { id: string; nombre: string; sucursales: string[]; horarios?: Record<string, Horario> }
export interface Negocio {
  nombre: string; whatsapp: string; intervaloMin: number; diasVisibles: number;
  anticipacionMin: number; plazoCancelacionMin: number; maxReservasPorTelefonoDia: number;
  horarios: Record<string, Horario>;
  sucursales: { id: string; nombre: string; direccion: string }[];
  profesionales: Profesional[];
  servicios: { id: string; nombre: string; min: number }[];
}
export type Rango = [number, number]; // [inicio, fin) en milisegundos
export interface Bloqueos { porBarbero: Record<string, Rango[]>; todos: Rango[] }
export interface Ocupado { barbero: string; inicio: Date; fin: Date }

const seSuperponen = (a: Rango, b: Rango) => a[0] < b[1] && a[1] > b[0];

export const horarioDe = (neg: Negocio, p: Profesional, fecha: string): Horario => {
  const dow = String(diaSemana(fecha));
  return (p.horarios ? p.horarios[dow] : neg.horarios[dow]) ?? null;
};

export const profesionalesDe = (neg: Negocio, sucursal: string) => neg.profesionales.filter((p) => p.sucursales.includes(sucursal));

/** Horarios de inicio posibles de un día (grilla cada intervaloMin), según quién trabaja ese día. */
export function grilla(neg: Negocio, pros: Profesional[], fecha: string, duracion: number): string[] {
  const rangos = pros.map((p) => horarioDe(neg, p, fecha)).filter(Boolean) as [number, number][];
  if (!rangos.length) return [];
  const apertura = Math.min(...rangos.map((r) => r[0])) * 60, cierre = Math.max(...rangos.map((r) => r[1])) * 60;
  const out: string[] = [];
  for (let m = apertura; m + duracion <= cierre; m += neg.intervaloMin) out.push(deMinutos(m));
  return out;
}

const trabaja = (neg: Negocio, p: Profesional, fecha: string, hora: string, duracion: number) => {
  const h = horarioDe(neg, p, fecha);
  return !!h && aMinutos(hora) >= h[0] * 60 && aMinutos(hora) + duracion <= h[1] * 60;
};

/** Agrupa los rangos ocupados por barbero: turnos de la base + bloqueos del calendario. */
export function unirOcupados(ocupDB: Ocupado[], google: Bloqueos | null): Bloqueos {
  const porBarbero: Record<string, Rango[]> = {};
  for (const o of ocupDB) (porBarbero[o.barbero] ??= []).push([o.inicio.getTime(), o.fin.getTime()]);
  if (google) for (const [b, rs] of Object.entries(google.porBarbero)) (porBarbero[b] ??= []).push(...rs);
  return { porBarbero, todos: google ? google.todos : [] };
}

export const estaLibre = (b: Bloqueos, barbero: string, r: Rango) =>
  !(b.porBarbero[barbero] || []).some((x) => seSuperponen(x, r)) && !b.todos.some((x) => seSuperponen(x, r));

/** Horarios libres por día: { "2026-12-15": [{ hora: "10:00", barberos: ["javier", "diego"] }, ...] } */
export function disponibilidad(o: {
  neg: Negocio; sucursal: string; servicio: string; barbero?: string | null;
  desde: string; dias: number; bloqueos: Bloqueos; ahora: Date;
}): Record<string, { hora: string; barberos: string[] }[]> {
  const srv = o.neg.servicios.find((s) => s.id === o.servicio)!;
  let pros = profesionalesDe(o.neg, o.sucursal);
  if (o.barbero) pros = pros.filter((p) => p.id === o.barbero);
  const minInicio = o.ahora.getTime() + o.neg.anticipacionMin * 60000;
  const res: Record<string, { hora: string; barberos: string[] }[]> = {};
  for (let i = 0; i < o.dias; i++) {
    const fecha = sumarDias(o.desde, i), libres: { hora: string; barberos: string[] }[] = [];
    for (const hora of grilla(o.neg, pros, fecha, srv.min)) {
      const ini = instante(fecha, hora).getTime(), r: Rango = [ini, ini + srv.min * 60000];
      if (ini < minInicio) continue;
      const barberos = pros.filter((p) => trabaja(o.neg, p, fecha, hora, srv.min) && estaLibre(o.bloqueos, p.id, r)).map((p) => p.id);
      if (barberos.length) libres.push({ hora, barberos });
    }
    res[fecha] = libres;
  }
  return res;
}

/** Valida los parámetros de disponibilidad. */
export function validarConsulta(neg: Negocio, q: Record<string, string | null>, ahora: Date):
  { ok: true; sucursal: string; servicio: string; barbero: string | null; desde: string; dias: number } | { ok: false; mensaje: string } {
  const hoy = fechaAR(ahora);
  if (!neg.sucursales.some((s) => s.id === q.sucursal)) return { ok: false, mensaje: "Sucursal inválida." };
  if (!neg.servicios.some((s) => s.id === q.servicio)) return { ok: false, mensaje: "Servicio inválido." };
  const barbero = q.barbero && q.barbero !== "cualquiera" ? q.barbero : null;
  if (barbero && !profesionalesDe(neg, q.sucursal!).some((p) => p.id === barbero)) return { ok: false, mensaje: "Barbero inválido." };
  const desde = q.fecha || q.desde || hoy;
  if (!esFecha(desde) || desde < hoy || desde > sumarDias(hoy, neg.diasVisibles - 1)) return { ok: false, mensaje: "Fecha inválida." };
  const dias = q.fecha ? 1 : Math.min(Number(q.dias) || neg.diasVisibles, neg.diasVisibles);
  return { ok: true, sucursal: q.sucursal!, servicio: q.servicio!, barbero, desde, dias };
}

export interface DatosReserva {
  sucursal: string; servicio: string; barbero: string; fecha: string; hora: string;
  inicio: Date; fin: Date; nombre: string; telefono: string; nota: string;
}

/** Valida una reserva (la página también valida, pero acá es lo que vale). */
export function validarReserva(neg: Negocio, b: Record<string, unknown>, ahora: Date):
  { ok: true; datos: DatosReserva } | { ok: false; mensaje: string } {
  const txt = (v: unknown) => (typeof v === "string" ? v.trim() : "");
  const nombre = txt(b.nombre).replace(/\s+/g, " ");
  const telefono = txt(b.telefono).replace(/\D/g, "");
  const nota = txt(b.nota);
  if (nombre.length < 2 || nombre.length > 80 || /[<>]/.test(nombre)) return { ok: false, mensaje: "Revisá tu nombre." };
  if (telefono.length < 8 || telefono.length > 15) return { ok: false, mensaje: "Revisá tu número de WhatsApp." };
  if (nota.length > 300) return { ok: false, mensaje: "El comentario es demasiado largo." };
  if (b.acepta !== true) return { ok: false, mensaje: "Tenés que aceptar la política de privacidad." };
  const sucursal = txt(b.sucursal), servicio = txt(b.servicio), barbero = txt(b.barbero), fecha = txt(b.fecha), hora = txt(b.hora);
  if (!neg.sucursales.some((s) => s.id === sucursal)) return { ok: false, mensaje: "Sucursal inválida." };
  const srv = neg.servicios.find((s) => s.id === servicio);
  if (!srv) return { ok: false, mensaje: "Servicio inválido." };
  const pro = profesionalesDe(neg, sucursal).find((p) => p.id === barbero);
  if (!pro) return { ok: false, mensaje: "Barbero inválido." };
  if (!esFecha(fecha) || !esHora(hora)) return { ok: false, mensaje: "Fecha u horario inválido." };
  const hoy = fechaAR(ahora);
  if (fecha < hoy || fecha > sumarDias(hoy, neg.diasVisibles - 1)) return { ok: false, mensaje: "Esa fecha no está disponible." };
  if (!grilla(neg, [pro], fecha, srv.min).includes(hora) || !trabaja(neg, pro, fecha, hora, srv.min))
    return { ok: false, mensaje: "Ese horario no está disponible." };
  const inicio = instante(fecha, hora), fin = new Date(inicio.getTime() + srv.min * 60000);
  if (inicio.getTime() < ahora.getTime() + neg.anticipacionMin * 60000) return { ok: false, mensaje: "Ese horario ya pasó." };
  return { ok: true, datos: { sucursal, servicio, barbero, fecha, hora, inicio, fin, nombre, telefono, nota } };
}

/* ---------- Google Calendar → bloqueos ---------- */

export interface EventoGoogle {
  id?: string; status?: string; summary?: string; transparency?: string;
  start?: { dateTime?: string; date?: string }; end?: { dateTime?: string; date?: string };
  extendedProperties?: { private?: Record<string, string> };
}

const sinAcentos = (s: string) => s.normalize("NFD").replace(/[̀-ͯ]/g, "").toLowerCase();

/** Barberos a los que se refiere el título de un evento cargado a mano ([] = es para todos). */
export function barberosDelTitulo(neg: Negocio, titulo: string): string[] {
  const t = " " + sinAcentos(titulo || "") + " ";
  return neg.profesionales.filter((p) => new RegExp("[^a-z0-9]" + sinAcentos(p.nombre) + "[^a-z0-9]").test(t)).map((p) => p.id);
}

/**
 * Convierte los eventos del calendario en bloqueos:
 *  - Los turnos creados por el sistema se ignoran (ya están en la base).
 *  - Eventos "Disponible" (transparentes) o cancelados no bloquean.
 *  - Con el nombre de un barbero en el título ("Almuerzo Javier") → bloquea solo a ese.
 *  - Sin ningún nombre ("Feriado", "Cerrado") → bloquea a todos.
 *  - Eventos de todo el día bloquean el día completo.
 */
export function bloqueosDeGoogle(neg: Negocio, eventos: EventoGoogle[]): Bloqueos {
  const out: Bloqueos = { porBarbero: {}, todos: [] };
  for (const ev of eventos) {
    if (ev.status === "cancelled" || ev.transparency === "transparent") continue;
    if (ev.extendedProperties?.private?.turno_id || ev.extendedProperties?.private?.bloqueo_id) continue;
    const ini = ev.start?.dateTime ? Date.parse(ev.start.dateTime) : ev.start?.date ? instante(ev.start.date).getTime() : NaN;
    const fin = ev.end?.dateTime ? Date.parse(ev.end.dateTime) : ev.end?.date ? instante(ev.end.date).getTime() : NaN;
    if (!isFinite(ini) || !isFinite(fin) || fin <= ini) continue;
    const ids = barberosDelTitulo(neg, ev.summary || "");
    if (ids.length) ids.forEach((id) => (out.porBarbero[id] ??= []).push([ini, fin]));
    else out.todos.push([ini, fin]);
  }
  return out;
}

/** Token de cancelación: 32 bytes aleatorios en base64url (43 caracteres). */
export function nuevoToken(): string {
  const b = crypto.getRandomValues(new Uint8Array(32));
  return btoa(String.fromCharCode(...b)).replace(/\+/g, "-").replace(/\//g, "_").replace(/=+$/, "");
}
export const tokenValido = (t: unknown): t is string => typeof t === "string" && /^[A-Za-z0-9_-]{40,100}$/.test(t);

/**
 * Número para wa.me a partir de lo que escribió el cliente (Argentina).
 * "11 4444 5555" → 5491144445555 · "011 4444-5555" → 5491144445555 · "+54 9 11..." queda igual.
 */
export function numeroWhatsApp(telefono: string): string {
  let t = String(telefono).replace(/\D/g, "").replace(/^00/, "");
  if (t.startsWith("54")) return t.length === 12 ? "549" + t.slice(2) : t; // +54 sin el 9 de celulares
  t = t.replace(/^0/, "");
  if (t.length === 11 && t.startsWith("9")) return "54" + t;
  if (t.length === 10) return "549" + t;
  return t;
}
