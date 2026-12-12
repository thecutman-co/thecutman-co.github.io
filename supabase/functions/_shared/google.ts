// Google Calendar con una cuenta de servicio (service account).
// La clave privada viene de un secret de la Edge Function: nunca está en la página ni en el repositorio.
import type { EventoGoogle } from "./logica.ts";

export interface CredencialesGoogle { client_email: string; private_key: string }

export interface Calendario {
  eventos(desde: Date, hasta: Date): Promise<EventoGoogle[]>;
  crear(evento: Record<string, unknown>): Promise<string>;
  borrar(id: string): Promise<void>;
  /** false si el evento ya no existe (lo borraron en Google Calendar). */
  existe(id: string): Promise<boolean>;
}

const b64url = (data: Uint8Array | string) => {
  const bytes = typeof data === "string" ? new TextEncoder().encode(data) : data;
  let s = ""; for (const b of bytes) s += String.fromCharCode(b);
  return btoa(s).replace(/\+/g, "-").replace(/\//g, "_").replace(/=+$/, "");
};

const pemADer = (pem: string) => {
  const b64 = pem.replace(/-----[^-]+-----/g, "").replace(/\\n/g, "").replace(/\s+/g, "");
  return Uint8Array.from(atob(b64), (c) => c.charCodeAt(0));
};

export class GoogleCalendar implements Calendario {
  private token: { valor: string; vence: number } | null = null;
  private clave: Promise<CryptoKey> | null = null;

  constructor(private o: {
    credenciales: CredencialesGoogle; calendarId: string;
    fetch?: typeof fetch; oauthUrl?: string; apiUrl?: string; timeoutMs?: number;
  }) {}

  private get f() { return this.o.fetch ?? fetch; }
  private get oauthUrl() { return this.o.oauthUrl ?? "https://oauth2.googleapis.com/token"; }
  private get base() { return (this.o.apiUrl ?? "https://www.googleapis.com/calendar/v3") + "/calendars/" + encodeURIComponent(this.o.calendarId); }
  private senal() { return AbortSignal.timeout(this.o.timeoutMs ?? 8000); }

  /** Token de acceso (JWT firmado con RS256 → intercambio en oauth2), con caché hasta que vence. */
  private async acceso(): Promise<string> {
    if (this.token && this.token.vence > Date.now() + 60000) return this.token.valor;
    this.clave ??= crypto.subtle.importKey("pkcs8", pemADer(this.o.credenciales.private_key),
      { name: "RSASSA-PKCS1-v1_5", hash: "SHA-256" }, false, ["sign"]);
    const ahora = Math.floor(Date.now() / 1000);
    const cuerpo = b64url(JSON.stringify({ alg: "RS256", typ: "JWT" })) + "." + b64url(JSON.stringify({
      iss: this.o.credenciales.client_email, scope: "https://www.googleapis.com/auth/calendar",
      aud: this.oauthUrl, iat: ahora, exp: ahora + 3600,
    }));
    const firma = new Uint8Array(await crypto.subtle.sign("RSASSA-PKCS1-v1_5", await this.clave, new TextEncoder().encode(cuerpo)));
    const r = await this.f(this.oauthUrl, {
      method: "POST", signal: this.senal(),
      headers: { "content-type": "application/x-www-form-urlencoded" },
      body: new URLSearchParams({ grant_type: "urn:ietf:params:oauth:grant-type:jwt-bearer", assertion: cuerpo + "." + b64url(firma) }),
    });
    if (!r.ok) throw new Error("Google oauth " + r.status + ": " + (await r.text()).slice(0, 200));
    const j = await r.json();
    this.token = { valor: j.access_token, vence: Date.now() + (j.expires_in ?? 3600) * 1000 };
    return this.token.valor;
  }

  private async pedir(ruta: string, init: RequestInit = {}): Promise<Response> {
    return this.f(this.base + ruta, {
      ...init, signal: this.senal(),
      headers: { authorization: "Bearer " + (await this.acceso()), "content-type": "application/json", ...(init.headers || {}) },
    });
  }

  async eventos(desde: Date, hasta: Date): Promise<EventoGoogle[]> {
    const out: EventoGoogle[] = [];
    let pagina: string | undefined;
    do {
      const q = new URLSearchParams({ timeMin: desde.toISOString(), timeMax: hasta.toISOString(), singleEvents: "true", maxResults: "2500", showDeleted: "false" });
      if (pagina) q.set("pageToken", pagina);
      const r = await this.pedir("/events?" + q);
      if (!r.ok) throw new Error("Google events.list " + r.status + ": " + (await r.text()).slice(0, 200));
      const j = await r.json();
      out.push(...(j.items || []));
      pagina = j.nextPageToken;
    } while (pagina);
    return out;
  }

  async crear(evento: Record<string, unknown>): Promise<string> {
    const r = await this.pedir("/events", { method: "POST", body: JSON.stringify(evento) });
    if (!r.ok) throw new Error("Google events.insert " + r.status + ": " + (await r.text()).slice(0, 200));
    return (await r.json()).id;
  }

  async borrar(id: string): Promise<void> {
    const r = await this.pedir("/events/" + encodeURIComponent(id), { method: "DELETE" });
    // 404/410: ya no existe (alguien lo borró a mano): está bien.
    if (!r.ok && r.status !== 404 && r.status !== 410) throw new Error("Google events.delete " + r.status);
  }

  async existe(id: string): Promise<boolean> {
    const r = await this.pedir("/events/" + encodeURIComponent(id));
    if (r.status === 404 || r.status === 410) return false;
    if (!r.ok) throw new Error("Google events.get " + r.status);
    return (await r.json()).status !== "cancelled";
  }
}
