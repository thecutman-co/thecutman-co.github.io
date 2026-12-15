// Las tres Edge Functions. Reciben sus dependencias (base, calendario, hora) para poder probarlas.
import type { Calendario } from "./google.ts";
import type { Avisador } from "./avisos.ts";
import { type Bloqueo, type Db, ErrorBase, type TurnoPanel } from "./db.ts";
import {
  barberosDelTitulo, bloqueosDeGoogle, type Bloqueos, type EventoGoogle, type Ocupado, disponibilidad, estaLibre, type Negocio, nuevoToken,
  numeroWhatsApp, profesionalesDe, tokenValido, unirOcupados, validarConsulta, validarReserva,
} from "./logica.ts";
import { esFecha, esHora, fechaAR, fechaCorta, horaAR, instante, sumarDias } from "./tiempo.ts";

export interface Deps {
  neg: Negocio;
  db: Db;
  calendario: Calendario | null;   // null = todavía no se configuró Google Calendar
  siteUrl: string;                 // ej. https://thecutman-co.github.io
  origenes: string[];              // sitios que pueden usar las funciones (CORS); "*" = cualquiera
  panelClave?: string;             // clave del panel de la barbería (secret PANEL_CLAVE); vacía = panel apagado
  avisar?: Avisador | null;        // aviso al celular de la barbería cuando un cliente cancela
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
  const bloqueosCalendario = async (desde: Date, hasta: Date): Promise<{ b: Bloqueos | null; ok: boolean; eventos: EventoGoogle[] | null }> => {
    if (!d.calendario) return { b: null, ok: true, eventos: null };
    try { const ev = await d.calendario.eventos(desde, hasta); return { b: bloqueosDeGoogle(d.neg, ev), ok: true, eventos: ev }; }
    catch (e) { log("No se pudo leer Google Calendar:", (e as Error).message); return { b: null, ok: false, eventos: null }; }
  };

  /** Bloqueos del panel como horarios ocupados (un bloqueo de sucursal ocupa a todos sus barberos). */
  const ocupadosPorBloqueos = (bl: Bloqueo[]): Ocupado[] => bl.flatMap((b) =>
    (b.barbero ? [b.barbero] : profesionalesDe(d.neg, b.sucursal).map((p) => p.id)).map((barbero) => ({ barbero, inicio: b.inicio, fin: b.fin })));

