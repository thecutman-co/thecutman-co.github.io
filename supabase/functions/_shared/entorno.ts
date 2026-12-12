// Arma las funciones con la configuración real (secrets de Supabase).
//
// Secrets que hay que cargar en Supabase (ver CONFIGURAR-RESERVAS.md):
//   GOOGLE_SERVICE_ACCOUNT  → el JSON completo de la cuenta de servicio de Google
//   GOOGLE_CALENDAR_ID      → el calendario de la barbería (normalmente su Gmail)
//   SITE_URL                → https://thecutman-co.github.io
//   ALLOWED_ORIGINS         → (opcional) sitios que pueden usar las funciones, separados por coma
//   PANEL_CLAVE             → clave del panel de la barbería (/panel/), mínimo 12 caracteres
//   NTFY_TEMA               → (opcional) tema secreto de ntfy para avisar al celular cuando un cliente cancela
// Supabase ya da solos: SUPABASE_URL y SUPABASE_SERVICE_ROLE_KEY.
import negocio from "./negocio.json" with { type: "json" };
import { avisadorNtfy } from "./avisos.ts";
import { dbSupabase } from "./db.ts";
import { GoogleCalendar } from "./google.ts";
import { crearHandlers } from "./handlers.ts";
import type { Negocio } from "./logica.ts";

export function handlersDesdeEntorno() {
  const env = (k: string) => Deno.env.get(k)?.trim() || "";
  const siteUrl = env("SITE_URL") || "https://thecutman-co.github.io";
  const cuenta = env("GOOGLE_SERVICE_ACCOUNT"), calendarId = env("GOOGLE_CALENDAR_ID");
  let calendario = null;
  if (cuenta && calendarId) {
    const cred = JSON.parse(cuenta);
    calendario = new GoogleCalendar({ credenciales: { client_email: cred.client_email, private_key: cred.private_key }, calendarId });
  } else {
    console.warn("Google Calendar sin configurar: falta GOOGLE_SERVICE_ACCOUNT o GOOGLE_CALENDAR_ID.");
  }
  const clave = env("SUPABASE_SERVICE_ROLE_KEY") || env("SUPABASE_SECRET_KEY");
  return crearHandlers({
    neg: negocio as unknown as Negocio,
    db: dbSupabase(env("SUPABASE_URL"), clave),
    calendario,
    siteUrl,
    panelClave: env("PANEL_CLAVE"),
    avisar: env("NTFY_TEMA") ? avisadorNtfy({ tema: env("NTFY_TEMA"), servidor: env("NTFY_SERVIDOR") }) : null,
    origenes: (env("ALLOWED_ORIGINS") || siteUrl).split(",").map((s) => s.trim().replace(/\/$/, "")).filter(Boolean),
  });
}
