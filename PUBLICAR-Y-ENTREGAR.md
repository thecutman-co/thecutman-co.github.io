# Cómo publicar la página y entregársela a la barbería

La página se publica con **GitHub Pages**: es **gratis**, no tiene abono mensual y el link lleva el nombre de la barbería.

## Qué link va a tener

| Opción | Link | Recomendada |
|---|---|---|
| **A.** Organización de GitHub `thecutmanco` | `https://thecutmanco.github.io` | ✅ Sí: el link lleva el nombre de la barbería. La creás desde tu cuenta y después se la pasás a los dueños |
| **B.** Repositorio dentro de tu cuenta | `https://suarezzzsantiagoo-droid.github.io/thecutmanco/` | Sirve para mostrarla antes de vender |
| **C.** Dominio propio (opcional) | `https://thecutman.com.ar` | Se puede sumar después. GitHub no cobra nada, solo se paga el dominio una vez por año en NIC Argentina |

> El nombre `thecutmanco` puede estar ocupado en GitHub. En ese caso, probá `thecutmanco-ar` o `cutmanco`: el link sale de ese nombre.

---

## Opción A, paso a paso (la recomendada)

Una **organización** es una cuenta de empresa gratis que se maneja desde tu propia cuenta de GitHub: no hace falta otro mail ni otra contraseña.

### 1. Crear la organización

1. Con tu cuenta de GitHub, entrá a https://github.com/organizations/plan y elegí el plan **Free**.
2. En **Organization name** escribí **`thecutmanco`**. Si aparece en rojo que está ocupado, probá `thecutmanco-ar`.
3. En **Contact email** poné tu mail o el de la barbería.
4. En "This organization belongs to", elegí **"My personal account"**.
5. Aceptá los términos y tocá **Next**. Si te ofrece agregar miembros, tocá **Skip this step**.

### 2. Crear el repositorio

1. Dentro de la organización, tocá **"Create a new repository"**.
2. En **Repository name**, escribí exactamente **`thecutmanco.github.io`** (el nombre de la organización + `.github.io`).
3. Elegí **Public**. Es necesario para que GitHub Pages sea gratis. No hay ningún dato privado en los archivos.
4. **No** marques "Add a README". Tocá **"Create repository"**.

### 3. Subir los archivos

Hay dos formas:

- **Que lo suba Claude (más fácil):** entrá a https://github.com/apps/claude/installations/select_target, elegí la organización **thecutmanco**, marcá **"All repositories"** y tocá **Install**. Después pedime que lo suba.
- **A mano:** en el repositorio vacío, tocá **"uploading an existing file"** y arrastrá **todo el contenido** de la carpeta `thecutmanco` (no la carpeta en sí). Fijate que se suba la carpeta oculta **`.github`**: en Mac, para ver las carpetas ocultas se aprieta **Cmd + Shift + .** en el Finder.

### 4. Activar la publicación

1. En el repositorio, entrá a **Settings → Pages**.
2. En **Build and deployment → Source**, elegí **"GitHub Actions"**.
3. Entrá a la pestaña **Actions**. Si no arrancó sola, abrí **"Revisar y publicar"** y tocá **"Run workflow"**.
4. En 1 o 2 minutos aparece el ✅ y la página queda online en `https://thecutmanco.github.io`.

### 5. Conectar Google Calendar

Seguí `INSTRUCCIONES-GOOGLE-CALENDAR.md` con la **cuenta de Google de la barbería**. Al final pegás la URL en `data.js` como `apiUrl`. Hasta que se haga, la página funciona **solo con WhatsApp**: se ofrecen todos los horarios del local, el cliente manda el pedido por WhatsApp y la barbería se lo confirma a mano.

> Antes de entregarla, reservá **un turno de prueba real**, fijate que aparezca en el calendario y borralo.

### 6. Entregar

Para que la página quede a nombre de los dueños:

1. Que creen su propia cuenta en https://github.com/signup (gratis) y te pasen su nombre de usuario.
2. En la organización: **Settings → Members** (o la pestaña **People**) → **Invite member** → su usuario → rol **Owner**.
3. Cuando acepten, ya son dueños de la página. Vos podés quedarte como miembro para darles soporte, o salir.

Y dales:
- El acceso a la **cuenta de Google** donde está el calendario.
- La guía **`GUIA-PARA-LOS-DUENOS.md`**, que GitHub muestra con formato al abrirla.
- El link de la página, para poner en el Instagram (en la bio o en el Linktree, reemplazando el de AgendaPro).

---

## Opción B: mostrarla primero desde tu cuenta

1. En tu cuenta (`suarezzzsantiagoo-droid`), creá un repositorio **público** llamado **`thecutmanco`**.
2. Seguí los pasos 3 y 4 de arriba.
3. El link queda en `https://suarezzzsantiagoo-droid.github.io/thecutmanco/`.

Cuando la vendas, podés **transferirles el repositorio**: Settings → General → abajo de todo, **"Transfer ownership"** → a la cuenta de la barbería. Después renombralo a `thecutmanco.github.io` para que el link quede como en la opción A.

---

## Opción C: dominio propio (opcional)

1. Comprá el dominio, por ejemplo `thecutman.com.ar`, en https://nic.ar.
2. En GitHub: Settings → Pages → **Custom domain**, escribí el dominio y guardá.
3. En NIC Argentina, configurá los DNS como indica la ayuda de GitHub ("Managing a custom domain for your GitHub Pages site").
4. Activá **"Enforce HTTPS"** en Settings → Pages.

---

## Costos

| Concepto | Costo |
|---|---|
| GitHub Pages (la página online) | Gratis |
| Google Calendar + Apps Script (la agenda) | Gratis |
| WhatsApp, Google Maps | Gratis |
| Dominio `.com.ar` (opcional) | Lo que cobre NIC Argentina por año |
