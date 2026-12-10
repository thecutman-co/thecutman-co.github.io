# Activar el sistema de turnos (Supabase + Google Calendar)

## Qué es cada cosa

- **Supabase** es un servicio en internet que le da a la página una **base de datos** (donde se guardan los turnos) y **funciones** (programas chiquitos que corren en sus servidores). Es lo que impide que dos personas reserven el mismo horario. Tiene un **plan gratis** que alcanza para la barbería.
- **La cuenta de servicio de Google** es un "usuario robot" que puede escribir en el Google Calendar de la barbería: crea el evento cuando alguien reserva y lo borra cuando cancela.
- Las **claves** de las dos cosas se guardan como *secrets* (secretos) en Supabase y en GitHub. **Nunca** van en la página ni se mandan por WhatsApp.

Se hace una sola vez y lleva unos **40 minutos**. Conviene hacerlo desde una **computadora**.

> Los botones están en español y, entre paréntesis, en inglés. **Supabase solo está en inglés.** Si Chrome ofrece traducir alguna de estas páginas, tocá **No traducir** (Never translate).

---

## Parte 1: Crear el proyecto en Supabase (10 minutos)

1. Entrá a https://supabase.com y tocá **Start your project**.
2. Elegí **Continue with GitHub** y entrá con tu cuenta de GitHub. Es lo más fácil: no hace falta otra contraseña.
3. Tocá **New project** y completá:
   - **Name:** `thecutman-turnos`
   - **Database Password:** tocá **Generate a password** y **copiá la contraseña en un lugar seguro**. La vas a necesitar en la parte 4.
   - **Region:** `South America (São Paulo)` (la más cercana a Argentina).
   - **Plan:** Free.
4. Tocá **Create new project** y esperá 1 o 2 minutos a que termine.
5. Copiá el **identificador del proyecto**: ⚙️ **Project Settings** → **General** → **Project ID**. Son unas 20 letras, por ejemplo `abcdefghijklmnopqrst`.
6. Creá un **token de acceso**: arriba a la derecha, tu foto → **Account preferences** → **Access Tokens** → **Generate new token** → nombre `github` → **Generate token**. **Copialo**: se muestra una sola vez.

Al final de esta parte tenés que tener anotados: la **contraseña de la base**, el **Project ID** y el **token de acceso**.

---

## Parte 2: Cuenta de servicio de Google (15 minutos)

La podés crear con **tu** cuenta de Google: la barbería solo le comparte su calendario.

1. Entrá a https://console.cloud.google.com
2. Arriba, en el selector de proyecto → **Proyecto nuevo** (New project) → nombre `thecutman-turnos` → **Crear** (Create). Esperá y elegilo en el selector.
3. Activá el calendario: menú ☰ → **APIs y servicios** (APIs & Services) → **Biblioteca** (Library) → buscá **Google Calendar API** → **Habilitar** (Enable).
4. Creá la cuenta de servicio: menú ☰ → **IAM y administración** (IAM & Admin) → **Cuentas de servicio** (Service accounts) → **Crear cuenta de servicio** (Create service account).
   - Nombre: `turnos` → **Crear y continuar** (Create and continue) → no elijas ningún rol → **Listo** (Done).
5. Creá la llave: tocá la cuenta `turnos@…` → pestaña **Claves** (Keys) → **Agregar clave** (Add key) → **Crear clave nueva** (Create new key) → **JSON** → **Crear** (Create).
   - Se descarga un archivo `.json`. **Ese archivo es la llave**: no lo subas a GitHub, no lo mandes por WhatsApp ni por mail.
   - Copiá el mail de la cuenta. Termina en `.iam.gserviceaccount.com`, por ejemplo `turnos@thecutman-turnos.iam.gserviceaccount.com`.
6. **La barbería comparte su calendario** con ese mail (lo pueden hacer ellos o vos con su cuenta):
   - **calendar.google.com** → ⚙️ **Configuración** (Settings) → a la izquierda, su calendario → **Compartir con personas específicas** (Share with specific people) → **Agregar personas** (Add people) → pegar el mail de la cuenta de servicio → permiso **Hacer cambios en eventos** (Make changes to events) → **Enviar** (Send).
   - Si Google avisa que el mail es "externo", aceptá: es normal.
7. Anotá el **ID del calendario**: en esa misma página, más abajo, **Integrar el calendario** (Integrate calendar) → **ID del calendario** (Calendar ID). Casi siempre es el Gmail de la barbería.

> Si al crear la clave aparece un error de "política de la organización", la cuenta de Google pertenece a una empresa que lo bloquea. Probá con una cuenta de Gmail personal.

---

## Parte 3: Cargar las claves de Google en Supabase (5 minutos)

En Supabase: menú de la izquierda → **Edge Functions** → **Secrets** → **Add new secret** (uno por uno):

| Name | Value |
|---|---|
| `GOOGLE_SERVICE_ACCOUNT` | **Todo** el contenido del archivo `.json`. Abrilo con el Bloc de notas (o TextEdit), seleccioná todo, copiá y pegá. |
| `GOOGLE_CALENDAR_ID` | El ID del calendario de la parte 2, paso 7 |
| `SITE_URL` | `https://thecutman-co.github.io` |

