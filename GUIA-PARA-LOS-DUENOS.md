# Guía para hacer cambios en la página

Esta guía explica cómo cambiar precios, servicios, barberos, fotos y horarios. **No hace falta saber programar** ni pagar nada.

> **Los botones** están escritos en español y, entre paréntesis, en inglés, porque GitHub puede aparecer en cualquiera de los dos idiomas.

> **Lo importante:** casi todo se cambia en **un solo archivo, `data.js`**. Cada vez que lo guardás, GitHub **revisa que esté bien escrito** antes de publicarlo. Si hay un error, la página **no se rompe**: sigue la versión anterior y GitHub te dice qué corregir.

---

## Cómo editar (siempre los mismos pasos)

Conviene hacerlo desde una **computadora**.

1. Entrá a https://github.com con la cuenta de la barbería.
2. Abrí el repositorio de la página.
3. Tocá el archivo **`data.js`**.
4. Tocá el **lápiz ✏️**, arriba a la derecha: **Editar este archivo** (Edit this file).
5. Hacé el cambio. Abajo hay ejemplos de cada caso.
6. Tocá el botón verde **Confirmar cambios...** (Commit changes...).
7. En el cuadro que aparece, escribí qué cambiaste (por ejemplo, "Aumento de precios marzo") y tocá de nuevo **Confirmar cambios** (Commit changes).
8. Esperá **1 o 2 minutos** y la página ya está actualizada.

### ¿Cómo sé si salió bien?

Entrá a la pestaña **Acciones** (Actions) del repositorio, la del ícono ▶. El último cambio tiene que tener un **✅ verde**.

- **✅ verde:** listo, ya está publicado.
- **🟡 amarillo:** se está publicando, esperá un minuto.
- **❌ rojo:** hubo un error y **la página sigue como estaba antes**. Tocá el ❌ → **Revisar data.js** y vas a ver un mensaje que explica qué corregir, por ejemplo: *"Servicio Rasurado Completo: el precio quedó en 26. ¿Lo escribiste con punto? Va sin punto: 26000"*. Corregilo con el lápiz y guardá de nuevo.

> Si en el celular todavía ves la versión vieja, recargá la página o esperá unos minutos. El navegador a veces guarda la versión anterior un rato.

---

## Reglas de escritura (para que no dé error)

| ✅ Bien | ❌ Mal | Por qué |
|---|---|---|
| `precio: 26000,` | `precio: 26.000,` | Los precios van **sin puntos** y sin `$` |
| `nombre: "Rasurado Completo",` | `nombre: Rasurado Completo,` | Los textos van **entre comillas** |
| `min: 30,` | `min: "30 min",` | La duración es **solo el número** de minutos |
| `... },` al final de cada renglón | `... }` sin coma | Cada servicio termina con **`},`** |

**No borres ni cambies** las palabras que están antes de los dos puntos (`nombre:`, `precio:`, `min:`, etc.). Solo cambiá lo que está **después**.

---

## 1. Cambiar un precio

El precio es **el mismo con cualquier barbero y en las dos sucursales**. Buscá el servicio en `data.js` (con **Ctrl + F** en Windows o **Cmd + F** en Mac). Cada servicio se ve así:

```js
{ id: "rasurado", cat: "barba", nombre: "Rasurado Completo", min: 30, precio: 26000 },
```

Para subir el Rasurado a $28.000, cambiá solo el número:

```js
{ id: "rasurado", cat: "barba", nombre: "Rasurado Completo", min: 30, precio: 28000 },
```

## 2. Cambiar el nombre o la duración de un servicio

Cambiá el texto entre comillas de `nombre:` o el número de `min:`:

```js
{ id: "shaver", cat: "combo", nombre: "Corte & Barba Express", min: 40, precio: 27000 },
```

La duración define cuánto tiempo se bloquea en el calendario.

## 3. Agregar un servicio nuevo

Copiá el renglón de un servicio parecido, pegalo abajo y cambiá:

- **`id`:** un nombre interno nuevo, en minúsculas, sin espacios ni acentos y que no se repita. Por ejemplo, `"perfilado-cejas"`.
- **`cat`:** la categoría, que puede ser `"corte"`, `"combo"`, `"barba"` o `"ninos"`.
- **`nombre`, `min` y `precio`.**

```js
{ id: "perfilado-cejas", cat: "barba", nombre: "Perfilado de Cejas", min: 15, precio: 8000 },
```

