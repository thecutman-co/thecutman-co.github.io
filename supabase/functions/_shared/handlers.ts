// Las tres Edge Functions. Reciben sus dependencias (base, calendario, hora) para poder probarlas.
import type { Calendario } from "./google.ts";
import { type Db, ErrorBase } from "./db.ts";
import {
  bloqueosDeGoogle, type Bloqueos, disponibilidad, estaLibre, type Negocio, nuevoToken,
  profesionalesDe, tokenValido, unirOcupados, validarConsulta, validarReserva,
} from "./logica.ts";
import { fechaAR, fechaCorta, horaAR, instante, sumarDias } from "./tiempo.ts";

export interface Deps {
  neg: Negocio;
  db: Db;
  calendario: Calendario | null;   // null = todavía no se configuró Google Calendar
  siteUrl: string;                 // ej. https://thecutman-co.github.io
  origenes: string[];              // sitios que pueden usar las funciones (CORS); "*" = cualquiera
  ahora?: () => Date;
  log?: (...a: unknown[]) => void;
}

const MENSAJE_OCUPADO = "Ese horario se acaba de ocupar. Elegí otro, por favor.";

export function crearHandlers(d: Deps) {
  const ahora = d.ahora ?? (() => new Date());
  const log = d.log ?? ((...a) => console.error(...a));
  const nombreDe = (lista: { id: string; nombre: string }[], id: string | null) => lista.find((x) => x.id === id)?.nombre ?? id ?? "";

  const cors = (req: Request): Record<string, string> => {
    const origen = req.headers.get("origin") || "";
    const permitido = d.origenes.includes("*") ? "*" : d.origenes.includes(origen) ? origen : d.origenes[0] || "";
    return {
      "access-control-allow-origin": permitido, vary: "Origin",
      "access-control-allow-methods": "GET, POST, OPTIONS",
      "access-control-allow-headers": "content-type, authorization, apikey, x-client-info",
    };
  };
  const json = (req: Request, status: number, body: unknown) =>
    new Response(JSON.stringify(body), { status, headers: { ...cors(req), "content-type": "application/json; charset=utf-8", "cache-control": "no-store" } });
  const error = (req: Request, status: number, codigo: string, mensaje: string) => json(req, status, { ok: false, error: codigo, mensaje });

  const leerJson = async (req: Request): Promise<Record<string, unknown> | null> => {
    const texto = await req.text();
    if (texto.length > 4000) return null;
    try { const j = JSON.parse(texto); return j && typeof j === "object" ? j : null; } catch { return null; }
  };

  /** Bloqueos del calendario en un rango. Si Google falla, se sigue con lo de la base (la base es la que manda). */
  const bloqueosCalendario = async (desde: Date, hasta: Date): Promise<{ b: Bloqueos | null; ok: boolean }> => {
    if (!d.calendario) return { b: null, ok: true };
    try { return { b: bloqueosDeGoogle(d.neg, await d.calendario.eventos(desde, hasta)), ok: true }; }
    catch (e) { log("No se pudo leer Google Calendar:", (e as Error).message); return { b: null, ok: false }; }
  };

  const envolver = (fn: (req: Request) => Promise<Response>) => async (req: Request): Promise<Response> => {
    if (req.method === "OPTIONS") return new Response(null, { status: 204, headers: cors(req) });
    try { return await fn(req); }
    catch (e) { log("Error inesperado:", e); return error(req, 500, "interno", "Tuvimos un problema. Probá de nuevo en un momento o escribinos por WhatsApp."); }
  };

  /* ------------------------- disponibilidad ------------------------- */
  const disponibilidadH = envolver(async (req) => {
    const url = new URL(req.url);
    let q: Record<string, string | null>;
    if (req.method === "POST") {
      const b = await leerJson(req); if (!b) return error(req, 400, "datos", "Datos inválidos.");
      q = Object.fromEntries(["sucursal", "servicio", "barbero", "fecha", "desde", "dias"].map((k) => [k, b[k] == null ? null : String(b[k])]));
    } else {
      q = Object.fromEntries(["sucursal", "servicio", "barbero", "fecha", "desde", "dias"].map((k) => [k, url.searchParams.get(k)]));
    }
    const ya = ahora();
    const v = validarConsulta(d.neg, q, ya);
    if (!v.ok) return error(req, 400, "datos", v.mensaje);
    const desde = instante(v.desde), hasta = instante(sumarDias(v.desde, v.dias));
    const pros = profesionalesDe(d.neg, v.sucursal).map((p) => p.id);
    const [ocup, cal] = await Promise.all([d.db.ocupados(desde, hasta, pros), bloqueosCalendario(desde, hasta)]);
    const dias = disponibilidad({ neg: d.neg, sucursal: v.sucursal, servicio: v.servicio, barbero: v.barbero, desde: v.desde, dias: v.dias, bloqueos: unirOcupados(ocup, cal.b), ahora: ya });
    return json(req, 200, { ok: true, dias, calendario: cal.ok });
  });

  /* ---------------------------- reservar ---------------------------- */
  const reservarH = envolver(async (req) => {
    if (req.method !== "POST") return error(req, 405, "metodo", "Usá POST.");
    const b = await leerJson(req);
    if (!b) return error(req, 400, "datos", "Datos inválidos.");
    // Anti-spam: campo oculto que una persona no ve ni completa.
    if (typeof b.empresa === "string" && b.empresa.trim() !== "") return error(req, 400, "rechazado", "No pudimos procesar la reserva.");
    const ya = ahora();
    const v = validarReserva(d.neg, b, ya);
    if (!v.ok) return error(req, 400, "datos", v.mensaje);
    const r = v.datos;

    // Último control contra el calendario (algo bloqueado a mano después de cargar la página).
    const cal = await bloqueosCalendario(r.inicio, r.fin);
    if (cal.b && !estaLibre(unirOcupados([], cal.b), r.barbero, [r.inicio.getTime(), r.fin.getTime()])) {
      return error(req, 409, "ocupado", MENSAJE_OCUPADO);
    }

    const token = nuevoToken();
    let turno: { id: string; codigo: string };
    try {
      turno = await d.db.reservar({ ...r, token, limitePorDia: d.neg.maxReservasPorTelefonoDia });
    } catch (e) {
      if (e instanceof ErrorBase && e.code === "23P01") return error(req, 409, "ocupado", MENSAJE_OCUPADO);
      if (e instanceof ErrorBase && /limite_telefono/.test(e.message))
        return error(req, 429, "limite", `Ya hiciste ${d.neg.maxReservasPorTelefonoDia} reservas hoy con este número. Si necesitás otra, escribinos por WhatsApp.`);
      if (e instanceof ErrorBase && e.code === "23514") return error(req, 400, "datos", "Revisá los datos e intentá de nuevo.");
      throw e;
    }

    const cancelarUrl = `${d.siteUrl.replace(/\/$/, "")}/cancelar/?t=${token}`;
    const servicio = nombreDe(d.neg.servicios, r.servicio), barbero = nombreDe(d.neg.profesionales, r.barbero);
    const suc = d.neg.sucursales.find((s) => s.id === r.sucursal)!;

    // Evento en el calendario de la barbería. Si Google falla, el turno igual queda reservado.
    let enCalendario = false;
    if (d.calendario) {
      try {
        const eventId = await d.calendario.crear({
          summary: `${barbero} · ${servicio} — ${r.nombre} [${turno.codigo}]`,
          location: `${suc.nombre} — ${suc.direccion}`,
          description: [
            `Código: ${turno.codigo}`, `Cliente: ${r.nombre}`,
            `WhatsApp: ${r.telefono} → https://wa.me/${r.telefono}`,
            `Servicio: ${servicio}`, `Barbero: ${barbero}`, `Sucursal: ${suc.nombre}`,
            r.nota ? `Comentario: ${r.nota}` : "", "", "Reservado desde la página.",
          ].filter((l, i, a) => l !== "" || a[i - 1] !== "").join("\n"),
          start: { dateTime: r.inicio.toISOString(), timeZone: "America/Argentina/Buenos_Aires" },
          end: { dateTime: r.fin.toISOString(), timeZone: "America/Argentina/Buenos_Aires" },
          extendedProperties: { private: { turno_id: turno.id, barbero: r.barbero, codigo: turno.codigo } },
        });
        await d.db.guardarEvento(turno.id, eventId);
        enCalendario = true;
      } catch (e) { log("Turno " + turno.codigo + " reservado pero sin evento en Google:", (e as Error).message); }
    }

    return json(req, 201, {
      ok: true, codigo: turno.codigo, cancelarUrl, enCalendario,
      turno: {
        fecha: r.fecha, hora: r.hora, dia: fechaCorta(r.fecha), servicio, barbero, sucursal: suc.nombre, direccion: suc.direccion,
        plazoCancelacionHoras: d.neg.plazoCancelacionMin / 60,
      },
    });
  });

  /* ---------------------------- cancelar ---------------------------- */
  const infoTurno = (t: { codigo: string | null; servicio: string | null; barbero: string | null; sucursal: string | null; inicio: Date | null }) => {
    const fecha = t.inicio ? fechaAR(t.inicio) : null;
    return {
      codigo: t.codigo, servicio: nombreDe(d.neg.servicios, t.servicio), barbero: nombreDe(d.neg.profesionales, t.barbero),
      sucursal: nombreDe(d.neg.sucursales, t.sucursal), fecha, dia: fecha ? fechaCorta(fecha) : null, hora: t.inicio ? horaAR(t.inicio) : null,
    };
  };

  const cancelarH = envolver(async (req) => {
    const plazoMin = d.neg.plazoCancelacionMin;
    if (req.method === "GET") {
      // Ver el turno (la página de cancelación lo muestra antes de pedir confirmación).
      const t = new URL(req.url).searchParams.get("t");
      if (!tokenValido(t)) return error(req, 404, "no_encontrado", "No encontramos ese turno. Revisá el link.");
      const turno = await d.db.turnoPorToken(t);
      if (!turno) return error(req, 404, "no_encontrado", "No encontramos ese turno. Revisá el link.");
      const limite = new Date(turno.inicio.getTime() - plazoMin * 60000);
      return json(req, 200, {
        ok: true, estado: turno.estado, turno: { ...infoTurno(turno), nombre: turno.nombre.split(" ")[0] },
        puedeCancelar: turno.estado === "confirmado" && ahora() < limite, plazoCancelacionHoras: plazoMin / 60,
      });
    }
    if (req.method !== "POST") return error(req, 405, "metodo", "Usá GET o POST.");
    const b = await leerJson(req);
    if (!b || !tokenValido(b.t)) return error(req, 404, "no_encontrado", "No encontramos ese turno. Revisá el link.");
    const r = await d.db.cancelar(b.t, plazoMin);
    if (r.resultado === "no_encontrado") return error(req, 404, "no_encontrado", "No encontramos ese turno. Revisá el link.");
    if (r.resultado === "cancelado" && r.google_event_id && d.calendario) {
      try { await d.calendario.borrar(r.google_event_id); }
      catch (e) { log("Turno " + r.codigo + " cancelado pero no se pudo borrar el evento:", (e as Error).message); }
    }
    const mensajes = {
      cancelado: "Listo, tu turno quedó cancelado. Ese horario ya está libre para otra persona.",
      ya_cancelado: "Este turno ya estaba cancelado.",
      fuera_de_plazo: `Ya pasó el plazo para cancelar online (${plazoMin / 60} horas antes). Escribinos por WhatsApp.`,
    } as const;
    return json(req, 200, { ok: r.resultado === "cancelado", resultado: r.resultado, mensaje: mensajes[r.resultado], turno: infoTurno(r), plazoCancelacionHoras: plazoMin / 60 });
  });

  return { disponibilidad: disponibilidadH, reservar: reservarH, cancelar: cancelarH };
}
