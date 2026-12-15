// Acceso a la base de datos desde las Edge Functions.
// Usa las funciones SQL de la migración a través de la API de Supabase (PostgREST),
// con la clave de servicio que Supabase le da a cada Edge Function (nunca a la página).
import type { Ocupado } from "./logica.ts";

export interface TurnoVista {
  codigo: string; barbero: string; sucursal: string; servicio: string;
  inicio: Date; fin: Date; nombre: string; estado: "confirmado" | "cancelado";
}
export interface ResultadoCancelar {
  resultado: "cancelado" | "ya_cancelado" | "fuera_de_plazo" | "no_encontrado";
  codigo: string | null; barbero: string | null; sucursal: string | null; servicio: string | null;
  inicio: Date | null; google_event_id: string | null;
}
export interface TurnoPanel {
  id: string; codigo: string; barbero: string; sucursal: string; servicio: string; inicio: Date; fin: Date;
  nombre: string; telefono: string | null; nota: string | null; estado: "confirmado" | "cancelado";
  cancelado_por: "cliente" | "barberia" | "calendario" | null; cancelado_at: Date | null; created_at: Date;
  sobreturno: boolean; origen: "web" | "panel";
}
export interface TurnoDelPanel {
  barbero: string; sucursal: string; servicio: string; inicio: Date; fin: Date;
  nombre: string; telefono: string; nota: string; token: string; sobreturno: boolean;
}
export interface Bloqueo { id: string; sucursal: string; barbero: string | null; inicio: Date; fin: Date; motivo: string | null }
export interface ResultadoPanelCancelar {
  resultado: "cancelado" | "ya_cancelado" | "no_encontrado";
  codigo: string | null; barbero: string | null; sucursal: string | null; servicio: string | null;
  inicio: Date | null; nombre: string | null; telefono: string | null; google_event_id: string | null;
}
export interface NuevaReserva {
  barbero: string; sucursal: string; servicio: string; inicio: Date; fin: Date;
  nombre: string; telefono: string; nota: string; token: string; limitePorDia: number;
}

/** Error de la base con su código (23P01 = horario ocupado, P0001 + limite_telefono = límite diario). */
export class ErrorBase extends Error {
  constructor(public code: string, message: string) { super(message); }
}

export interface Db {
  ocupados(desde: Date, hasta: Date, barberos: string[]): Promise<Ocupado[]>;
  reservar(r: NuevaReserva): Promise<{ id: string; codigo: string }>;
  guardarEvento(id: string, eventId: string): Promise<void>;
  turnoPorToken(token: string): Promise<TurnoVista | null>;
  cancelar(token: string, plazoMin: number): Promise<ResultadoCancelar>;
  tokenPorCodigo(codigo: string, telefono: string): Promise<string | null>;
  panelTurnos(desde: Date, hasta: Date): Promise<TurnoPanel[]>;
  panelCancelaciones(desde: Date): Promise<TurnoPanel[]>;
  panelCancelar(id: string, por: "barberia" | "calendario"): Promise<ResultadoPanelCancelar>;
  turnosConEvento(desde: Date, hasta: Date): Promise<{ id: string; google_event_id: string }[]>;
  panelCrear(t: TurnoDelPanel): Promise<{ id: string; codigo: string }>;
  conflicto(barbero: string, inicio: Date, fin: Date): Promise<{ nombre: string; inicio: Date } | null>;
  bloquear(sucursal: string, barbero: string | null, inicio: Date, fin: Date, motivo: string): Promise<string>;
  bloqueoEvento(id: string, eventId: string): Promise<void>;
  desbloquear(id: string): Promise<string | null>;
  bloqueosEn(desde: Date, hasta: Date): Promise<Bloqueo[]>;
  /** Resumen del año para la sección Números del panel. hoy = fecha de Argentina (YYYY-MM-DD). */
  estadisticas(hoy: string): Promise<Record<string, unknown>>;
}

// deno-lint-ignore no-explicit-any
export const filaBloqueo = (x: any): Bloqueo => ({ ...x, inicio: new Date(x.inicio), fin: new Date(x.fin) });

// deno-lint-ignore no-explicit-any
export const filaPanel = (x: any): TurnoPanel => ({
  ...x, inicio: new Date(x.inicio), fin: new Date(x.fin), created_at: new Date(x.created_at),
  cancelado_at: x.cancelado_at ? new Date(x.cancelado_at) : null,
});

const fecha = (v: unknown) => (v == null ? null : new Date(v as string));