Para agregarle una descripción o marcarlo como "Más pedido":

```js
{ id: "perfilado-cejas", cat: "barba", nombre: "Perfilado de Cejas", min: 15, precio: 8000,
  desc: "Definición con navaja y pinza.", destacado: true },
```

## 4. Sacar un servicio

Borrá **el renglón completo** del servicio, desde `{` hasta `},`. Si tenía descripción, ocupa dos renglones: borrá los dos.

## 5. Cambiar la promoción

```js
promo: "10% OFF reservando online",
promoCorto: "10% OFF",
```

Cambiá el texto entre comillas. Para que no aparezca ninguna promoción, dejá las comillas vacías: `promo: "",` y `promoCorto: "",`.

## 6. Cambiar los horarios de atención

```js
horarios: {
  1: [10, 20], 2: [10, 20], 3: [10, 20], 4: [10, 20], 5: [10, 20],
  6: [10, 19],
  0: null,
},
```

Los números de la izquierda son los días: **1 = lunes, 2 = martes, 3 = miércoles, 4 = jueves, 5 = viernes, 6 = sábado y 0 = domingo**. Entre corchetes van la hora de apertura y la de cierre. `null` quiere decir cerrado.

Por ejemplo, para abrir los domingos de 11 a 15: `0: [11, 15],`

> ⚠️ Los horarios también los usa el sistema de turnos. Después de guardar, avisale a quien hizo la página para que lo actualice (2 minutos). Hasta entonces, GitHub no publica el cambio y lo avisa en **Acciones** (Actions).

Para que **un solo barbero** tenga otro horario (por ejemplo, Diego solo lunes y sábados), agregale `horarios` en su renglón:

```js
{ id: "diego", nombre: "Diego", rol: "Barber", sucursales: ["ven"], foto: "img/diego.jpg",
  horarios: { 1: [10, 20], 6: [10, 19] } },
```

## 7. Agregar un barbero

**Primero, subí su foto:**

1. Prepará una foto **cuadrada**, con la cara centrada. El nombre del archivo va en minúsculas y sin espacios, por ejemplo `lucas.jpg`.
2. En GitHub, entrá a la carpeta **`img`** → **Agregar archivo** (Add file) → **Subir archivos** (Upload files).
3. Arrastrá la foto y tocá **Confirmar cambios** (Commit changes).

**Después, agregalo en `data.js`**, dentro de `profesionales`:

```js
{ id: "lucas", nombre: "Lucas", rol: "Barber", sucursales: ["vila"], foto: "img/lucas.jpg" },
```

- **`sucursales`:** `["ven"]` = VEN Street Center, `["vila"]` = Vila Terra, `["ven", "vila"]` = las dos.
- Sin foto, poné `foto: null` y se muestra su inicial.

> ⚠️ Los barberos también los usa el sistema de turnos. Después de guardar, avisale a quien hizo la página para que lo actualice (2 minutos). Hasta entonces, GitHub no publica el cambio y lo avisa en **Acciones** (Actions).

## 8. Sacar a un barbero

Borrá su renglón de `profesionales`. Cada sucursal tiene que quedar con al menos un barbero.

## 9. Cambiar la foto de un barbero

Subí la foto nueva a la carpeta `img` **con el mismo nombre de archivo** que la anterior. GitHub pregunta si la querés reemplazar. También podés subirla con otro nombre y cambiar la ruta en `foto:`.

## 10. Cambiar el WhatsApp, la dirección o el link de Google Maps

```js
whatsapp: "5491162258491",
```

El número va **solo con números**: `549`, el código de área sin el 0 y el número sin el 15. Por ejemplo, el `11 6225-8491` se escribe `"5491162258491"`.

Las direcciones están en `sucursales`. En `mapa` va el link que da Google Maps con el botón **Compartir** (Share) → **Copiar vínculo** (Copy link).

---

## Si algo salió mal y querés volver atrás

1. Entrá a `data.js` y tocá **Historial** (History), arriba a la derecha, el ícono del reloj 🕒.
2. Buscá la última versión que andaba bien y abrila.
3. Tocá **"..."** → **Ver archivo** (View file) y copiá todo el contenido.
4. Abrí `data.js` actual con el lápiz, borrá todo, pegá lo copiado y guardá.

---

## Qué pueden cambiar ustedes y qué necesita una actualización del sistema

