// Edge Function "panel" de The Cutman Co. (panel de la barbería). La lógica está en ../_shared/handlers.ts
import { handlersDesdeEntorno } from "../_shared/entorno.ts";

Deno.serve(handlersDesdeEntorno().panel);
