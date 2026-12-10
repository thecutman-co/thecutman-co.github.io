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
}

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
  };
}
