// Avisos al celular de la barbería cuando un cliente cancela desde la página.
// Usa ntfy (app gratuita para Android y iPhone): la barbería se suscribe a un "tema" secreto
// y le llegan notificaciones push. El tema es un secret de Supabase (NTFY_TEMA): nunca está en la página.

export interface Aviso { titulo: string; mensaje: string; etiquetas?: string[]; link?: string }
export type Avisador = (a: Aviso) => Promise<void>;

export function avisadorNtfy(o: { tema: string; servidor?: string; fetch?: typeof fetch }): Avisador {
  const f = o.fetch ?? fetch;
  const servidor = (o.servidor || "https://ntfy.sh").replace(/\/$/, "");
  return async (a) => {
    const r = await f(servidor, {
      method: "POST", signal: AbortSignal.timeout(5000),
      headers: { "content-type": "application/json" },
      body: JSON.stringify({ topic: o.tema, title: a.titulo, message: a.mensaje, tags: a.etiquetas ?? [], priority: 4, ...(a.link ? { click: a.link } : {}) }),
    });
    if (!r.ok) throw new Error("ntfy " + r.status);
  };
}