  /**
   * Si la barbería borró en Google Calendar el evento de un turno, el turno se cancela solo y el horario se libera.
   * Antes de cancelar se confirma con Google que el evento ya no existe (si lo movieron de horario, se deja como está).
   * Devuelve cuántos turnos canceló.
   */
  const sincronizarBorrados = async (desde: Date, hasta: Date, eventos: EventoGoogle[] | null): Promise<number> => {
    if (!d.calendario || !eventos) return 0;
    const ids = new Set(eventos.map((e) => e.id));
    const faltan = (await d.db.turnosConEvento(desde, hasta)).filter((t) => !ids.has(t.google_event_id)).slice(0, 20);
    let n = 0;
    for (const t of faltan) {
      try {
        if (await d.calendario.existe(t.google_event_id)) continue;
        if ((await d.db.panelCancelar(t.id, "calendario")).resultado === "cancelado") n++;
      } catch (e) { log("No se pudo revisar el evento " + t.google_event_id + ":", (e as Error).message); }
    }
    return n;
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
    const [ocup0, cal, bl] = await Promise.all([d.db.ocupados(desde, hasta, pros), bloqueosCalendario(desde, hasta), d.db.bloqueosEn(desde, hasta)]);
    let ocup = ocup0;
    if (await sincronizarBorrados(desde, hasta, cal.eventos)) ocup = await d.db.ocupados(desde, hasta, pros);
    const dias = disponibilidad({
      neg: d.neg, sucursal: v.sucursal, servicio: v.servicio, barbero: v.barbero, desde: v.desde, dias: v.dias,
      bloqueos: unirOcupados([...ocup, ...ocupadosPorBloqueos(bl)], cal.b), ahora: ya,
    });
    return json(req, 200, { ok: true, dias, calendario: cal.ok });
  });

  /** Crea el evento del turno en Google Calendar y guarda su id. Si Google falla, el turno queda igual. */
  const eventoDeTurno = async (t: {
    id: string; codigo: string; barbero: string; sucursal: string; servicio: string; inicio: Date; fin: Date;
    nombre: string; telefono: string; nota: string; origen: "web" | "panel"; sobreturno: boolean;
  }): Promise<boolean> => {
    if (!d.calendario) return false;
    const servicio = nombreDe(d.neg.servicios, t.servicio), barbero = nombreDe(d.neg.profesionales, t.barbero);
    const suc = d.neg.sucursales.find((s) => s.id === t.sucursal)!;
    try {
      const eventId = await d.calendario.crear({
        summary: `${barbero} · ${servicio} — ${t.nombre}${t.sobreturno ? " (sobreturno)" : ""} [${t.codigo}]`,
        location: `${suc.nombre} — ${suc.direccion}`,
        description: [
          `Código: ${t.codigo}`, `Cliente: ${t.nombre}`,
          t.telefono ? `WhatsApp: ${t.telefono} → https://wa.me/${numeroWhatsApp(t.telefono)}` : "",
          `Servicio: ${servicio}`, `Barbero: ${barbero}`, `Sucursal: ${suc.nombre}`,
          t.nota ? `Comentario: ${t.nota}` : "", "",
          t.origen === "web" ? "Reservado desde la página." : t.sobreturno ? "Sobreturno cargado desde el panel." : "Cargado desde el panel de la barbería.",
        ].filter((l, i, a) => l !== "" || (i > 0 && a[i - 1] !== "")).join("\n"),
        start: { dateTime: t.inicio.toISOString(), timeZone: "America/Argentina/Buenos_Aires" },
        end: { dateTime: t.fin.toISOString(), timeZone: "America/Argentina/Buenos_Aires" },
        extendedProperties: { private: { turno_id: t.id, barbero: t.barbero, codigo: t.codigo } },
      });
      await d.db.guardarEvento(t.id, eventId);
      return true;
    } catch (e) { log("Turno " + t.codigo + " guardado pero sin evento en Google:", (e as Error).message); return false; }
  };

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
      if (e instanceof ErrorBase && (e.code === "23P01" || e.code === "40P01")) return error(req, 409, "ocupado", MENSAJE_OCUPADO);
      if (e instanceof ErrorBase && /bloqueado/.test(e.message)) return error(req, 409, "ocupado", MENSAJE_OCUPADO);
      if (e instanceof ErrorBase && /limite_telefono/.test(e.message))
        return error(req, 429, "limite", `Ya hiciste ${d.neg.maxReservasPorTelefonoDia} reservas hoy con este número. Si necesitás otra, escribinos por WhatsApp.`);
      if (e instanceof ErrorBase && e.code === "23514") return error(req, 400, "datos", "Revisá los datos e intentá de nuevo.");
      throw e;
    }

    const cancelarUrl = `${d.siteUrl.replace(/\/$/, "")}/cancelar/?t=${token}`;
    const servicio = nombreDe(d.neg.servicios, r.servicio), barbero = nombreDe(d.neg.profesionales, r.barbero);
    const suc = d.neg.sucursales.find((s) => s.id === r.sucursal)!;

    // Evento en el calendario de la barbería. Si Google falla, el turno igual queda reservado.
    const enCalendario = await eventoDeTurno({ ...r, id: turno.id, codigo: turno.codigo, origen: "web", sobreturno: false });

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
      // Se busca con el link (?t=) o, si el cliente lo perdió, con el código del turno + su número de WhatsApp.
      const p = new URL(req.url).searchParams;
      let t = p.get("t"), porCodigo = false;
      if (!t && p.has("codigo")) {
        const codigo = String(p.get("codigo")).trim().toUpperCase(), tel = String(p.get("telefono") || "").replace(/\D/g, "");
        if (!/^[A-Z2-9]{6}$/.test(codigo) || tel.length < 8 || tel.length > 15)
          return error(req, 400, "datos", "Revisá el código (6 letras y números) y tu número de WhatsApp.");
        t = await d.db.tokenPorCodigo(codigo, tel);
        if (!t) return error(req, 404, "no_encontrado", "No encontramos un turno con ese código y ese número. Revisalos o escribinos por WhatsApp.");
        porCodigo = true;
      }
      if (!tokenValido(t)) return error(req, 404, "no_encontrado", "No encontramos ese turno. Revisá el link.");
      const turno = await d.db.turnoPorToken(t);
      if (!turno) return error(req, 404, "no_encontrado", "No encontramos ese turno. Revisá el link.");
      const limite = new Date(turno.inicio.getTime() - plazoMin * 60000);
      return json(req, 200, {
        ok: true, estado: turno.estado, turno: { ...infoTurno(turno), nombre: turno.nombre.split(" ")[0] },
        puedeCancelar: turno.estado === "confirmado" && ahora() < limite, plazoCancelacionHoras: plazoMin / 60,
        ...(porCodigo ? { t } : {}),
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
    if (r.resultado === "cancelado" && d.avisar) {
      // Aviso al celular de la barbería. Si falla, la cancelación igual queda hecha (y figura en el panel).
      try {
        const v = await d.db.turnoPorToken(b.t), i = infoTurno(r);
        await d.avisar({
          titulo: `Turno cancelado · ${i.sucursal}`,
          mensaje: `${v?.nombre ?? "Un cliente"} canceló su turno del ${i.dia} a las ${i.hora} hs con ${i.barbero} (${i.servicio}). Código ${i.codigo}. El horario ya quedó libre en la página.`,
          etiquetas: ["x"], link: d.siteUrl.replace(/\/$/, "") + "/panel/",
        });
      } catch (e) { log("Turno " + r.codigo + " cancelado pero no se pudo avisar a la barbería:", (e as Error).message); }
    }
    const mensajes = {
      cancelado: "Listo, tu turno quedó cancelado. Ese horario ya está libre para otra persona.",
      ya_cancelado: "Este turno ya estaba cancelado.",
      fuera_de_plazo: `Ya pasó el plazo para cancelar online (${plazoMin / 60} horas antes). Escribinos por WhatsApp.`,
    } as const;
    return json(req, 200, { ok: r.resultado === "cancelado", resultado: r.resultado, mensaje: mensajes[r.resultado], turno: infoTurno(r), plazoCancelacionHoras: plazoMin / 60 });
  });

  /* ----------------------------- panel ------------------------------ */
  // Para la barbería: ver los turnos (con nombre y WhatsApp del cliente) y cancelarlos sin plazo.
  // Protegido con una clave larga que solo tiene la barbería (secret PANEL_CLAVE).
  const resumen = async (s: string) => new Uint8Array(await crypto.subtle.digest("SHA-256", new TextEncoder().encode(s)));
  const claveCorrecta = async (intento: string) => {
    if (!d.panelClave) return false;
    const [a, b] = await Promise.all([resumen(intento), resumen(d.panelClave)]);
    let dif = 0; for (let i = 0; i < a.length; i++) dif |= a[i] ^ b[i];
    return dif === 0;
  };
  const vistaPanel = (t: TurnoPanel) => {
    const fecha = fechaAR(t.inicio);
    return {
      id: t.id, codigo: t.codigo, fecha, dia: fechaCorta(fecha), hora: horaAR(t.inicio), horaFin: horaAR(t.fin),
      barberoId: t.barbero, barbero: nombreDe(d.neg.profesionales, t.barbero),
      sucursalId: t.sucursal, sucursal: nombreDe(d.neg.sucursales, t.sucursal),
      servicio: nombreDe(d.neg.servicios, t.servicio), nombre: t.nombre, telefono: t.telefono || "", whatsapp: t.telefono ? numeroWhatsApp(t.telefono) : "", nota: t.nota || "",
      sobreturno: t.sobreturno, origen: t.origen,
      estado: t.estado, canceladoPor: t.cancelado_por, canceladoAt: t.cancelado_at?.toISOString() ?? null,
      creado: t.created_at.toISOString(),
    };
  };

  const vistaBloqueo = (x: Bloqueo) => {
    const fecha = fechaAR(x.inicio);
    return {
      id: x.id, fecha, desde: horaAR(x.inicio), hasta: horaAR(x.fin), todoElDia: x.fin.getTime() - x.inicio.getTime() >= 864e5,
      inicio: x.inicio.toISOString(), fin: x.fin.toISOString(),
      sucursalId: x.sucursal, barberoId: x.barbero, barbero: x.barbero ? nombreDe(d.neg.profesionales, x.barbero) : null, motivo: x.motivo || "",
    };
  };
  /** Eventos cargados a mano en Google Calendar (almuerzos, feriados...), para mostrarlos en la agenda. */
  const vistaEventoGoogle = (ev: EventoGoogle) => {
    const p = ev.extendedProperties?.private;
    if (ev.status === "cancelled" || ev.transparency === "transparent" || p?.turno_id || p?.bloqueo_id) return null;
    const ini = ev.start?.dateTime ? new Date(ev.start.dateTime) : ev.start?.date ? instante(ev.start.date) : null;
    const fin = ev.end?.dateTime ? new Date(ev.end.dateTime) : ev.end?.date ? instante(ev.end.date) : null;
    if (!ini || !fin || isNaN(ini.getTime()) || isNaN(fin.getTime()) || fin <= ini) return null;
    return { titulo: (ev.summary || "Ocupado").slice(0, 80), inicio: ini.toISOString(), fin: fin.toISOString(), barberos: barberosDelTitulo(d.neg, ev.summary || ""), todoElDia: !ev.start?.dateTime };
  };
  const validarTurnoPanel = (b: Record<string, unknown>, ya: Date):
    { ok: true; datos: { barbero: string; sucursal: string; servicio: string; inicio: Date; fin: Date; nombre: string; telefono: string; nota: string; sobreturno: boolean } }
    | { ok: false; mensaje: string } => {
    const txt = (v: unknown) => (typeof v === "string" ? v.trim() : "");
    const sucursal = txt(b.sucursal), barbero = txt(b.barbero), servicio = txt(b.servicio), fecha = txt(b.fecha), hora = txt(b.hora);
    const nombre = txt(b.nombre).replace(/\s+/g, " "), telefono = txt(b.telefono).replace(/\D/g, ""), nota = txt(b.nota);
    if (!d.neg.sucursales.some((s) => s.id === sucursal)) return { ok: false, mensaje: "Elegí la sucursal." };
    if (!profesionalesDe(d.neg, sucursal).some((p) => p.id === barbero)) return { ok: false, mensaje: "Elegí un barbero de esa sucursal." };
    const srv = d.neg.servicios.find((s) => s.id === servicio);
    if (!srv) return { ok: false, mensaje: "Elegí el servicio." };
    if (!esFecha(fecha) || !esHora(hora)) return { ok: false, mensaje: "Elegí el día y la hora." };
    const hoy = fechaAR(ya);
    if (fecha < sumarDias(hoy, -7) || fecha > sumarDias(hoy, 120)) return { ok: false, mensaje: "Esa fecha está fuera de la agenda." };
    if (nombre.length < 2 || nombre.length > 80 || /[<>]/.test(nombre)) return { ok: false, mensaje: "Escribí el nombre del cliente." };
    if (telefono && (telefono.length < 8 || telefono.length > 15)) return { ok: false, mensaje: "Revisá el WhatsApp (o dejalo vacío)." };
    if (nota.length > 300) return { ok: false, mensaje: "El comentario es demasiado largo." };
    const inicio = instante(fecha, hora), fin = new Date(inicio.getTime() + srv.min * 60000);
    return { ok: true, datos: { sucursal, barbero, servicio, inicio, fin, nombre, telefono, nota, sobreturno: b.sobreturno === true } };
  };

  const panelH = envolver(async (req) => {
    if (req.method !== "POST") return error(req, 405, "metodo", "Usá POST.");
    if (!d.panelClave || d.panelClave.length < 12) return error(req, 503, "sin_panel", "El panel todavía no está activado.");
    const b = await leerJson(req);
    if (!b) return error(req, 400, "datos", "Datos inválidos.");
    if (!(await claveCorrecta(String(b.clave ?? "")))) {
      await new Promise((r) => setTimeout(r, 800)); // frena a quien prueba claves al azar
      return error(req, 401, "clave", "La clave no es correcta.");
    }
    const ya = ahora();

    if (b.accion === "entrar") return json(req, 200, { ok: true });

    if (b.accion === "listar") {
      const desde = esFecha(b.desde) ? b.desde : fechaAR(ya);
      const dias = Math.min(31, Math.max(1, Math.floor(Number(b.dias) || 7)));
      const ini = instante(desde), fin = instante(sumarDias(desde, dias));
      const cal = await bloqueosCalendario(ini, fin);
      const borrados = await sincronizarBorrados(ini, fin, cal.eventos);
      const [turnos, cancelaciones, bl] = await Promise.all([
        d.db.panelTurnos(ini, fin), d.db.panelCancelaciones(new Date(ya.getTime() - 3 * 864e5)), d.db.bloqueosEn(ini, fin),
      ]);
      return json(req, 200, {
        ok: true, hoy: fechaAR(ya), desde, dias, calendario: cal.ok, borradosDelCalendario: borrados,
        turnos: turnos.map(vistaPanel), cancelaciones: cancelaciones.map(vistaPanel),
        bloqueos: bl.map(vistaBloqueo), eventosGoogle: (cal.eventos || []).map(vistaEventoGoogle).filter(Boolean),
      });
    }

    if (b.accion === "cancelar") {
      const id = String(b.id ?? "");
      if (!/^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i.test(id)) return error(req, 400, "datos", "Turno inválido.");
      const r = await d.db.panelCancelar(id, "barberia");
      if (r.resultado === "no_encontrado") return error(req, 404, "no_encontrado", "No encontramos ese turno.");
      if (r.resultado === "cancelado" && r.google_event_id && d.calendario) {
        try { await d.calendario.borrar(r.google_event_id); }
        catch (e) { log("Turno " + r.codigo + " cancelado desde el panel pero no se pudo borrar el evento:", (e as Error).message); }
      }
      return json(req, 200, {
        ok: true, resultado: r.resultado,
        turno: { ...infoTurno(r), nombre: r.nombre, telefono: r.telefono, whatsapp: r.telefono ? numeroWhatsApp(r.telefono) : null },
      });
    }

    if (b.accion === "crear") {
      const v = validarTurnoPanel(b, ya);
      if (!v.ok) return error(req, 400, "datos", v.mensaje);
      const t = v.datos, token = nuevoToken();
      let creado: { id: string; codigo: string };
      try {
        creado = await d.db.panelCrear({ ...t, token });
      } catch (e) {
        if (e instanceof ErrorBase && (e.code === "23P01" || e.code === "40P01")) {
          const c = await d.db.conflicto(t.barbero, t.inicio, t.fin);
          const barbero = nombreDe(d.neg.profesionales, t.barbero);
          return json(req, 409, {
            ok: false, error: "superpuesto",
            mensaje: c ? `${barbero} ya tiene a ${c.nombre} a las ${horaAR(c.inicio)}.` : `${barbero} ya tiene un turno en ese horario.`,
          });
        }
        if (e instanceof ErrorBase && e.code === "23514") return error(req, 400, "datos", "Revisá los datos del turno.");
        throw e;
      }
      const enCalendario = await eventoDeTurno({ ...t, ...creado, origen: "panel" });
      const fecha = fechaAR(t.inicio);
      return json(req, 201, {
        ok: true, enCalendario, codigo: creado.codigo,
        cancelarUrl: t.telefono ? `${d.siteUrl.replace(/\/$/, "")}/cancelar/?t=${token}` : null,
        turno: {
          id: creado.id, codigo: creado.codigo, fecha, dia: fechaCorta(fecha), hora: horaAR(t.inicio), horaFin: horaAR(t.fin),
          barberoId: t.barbero, barbero: nombreDe(d.neg.profesionales, t.barbero), sucursalId: t.sucursal, sucursal: nombreDe(d.neg.sucursales, t.sucursal),
          servicio: nombreDe(d.neg.servicios, t.servicio), nombre: t.nombre, telefono: t.telefono, whatsapp: t.telefono ? numeroWhatsApp(t.telefono) : "",
          nota: t.nota, estado: "confirmado", canceladoPor: null, canceladoAt: null, creado: ya.toISOString(), sobreturno: t.sobreturno, origen: "panel",
        },
      });
    }

    if (b.accion === "bloquear") {
      const suc = d.neg.sucursales.find((s) => s.id === b.sucursal);
      if (!suc) return error(req, 400, "datos", "Elegí la sucursal.");
      const barbero = b.barbero ? String(b.barbero) : null;
      if (barbero && !profesionalesDe(d.neg, suc.id).some((p) => p.id === barbero)) return error(req, 400, "datos", "Ese barbero no es de esa sucursal.");
      if (!esFecha(b.fecha)) return error(req, 400, "datos", "Elegí el día.");
      const todoElDia = b.todoElDia === true;
      if (!todoElDia && (!esHora(b.desde) || !esHora(b.hasta) || b.hasta <= b.desde)) return error(req, 400, "datos", "Revisá el horario: \"hasta\" tiene que ser después de \"desde\".");
      const motivo = typeof b.motivo === "string" ? b.motivo.trim().slice(0, 80) : "";
      const ini = todoElDia ? instante(b.fecha) : instante(b.fecha, b.desde as string);
      const fin = todoElDia ? instante(sumarDias(b.fecha, 1)) : instante(b.fecha, b.hasta as string);
      const id = await d.db.bloquear(suc.id, barbero, ini, fin, motivo);
      if (d.calendario) {
        try {
          const quien = barbero ? nombreDe(d.neg.profesionales, barbero) : `toda ${suc.nombre}`;
          const evId = await d.calendario.crear({
            summary: `Bloqueado · ${quien}${motivo ? " — " + motivo : ""}`,
            location: suc.nombre, description: "Horario bloqueado desde el panel de la barbería. Para liberarlo, quitalo desde el panel.",
            ...(todoElDia
              ? { start: { date: b.fecha }, end: { date: sumarDias(b.fecha, 1) } }
              : { start: { dateTime: ini.toISOString(), timeZone: "America/Argentina/Buenos_Aires" }, end: { dateTime: fin.toISOString(), timeZone: "America/Argentina/Buenos_Aires" } }),
            extendedProperties: { private: { bloqueo_id: id } },
          });
          await d.db.bloqueoEvento(id, evId);
        } catch (e) { log("Bloqueo guardado pero sin evento en Google:", (e as Error).message); }
      }
      return json(req, 201, { ok: true, bloqueo: vistaBloqueo({ id, sucursal: suc.id, barbero, inicio: ini, fin, motivo }) });
    }

    if (b.accion === "estadisticas") {
      const e = await d.db.estadisticas(fechaAR(ya));
      const nombres = (lista: { id: string; nombre: string }[], o: unknown) =>
        Object.entries((o || {}) as Record<string, number>).map(([id, n]) => ({ id, nombre: nombreDe(lista, id), n })).sort((a, z) => z.n - a.n);
      return json(req, 200, {
        ok: true, ...e, hoy: fechaAR(ya), turnosHoy: e.hoy,
        porBarbero: nombres(d.neg.profesionales, e.porBarbero), porSucursal: nombres(d.neg.sucursales, e.porSucursal),
        porServicio: nombres(d.neg.servicios, e.porServicio),
      });
    }

    if (b.accion === "desbloquear") {
      const id = String(b.id ?? "");
      if (!/^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i.test(id)) return error(req, 400, "datos", "Bloqueo inválido.");
      const ev = await d.db.desbloquear(id);
      if (ev === null) return error(req, 404, "no_encontrado", "Ese bloqueo ya no existe.");
      if (ev && d.calendario) {
        try { await d.calendario.borrar(ev); } catch (e) { log("No se pudo borrar el evento del bloqueo:", (e as Error).message); }
      }
      return json(req, 200, { ok: true });
    }

    return error(req, 400, "datos", "Acción desconocida.");
  });

  return { disponibilidad: disponibilidadH, reservar: reservarH, cancelar: cancelarH, panel: panelH };
}
