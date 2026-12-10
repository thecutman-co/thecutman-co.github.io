// Fechas y horas en la zona de Argentina (America/Argentina/Buenos_Aires, UTC-3 todo el año).
// Se trabaja con fechas "YYYY-MM-DD" y horas "HH:MM" del lado de la barbería, y con Date (instantes) para comparar.

const OFFSET_MIN = -180; // Argentina no usa horario de verano desde 2009
const OFFSET_TXT = "-03:00";

export const esFecha = (s: unknown): s is string => typeof s === "string" && /^\d{4}-\d{2}-\d{2}$/.test(s) && !isNaN(Date.parse(s + "T00:00:00Z"));
export const esHora = (s: unknown): s is string => typeof s === "string" && /^([01]\d|2[0-3]):[0-5]\d$/.test(s);

/** Instante de una fecha y hora de Argentina. */
export const instante = (fecha: string, hora = "00:00"): Date => new Date(`${fecha}T${hora}:00${OFFSET_TXT}`);

/** Fecha de Argentina ("YYYY-MM-DD") de un instante. */
export const fechaAR = (d: Date): string => new Date(d.getTime() + OFFSET_MIN * 60000).toISOString().slice(0, 10);

/** Hora de Argentina ("HH:MM") de un instante. */
export const horaAR = (d: Date): string => new Date(d.getTime() + OFFSET_MIN * 60000).toISOString().slice(11, 16);

/** Día de la semana de una fecha (0 = domingo ... 6 = sábado). */
export const diaSemana = (fecha: string): number => new Date(fecha + "T00:00:00Z").getUTCDay();

export const sumarDias = (fecha: string, n: number): string => {
  const d = new Date(fecha + "T00:00:00Z");
  d.setUTCDate(d.getUTCDate() + n);
  return d.toISOString().slice(0, 10);
};

export const aMinutos = (hora: string): number => { const [h, m] = hora.split(":").map(Number); return h * 60 + m; };
export const deMinutos = (min: number): string => String(Math.floor(min / 60)).padStart(2, "0") + ":" + String(min % 60).padStart(2, "0");

const DIAS = ["domingo", "lunes", "martes", "miércoles", "jueves", "viernes", "sábado"];
/** "Martes 15/12" */
export const fechaCorta = (fecha: string): string => {
  const dia = DIAS[diaSemana(fecha)];
  return dia[0].toUpperCase() + dia.slice(1) + " " + fecha.slice(8, 10) + "/" + fecha.slice(5, 7);
};