export function dbSupabase(url: string, claveServicio: string, f: typeof fetch = fetch): Db {
  const headers: Record<string, string> = { apikey: claveServicio, "content-type": "application/json" };
  if (claveServicio.split(".").length === 3) headers.authorization = "Bearer " + claveServicio; // clave JWT (formato clásico)
  const rpc = async (fn: string, args: Record<string, unknown>) => {
    const r = await f(`${url}/rest/v1/rpc/${fn}`, { method: "POST", headers, body: JSON.stringify(args), signal: AbortSignal.timeout(8000) });
    const j = await r.json().catch(() => null);
    if (!r.ok) throw new ErrorBase(j?.code || String(r.status), j?.message || "error de base de datos");
    return j;
  };
  return {
    async ocupados(desde, hasta, barberos) {
      const filas = await rpc("turnos_ocupados", { p_desde: desde.toISOString(), p_hasta: hasta.toISOString(), p_barberos: barberos });
      return filas.map((x: Record<string, string>) => ({ barbero: x.barbero, inicio: new Date(x.inicio), fin: new Date(x.fin) }));
    },
    async reservar(r) {
      const filas = await rpc("reservar_turno", {
        p_barbero: r.barbero, p_sucursal: r.sucursal, p_servicio: r.servicio,
        p_inicio: r.inicio.toISOString(), p_fin: r.fin.toISOString(),
        p_nombre: r.nombre, p_telefono: r.telefono, p_nota: r.nota, p_token: r.token, p_limite_por_dia: r.limitePorDia,
      });
      return filas[0];
    },
    async guardarEvento(id, eventId) { await rpc("turno_guardar_evento", { p_id: id, p_event_id: eventId }); },
    async turnoPorToken(token) {
      const x = (await rpc("turno_por_token", { p_token: token }))[0];
      return x ? { ...x, inicio: new Date(x.inicio), fin: new Date(x.fin) } : null;
    },
    async cancelar(token, plazoMin) {
      const x = (await rpc("cancelar_turno", { p_token: token, p_plazo_min: plazoMin }))[0];
      return { ...x, inicio: fecha(x.inicio) };
    },
    async tokenPorCodigo(codigo, telefono) {
      return (await rpc("turno_token_por_codigo", { p_codigo: codigo, p_telefono: telefono })) ?? null;
    },
    async panelTurnos(desde, hasta) {
      return (await rpc("panel_turnos", { p_desde: desde.toISOString(), p_hasta: hasta.toISOString() })).map(filaPanel);
    },
    async panelCancelaciones(desde) {
      return (await rpc("panel_cancelaciones", { p_desde: desde.toISOString() })).map(filaPanel);
    },
    async panelCancelar(id, por) {
      const x = (await rpc("panel_cancelar", { p_id: id, p_por: por }))[0];
      return { ...x, inicio: fecha(x.inicio) };
    },
    async turnosConEvento(desde, hasta) {
      return await rpc("turnos_con_evento", { p_desde: desde.toISOString(), p_hasta: hasta.toISOString() });
    },
    async panelCrear(t) {
      return (await rpc("panel_crear_turno", {
        p_barbero: t.barbero, p_sucursal: t.sucursal, p_servicio: t.servicio, p_inicio: t.inicio.toISOString(), p_fin: t.fin.toISOString(),
        p_nombre: t.nombre, p_telefono: t.telefono, p_nota: t.nota, p_token: t.token, p_sobreturno: t.sobreturno,
      }))[0];
    },
    async conflicto(barbero, inicio, fin) {
      const x = (await rpc("panel_conflicto", { p_barbero: barbero, p_inicio: inicio.toISOString(), p_fin: fin.toISOString() }))[0];
      return x ? { nombre: x.nombre, inicio: new Date(x.inicio) } : null;
    },
    async bloquear(sucursal, barbero, inicio, fin, motivo) {
      return await rpc("panel_bloquear", { p_sucursal: sucursal, p_barbero: barbero, p_inicio: inicio.toISOString(), p_fin: fin.toISOString(), p_motivo: motivo });
    },
    async bloqueoEvento(id, eventId) { await rpc("panel_bloqueo_evento", { p_id: id, p_event_id: eventId }); },
    async desbloquear(id) { return (await rpc("panel_desbloquear", { p_id: id })) ?? null; },
    async bloqueosEn(desde, hasta) {
      return (await rpc("bloqueos_en", { p_desde: desde.toISOString(), p_hasta: hasta.toISOString() })).map(filaBloqueo);
    },
    async estadisticas(hoy) { return await rpc("panel_estadisticas", { p_hoy: hoy }); },
  };
}