- **Lo cambian ustedes y se publica solo:** precios, nombres de los servicios, descripciones, promo, fotos, WhatsApp, direcciones.
- **Necesita actualizar el sistema de turnos** (avisarle a quien hizo la página): servicios nuevos o borrados, duraciones, barberos nuevos, en qué sucursal atiende cada uno y horarios. Si cambian algo de esto, GitHub no publica y lo avisa con un ❌ en **Acciones** (Actions), así los turnos nunca quedan desfasados.

## Turnos del día a día

Los turnos **no se cambian en GitHub**. Se manejan desde el **panel de la barbería** o desde **Google Calendar**:

- **Panel:** `https://thecutman-co.github.io/panel/` → escribir la clave del panel. Tiene dos vistas:
  - **Agenda:** el día dividido en una columna por barbero (con **Todas** se ven los 4 juntos; tocando una sucursal, solo sus barberos), con los turnos, sobreturnos, horarios bloqueados y lo cargado en Google Calendar.
  - **Lista:** los turnos uno abajo del otro, con el WhatsApp de cada cliente y quién canceló.
  - **Números:** cuántos turnos hubo en el año (y contra el año anterior), hoy, esta semana y este mes; por mes, por barbero, por sucursal, servicios más pedidos, días y horarios con más turnos, y cuántos clientes volvieron.
- **Varias compus y celulares a la vez:** el panel se puede tener abierto en las dos sucursales, en la compu del dueño y en los celulares de los barberos al mismo tiempo. Se actualiza solo cada 30 segundos (o al tocar **Actualizar**). Si dos personas cargan un turno en el mismo horario, se guarda uno y al otro le avisa con quién choca (y le ofrece cargarlo como sobreturno).
- **Cargar un turno** (alguien que llamó o vino al local): en la Agenda, tocar el horario libre del barbero (o el botón **+ Turno**), poner el nombre y, si se quiere, el WhatsApp → **Guardar turno**. Ese horario deja de ofrecerse en la página y se agrega a Google Calendar. Si tiene WhatsApp, aparece el botón **Mandarle la confirmación**.
- **Sobreturno:** si el horario ya está ocupado, el panel avisa con quién choca y ofrece **Cargar como sobreturno**. Queda registrado al lado del otro turno, marcado en otro color.
- **Sacar horarios** (médico, trámite, día libre): **Bloquear horario** → elegir el barbero (o toda la sucursal), el día y desde/hasta (o **Todo el día**). Para devolverlo, tocar el bloqueo en la Agenda → **Quitar bloqueo**.
- **Ver los turnos:** en el panel o en la app de Google Calendar del celular.
- **Cancelar un turno:** en el panel, tocar el turno (o **Cancelar** en la Lista) → **Sí, cancelar**, y después **Avisarle por WhatsApp** para mandarle el mensaje al cliente. También se puede borrar el evento en Google Calendar. En los dos casos el horario queda libre otra vez en la página.
- **Cuando un cliente cancela:** el horario vuelve a estar disponible en la página para otros clientes y la cancelación figura arriba de todo en el panel. Los clientes pueden cancelar solos hasta 2 horas antes; después tienen que escribir por WhatsApp.
- **Bloquear a un barbero** (almuerzo, médico, vacaciones): creá un evento con su nombre en el título. Por ejemplo, "Almuerzo Javier".
- **Cerrar el local un día:** creá un evento de todo el día **sin nombres** en el título. Por ejemplo, "Feriado".

---

## ¿Qué NO tocar?

Los archivos `app.js`, `index.html` y `styles.css` y las carpetas `.github` y `scripts` son el funcionamiento de la página. Si los modificás, se puede romper. Para cambios de diseño o funciones nuevas, conviene consultarlo con quien hizo la página.

## Reservar por AgendaPro (opcional)

Si prefieren que los clientes sigan reservando en AgendaPro, en `data.js` se pega el link de reservas de AgendaPro en `agendaPro: ""` (dentro de `reservas`). Desde ese momento todos los botones "Reservá tu turno", "Reservar acá" y "Cancelalo acá" abren AgendaPro, y debajo del botón principal aparece "Reservás por AgendaPro, como siempre". Si cada sucursal tiene su propio link, se pone en cada sucursal como `agendaPro: "https://..."`. Para volver a la reserva propia de la página, se deja vacío otra vez.