Tocá **Save**. Después borrá el archivo `.json` de Descargas o guardalo en un lugar seguro: ya está cargado en Supabase.

---

## Parte 4: Subir el sistema desde GitHub (5 minutos, sin instalar nada)

1. Entrá al repositorio https://github.com/thecutman-co/thecutman-co.github.io
2. **Configuración** (Settings) → **Secretos y variables** (Secrets and variables) → **Acciones** (Actions) → **Nuevo secreto del repositorio** (New repository secret). Cargá estos tres:

   | Nombre | Valor |
   |---|---|
   | `SUPABASE_ACCESS_TOKEN` | El token de acceso de la parte 1, paso 6 |
   | `SUPABASE_PROJECT_REF` | El Project ID de la parte 1, paso 5 |
   | `SUPABASE_DB_PASSWORD` | La contraseña de la base de la parte 1, paso 3 |

3. Pestaña **Acciones** (Actions) → a la izquierda, **Subir sistema de turnos** → **Ejecutar flujo de trabajo** (Run workflow) → **Ejecutar** (Run workflow).
4. En 2 o 3 minutos tiene que aparecer el ✅. Abrí el último paso, **Probar que respondan**: al final dice **la dirección para data.js**, por ejemplo `https://abcdefghijklmnopqrst.supabase.co/functions/v1`.

> **Si sale ❌:** abrí el paso que falló y mandale una captura a quien hizo la página.
>
> **Otra forma (desde una compu con Node.js):** en la carpeta del repositorio, `npx supabase login`, `npx supabase link --project-ref TU_PROJECT_ID`, `npx supabase db push` y `npx supabase functions deploy`.

---

## Parte 5: Activarlo en la página (2 minutos)

En `data.js`, completá la dirección del paso anterior:

```js
reservas: {
  funcionesUrl: "https://abcdefghijklmnopqrst.supabase.co/functions/v1",
```

Guardá con **Confirmar cambios** (Commit changes). En 1 o 2 minutos, la página empieza a usar el sistema de turnos.

---

## Parte 6: La prueba (10 minutos, con la barbería)

1. **Reservá** un turno desde el celular, a nombre de **PRUEBA**. Tiene que aparecer el **código**, el **link para cancelar** y el botón de **WhatsApp**.
2. Fijate que el turno **aparezca en el Google Calendar** de la barbería y que ese horario **ya no se ofrezca** para ese barbero.
3. Que la barbería **bloquee un horario a mano** en su calendario, con el nombre del barbero en el título (por ejemplo, "Almuerzo Javier"). Recargá la página: ese horario tiene que desaparecer para él.
4. Tocá **Recibir mi turno por WhatsApp**: el mensaje tiene que salir con el servicio, el día, la hora, el código y el link.
5. **Abrí el link para cancelar** y cancelá: el evento tiene que borrarse del calendario y el horario tiene que volver a aparecer.
6. Borrá el evento de prueba del paso 3.

---

## Para el día a día

- **Los turnos se ven en Google Calendar**, en la app del celular. Cada evento tiene el nombre del cliente, su WhatsApp, el servicio y el código.
- **Bloquear horarios:** evento con el nombre del barbero en el título ("Almuerzo Javier", "Médico Diego") → bloquea solo a él. Sin nombres ("Feriado", "Cerrado") → bloquea a todos. Eventos de todo el día → bloquean el día entero.
- **Cancelar un turno a pedido del cliente** (por ejemplo, por WhatsApp fuera de plazo): en Supabase → **Table Editor** → `turnos` → buscá el código → cambiá `estado` a `cancelado`, y borrá el evento del calendario.
- **Plazo para cancelar online:** 2 horas (`plazoCancelacionHoras` en `data.js`).
- **Anti-spam:** máximo 3 reservas por teléfono por día y un campo trampa para robots.

## Si cambian servicios, duraciones, barberos u horarios

El sistema de turnos usa esos datos para calcular los horarios. Después de cambiarlos en `data.js`:

1. Correr `node scripts/generar-config-funciones.js` (actualiza `supabase/functions/_shared/negocio.json`).
2. Subir los cambios y volver a ejecutar **Subir sistema de turnos** en **Acciones** (Actions).

Mientras no se haga, GitHub **no publica** la página y lo avisa con un ❌, así la página y el sistema nunca quedan desfasados. **Los precios no hace falta**: se cambian solo en `data.js`.

## Costos y límites

- **Supabase, plan gratis:** alcanza de sobra para una barbería. Los límites exactos los muestra Supabase en **Usage**.
- En el plan gratis, Supabase **pausa** los proyectos que pasan una semana sin uso. Para que no pase, el repositorio tiene una tarea automática (**Mantener activo el sistema de turnos**) que consulta los horarios cada 3 días.
- **Google Calendar y la cuenta de servicio:** gratis.
