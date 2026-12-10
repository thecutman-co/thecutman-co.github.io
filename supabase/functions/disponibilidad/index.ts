// Edge Function "disponibilidad" de The Cutman Co. La lógica está en ../_shared/handlers.ts
import { handlersDesdeEntorno } from "../_shared/entorno.ts";

Deno.serve(handlersDesdeEntorno().disponibilidad);
