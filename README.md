# The Cutman Co. — Reservá tu turno

Página web de **The Cutman Co. — Barber & Outfitters** (Tigre, Buenos Aires) para reservar turnos online.

**Cómo se reserva:** sucursal → servicio → día y horario → barbero disponible → datos → turno agendado en Google Calendar.

## Guías

| Para | Guía |
|---|---|
| Los dueños: cambiar precios, servicios, barberos, fotos y horarios | [GUIA-PARA-LOS-DUENOS.md](GUIA-PARA-LOS-DUENOS.md) |
| Activar el sistema de turnos (Supabase + Google Calendar) | [CONFIGURAR-RESERVAS.md](CONFIGURAR-RESERVAS.md) |
| Publicar la página gratis y entregarla | [PUBLICAR-Y-ENTREGAR.md](PUBLICAR-Y-ENTREGAR.md) |

## Archivos

| Archivo | Qué es |
|---|---|
| `data.js` | **Lo único que se edita normalmente:** precios, servicios, barberos, sucursales, horarios y WhatsApp |
| `img/` | Fotos |
| `index.html`, `styles.css`, `app.js` | La página: diseño y funcionamiento |
| `cancelar/`, `privacidad/` | Página para cancelar un turno (con su link o con código + número) y política de privacidad |
| `panel/` | Panel de la barbería: agenda por barbero, números del año, cargar turnos y sobreturnos, bloquear horarios, quién canceló, cancelar y avisar al cliente (entra con la clave `PANEL_CLAVE`) |
| `supabase/` | Sistema de turnos: base de datos (`migrations/`), funciones (`functions/`) y pruebas (`tests/`) |
| `scripts/generar-config-funciones.js` | Pasa los datos de `data.js` a las funciones del sistema de turnos |
| `scripts/validar-datos.js` | Revisa `data.js` antes de publicar |
| `.github/workflows/publicar.yml` | Revisa y publica automáticamente en GitHub Pages |

## Probarla en la compu

Abrí `index.html` en el navegador.

## Cómo llegan los turnos

- **Con el sistema de turnos** (`reservas.funcionesUrl` en `data.js`): solo se muestran los horarios libres (descuenta los turnos reservados y lo bloqueado en el Google Calendar de la barbería). Al reservar, el horario queda bloqueado, se crea el evento en el calendario y el cliente recibe un código, un link para cancelar y un botón de WhatsApp.
- **Sin el sistema** (`funcionesUrl` vacío): se ofrecen todos los horarios del local y el pedido llega por WhatsApp para que la barbería lo confirme.

El número de WhatsApp está en un solo lugar: `whatsapp` en `data.js`.
