# Publicación y entrega de la página

## Dónde está publicada

- **Link de la página:** https://thecutman-co.github.io
- **Organización de GitHub:** [`thecutman-co`](https://github.com/thecutman-co)
- **Repositorio:** [`thecutman-co/thecutman-co.github.io`](https://github.com/thecutman-co/thecutman-co.github.io)
- **Costo:** gratis (GitHub Pages), sin abono mensual.

Cada vez que se guarda un cambio en el repositorio, GitHub **revisa `data.js`** y, si está bien, **publica la página sola** en 1 o 2 minutos. El avance se ve en la pestaña **Acciones** (Actions): ✅ publicado, ❌ hay algo para corregir (la versión anterior sigue online).

---

## Sistema de turnos (Supabase + Google Calendar)

Seguí [`CONFIGURAR-RESERVAS.md`](CONFIGURAR-RESERVAS.md). Al final se pega la dirección de las funciones en `data.js` como `reservas.funcionesUrl`.

Hasta que se haga, la página funciona **solo con WhatsApp**: se ofrecen todos los horarios del local, el cliente manda el pedido por WhatsApp y la barbería se lo confirma a mano.

> Después de conectarlo, hacé **un turno de prueba real**: fijate que aparezca en el calendario, cancelalo con el link y revisá que se borre.

---

## Entregar la página a los dueños

Para que la página quede a nombre de ellos:

1. Que creen su propia cuenta en https://github.com/signup (gratis) con **Registrarse** (Sign up) y te pasen su nombre de usuario.
2. En la organización, entrá a la pestaña **Personas** (People) → **Invitar miembro** (Invite member) → su usuario → rol **Propietario** (Owner).
3. Cuando acepten la invitación, ya son dueños de la página. Vos podés quedarte como miembro para darles soporte, o salir.

Y dales:

- El acceso a la **cuenta de Google** donde está el calendario.
- La guía [`GUIA-PARA-LOS-DUENOS.md`](GUIA-PARA-LOS-DUENOS.md), para cambiar precios, servicios, barberos y horarios.
- El link de la página, para el Instagram (bio o Linktree, en lugar del de AgendaPro) y para su perfil de Google Maps.

---

## (Opcional) Dominio propio

Si más adelante quieren un link como `thecutman.com.ar`:

1. Comprá el dominio en https://nic.ar (se paga una vez por año).
2. En el repositorio: **Configuración → Páginas → Dominio personalizado** (Settings → Pages → Custom domain), escribí el dominio y guardá.
3. En NIC Argentina, configurá los DNS como indica la ayuda de GitHub ("Administrar un dominio personalizado para tu sitio de GitHub Pages" / "Managing a custom domain for your GitHub Pages site").
4. Activá **Forzar HTTPS** (Enforce HTTPS).

GitHub no cobra nada por esto: solo se paga el dominio.

---

## Costos

| Concepto | Costo |
|---|---|
| GitHub Pages (la página online) | Gratis |
| Supabase (base de datos y funciones, plan gratis) | Gratis |
| Google Calendar | Gratis |
| WhatsApp, Google Maps | Gratis |
| Dominio `.com.ar` (opcional) | Lo que cobre NIC Argentina por año |
